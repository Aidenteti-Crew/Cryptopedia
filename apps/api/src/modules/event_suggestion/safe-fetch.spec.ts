import http from 'node:http';
import type { AddressInfo } from 'node:net';

import { extractEvent } from './extract-event';
import { checkUrlShape, isPublicAddress, safeFetchHtml, type Resolved } from './safe-fetch';

describe('isPublicAddress', () => {
  it.each([
    '127.0.0.1',
    '10.1.2.3',
    '172.16.0.1',
    '192.168.0.10',
    '169.254.169.254', // 클라우드 메타데이터
    '100.67.118.59', // Tailscale(CGNAT)
    '0.0.0.0',
    '224.0.0.1',
    '::1',
    '::',
    'fe80::1',
    'fd00::1',
    '::ffff:127.0.0.1',
    '::ffff:7f00:1',
    '::ffff:a9fe:a9fe',
    'not-an-ip',
  ])('blocks %s', (address) => {
    expect(isPublicAddress(address)).toBe(false);
  });

  it.each(['1.1.1.1', '8.8.8.8', '104.16.0.1', '2606:4700:4700::1111', '::ffff:8.8.8.8'])(
    'allows %s',
    (address) => {
      expect(isPublicAddress(address)).toBe(true);
    },
  );
});

describe('checkUrlShape', () => {
  it('takes only plain http(s) links on default ports', () => {
    expect(checkUrlShape('https://luma.com/x').hostname).toBe('luma.com');
    expect(() => checkUrlShape('file:///etc/passwd')).toThrow('INVALID_URL');
    expect(() => checkUrlShape('gopher://x')).toThrow('INVALID_URL');
    expect(() => checkUrlShape('https://u:p@luma.com')).toThrow('INVALID_URL');
    expect(() => checkUrlShape('http://luma.com:6379/')).toThrow('BLOCKED_ADDRESS');
    expect(checkUrlShape('https://luma.com:443/x').hostname).toBe('luma.com');
  });
});

/* 실제 네트워크 대신 로컬 서버 — 이름풀이와 허용 규칙만 바꿔 끼워 동작을 본다 */
describe('safeFetchHtml', () => {
  let server: http.Server;
  let port: number;
  const routes: Record<string, (res: http.ServerResponse) => void> = {
    '/event': (res) => {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<html><head><title>밋업</title></head></html>');
    },
    '/hop': (res) => {
      res.writeHead(302, { Location: '/event' });
      res.end();
    },
    '/to-private': (res) => {
      res.writeHead(302, { Location: 'http://internal.test/admin' });
      res.end();
    },
    '/loop': (res) => {
      res.writeHead(302, { Location: '/loop' });
      res.end();
    },
    '/json': (res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end('{}');
    },
    '/big': (res) => {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end('<html>' + 'x'.repeat(5000));
    },
    '/slow': (res) => {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.write('<html>');
      // 끝내지 않고 붙잡아 둔다
    },
  };

  beforeAll(async () => {
    server = http.createServer((req, res) => (routes[req.url ?? ''] ?? ((r) => (r.writeHead(404), r.end())))(res));
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    port = (server.address() as AddressInfo).port;
  });

  afterAll(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  });

  // event.test → 로컬 서버(테스트에서만 허용), internal.test → 사설 주소
  const resolve = async (host: string): Promise<Resolved[]> =>
    host === 'event.test' ? [{ address: '127.0.0.1', family: 4 }] : [{ address: '10.0.0.5', family: 4 }];
  const isAllowed = (address: string) => address === '127.0.0.1';
  // 기본 포트만 받으므로, 테스트에서는 주소의 포트를 바꿔 끼운다
  const at = (path: string) => `http://event.test${path}`;
  const opts = { resolve, isAllowed };

  // 로컬 서버는 임의 포트라 http 기본 포트(80) 규칙을 피하려고 주소를 직접 다시 쓴다
  const withPort = <T>(run: () => Promise<T>) => {
    const original = http.request;
    jest.spyOn(http, 'request').mockImplementation(((url: URL, options: http.RequestOptions, cb: never) =>
      original({ ...options, host: '127.0.0.1', hostname: '127.0.0.1', port, path: url.pathname, protocol: 'http:' }, cb)) as never);
    return run().finally(() => jest.restoreAllMocks());
  };

  it('blocks a private address before connecting (default rules)', async () => {
    await expect(safeFetchHtml('http://127.0.0.1/')).rejects.toThrow('BLOCKED_ADDRESS');
    await expect(safeFetchHtml('http://[::1]/')).rejects.toThrow('BLOCKED_ADDRESS');
    await expect(safeFetchHtml('http://169.254.169.254/latest/meta-data')).rejects.toThrow('BLOCKED_ADDRESS');
    await expect(safeFetchHtml('http://internal.test/', { resolve })).rejects.toThrow('BLOCKED_ADDRESS');
  });

  it('reads HTML and follows a safe redirect', async () => {
    const result = await withPort(() => safeFetchHtml(at('/hop'), opts));
    expect(result.finalUrl).toBe('http://event.test/event');
    expect(result.html).toContain('밋업');
  });

  it('checks every redirect hop again — a redirect into a private host is blocked', async () => {
    await expect(withPort(() => safeFetchHtml(at('/to-private'), opts))).rejects.toThrow('BLOCKED_ADDRESS');
  });

  it('stops redirect loops, non-HTML, and slow servers', async () => {
    await expect(withPort(() => safeFetchHtml(at('/loop'), opts))).rejects.toThrow('TOO_MANY_REDIRECTS');
    await expect(withPort(() => safeFetchHtml(at('/json'), opts))).rejects.toThrow('NOT_HTML');
    await expect(withPort(() => safeFetchHtml(at('/slow'), { ...opts, timeoutMs: 300 }))).rejects.toThrow('TIMEOUT');
  });

  it('keeps only the first maxBytes of a big page', async () => {
    const result = await withPort(() => safeFetchHtml(at('/big'), { ...opts, maxBytes: 100 }));
    expect(result.html.length).toBeLessThanOrEqual(100);
  });
});

describe('extractEvent', () => {
  it('reads a schema.org Event from JSON-LD (inside @graph too)', () => {
    const html = `<script type="application/ld+json">${JSON.stringify({
      '@graph': [
        { '@type': 'WebPage', name: 'page' },
        {
          '@type': 'Event',
          name: 'Ethereum Seoul &amp; Builders',
          description: '<p>빌더 모임</p>',
          startDate: '2027-01-10T19:00:00+09:00',
          endDate: '2027-01-10T21:00:00+09:00',
          eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
          location: { '@type': 'Place', name: '역삼 공간', address: { addressLocality: 'Seoul', addressCountry: 'KR' } },
          organizer: [{ '@type': 'Organization', name: 'ETH Korea' }],
        },
      ],
    })}</script>`;
    expect(extractEvent(html)).toEqual({
      title: 'Ethereum Seoul & Builders',
      summary: '빌더 모임',
      startsAt: '2027-01-10T19:00:00+09:00',
      endsAt: '2027-01-10T21:00:00+09:00',
      isOnline: false,
      venueName: '역삼 공간',
      city: 'Seoul',
      country: 'KR',
      organizer: 'ETH Korea',
      source: 'json-ld',
    });
  });

  it('falls back to Open Graph, and never invents dates', () => {
    const html =
      '<meta property="og:title" content="Solana Night"><meta name="description" content="밋업 안내">';
    expect(extractEvent(html)).toMatchObject({
      title: 'Solana Night',
      summary: '밋업 안내',
      startsAt: null,
      source: 'meta',
    });
    expect(extractEvent('<html></html>').source).toBe('none');
  });

  it('marks an online event and ignores broken JSON-LD', () => {
    const html =
      '<script type="application/ld+json">{broken</script>' +
      `<script type="application/ld+json">${JSON.stringify({
        '@type': 'BusinessEvent',
        name: 'AMA',
        startDate: '2027-02-01',
        eventAttendanceMode: 'OnlineEventAttendanceMode',
        location: { '@type': 'VirtualLocation', url: 'https://x' },
      })}</script>`;
    expect(extractEvent(html)).toMatchObject({ title: 'AMA', startsAt: '2027-02-01', isOnline: true, venueName: null });
  });
});

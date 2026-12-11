import { clientIp, isLocalPeer, normalizeIp } from './client-ip';

const req = (remoteAddress: string, headers: Record<string, string> = {}) => ({ headers, socket: { remoteAddress } });

describe('clientIp', () => {
  it('uses CF-Connecting-IP when the request came through our tunnel (local / docker peer)', () => {
    expect(clientIp(req('127.0.0.1', { 'cf-connecting-ip': '203.0.113.7' }))).toBe('203.0.113.7');
    expect(clientIp(req('::ffff:172.18.0.1', { 'cf-connecting-ip': '2001:db8::5' }))).toBe('2001:db8::5');
  });

  it('falls back to the right-most X-Forwarded-For entry, not the left-most one a visitor can invent', () => {
    expect(clientIp(req('127.0.0.1', { 'x-forwarded-for': '1.1.1.1, 198.51.100.9' }))).toBe('198.51.100.9');
  });

  it('ignores the headers when a visitor connects directly — they cannot dodge limits by faking them', () => {
    expect(clientIp(req('198.51.100.20', { 'cf-connecting-ip': '1.2.3.4', 'x-forwarded-for': '1.2.3.4' }))).toBe(
      '198.51.100.20',
    );
  });

  it('keeps the peer when the header is missing or not an IP', () => {
    expect(clientIp(req('127.0.0.1'))).toBe('127.0.0.1');
    expect(clientIp(req('127.0.0.1', { 'cf-connecting-ip': 'evil' }))).toBe('127.0.0.1');
  });

  it('knows local peers', () => {
    expect(isLocalPeer('127.0.0.1')).toBe(true);
    expect(isLocalPeer('::1')).toBe(true);
    expect(isLocalPeer('::ffff:10.0.0.3')).toBe(true);
    expect(isLocalPeer('8.8.8.8')).toBe(false);
    expect(normalizeIp('::ffff:8.8.8.8')).toBe('8.8.8.8');
    expect(normalizeIp('nope')).toBeNull();
  });
});

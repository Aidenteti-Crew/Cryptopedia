import { lookup as dnsLookup } from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';

/* 회원이 준 링크를 서버가 열 때의 안전장치 (SSRF 방지).
   - http/https, 기본 포트(80 · 443)만. 주소 안의 아이디·비밀번호는 거절
   - 호스트를 IP 로 풀어 공인 주소일 때만 — 사설망 · 루프백 · 링크로컬(클라우드 메타데이터 169.254.169.254) · 예약 대역은 막는다
   - 확인한 그 IP 로만 접속한다 (확인과 접속 사이에 DNS 가 바뀌는 rebinding 방지)
   - 리다이렉트는 직접 따라가며 매번 같은 검사를 한다 (최대 3번)
   - 5초 · 1MB · text/html 만. 쿠키 · 인증 헤더는 보내지 않는다 */

export type SafeFetchError =
  | 'INVALID_URL'
  | 'BLOCKED_ADDRESS'
  | 'DNS_FAILED'
  | 'TOO_MANY_REDIRECTS'
  | 'NOT_HTML'
  | 'TOO_LARGE'
  | 'HTTP_ERROR'
  | 'TIMEOUT'
  | 'FETCH_FAILED';

export class SafeFetchFailure extends Error {
  constructor(readonly code: SafeFetchError) {
    super(code);
  }
}

const blocked = new net.BlockList();
for (const [prefix, bits] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.88.99.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
] as const)
  blocked.addSubnet(prefix, bits, 'ipv4');
for (const [prefix, bits] of [
  ['::', 128],
  ['::1', 128],
  ['64:ff9b::', 96],
  ['64:ff9b:1::', 48],
  ['100::', 64],
  ['2001::', 23],
  ['2001:db8::', 32],
  ['2002::', 16],
  ['fc00::', 7],
  ['fe80::', 10],
  ['fec0::', 10],
  ['ff00::', 8],
] as const)
  blocked.addSubnet(prefix, bits, 'ipv6');

/** 공인 주소인지 — IPv4 를 품은 IPv6(::ffff:10.0.0.1)는 안의 IPv4 로 본다 */
export function isPublicAddress(address: string): boolean {
  const family = net.isIP(address);
  if (family === 4) return !blocked.check(address, 'ipv4');
  if (family !== 6) return false;
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(address);
  if (mapped) return isPublicAddress(mapped[1]);
  const hexMapped = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(address);
  if (hexMapped) {
    const hi = parseInt(hexMapped[1], 16);
    const lo = parseInt(hexMapped[2], 16);
    return isPublicAddress(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`);
  }
  return !blocked.check(address, 'ipv6');
}

/** 열어도 되는 모양의 주소인지 (네트워크 확인 전) */
export function checkUrlShape(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new SafeFetchFailure('INVALID_URL');
  }
  if (!['http:', 'https:'].includes(url.protocol)) throw new SafeFetchFailure('INVALID_URL');
  if (url.username || url.password) throw new SafeFetchFailure('INVALID_URL');
  const defaultPort = url.protocol === 'https:' ? '443' : '80';
  if (url.port && url.port !== defaultPort) throw new SafeFetchFailure('BLOCKED_ADDRESS');
  return url;
}

export interface Resolved {
  address: string;
  family: 4 | 6;
}

export interface SafeFetchOptions {
  timeoutMs?: number;
  maxBytes?: number;
  maxRedirects?: number;
  /** 테스트에서 바꿔 끼운다 */
  resolve?: (hostname: string) => Promise<Resolved[]>;
  isAllowed?: (address: string) => boolean;
}

async function defaultResolve(hostname: string): Promise<Resolved[]> {
  const found = await dnsLookup(hostname, { all: true, verbatim: true });
  return found.map((entry) => ({ address: entry.address, family: entry.family === 6 ? 6 : 4 }));
}

/** 호스트의 모든 주소가 공인이어야 통과 — 하나라도 사설이면 막는다 */
async function vettedAddress(url: URL, options: Required<Pick<SafeFetchOptions, 'resolve' | 'isAllowed'>>) {
  const host = url.hostname.replace(/^\[|\]$/g, '');
  let addresses: Resolved[];
  if (net.isIP(host)) addresses = [{ address: host, family: net.isIP(host) === 6 ? 6 : 4 }];
  else {
    try {
      addresses = await options.resolve(host);
    } catch {
      throw new SafeFetchFailure('DNS_FAILED');
    }
  }
  if (!addresses.length) throw new SafeFetchFailure('DNS_FAILED');
  if (addresses.some((entry) => !options.isAllowed(entry.address)))
    throw new SafeFetchFailure('BLOCKED_ADDRESS');
  return addresses[0];
}

interface Hop {
  status: number;
  location: string | null;
  contentType: string;
  body: string;
}

function requestOnce(url: URL, pinned: Resolved, timeoutMs: number, maxBytes: number): Promise<Hop> {
  return new Promise((resolveHop, rejectHop) => {
    // 느리게 조금씩 보내는 서버도 끊기게 — 소켓 유휴 시간이 아니라 전체 시간으로 자른다
    const timer = setTimeout(() => req.destroy(new SafeFetchFailure('TIMEOUT')), timeoutMs);
    const resolve = (hop: Hop) => {
      clearTimeout(timer);
      resolveHop(hop);
    };
    const reject = (error: SafeFetchFailure) => {
      clearTimeout(timer);
      rejectHop(error);
    };
    const client = url.protocol === 'https:' ? https : http;
    const req = client.request(
      url,
      {
        method: 'GET',
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; ChaineryEventPreview/1.0)',
          Accept: 'text/html,application/xhtml+xml',
          'Accept-Language': 'ko,en;q=0.8',
        },
        // 확인한 IP 로만 접속 — TLS 인증서 검사는 원래 호스트 이름으로 한다
        lookup: (_hostname, opts, callback) => {
          const cb = callback as (...args: unknown[]) => void;
          if ((opts as { all?: boolean }).all) cb(null, [pinned]);
          else cb(null, pinned.address, pinned.family);
        },
      },
      (res) => {
        const status = res.statusCode ?? 0;
        const location = typeof res.headers.location === 'string' ? res.headers.location : null;
        const contentType = String(res.headers['content-type'] ?? '');
        if (status >= 300 && status < 400) {
          res.resume();
          resolve({ status, location, contentType, body: '' });
          return;
        }
        if (status < 200 || status >= 300) {
          res.resume();
          reject(new SafeFetchFailure('HTTP_ERROR'));
          return;
        }
        if (!/text\/html|application\/xhtml\+xml/i.test(contentType)) {
          res.destroy();
          reject(new SafeFetchFailure('NOT_HTML'));
          return;
        }
        const declared = Number(res.headers['content-length'] ?? 0);
        if (declared > maxBytes) {
          res.destroy();
          reject(new SafeFetchFailure('TOO_LARGE'));
          return;
        }
        const chunks: Buffer[] = [];
        let size = 0;
        res.on('data', (chunk: Buffer) => {
          size += chunk.length;
          // 너무 크면 앞부분만 쓴다 — 행사 정보(JSON-LD · og 태그)는 보통 <head> 에 있다
          if (size > maxBytes) {
            chunks.push(chunk.subarray(0, Math.max(0, chunk.length - (size - maxBytes))));
            res.destroy();
            resolve({ status, location, contentType, body: Buffer.concat(chunks).toString('utf8') });
            return;
          }
          chunks.push(chunk);
        });
        res.on('end', () => resolve({ status, location, contentType, body: Buffer.concat(chunks).toString('utf8') }));
        res.on('error', () => reject(new SafeFetchFailure('FETCH_FAILED')));
      },
    );
    req.on('error', (error) =>
      reject(error instanceof SafeFetchFailure ? error : new SafeFetchFailure('FETCH_FAILED')),
    );
    req.end();
  });
}

/** 안전하게 HTML 을 가져온다. 실패하면 SafeFetchFailure(code) */
export async function safeFetchHtml(
  raw: string,
  options: SafeFetchOptions = {},
): Promise<{ finalUrl: string; html: string }> {
  const timeoutMs = options.timeoutMs ?? 5000;
  const maxBytes = options.maxBytes ?? 1_000_000;
  const maxRedirects = options.maxRedirects ?? 3;
  const checks = { resolve: options.resolve ?? defaultResolve, isAllowed: options.isAllowed ?? isPublicAddress };
  const deadline = Date.now() + timeoutMs;

  let url = checkUrlShape(raw);
  for (let hop = 0; hop <= maxRedirects; hop++) {
    const left = deadline - Date.now();
    if (left <= 0) throw new SafeFetchFailure('TIMEOUT');
    const pinned = await vettedAddress(url, checks);
    const result = await requestOnce(url, pinned, left, maxBytes);
    if (result.status >= 300 && result.status < 400) {
      if (!result.location) throw new SafeFetchFailure('HTTP_ERROR');
      url = checkUrlShape(new URL(result.location, url).toString());
      continue;
    }
    return { finalUrl: url.toString(), html: result.body };
  }
  throw new SafeFetchFailure('TOO_MANY_REDIRECTS');
}

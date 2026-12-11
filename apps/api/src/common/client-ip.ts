import net from 'node:net';

/* 실제 방문자 IP.
   운영 서버는 Cloudflare 터널(cloudflared) 뒤에 있어 API 에 직접 붙는 상대는 늘 터널(로컬 · 도커 사설망)이다.
   그래서 직접 붙은 상대를 그대로 쓰면 모든 방문자가 한 IP 로 보여 요청 제한이 전체 합산으로 걸린다.
   - 직접 붙은 상대가 로컬/사설 주소(= 우리 터널 · 프록시)일 때만 Cloudflare 가 넣어 주는 CF-Connecting-IP 를 믿는다
   - 그 헤더가 없으면 X-Forwarded-For 의 맨 오른쪽(가장 가까운 프록시가 붙인 값)을 쓴다 — 맨 왼쪽은 방문자가 지어낼 수 있다
   - 인터넷에서 바로 붙은 요청이면 헤더는 무시하고 직접 붙은 주소를 쓴다 (헤더 위조로 제한을 피하지 못하게) */

const LOCAL = new net.BlockList();
for (const [prefix, bits] of [
  ['127.0.0.0', 8],
  ['10.0.0.0', 8],
  ['172.16.0.0', 12],
  ['192.168.0.0', 16],
  ['100.64.0.0', 10], // Tailscale 등 CGNAT
  ['169.254.0.0', 16],
] as const)
  LOCAL.addSubnet(prefix, bits, 'ipv4');
LOCAL.addSubnet('fc00::', 7, 'ipv6');
LOCAL.addSubnet('fe80::', 10, 'ipv6');
LOCAL.addAddress('::1', 'ipv6');

/** ::ffff:1.2.3.4 → 1.2.3.4 */
export function normalizeIp(value: string | null | undefined): string | null {
  const ip = String(value ?? '').trim().replace(/^::ffff:(?=\d+\.\d+\.\d+\.\d+$)/i, '');
  return net.isIP(ip) ? ip : null;
}

export function isLocalPeer(address: string | null | undefined): boolean {
  const ip = normalizeIp(address);
  if (!ip) return false;
  return LOCAL.check(ip, net.isIP(ip) === 6 ? 'ipv6' : 'ipv4');
}

interface RequestLike {
  headers: Record<string, string | string[] | undefined>;
  socket?: { remoteAddress?: string | null };
}

const header = (req: RequestLike, name: string): string | null => {
  const value = req.headers[name];
  return Array.isArray(value) ? (value[value.length - 1] ?? null) : (value ?? null);
};

export function clientIp(req: RequestLike): string {
  const peer = normalizeIp(req.socket?.remoteAddress) ?? 'unknown';
  if (!isLocalPeer(peer)) return peer;
  const cf = normalizeIp(header(req, 'cf-connecting-ip'));
  if (cf) return cf;
  const forwarded = header(req, 'x-forwarded-for')?.split(',').map((part) => normalizeIp(part)).filter(Boolean);
  return forwarded?.length ? (forwarded[forwarded.length - 1] as string) : peer;
}

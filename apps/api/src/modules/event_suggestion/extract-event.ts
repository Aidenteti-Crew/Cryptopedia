/* 행사 페이지 HTML 에서 승인 폼에 미리 채울 값을 뽑는다.
   1순위: schema.org Event JSON-LD (Luma · 이벤터스 · Meetup 등 대부분이 넣는다)
   2순위: Open Graph / <title> — 제목 · 소개만
   뽑은 값은 관리자가 확인하고 고친 뒤 승인한다 (자동으로 달력에 올리지 않는다). */

export interface EventPrefill {
  title: string | null;
  summary: string | null;
  /** ISO 8601. 날짜만 있으면 'YYYY-MM-DD' */
  startsAt: string | null;
  endsAt: string | null;
  isOnline: boolean | null;
  venueName: string | null;
  city: string | null;
  /** ISO 3166-1 alpha-2 일 때만 */
  country: string | null;
  organizer: string | null;
  /** 어디서 뽑았는지 — 화면 안내용 */
  source: 'json-ld' | 'meta' | 'none';
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
    if (code[0] === '#') {
      const n = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : whole;
    }
    return ENTITIES[code.toLowerCase()] ?? whole;
  });
}

/** 태그를 지우고 공백을 줄여 길이를 자른다 */
function clean(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  const text = decodeEntities(value.replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
  return text ? text.slice(0, max) : null;
}

function isoish(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const v = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
  return Number.isNaN(Date.parse(v)) ? null : v;
}

const asArray = (value: unknown): unknown[] => (Array.isArray(value) ? value : value == null ? [] : [value]);

function isEventType(type: unknown): boolean {
  return asArray(type).some((t) => typeof t === 'string' && /Event$/.test(t));
}

/** JSON-LD 블록들 안에서 첫 Event 객체 (@graph · 배열 안까지) */
export function findJsonLdEvent(html: string): Record<string, unknown> | null {
  const blocks = html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi);
  for (const [, raw] of blocks) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw.trim());
    } catch {
      continue;
    }
    const queue = [...asArray(parsed)];
    while (queue.length) {
      const item = queue.shift();
      if (!item || typeof item !== 'object') continue;
      const record = item as Record<string, unknown>;
      if (isEventType(record['@type'])) return record;
      queue.push(...asArray(record['@graph']));
    }
  }
  return null;
}

function metaContent(html: string, key: string): string | null {
  const tags = html.match(/<meta\b[^>]*>/gi) ?? [];
  for (const tag of tags) {
    const name = /(?:property|name)=["']([^"']+)["']/i.exec(tag)?.[1];
    if (name?.toLowerCase() !== key) continue;
    const content = /content=["']([^"']*)["']/i.exec(tag)?.[1];
    if (content) return content;
  }
  return null;
}

function nameOf(value: unknown): string | null {
  const first = asArray(value)[0];
  if (typeof first === 'string') return first;
  if (first && typeof first === 'object') return (first as { name?: unknown }).name as string | null;
  return null;
}

export function extractEvent(html: string): EventPrefill {
  const event = findJsonLdEvent(html);
  if (event) {
    const location = asArray(event.location);
    const place = location.find(
      (loc) => loc && typeof loc === 'object' && !/VirtualLocation/.test(String((loc as Record<string, unknown>)['@type'])),
    ) as Record<string, unknown> | undefined;
    const address = place?.address;
    const addr = address && typeof address === 'object' ? (address as Record<string, unknown>) : null;
    const country = clean(
      addr && typeof addr.addressCountry === 'object'
        ? (addr.addressCountry as { name?: unknown }).name
        : addr?.addressCountry,
      10,
    );
    const mode = String(event.eventAttendanceMode ?? '');
    const isOnline = /OnlineEventAttendanceMode/.test(mode)
      ? true
      : /Offline|Mixed/.test(mode) || place
        ? false
        : location.some((loc) => /VirtualLocation/.test(String((loc as Record<string, unknown>)?.['@type'])))
          ? true
          : null;
    return {
      title: clean(event.name, 300),
      summary: clean(event.description, 2000),
      startsAt: isoish(event.startDate),
      endsAt: isoish(event.endDate),
      isOnline,
      venueName: clean(place?.name, 300) ?? (typeof address === 'string' ? clean(address, 300) : null),
      city: clean(addr?.addressLocality, 100),
      country: country && /^[A-Za-z]{2}$/.test(country) ? country.toUpperCase() : null,
      organizer: clean(nameOf(event.organizer), 200),
      source: 'json-ld',
    };
  }
  const title = clean(metaContent(html, 'og:title') ?? /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1], 300);
  const summary = clean(metaContent(html, 'og:description') ?? metaContent(html, 'description'), 2000);
  return {
    title,
    summary,
    startsAt: null,
    endsAt: null,
    isOnline: null,
    venueName: null,
    city: null,
    country: null,
    organizer: null,
    source: title || summary ? 'meta' : 'none',
  };
}

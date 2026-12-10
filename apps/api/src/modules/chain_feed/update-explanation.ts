// "What changed" for an update, as the pipeline stored it (a JSONB array).
// Read defensively: a row stored by an older pipeline, or hand-edited, must not break the feed.

export interface ChangeLine {
  text: string;
  // Number of the source the line rests on; 1 is the update's own source page.
  source: number;
  // The words of the source the line rests on, as written there.
  evidence: string;
}

const record = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value.trim() : null;

export function changeLines(value: unknown): ChangeLine[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    const r = record(item);
    const line = text(r?.text);
    const evidence = text(r?.evidence);
    const source = Number(r?.source);
    return line && evidence && Number.isInteger(source) && source >= 1
      ? [{ text: line, source, evidence }]
      : [];
  });
}

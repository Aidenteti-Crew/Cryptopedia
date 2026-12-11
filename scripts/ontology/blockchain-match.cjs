#!/usr/bin/env node
// Alias-only matcher: tags collected items with ontology concepts using names and chain-scoped aliases.
// Reads apps/web/public/cryptopedia/ontology.json. Writes nothing to the database.
//
//   node scripts/ontology/blockchain-match.cjs [--out report.json] [input.json ...]
//
// Inputs are JSON files with an `items` array of { id, title, summary, network? }. Default: live ecosystem updates + macro.
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '../..');
const live = path.join(root, 'apps/web/public/cryptopedia/live');
const args = process.argv.slice(2);
const outIdx = args.indexOf('--out');
const outPath = outIdx >= 0 ? args.splice(outIdx, 2)[1] : null;
const inputs = args.length ? args : [path.join(live, 'ecosystem-updates.json'), path.join(live, 'ecosystem-macro.json')];
const DEFAULT_CHAIN = 'avalanche'; // the live feeds are Avalanche ecosystem sources
const MIN_DOCS = 3; // Cherry's clustering threshold: a term must recur before it becomes a candidate

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const ont = readJson(path.join(root, 'apps/web/public/cryptopedia/ontology.json'));
const projects = readJson(path.join(live, 'ecosystem-projects.json')).items;
const networks = new Map(ont.networks.map((n) => [n.key, n]));
const conceptName = new Map(ont.concepts.map((c) => [c.id, c.title]));
const variantKeys = new Set(ont.variants.map((v) => v.id));

/* ---------- terms ---------- */

const isAscii = (s) => /^[\x00-\x7F]+$/.test(s);
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function buildTerms() {
  const seen = new Set();
  const terms = [];
  const add = (text, conceptId, scope, source) => {
    const t = text.trim().normalize('NFC');
    const key = `${t.toLowerCase()}|${scope ?? ''}|${conceptId}`;
    if (!t || seen.has(key)) return;
    seen.add(key);
    let re;
    if (isAscii(t)) {
      // Short or all-caps abbreviations (DA, AA, L1, PoS) must match exactly; longer words ignore case.
      const exact = t.length <= 3 || (t === t.toUpperCase() && /[A-Z]/.test(t));
      re = new RegExp(`(?<![A-Za-z0-9])${escapeRe(t)}s?(?![A-Za-z0-9])`, exact ? 'g' : 'gi');
    } else {
      if (t.length < 2) return;
      re = new RegExp(escapeRe(t), 'gi'); // Korean: particles attach directly, so match as a substring
    }
    terms.push({ text: t, conceptId, scope, source, re });
  };
  for (const c of ont.concepts) {
    add(c.title, c.id, null, 'name');
    add(c.nameEn, c.id, null, 'name');
  }
  for (const a of ont.aliases) add(a.text, a.conceptId, a.scope, 'alias');
  return terms.sort((x, y) => y.text.length - x.text.length || (x.text < y.text ? -1 : 1));
}
const TERMS = buildTerms();

const reach = (chain) => new Set([chain, ...(networks.get(chain)?.families || [])]);
function chainOf(item) {
  const raw = String(item.network || '').toLowerCase().trim();
  if (networks.has(raw)) return raw;
  if (raw.includes('avalanche') || raw.includes('c-chain') || raw.includes('fuji')) return 'avalanche';
  return DEFAULT_CHAIN;
}

/* ---------- matching ---------- */

function matchText(text, chain) {
  const visible = reach(chain);
  const claimed = [];
  const hits = [];
  const free = (s, e) => claimed.every(([a, b]) => e <= a || s >= b);
  for (const term of TERMS) {
    if (term.scope !== null && !visible.has(term.scope)) continue;
    term.re.lastIndex = 0;
    let m;
    while ((m = term.re.exec(text))) {
      const s = m.index, e = s + m[0].length;
      if (!free(s, e)) continue;
      claimed.push([s, e]);
      hits.push({ conceptId: term.conceptId, term: term.text, scope: term.scope, source: term.source, at: s });
    }
  }
  // Text with matched spans blanked, for finding recurring unmatched terms.
  let rest = text;
  for (const [s, e] of claimed) rest = rest.slice(0, s) + ' '.repeat(e - s) + rest.slice(e);
  return { hits, rest };
}

const STOP = new Set(['the', 'and', 'for', 'with', 'new', 'from', 'this', 'that', 'into', 'via', 'of', 'to', 'in', 'on', 'by', 'is', 'are', 'a', 'an']);
function leftoverTerms(rest) {
  const out = new Set();
  for (const m of rest.matchAll(/[A-Za-z][A-Za-z0-9]*(?:[-.][A-Za-z0-9]+)*/g)) {
    const t = m[0].replace(/[.-]+$/, '');
    if (t.length < 2 || STOP.has(t.toLowerCase())) continue;
    if (!/[A-Z0-9]/.test(t)) continue; // keep proper nouns, acronyms and versioned names
    out.add(t);
  }
  return [...out];
}

/* ---------- run ---------- */

const projectNames = new Map();
for (const p of projects) for (const n of [p.name, p.key]) if (n) projectNames.set(n.toLowerCase(), p.name);

const docs = [];
for (const file of inputs) {
  const data = readJson(file);
  for (const item of data.items) {
    const chain = chainOf(item);
    const text = `${item.title || ''}\n${item.summary || ''}`.normalize('NFC');
    const { hits, rest } = matchText(text, chain);
    const byConcept = new Map();
    for (const h of hits) {
      const e = byConcept.get(h.conceptId) || { conceptId: h.conceptId, name: conceptName.get(h.conceptId), count: 0, terms: new Set() };
      e.count += 1;
      e.terms.add(h.scope ? `${h.term} [${h.scope}]` : h.term);
      byConcept.set(h.conceptId, e);
    }
    const concepts = [...byConcept.values()]
      .sort((a, b) => b.count - a.count || (a.conceptId < b.conceptId ? -1 : 1))
      .map((e) => ({ ...e, terms: [...e.terms],
        variant: variantKeys.has(`${e.conceptId}@${chain}`) ? `${e.conceptId}@${chain}` : null }));
    docs.push({ id: item.id, file: path.basename(file), kind: item.kind, subKind: item.subKind, chain,
      network: item.network ?? null, title: item.title, concepts, leftovers: leftoverTerms(rest) });
  }
}

/* ---------- report ---------- */

const count = (list, keyFn) => { const m = new Map(); for (const x of list) for (const k of keyFn(x)) m.set(k, (m.get(k) || 0) + 1); return m; };
const top = (m, n) => [...m].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, n);

const matched = docs.filter((d) => d.concepts.length);
const conceptDocs = count(docs, (d) => d.concepts.map((c) => c.conceptId));
const termDocs = count(docs, (d) => new Set(d.concepts.flatMap((c) => c.terms)));
const leftoverDocs = new Map();
const leftoverForm = new Map();
for (const d of docs) for (const t of d.leftovers) {
  const k = t.toLowerCase();
  leftoverDocs.set(k, (leftoverDocs.get(k) || 0) + 1);
  if (!leftoverForm.has(k)) leftoverForm.set(k, t);
}
const recurring = [...leftoverDocs].filter(([, n]) => n >= MIN_DOCS).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
const bySub = {};
for (const d of docs) {
  const k = `${d.kind}/${d.subKind}`;
  bySub[k] ||= { items: 0, matched: 0 };
  bySub[k].items += 1;
  if (d.concepts.length) bySub[k].matched += 1;
}

const report = {
  generatedFrom: { ontologyVersion: ont.version, inputs: inputs.map((f) => path.relative(root, f)), defaultChain: DEFAULT_CHAIN, minDocs: MIN_DOCS },
  totals: {
    items: docs.length, matched: matched.length,
    conceptsPerMatchedItem: matched.length ? +(matched.reduce((n, d) => n + d.concepts.length, 0) / matched.length).toFixed(2) : 0,
    conceptsHit: conceptDocs.size, conceptsTotal: ont.concepts.length,
    networkValues: [...new Set(docs.map((d) => d.network))],
  },
  bySubKind: bySub,
  conceptDocs: top(conceptDocs, 100).map(([id, n]) => ({ conceptId: id, name: conceptName.get(id), docs: n })),
  conceptsNeverHit: ont.concepts.filter((c) => !conceptDocs.has(c.id)).map((c) => c.id),
  termDocs: top(termDocs, 60).map(([term, n]) => ({ term, docs: n })),
  candidates: {
    projects: recurring.filter(([k]) => projectNames.has(k)).map(([k, n]) => ({ term: projectNames.get(k), docs: n })),
    terms: recurring.filter(([k]) => !projectNames.has(k)).map(([k, n]) => ({ term: leftoverForm.get(k), docs: n })),
  },
  unmatched: docs.filter((d) => !d.concepts.length).map((d) => ({ id: d.id, subKind: d.subKind, title: d.title })),
  docs,
};

if (outPath) fs.writeFileSync(outPath, JSON.stringify(report, null, 2) + '\n');
const t = report.totals;
const pct = (a, b) => `${Math.round((a / b) * 100)}%`;
console.log(`Items ${t.items} · matched ${t.matched} (${pct(t.matched, t.items)}) · avg ${t.conceptsPerMatchedItem} concepts per matched item · concepts hit ${t.conceptsHit}/${t.conceptsTotal}`);
console.log(`network values: ${JSON.stringify(t.networkValues)}`);
console.log('by subKind:', Object.entries(bySub).map(([k, v]) => `${k} ${v.matched}/${v.items}`).join(' · '));
console.log('top concepts:', report.conceptDocs.slice(0, 15).map((c) => `${c.name} ${c.docs}`).join(' · '));
console.log('top terms:', report.termDocs.slice(0, 25).map((x) => `${x.term} ${x.docs}`).join(' · '));
console.log(`candidates (>= ${MIN_DOCS} docs) terms:`, report.candidates.terms.map((x) => `${x.term} ${x.docs}`).join(' · ') || '-');
console.log(`candidates (>= ${MIN_DOCS} docs) projects:`, report.candidates.projects.map((x) => `${x.term} ${x.docs}`).join(' · ') || '-');
if (outPath) console.log(`report: ${outPath}`);

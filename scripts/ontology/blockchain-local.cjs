#!/usr/bin/env node
// Author and export the blockchain ontology from the isolated local Docker PostgreSQL.
//
//   check                  validate blockchain-skeleton.json + hub.json without a database
//   seed --dry-run         seed into a throwaway schema inside a transaction, verify the round trip, roll back
//   reset --confirm        drop the local chainery_ontology schema (local cherry_db only)
//   seed                   create chainery_ontology and seed it (refuses if the schema already exists)
//   export                 write apps/web/public/cryptopedia/ontology.json from the database
//   verify                 check that ontology.json matches the database
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '../..');
// CHAINERY_SKELETON lets `check` validate a draft copy; database commands always use the checked-in file.
const skeletonPath = (process.argv[2] === 'check' && process.env.CHAINERY_SKELETON) || path.join(__dirname, 'blockchain-skeleton.json');
const hubPath = path.join(root, 'apps/web/public/cryptopedia/hub.json');
const outputPath = path.join(root, 'apps/web/public/cryptopedia/ontology.json');
const schemaPath = path.join(__dirname, 'blockchain-schema.sql');
const SCHEMA = 'chainery_ontology';
const ORIGIN = 'skeleton-v0';
const KINDS = ['PRINCIPLE', 'MECHANISM', 'COMPONENT', 'STANDARD', 'RISK', 'PRACTICE'];
const RELATION_TYPES = ['SUBTOPIC', 'PREREQUISITE', 'EXTENDS', 'RELATED', 'CONTRADICTS'];
const KEY_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

const [command, ...flags] = process.argv.slice(2);
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

/* ---------- normalized data shape (shared by files and database) ---------- */

const cmp = (a, b) => (a === b ? 0 : a === null ? -1 : b === null ? 1 : a < b ? -1 : 1);
const by = (...keys) => (x, y) => { for (const k of keys) { const r = cmp(x[k], y[k]); if (r) return r; } return 0; };
// jsonb does not keep object key order, so embedded JSON is stored and exported with sorted keys.
const sortKeys = (v) => (Array.isArray(v) ? v.map(sortKeys)
  : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort(cmp).map((k) => [k, sortKeys(v[k])])) : v);

function normalize(d) {
  return {
    version: 2,
    domain: 'blockchain',
    networks: d.networks.map((n) => ({ ...n, families: [...n.families].sort(cmp) })).sort(by('key')),
    navigation: [...d.navigation].sort(by('sortOrder', 'id')),
    concepts: d.concepts.map((c) => ({ ...c, scope: [...c.scope].sort(cmp), learner: sortKeys(c.learner) })).sort(by('id')),
    relations: [...d.relations].sort(by('fromId', 'toId', 'type')),
    aliases: [...d.aliases].sort(by('conceptId', 'scope', 'text')),
    variants: [...d.variants].sort(by('id')),
    placements: [...d.placements].sort(by('navigationId', 'sortOrder', 'conceptId')),
    sources: [...d.sources].sort(by('id')),
    conceptSources: [...d.conceptSources].sort(by('conceptId', 'sourceId')),
    assets: d.assets.map((a) => ({ ...a, payload: sortKeys(a.payload) })).sort(by('id')),
    assetConcepts: [...d.assetConcepts].sort(by('assetId', 'conceptId')),
  };
}

const learnerOf = (hubConcept) => (hubConcept ? {
  lede: hubConcept.lede || null, body: hubConcept.body || null,
  points: hubConcept.points || [], audience: hubConcept.audience || [],
} : null);
const sourceOf = (s) => ({ id: s.id, name: s.name, url: s.url, origin: s.origin, reviewStatus: s.reviewStatus || null,
  checkedAt: s.checkedAt || null, materialType: s.materialType || null, reviewNote: s.reviewNote || null });

function hubAssets(hub) {
  return [
    ...hub.resources.map((item) => ({ kind: 'RESOURCE', item })),
    ...hub.cases.map((item) => ({ kind: 'CASE', item })),
    ...hub.skills.map((item) => ({ kind: 'SKILL', item })),
  ];
}

function assetConceptKeys(hub, kind, item) {
  const direct = item.conceptIds || [];
  const viaSteps = kind === 'CASE' ? item.steps.flatMap((step) => step.conceptIds) : [];
  const inverse = hub.concepts.filter((concept) =>
    (kind === 'RESOURCE' && concept.resourceIds.includes(item.id))
    || (kind === 'CASE' && concept.caseIds.includes(item.id))
    || (kind === 'SKILL' && concept.skillIds.includes(item.id))).map((concept) => concept.id);
  return [...new Set([...direct, ...viaSteps, ...inverse])];
}

const rootOf = (byKey, key) => { let c = byKey.get(key); while (c.parent) c = byKey.get(c.parent); return c.key; };
const scopeKeys = (scope) => (scope === 'ALL' ? [] : [scope.split(':')[1]]);

/* The data the database should contain, built straight from the files. */
function dataFromFiles(sk = readJson(skeletonPath), hub = readJson(hubPath)) {
  const byKey = new Map(sk.concepts.map((c) => [c.key, c]));
  const hubById = new Map(hub.concepts.map((c) => [c.id, c]));
  const order = new Map(sk.concepts.map((c, i) => [c.key, i]));
  const navOfRoot = new Map(sk.navigation.map((n) => [n.root, n.id]));
  const placements = [];
  for (const c of sk.concepts) {
    const navs = new Set([navOfRoot.get(rootOf(byKey, c.key)), ...(c.alsoIn || [])]);
    for (const navigationId of navs) placements.push({ navigationId, conceptId: c.key, sortOrder: order.get(c.key) });
  }
  const assetConcepts = [];
  for (const { kind, item } of hubAssets(hub))
    for (const conceptId of assetConceptKeys(hub, kind, item)) assetConcepts.push({ assetId: item.id, conceptId, role: 'COVERS' });
  return normalize({
    networks: sk.networks.map((n) => ({ key: n.key, type: n.type, name: n.name, families: n.families })),
    navigation: sk.navigation.map((n, i) => ({ id: n.id, parentId: null, title: n.title, sortOrder: i, isPublished: false })),
    concepts: sk.concepts.map((c) => ({ id: c.key, title: c.nameKo, nameEn: c.nameEn, kind: c.kind, summary: c.summary,
      description: c.description, contentStatus: 'DRAFT', scope: scopeKeys(c.scope), learner: learnerOf(hubById.get(c.key)) })),
    relations: [
      ...sk.concepts.filter((c) => c.parent).map((c) => ({ fromId: c.key, toId: c.parent, type: 'SUBTOPIC', origin: ORIGIN, note: null })),
      ...sk.relations.map((r) => ({ fromId: r.from, toId: r.to, type: r.type, origin: r.origin || ORIGIN, note: r.note || null })),
    ],
    aliases: sk.concepts.flatMap((c) => Object.entries(c.aliases).flatMap(([sc, list]) =>
      list.map((text) => ({ conceptId: c.key, text, scope: sc === 'all' ? null : sc })))),
    variants: (sk.variants || []).map((v) => ({ id: `${v.concept}@${v.network}`, conceptId: v.concept, network: v.network,
      hasEquivalent: v.hasEquivalent, localName: v.localName, summary: v.summary, description: v.description, contentStatus: 'DRAFT' })),
    placements,
    sources: hub.sources.map(sourceOf),
    conceptSources: hub.concepts.filter((c) => byKey.has(c.id)).flatMap((c) => c.sourceIds.map((sourceId) => ({ conceptId: c.id, sourceId }))),
    assets: hubAssets(hub).map(({ kind, item }) => ({ id: item.id, kind, title: item.title, payload: item })),
    assetConcepts,
  });
}

/* ---------- validation ---------- */

function verify(d) {
  const errors = [];
  const fail = (msg) => errors.push(msg);
  const uniq = (list, label) => { const s = new Set(list); if (s.size !== list.length) fail(`duplicate ${label}`); return s; };
  const concepts = new Map(d.concepts.map((c) => [c.id, c]));
  const networks = new Map(d.networks.map((n) => [n.key, n]));
  uniq(d.concepts.map((c) => c.id), 'concept id');
  uniq(d.networks.map((n) => n.key), 'network key');
  const navIds = uniq(d.navigation.map((n) => n.id), 'navigation id');
  const sourceIds = uniq(d.sources.map((s) => s.id), 'source id');
  const assetIds = uniq(d.assets.map((a) => a.id), 'asset id');
  if (!concepts.size || !navIds.size) fail('empty ontology');

  for (const n of d.networks) for (const f of n.families)
    if (networks.get(f)?.type !== 'FAMILY') fail(`network ${n.key}: family ${f} is not a FAMILY`);
  for (const c of d.concepts) {
    if (!KEY_RE.test(c.id)) fail(`bad concept key ${c.id}`);
    if (!KINDS.includes(c.kind)) fail(`bad kind ${c.id}`);
    if (!['DRAFT', 'REVIEWED'].includes(c.contentStatus)) fail(`bad status ${c.id}`);
    for (const k of c.scope) if (!networks.has(k)) fail(`unknown scope ${c.id}: ${k}`);
  }

  // Relations: valid endpoints, one relation per concept pair, RELATED stored once in key order.
  const parent = new Map();
  const pairs = new Map();
  for (const r of d.relations) {
    if (!concepts.has(r.fromId) || !concepts.has(r.toId)) { fail(`dangling relation ${r.fromId} -> ${r.toId}`); continue; }
    if (!RELATION_TYPES.includes(r.type)) fail(`bad relation type ${r.type}`);
    if (r.fromId === r.toId) fail(`self relation ${r.fromId}`);
    if (r.type === 'RELATED' && r.fromId > r.toId) fail(`RELATED not in key order ${r.fromId} -> ${r.toId}`);
    const pair = [r.fromId, r.toId].sort(cmp).join(' | ');
    if (pairs.has(pair)) fail(`two relations on one pair: ${pair} (${pairs.get(pair)}, ${r.type})`);
    pairs.set(pair, r.type);
    if (r.type === 'SUBTOPIC') {
      if (parent.has(r.fromId)) fail(`${r.fromId} has two parents`);
      parent.set(r.fromId, r.toId);
    }
  }
  // Learning order must be acyclic: parent -> child, prerequisite -> dependent, base -> extension.
  const next = new Map([...concepts.keys()].map((k) => [k, []]));
  for (const r of d.relations) {
    if (!concepts.has(r.fromId) || !concepts.has(r.toId)) continue;
    if (r.type === 'SUBTOPIC' || r.type === 'EXTENDS') next.get(r.toId).push(r.fromId);
    if (r.type === 'PREREQUISITE') next.get(r.fromId).push(r.toId);
  }
  const state = new Map();
  const visit = (k, trail) => {
    state.set(k, 1);
    for (const m of next.get(k)) {
      if (state.get(m) === 1) fail(`learning-order cycle: ${[...trail, k, m].join(' -> ')}`);
      else if (!state.get(m)) visit(m, [...trail, k]);
    }
    state.set(k, 2);
  };
  for (const k of concepts.keys()) if (!state.get(k)) visit(k, []);

  // Aliases: unique per scope, case-insensitive.
  const aliasSeen = new Map();
  for (const a of d.aliases) {
    if (!concepts.has(a.conceptId)) fail(`alias on unknown concept ${a.conceptId}`);
    if (a.scope !== null && !networks.has(a.scope)) fail(`alias scope unknown: ${a.scope}`);
    if (!a.text.trim()) fail(`empty alias on ${a.conceptId}`);
    const k = `${a.scope ?? ''}|${a.text.toLowerCase()}`;
    if (aliasSeen.has(k) && aliasSeen.get(k) !== a.conceptId) fail(`alias "${a.text}" [${a.scope ?? 'all'}] on ${aliasSeen.get(k)} and ${a.conceptId}`);
    aliasSeen.set(k, a.conceptId);
  }

  // Variants: only on concepts that the chain can see.
  for (const v of d.variants) {
    const c = concepts.get(v.conceptId);
    const n = networks.get(v.network);
    if (v.id !== `${v.conceptId}@${v.network}`) fail(`variant id ${v.id}`);
    if (!c || !n) { fail(`variant ${v.id} has unknown concept or network`); continue; }
    const reach = new Set([n.key, ...n.families]);
    if (c.scope.length && !c.scope.some((k) => reach.has(k))) fail(`variant ${v.id}: concept is not in scope for ${n.key}`);
  }

  // Navigation and placements.
  for (const n of d.navigation) if (n.parentId && !navIds.has(n.parentId)) fail(`missing navigation parent ${n.parentId}`);
  const placed = new Set();
  for (const p of d.placements) {
    if (!navIds.has(p.navigationId) || !concepts.has(p.conceptId)) fail(`invalid placement ${p.navigationId}/${p.conceptId}`);
    placed.add(p.conceptId);
  }
  for (const k of concepts.keys()) if (!placed.has(k)) fail(`concept not placed in navigation: ${k}`);

  for (const s of d.conceptSources) if (!concepts.has(s.conceptId) || !sourceIds.has(s.sourceId)) fail(`invalid source link ${s.conceptId}/${s.sourceId}`);
  for (const a of d.assetConcepts) {
    if (!concepts.has(a.conceptId) || !assetIds.has(a.assetId)) fail(`invalid asset link ${a.assetId}/${a.conceptId}`);
    if (!['REQUIRES', 'TEACHES', 'COVERS'].includes(a.role)) fail(`bad asset role ${a.role}`);
  }
  if (errors.length) throw new Error(`${errors.length} problem(s):\n  - ${errors.join('\n  - ')}`);
}

const summary = (d) => `${d.concepts.length} concepts, ${d.relations.length} relations, ${d.aliases.length} aliases, `
  + `${d.variants.length} chain variants, ${d.placements.length} placements, ${d.assets.length} assets, ${d.assetConcepts.length} asset links`;

/* ---------- database ---------- */

function localConfig() {
  const dotenv = require('../../apps/api/node_modules/dotenv');
  const env = dotenv.parse(fs.readFileSync(path.join(root, 'apps/api/.env')));
  if ((env.ENVIRONMENT || 'local') !== 'local' || !['127.0.0.1', 'localhost', '::1'].includes(env.LOCAL_DB_HOST)
      || Number(env.LOCAL_DB_PORT) !== 15432 || env.LOCAL_DB_NAME !== 'cherry_db'
      || !env.LOCAL_DB_USER || !env.LOCAL_DB_PASSWORD) {
    throw new Error('Refused: verified local cherry_db settings are required');
  }
  const inspected = spawnSync('docker', ['inspect', 'cherry-postgres', '--format', '{{json .HostConfig.PortBindings}}'], { encoding: 'utf8' });
  if (inspected.status !== 0) throw new Error('Refused: cannot verify cherry-postgres container');
  const binding = JSON.parse(inspected.stdout)['5432/tcp'] || [];
  if (!binding.some((entry) => entry.HostPort === '15432')) throw new Error('Refused: container port does not match 15432');
  return { host: env.LOCAL_DB_HOST, port: 15432, user: env.LOCAL_DB_USER,
    password: env.LOCAL_DB_PASSWORD, database: 'cherry_db', ssl: false, connectionTimeoutMillis: 5000 };
}

const schemaExists = async (client, schema) =>
  (await client.query('SELECT 1 FROM pg_namespace WHERE nspname = $1', [schema])).rowCount > 0;

async function seedInto(client, schema) {
  if (!/^[a-z_][a-z0-9_]*$/.test(schema)) throw new Error('bad schema name');
  const S = schema;
  const d = dataFromFiles();
  verify(d);
  await client.query(fs.readFileSync(schemaPath, 'utf8').replaceAll(SCHEMA, S));
  const q = (sql, params) => client.query(sql, params);
  for (const n of d.networks)
    await q(`INSERT INTO ${S}.network(key,network_type,name,families) VALUES ($1,$2,$3,$4)`, [n.key, n.type, n.name, n.families]);
  for (const n of d.navigation)
    await q(`INSERT INTO ${S}.navigation(id,parent_id,title,sort_order,is_published) VALUES ($1,$2,$3,$4,$5)`,
      [n.id, n.parentId, n.title, n.sortOrder, n.isPublished]);
  const hubById = new Map(readJson(hubPath).concepts.map((c) => [c.id, c]));
  const ids = new Map();
  for (const c of d.concepts) {
    const { rows } = await q(`INSERT INTO ${S}.concept(concept_key,canonical_name,name_en,kind,summary,description,content_status,source_payload)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
      [c.id, c.title, c.nameEn, c.kind, c.summary, c.description, c.contentStatus, JSON.stringify(hubById.get(c.id) || {})]);
    ids.set(c.id, rows[0].id);
    for (const k of c.scope) await q(`INSERT INTO ${S}.concept_scope(concept_id,network_key) VALUES ($1,$2)`, [rows[0].id, k]);
  }
  for (const a of d.aliases)
    await q(`INSERT INTO ${S}.concept_alias(concept_id,alias_text,scope_key,origin) VALUES ($1,$2,$3,$4)`, [ids.get(a.conceptId), a.text, a.scope, ORIGIN]);
  for (const r of d.relations)
    await q(`INSERT INTO ${S}.concept_relation(from_concept_id,to_concept_id,relation_type,origin,note) VALUES ($1,$2,$3,$4,$5)`,
      [ids.get(r.fromId), ids.get(r.toId), r.type, r.origin, r.note]);
  for (const v of d.variants)
    await q(`INSERT INTO ${S}.concept_variant(variant_key,concept_id,network_key,has_equivalent,local_name,summary,description,content_status)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`, [v.id, ids.get(v.conceptId), v.network, v.hasEquivalent, v.localName, v.summary, v.description, v.contentStatus]);
  for (const p of d.placements)
    await q(`INSERT INTO ${S}.navigation_concept(navigation_id,concept_id,sort_order) VALUES ($1,$2,$3)`, [p.navigationId, ids.get(p.conceptId), p.sortOrder]);
  const hubSources = new Map(readJson(hubPath).sources.map((s) => [s.id, s]));
  for (const s of d.sources)
    await q(`INSERT INTO ${S}.source(source_key,name,url,origin,review_status,checked_at,source_payload) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [s.id, s.name, s.url, s.origin, s.reviewStatus, s.checkedAt, JSON.stringify(hubSources.get(s.id))]);
  for (const s of d.conceptSources)
    await q(`INSERT INTO ${S}.concept_source(concept_id,source_key) VALUES ($1,$2)`, [ids.get(s.conceptId), s.sourceId]);
  for (const a of d.assets)
    await q(`INSERT INTO ${S}.asset(asset_key,asset_kind,title,source_payload) VALUES ($1,$2,$3,$4)`, [a.id, a.kind, a.title, JSON.stringify(a.payload)]);
  for (const a of d.assetConcepts)
    await q(`INSERT INTO ${S}.asset_concept(asset_key,concept_id,role) VALUES ($1,$2,$3)`, [a.assetId, ids.get(a.conceptId), a.role]);
  return d;
}

async function snapshot(client, S = SCHEMA) {
  const q = async (sql) => (await client.query(sql)).rows;
  const live = (alias) => `${alias}.revoked_at IS NULL`;
  const networks = await q(`SELECT key, network_type AS type, name, families FROM ${S}.network`);
  const navigation = await q(`SELECT id, parent_id AS "parentId", title, sort_order AS "sortOrder", is_published AS "isPublished" FROM ${S}.navigation`);
  const conceptRows = await q(`SELECT c.concept_key AS id, c.canonical_name AS title, c.name_en AS "nameEn", c.kind, c.summary, c.description,
      c.content_status AS "contentStatus", c.source_payload AS payload,
      COALESCE(array_agg(s.network_key) FILTER (WHERE s.network_key IS NOT NULL), '{}') AS scope
    FROM ${S}.concept c LEFT JOIN ${S}.concept_scope s ON s.concept_id = c.id
    WHERE ${live('c')} GROUP BY c.id`);
  const relations = await q(`SELECT a.concept_key AS "fromId", b.concept_key AS "toId", r.relation_type AS type, r.origin, r.note
    FROM ${S}.concept_relation r JOIN ${S}.concept a ON a.id = r.from_concept_id JOIN ${S}.concept b ON b.id = r.to_concept_id
    WHERE ${live('r')} AND ${live('a')} AND ${live('b')}`);
  const aliases = await q(`SELECT c.concept_key AS "conceptId", a.alias_text AS text, a.scope_key AS scope
    FROM ${S}.concept_alias a JOIN ${S}.concept c ON c.id = a.concept_id WHERE ${live('a')} AND ${live('c')}`);
  const variants = await q(`SELECT v.variant_key AS id, c.concept_key AS "conceptId", v.network_key AS network, v.has_equivalent AS "hasEquivalent",
      v.local_name AS "localName", v.summary, v.description, v.content_status AS "contentStatus"
    FROM ${S}.concept_variant v JOIN ${S}.concept c ON c.id = v.concept_id WHERE ${live('c')}`);
  const placements = await q(`SELECT n.navigation_id AS "navigationId", c.concept_key AS "conceptId", n.sort_order AS "sortOrder"
    FROM ${S}.navigation_concept n JOIN ${S}.concept c ON c.id = n.concept_id WHERE ${live('c')}`);
  const sources = await q(`SELECT source_key AS id, name, url, origin, review_status AS "reviewStatus",
    to_char(checked_at, 'YYYY-MM-DD') AS "checkedAt", source_payload AS payload FROM ${S}.source`);
  const conceptSources = await q(`SELECT c.concept_key AS "conceptId", s.source_key AS "sourceId"
    FROM ${S}.concept_source s JOIN ${S}.concept c ON c.id = s.concept_id WHERE ${live('c')}`);
  const assets = await q(`SELECT asset_key AS id, asset_kind AS kind, title, source_payload AS payload FROM ${S}.asset`);
  const assetConcepts = await q(`SELECT a.asset_key AS "assetId", c.concept_key AS "conceptId", a.role
    FROM ${S}.asset_concept a JOIN ${S}.concept c ON c.id = a.concept_id WHERE ${live('c')}`);
  return normalize({
    networks, navigation, relations, aliases, variants, placements, conceptSources, assets, assetConcepts,
    concepts: conceptRows.map(({ payload, ...c }) => ({ ...c, learner: learnerOf(payload && payload.id ? payload : null) })),
    sources: sources.map(({ payload, ...s }) => ({ ...s, materialType: payload.materialType || null, reviewNote: payload.reviewNote || null })),
  });
}

function assertSame(expected, actual) {
  for (const key of Object.keys(expected)) {
    const a = JSON.stringify(expected[key]), b = JSON.stringify(actual[key]);
    if (a === b) continue;
    const ea = Array.isArray(expected[key]) ? expected[key] : [expected[key]];
    const aa = Array.isArray(actual[key]) ? actual[key] : [actual[key]];
    const i = ea.findIndex((x, n) => JSON.stringify(x) !== JSON.stringify(aa[n]));
    throw new Error(`Round trip differs in "${key}" at #${i}:\n  files:    ${JSON.stringify(ea[i])}\n  database: ${JSON.stringify(aa[i])}`);
  }
}

async function main() {
  const commands = ['check', 'seed', 'reset', 'export', 'verify'];
  if (!commands.includes(command)) throw new Error(`Usage: node scripts/ontology/blockchain-local.cjs ${commands.join('|')} [--dry-run|--confirm]`);
  if (command === 'check') {
    const d = dataFromFiles();
    verify(d);
    process.stdout.write(`OK (files): ${summary(d)}\n`);
    return;
  }
  const { Client } = require('../../apps/api/node_modules/pg');
  const client = new Client(localConfig());
  await client.connect();
  try {
    const db = await client.query('SELECT current_database() AS name');
    if (db.rows[0].name !== 'cherry_db') throw new Error('Refused: unexpected database');

    if (command === 'seed' && flags.includes('--dry-run')) {
      const temp = `${SCHEMA}_dryrun_${process.pid}`;
      await client.query('BEGIN');
      try {
        const expected = await seedInto(client, temp);
        const actual = await snapshot(client, temp);
        verify(actual);
        assertSame(expected, actual);
        process.stdout.write(`Dry run OK, rolled back: ${summary(actual)}\n`);
      } finally { await client.query('ROLLBACK'); }
      return;
    }
    if (command === 'reset') {
      if (!flags.includes('--confirm')) throw new Error('Refused: reset drops the local chainery_ontology schema; pass --confirm');
      await client.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);
      process.stdout.write(`Dropped local schema ${SCHEMA}\n`);
      return;
    }
    if (command === 'seed') {
      if (await schemaExists(client, SCHEMA)) throw new Error(`Refused: ${SCHEMA} already exists; run reset --confirm first`);
      await client.query('BEGIN');
      try {
        const expected = await seedInto(client, SCHEMA);
        assertSame(expected, await snapshot(client));
        await client.query('COMMIT');
        process.stdout.write(`Seeded ${summary(expected)}\n`);
      } catch (error) { await client.query('ROLLBACK'); throw error; }
      return;
    }
    const data = await snapshot(client);
    verify(data);
    const serialized = JSON.stringify(data, null, 2) + '\n';
    if (command === 'export') {
      fs.writeFileSync(outputPath, serialized);
      process.stdout.write(`Exported ${summary(data)} to ${path.relative(root, outputPath)}\n`);
    } else {
      if (!fs.existsSync(outputPath) || fs.readFileSync(outputPath, 'utf8') !== serialized)
        throw new Error('Export differs from database; run export');
      process.stdout.write(`Verified ${summary(data)}\n`);
    }
  } finally { await client.end(); }
}

main().catch((error) => { console.error('Blockchain ontology:', error.message); process.exitCode = 1; });

-- Local authoring schema. The application consumes the exported JSON, never this database.
-- Source of truth for the content: scripts/ontology/blockchain-skeleton.json (+ hub.json for sources and assets).
-- Relation semantics follow Cherry handbook.concept_relation: "from IS a <type> OF to".
CREATE SCHEMA IF NOT EXISTS chainery_ontology;

-- Chains and chain families. A network belongs to zero or more families (Avalanche -> evm).
CREATE TABLE IF NOT EXISTS chainery_ontology.network (
  key text PRIMARY KEY CHECK (key ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  network_type text NOT NULL CHECK (network_type IN ('FAMILY', 'NETWORK')),
  name text NOT NULL,
  families text[] NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS chainery_ontology.navigation (
  id text PRIMARY KEY,
  parent_id text REFERENCES chainery_ontology.navigation(id),
  title text NOT NULL,
  sort_order integer NOT NULL,
  is_published boolean NOT NULL DEFAULT false,
  CONSTRAINT uq_navigation_order UNIQUE NULLS NOT DISTINCT (parent_id, sort_order) DEFERRABLE INITIALLY IMMEDIATE,
  CHECK (parent_id IS DISTINCT FROM id)
);

CREATE TABLE IF NOT EXISTS chainery_ontology.concept (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  concept_key text NOT NULL,
  canonical_name text NOT NULL,
  name_en text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('PRINCIPLE', 'MECHANISM', 'COMPONENT', 'STANDARD', 'RISK', 'PRACTICE')),
  summary text NOT NULL,
  description text NOT NULL,
  content_status text NOT NULL DEFAULT 'DRAFT' CHECK (content_status IN ('DRAFT', 'REVIEWED')),
  -- Learner-facing hub.json content (lede, points, audience, body) for concepts that came from the hub.
  source_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  CHECK (concept_key ~ '^[a-z0-9]+(-[a-z0-9]+)*$')
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_chainery_concept_key_active
  ON chainery_ontology.concept (concept_key) WHERE revoked_at IS NULL;

-- No rows = the concept applies to every chain. Rows restrict it to those families/networks.
CREATE TABLE IF NOT EXISTS chainery_ontology.concept_scope (
  concept_id uuid NOT NULL REFERENCES chainery_ontology.concept(id),
  network_key text NOT NULL REFERENCES chainery_ontology.network(key),
  PRIMARY KEY (concept_id, network_key)
);

-- Matching keys. NULL scope = every chain. Unique per scope, case-insensitive.
CREATE TABLE IF NOT EXISTS chainery_ontology.concept_alias (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  concept_id uuid NOT NULL REFERENCES chainery_ontology.concept(id),
  alias_text text NOT NULL CHECK (length(btrim(alias_text)) > 0),
  scope_key text REFERENCES chainery_ontology.network(key),
  origin text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_chainery_alias_scope_active
  ON chainery_ontology.concept_alias (lower(alias_text), COALESCE(scope_key, '')) WHERE revoked_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_chainery_alias_concept ON chainery_ontology.concept_alias (concept_id);

-- Cherry direction: from IS a relation_type OF to. SUBTOPIC rows carry the concept tree.
CREATE TABLE IF NOT EXISTS chainery_ontology.concept_relation (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  from_concept_id uuid NOT NULL REFERENCES chainery_ontology.concept(id),
  to_concept_id uuid NOT NULL REFERENCES chainery_ontology.concept(id),
  relation_type text NOT NULL CHECK (relation_type IN ('SUBTOPIC', 'PREREQUISITE', 'EXTENDS', 'RELATED', 'CONTRADICTS')),
  origin text NOT NULL,
  note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  CHECK (from_concept_id <> to_concept_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_chainery_relation_active
  ON chainery_ontology.concept_relation (from_concept_id, to_concept_id, relation_type) WHERE revoked_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_chainery_relation_to
  ON chainery_ontology.concept_relation (to_concept_id) WHERE revoked_at IS NULL;

-- Chain-specific step that follows a shared concept in a learning path.
-- Progress is recorded under variant_key ('<concept_key>@<network_key>'), only for paths on that chain.
CREATE TABLE IF NOT EXISTS chainery_ontology.concept_variant (
  variant_key text PRIMARY KEY,
  concept_id uuid NOT NULL REFERENCES chainery_ontology.concept(id),
  network_key text NOT NULL REFERENCES chainery_ontology.network(key),
  has_equivalent boolean NOT NULL DEFAULT true,
  local_name text NOT NULL,
  summary text NOT NULL,
  description text NOT NULL,
  content_status text NOT NULL DEFAULT 'DRAFT' CHECK (content_status IN ('DRAFT', 'REVIEWED')),
  UNIQUE (concept_id, network_key),
  CHECK (variant_key ~ '^[a-z0-9]+(-[a-z0-9]+)*@[a-z0-9]+(-[a-z0-9]+)*$')
);

CREATE TABLE IF NOT EXISTS chainery_ontology.navigation_concept (
  navigation_id text NOT NULL REFERENCES chainery_ontology.navigation(id),
  concept_id uuid NOT NULL REFERENCES chainery_ontology.concept(id),
  sort_order integer NOT NULL DEFAULT 0,
  PRIMARY KEY (navigation_id, concept_id)
);

CREATE TABLE IF NOT EXISTS chainery_ontology.source (
  source_key text PRIMARY KEY,
  name text NOT NULL,
  url text NOT NULL,
  origin text NOT NULL,
  review_status text,
  checked_at date,
  source_payload jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE TABLE IF NOT EXISTS chainery_ontology.concept_source (
  concept_id uuid NOT NULL REFERENCES chainery_ontology.concept(id),
  source_key text NOT NULL REFERENCES chainery_ontology.source(source_key),
  PRIMARY KEY (concept_id, source_key)
);

CREATE TABLE IF NOT EXISTS chainery_ontology.asset (
  asset_key text PRIMARY KEY,
  asset_kind text NOT NULL CHECK (asset_kind IN ('RESOURCE', 'CASE', 'SKILL')),
  title text NOT NULL,
  source_payload jsonb NOT NULL
);

-- role feeds the skill graph: an asset that TEACHES X comes before one that REQUIRES X.
-- COVERS = linked but not yet classified (editorial follow-up).
CREATE TABLE IF NOT EXISTS chainery_ontology.asset_concept (
  asset_key text NOT NULL REFERENCES chainery_ontology.asset(asset_key),
  concept_id uuid NOT NULL REFERENCES chainery_ontology.concept(id),
  role text NOT NULL DEFAULT 'COVERS' CHECK (role IN ('REQUIRES', 'TEACHES', 'COVERS')),
  PRIMARY KEY (asset_key, concept_id)
);

CREATE INDEX IF NOT EXISTS idx_chainery_asset_concept ON chainery_ontology.asset_concept(concept_id);

// The concepts a collected post can be linked to, copied from the web app's ontology
// (apps/web/public/cryptopedia/ontology.json, minus the navigation group nodes). The classifier
// picks from this list only, so a link always points at a concept page that exists.
// tests/concept-catalog.test.ts fails when this list and the ontology drift apart.
//
// scope: [] = every chain; a chain key ('avalanche') or family key ('evm') = only those chains.

export interface CatalogConcept {
  id: string
  name: string
  scope: string[]
}

export const CONCEPT_CATALOG: CatalogConcept[] = [
  { id: 'concept-access-control', name: 'Access Control', scope: [] },
  { id: 'concept-account-abstraction', name: 'Account Abstraction', scope: [] },
  { id: 'concept-account-model', name: 'Account Model', scope: [] },
  { id: 'concept-address', name: 'Address', scope: [] },
  { id: 'concept-agent-integration', name: 'Agent Integration', scope: [] },
  { id: 'concept-appchain', name: 'Appchain', scope: [] },
  { id: 'concept-audit', name: 'Security Audit', scope: [] },
  { id: 'concept-avalanche-l1', name: 'Avalanche L1', scope: ['avalanche'] },
  { id: 'concept-blob', name: 'Blob (EIP-4844)', scope: ['ethereum'] },
  { id: 'concept-block', name: 'Block', scope: [] },
  { id: 'concept-block-explorer', name: 'Block Explorer', scope: [] },
  { id: 'concept-bridge', name: 'Bridge', scope: [] },
  { id: 'concept-c-chain', name: 'C-Chain', scope: ['avalanche'] },
  { id: 'concept-compute-unit', name: 'Compute Unit', scope: ['solana'] },
  { id: 'concept-consensus', name: 'Consensus', scope: [] },
  { id: 'concept-contract', name: 'Smart Contract', scope: [] },
  { id: 'concept-contract-deployment', name: 'Deployment', scope: [] },
  { id: 'concept-contract-interface', name: 'Contract Interface (ABI)', scope: [] },
  { id: 'concept-contract-vulnerability', name: 'Contract Vulnerability', scope: [] },
  { id: 'concept-cross-chain-messaging', name: 'Cross-chain Messaging', scope: [] },
  { id: 'concept-data-availability', name: 'Data Availability', scope: [] },
  { id: 'concept-dev-framework', name: 'Dev Framework', scope: [] },
  { id: 'concept-dex-amm', name: 'DEX & AMM', scope: [] },
  { id: 'concept-event-log', name: 'Events & Logs', scope: [] },
  { id: 'concept-evm', name: 'EVM', scope: ['evm'] },
  { id: 'concept-execution-environment', name: 'Virtual Machine', scope: [] },
  { id: 'concept-fee-market', name: 'Fee Market', scope: [] },
  { id: 'concept-finality', name: 'Finality', scope: [] },
  { id: 'concept-fungible-token', name: 'Fungible Token', scope: [] },
  { id: 'concept-gas', name: 'Gas & Fees', scope: [] },
  { id: 'concept-indexing', name: 'Indexing', scope: [] },
  { id: 'concept-key-management', name: 'Key Management', scope: [] },
  { id: 'concept-key-pair', name: 'Keys & Signatures', scope: [] },
  { id: 'concept-l1-validator', name: 'L1 Validator', scope: ['avalanche'] },
  { id: 'concept-mempool', name: 'Mempool', scope: [] },
  { id: 'concept-mev', name: 'MEV', scope: [] },
  { id: 'concept-native-token', name: 'Native Token', scope: [] },
  { id: 'concept-network', name: 'Network', scope: [] },
  { id: 'concept-network-upgrade', name: 'Network Upgrade', scope: [] },
  { id: 'concept-nft', name: 'Non-Fungible Token', scope: [] },
  { id: 'concept-node', name: 'Node', scope: [] },
  { id: 'concept-onchain-programs', name: 'Onchain Programs', scope: [] },
  { id: 'concept-oracle', name: 'Oracle', scope: [] },
  { id: 'concept-p-chain', name: 'P-Chain', scope: ['avalanche'] },
  { id: 'concept-pda', name: 'Program Derived Address', scope: ['solana'] },
  { id: 'concept-primary-network', name: 'Primary Network', scope: ['avalanche'] },
  { id: 'concept-proof-of-stake', name: 'Proof of Stake', scope: [] },
  { id: 'concept-rollup', name: 'Rollup (L2)', scope: [] },
  { id: 'concept-rpc', name: 'RPC', scope: [] },
  { id: 'concept-security-governance', name: 'Security & Governance', scope: [] },
  { id: 'concept-stablecoin', name: 'Stablecoin', scope: [] },
  { id: 'concept-state', name: 'State', scope: [] },
  { id: 'concept-testing', name: 'Testing', scope: [] },
  { id: 'concept-token-standard', name: 'Token Standard', scope: [] },
  { id: 'concept-transaction', name: 'Transaction', scope: [] },
  { id: 'concept-upgradeable-contract', name: 'Upgradeable Contract', scope: [] },
  { id: 'concept-validator', name: 'Validator', scope: [] },
  { id: 'concept-validator-manager', name: 'Validator Manager', scope: ['avalanche'] },
  { id: 'concept-wallet', name: 'Wallet', scope: [] },
  { id: 'concept-x-chain', name: 'X-Chain', scope: ['avalanche'] },
]

// Chain → the families it belongs to (ontology.json networks[].families).
const CHAIN_FAMILIES: Record<string, string[]> = {
  avalanche: ['evm'],
  ethereum: ['evm'],
  solana: ['svm'],
  sui: ['move'],
  cosmos: [],
}

export function conceptsForChain(chain: string | undefined): CatalogConcept[] {
  const key = (chain ?? '').toLowerCase()
  const keys = new Set([key, ...(CHAIN_FAMILIES[key] ?? [])])
  return CONCEPT_CATALOG.filter(
    (concept) => concept.scope.length === 0 || concept.scope.some((s) => keys.has(s))
  )
}

// What the model returned, kept only when it names a concept of this chain; at most three.
export function keepChainConcepts(ids: unknown, chain: string | undefined): string[] {
  if (!Array.isArray(ids)) return []
  const allowed = new Set(conceptsForChain(chain).map((concept) => concept.id))
  const kept = ids.filter((id): id is string => typeof id === 'string' && allowed.has(id))
  return [...new Set(kept)].slice(0, 3)
}

// The candidate list shown to the model in the user message.
export function conceptPromptLines(chain: string | undefined): string {
  return conceptsForChain(chain)
    .map((concept) => `${concept.id} (${concept.name})`)
    .join('\n')
}

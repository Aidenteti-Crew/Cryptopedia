import type { EventStatus } from './event-query';
import type { RegistrationStatus } from './registration-status';
import type { UpdateEvidence } from './update-evidence';
import type { ProtocolStageView } from './protocol-stage';
import type { ChangeLine } from './update-explanation';

// Response shapes. EventEntry/EventFeedResponse mirror apps/web/lib/cryptopedia-types.ts;
// the ecosystem items extend the frontend ContentEntry with the extra fields the crawler knows.
export interface EventEntry {
  id: string;
  title: string;
  summary: string;
  startsAt: string;
  endsAt: string | null;
  timezone: string;
  allDay: boolean;
  status: EventStatus;
  organizer: string | null;
  venueName: string | null;
  venueAddress: string | null;
  city: string | null;
  country: string | null;
  isOnline: boolean;
  sourceUrl: string | null;
  registrationUrl: string | null;
  imageUrl: string | null;
  category: string | null;
  tags: string[];
  chain: string | null;
  project: string | null;
  publishedAt: string | null;
  fetchedAt: string;
  confidence: number | null;
  registrationDeadline: string | null;
  registrationStatus: RegistrationStatus;
  daysUntilDeadline: number | null;
  // Values below are set only when the source text says so (see *_evidence in the table).
  audience: string[];
  level: string | null;
  fee: string | null;
  relatedChains: string[];
  // The feed the event belongs to (avalanche, web3-kr); `chain` above is its display name.
  scope: string;
  // Extras beyond the frontend contract (its schema ignores unknown keys).
  importance: number | null;
  importanceReason: string | null;
}

export interface EventFeedResponse {
  items: EventEntry[];
  nextCursor: string | null;
  generatedAt: string;
}

export interface ContentFeedItem {
  id: string;
  title: string;
  summary: string;
  // MACRO, UPDATE and ARTICLE are values of the frontend ContentEntry kind enum.
  kind: 'MACRO' | 'UPDATE' | 'ARTICLE';
  subKind: string;
  sourceName: string;
  sourceUrl: string;
  publishedAt: string;
  collectedAt: string;
  importance: number | null;
  importanceReason: string | null;
  relatedProject?: string | null;
  network?: string;
  upgradeName?: string | null;
  version?: string | null;
  activatedAt?: string | null;
  prerelease?: boolean | null;
  compareUrl?: string | null;
  changeFlags?: UpdateEvidence['changeFlags'];
  activations?: UpdateEvidence['activations'];
  // Proposals (ACP) only: where the proposal stands, decided from its document, not by the LLM.
  protocolStage?: ProtocolStageView | null;
  // Updates only: what changed, each line with the source it rests on.
  whatChanged?: ChangeLine[];
  // Learning concepts (ontology ids) the classifier linked this item to; [] when none.
  conceptIds?: string[];
}

export interface ContentFeedResponse {
  items: ContentFeedItem[];
  generatedAt: string;
  nextCursor?: string | null;
}

export interface ProjectItem {
  id: string;
  key: string;
  name: string;
  category: string | null;
  developer: string | null;
  websiteUrl: string | null;
  documentationUrl: string | null;
  description: string | null;
  chains: string[];
  sourceUrl: string | null;
  importance: number | null;
  importanceReason: string | null;
}

export interface ProjectCategoryCount {
  name: string;
  count: number;
}

export interface ProjectsResponse {
  items: ProjectItem[];
  categories: ProjectCategoryCount[];
  total: number;
  generatedAt: string;
  nextCursor?: string | null;
}

export interface EcosystemHubResponse {
  projects: { total: number; categories: ProjectCategoryCount[] };
  macro: ContentFeedItem[];
  events: EventEntry[];
  updates: ContentFeedItem[];
  general: ContentFeedItem[];
  generatedAt: string;
}

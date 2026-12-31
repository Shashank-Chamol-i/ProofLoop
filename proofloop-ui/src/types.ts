export type RunStatus = 'QUEUED' | 'RUNNING' | 'COMPLETED' | 'PARTIAL_FAIL' | 'FAILED';
export type Verdict = 'VERIFIED' | 'PARTIAL' | 'REFUTED' | 'UNVERIFIED';
export type SubClaimStatus = 'PENDING' | 'SEARCHING' | 'EXECUTING' | 'JUDGING' | 'DONE';
export type RunEventType =
  | 'RUN_STARTED'
  | 'CLAIMS_SPLIT'
  | 'ROUTE_FOUND'
  | 'EXEC_OK'
  | 'RETRY_DIFF'
  | 'AUTH_SKIPPED'
  | 'FALLBACK_SWITCH'
  | 'SUBCLAIM_VERDICT'
  | 'RUN_COMPLETE'
  | 'ERROR';

export interface RunSummary {
  id: string;
  originalClaim: string;
  runStatus: RunStatus;
  overallVerdict: Verdict | null;
  summaryText: string | null;
  subClaimCount: number;
  apisCalledCount: number;
  retriesHealedCount: number;
  errorMessage: string | null;
  createdAt: string;
  completedAt: string | null;
}

export interface SourceView {
  url: string;
  providerId: string;
  cited: boolean;
}

export interface SubClaimView {
  id: string;
  claimOrder: number;
  claimText: string;
  searchHint: string;
  status: SubClaimStatus;
  verdict: Verdict | null;
  reason: string | null;
  connectProvider: string | null;
  connectUrl: string | null;
  sources: SourceView[];
  providers?: string[];
  droppedUrls?: number;
  healedCount?: number;
}

export interface AttemptView {
  id: string;
  subClaimId: string;
  stepType: 'DISCOVER' | 'EXECUTE' | 'RETRY_FIX' | 'FALLBACK';
  attemptNo: number;
  providerId: string | null;
  routeId: string | null;
  authStatus: string | null;
  learnedQuirks: string | null;
  sanitizedParams: string | null;
  httpStatus: number | null;
  outcome: string;
  fixDiff: string | null;
  latencyMs: number | null;
  createdAt: string;
}

export interface EventView {
  seqNo: number;
  eventType: RunEventType;
  subClaimId: string | null;
  payloadJson: string;
  createdAt: string;
}

export interface RunDetail {
  run: RunSummary;
  subClaims: SubClaimView[];
  attempts: AttemptView[];
  events: EventView[];
}

export interface LiveEventEnvelope {
  seqNo: number;
  eventType: RunEventType;
  subClaimId: string | null;
  createdAt: string;
  data: Record<string, unknown>;
}

export interface HealthResponse {
  ok: boolean;
  httpStatus: number;
  latencyMs: number;
  error?: string;
}

export interface ParsedQuirk {
  rule: string;
  source?: string;
  confidence?: number;
}
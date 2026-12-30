/**
 * @file DTOs for Work Memory search, original context, index coverage and Work Overview.
 * @author Son Nguyen <hoangson091104@gmail.com>
 */

type Span = [number, number];

export interface WorkMemoryAuthorization {
  groups: { source: string; provider: string; sessions: number }[];
  sessions: number;
  receipt: string;
}

export interface IndexCoverage {
  groups: {
    source: string;
    provider: string;
    paused: 0 | 1 | null;
    known: number;
    indexed: number;
    partial: number;
    gaps: number;
    checking: number;
    blocked: number;
    excluded: number;
    indexed_at: string | null;
  }[];
  extra_gaps: number;
  unknown_dates: number;
}

export interface PromptHits {
  hits: {
    message_id: string;
    revision: string;
    source_identity: string;
    session_id: string;
    session_name: string | null;
    provider: string;
    source: string;
    agent_id: string;
    run_id: string | null;
    timestamp: string | null;
    excerpt: string;
    range: Span | null;
    excerpt_range: Span | null;
  }[];
  cursor: string | null;
}

export type OriginalContext =
  | { status: "unavailable" | "ambiguous" | "changed" | "stale" | "verifying" }
  | {
      status: "ok";
      message_id: string;
      revision: string;
      source_identity: string;
      range: Span | null;
      before: string | null;
      after: string | null;
      messages: {
        message_id: string;
        revision: string;
        role: string;
        origin: "unknown" | "human" | "delegated" | "bot" | "agent" | "system";
        timestamp: string | null;
        text: string;
      }[];
    };

export interface WorkTrend {
  series: { date: string; human_inputs: number | null; recorded_runs: number }[];
  coverage: IndexCoverage;
  complete: boolean;
}

export type WorkItemStatus = "open" | "active" | "waiting" | "review" | "closed" | "archived";

export interface WorkItemFields {
  title: string;
  objective: string;
  status: WorkItemStatus;
  tags: string[];
  projects: string[];
}

export interface WorkItem extends WorkItemFields {
  id: string;
  version: number;
  updated_at: string;
  merged_into: string | null;
}

export interface WorkAnchor {
  session_id: string;
  message_id: string;
  revision: string;
  source_identity: string;
  agent_id: string;
  run_id: string | null;
  span?: [number, number] | null;
}

export interface WorkEvidenceCandidate extends WorkAnchor {
  timestamp: string | null;
  position: number;
  role: string;
  origin: string;
}

export interface WorkExportSummary {
  mode: string;
  sources: string[] | null;
  providers: string[] | null;
  included: number;
  missing: number;
  incomplete: number;
  redactions: number;
}

export interface WorkLocation extends WorkAnchor {
  start: number | null;
  end: number | null;
}

export interface WorkTimelineEntry {
  id: string;
  decision: "linked" | "unlinked" | "rejected";
  status:
    | "ok"
    | "verifying"
    | "unavailable"
    | "ambiguous"
    | "stale"
    | "changed"
    | "rejected"
    | "incomplete";
  incomplete?: boolean;
  next_ref?: number | null;
  provider?: string;
  source?: string;
  occurred_at?: string | null;
  messages?: (WorkLocation & { text: string; role: string; origin: string })[];
  location?: WorkLocation;
  provenance?: {
    origin: string;
    agent_id: string;
    parent_agent_id: string | null;
    run_id: string | null;
    orca_task_id: string | null;
    orca_dispatch_id: string | null;
    orca_attempts?: { task_id: string; dispatch_id: string; run_id: string }[];
    bot_template_id: string | null;
    bot_run_id: string | null;
  };
}

export interface WorkItemDetail {
  item: WorkItem;
  timeline: WorkTimelineEntry[];
  history: { id: string; action: string; created_at: string; reversed_by: string | null }[];
  next: number | null;
}

export interface WorkAnalysisStatus {
  state: "off" | "running" | "paused" | "cancelled";
  mode: "initial" | "incremental";
  model: string;
  models: string[];
  daily_limit: number;
  batch_limit: number;
  used: number | null;
  counts: Record<string, number>;
  pending: number;
  external: false;
  scope: { sources: string[] | null; providers: string[] | null } | null;
}

export interface WorkAnalysisPreview {
  groups: { source: string; provider: string; sessions: number; indexed: number }[];
  sessions: number;
  receipt: string;
  external: false;
}

export interface WorkAnalysisReview {
  id: string;
  state: "pending" | "automatic" | "accepted" | "rejected";
  version: number;
  reason: string;
  confidence: number;
  item_id: string | null;
  candidates: { id: string; title: string }[];
  evidence: WorkAnchor;
}

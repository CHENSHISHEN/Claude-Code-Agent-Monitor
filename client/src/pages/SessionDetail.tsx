/**
 * @file SessionDetail.tsx
 * @description Displays session agents, owner-aware task progress, events, and
 * cost details with real-time updates and an expandable agent hierarchy.
 * @author Son Nguyen <hoangson091104@gmail.com>
 */
/*
 * GENERATED_MAINTAINER_REFERENCE:BEGIN
 *
 * AUTO-GENERATED MAINTAINER REFERENCE — DO NOT EDIT THIS BLOCK BY HAND.
 * It is derived from the current TypeScript AST and repository-area contracts.
 * Regenerate after structural edits so imports, exports, landmarks, and checks stay current.
 *
 * **Module:** client/src/pages/SessionDetail.tsx
 * **Area:** client page
 * **Responsibility:**
 * Displays session agents, owner-aware task progress, events, and cost details with real-time
 * updates and an expandable agent hierarchy.
 *
 * ## Architectural boundary
 * - Route-level orchestration belongs here: load scoped data, subscribe to live updates, and
 *   compose reusable components.
 * - Server authority remains on the API side; the page may explain or confirm actions but must not
 *   invent authorization rules.
 * - The global data-source scope must flow through shared API helpers so local, all-source, and
 *   selected-source views agree.
 *
 * ## Local dependency edges
 * - `../components/AgentCard` — repository-local contract consumed by this module; review its
 *   exports before changing assumptions here.
 * - `../components/conversation/ConversationView` — repository-local contract consumed by this
 *   module; review its exports before changing assumptions here.
 * - `../components/conversation/toolStyle` — repository-local contract consumed by this module;
 *   review its exports before changing assumptions here.
 * - `../components/event-views/primitives` — repository-local contract consumed by this module;
 *   review its exports before changing assumptions here.
 * - `../components/EventDetail` — repository-local contract consumed by this module; review its
 *   exports before changing assumptions here.
 * - `../components/EventFilters` — repository-local contract consumed by this module; review its
 *   exports before changing assumptions here.
 * - `../components/EventFiltersInfo` — repository-local contract consumed by this module; review
 *   its exports before changing assumptions here.
 * - `../components/OpenInEditor` — repository-local contract consumed by this module; review its
 *   exports before changing assumptions here.
 * - `../components/PaletteActionProvider` — repository-local contract consumed by this module;
 *   review its exports before changing assumptions here.
 * - `../components/SessionOverview` — repository-local contract consumed by this module; review its
 *   exports before changing assumptions here.
 * - `../components/Skeleton` — repository-local contract consumed by this module; review its
 *   exports before changing assumptions here.
 * - `../components/StatusBadge` — repository-local contract consumed by this module; review its
 *   exports before changing assumptions here.
 * - `../components/TodoProgressPanel` — repository-local contract consumed by this module; review
 *   its exports before changing assumptions here.
 * - `../components/workflows/WorkflowRunsPanel` — repository-local contract consumed by this
 *   module; review its exports before changing assumptions here.
 * - `../hooks/usePageShortcuts` — repository-local contract consumed by this module; review its
 *   exports before changing assumptions here.
 * - `../lib/api` — repository-local contract consumed by this module; review its exports before
 *   changing assumptions here.
 * - `../lib/appEvents` — repository-local contract consumed by this module; review its exports
 *   before changing assumptions here.
 * - `../lib/dataScope` — repository-local contract consumed by this module; review its exports
 *   before changing assumptions here.
 * - `../lib/event-grouping` — repository-local contract consumed by this module; review its exports
 *   before changing assumptions here.
 * - `../lib/eventBus` — repository-local contract consumed by this module; review its exports
 *   before changing assumptions here.
 * - `../lib/format` — repository-local contract consumed by this module; review its exports before
 *   changing assumptions here.
 * - `../lib/remoteDataEvents` — repository-local contract consumed by this module; review its
 *   exports before changing assumptions here.
 * - `../lib/types` — repository-local contract consumed by this module; review its exports before
 *   changing assumptions here.
 *
 * ## Package dependency edges
 * - `lucide-react` — external package boundary; keep usage within the installed version and the
 *   repository's existing adapter patterns.
 * - `react` — external package boundary; keep usage within the installed version and the
 *   repository's existing adapter patterns.
 * - `react-i18next` — external package boundary; keep usage within the installed version and the
 *   repository's existing adapter patterns.
 * - `react-router` — external package boundary; keep usage within the installed version and the
 *   repository's existing adapter patterns.
 *
 * ## Public surface
 * - `buildHarnessGraph` (function) — exported contract; search downstream imports and tests before
 *   changing its name, shape, or timing.
 * - `buildHarnessSteps` (function) — exported contract; search downstream imports and tests before
 *   changing its name, shape, or timing.
 * - `compactHarnessGraph` (function) — exported contract; search downstream imports and tests
 *   before changing its name, shape, or timing.
 * - `overviewHarnessGraph` (function) — exported contract; search downstream imports and tests
 *   before changing its name, shape, or timing.
 * - `SessionDetail` (function) — exported contract; search downstream imports and tests before
 *   changing its name, shape, or timing.
 * - `SessionHarness` (function) — exported contract; search downstream imports and tests before
 *   changing its name, shape, or timing.
 *
 * ## Top-level implementation landmarks
 * - `buildHarnessGraph` (function) — top-level declaration that helps orient code review and
 *   focused test selection.
 * - `buildHarnessSteps` (function) — top-level declaration that helps orient code review and
 *   focused test selection.
 * - `buildHarnessTurns` (function) — top-level declaration that helps orient code review and
 *   focused test selection.
 * - `compactHarnessGraph` (function) — top-level declaration that helps orient code review and
 *   focused test selection.
 * - `DETAIL_TABS` (variable) — top-level declaration that helps orient code review and focused test
 *   selection.
 * - `DetailTab` (type) — top-level declaration that helps orient code review and focused test
 *   selection.
 * - `EVENTS_INITIAL_BATCH` (variable) — top-level declaration that helps orient code review and
 *   focused test selection.
 * - `EVENTS_MAX_REFRESH` (variable) — top-level declaration that helps orient code review and
 *   focused test selection.
 * - `EVENTS_MORE_BATCH` (variable) — top-level declaration that helps orient code review and
 *   focused test selection.
 * - `EVENTS_REFRESH_DEBOUNCE_MS` (variable) — top-level declaration that helps orient code review
 *   and focused test selection.
 * - `HARNESS_COLORS` (variable) — top-level declaration that helps orient code review and focused
 *   test selection.
 * - `HARNESS_EVENT_TYPES` (variable) — top-level declaration that helps orient code review and
 *   focused test selection.
 * - `HARNESS_EVENTS` (variable) — top-level declaration that helps orient code review and focused
 *   test selection.
 * - `HARNESS_HOOK_TYPES` (variable) — top-level declaration that helps orient code review and
 *   focused test selection.
 * - `HARNESS_PAGE` (variable) — top-level declaration that helps orient code review and focused
 *   test selection.
 * - `HARNESS_TURN_EVENT_TYPES` (variable) — top-level declaration that helps orient code review and
 *   focused test selection.
 * - `HarnessBatch` (type) — top-level declaration that helps orient code review and focused test
 *   selection.
 * - `harnessBatches` (function) — top-level declaration that helps orient code review and focused
 *   test selection.
 * - `HarnessBatchPane` (function) — top-level declaration that helps orient code review and focused
 *   test selection.
 * - `HarnessDag` (function) — top-level declaration that helps orient code review and focused test
 *   selection.
 * - `HarnessEvidence` (type) — top-level declaration that helps orient code review and focused test
 *   selection.
 * - `HarnessGraphEdge` (type) — top-level declaration that helps orient code review and focused
 *   test selection.
 * - `HarnessGraphNode` (type) — top-level declaration that helps orient code review and focused
 *   test selection.
 * - `HarnessHighlight` (type) — top-level declaration that helps orient code review and focused
 *   test selection.
 * - `harnessPolicy` (function) — top-level declaration that helps orient code review and focused
 *   test selection.
 * - `harnessRecord` (function) — top-level declaration that helps orient code review and focused
 *   test selection.
 * - `HarnessReply` (type) — top-level declaration that helps orient code review and focused test
 *   selection.
 * - `HarnessResponse` (function) — top-level declaration that helps orient code review and focused
 *   test selection.
 * - `HarnessStep` (type) — top-level declaration that helps orient code review and focused test
 *   selection.
 * - `HarnessStepKind` (type) — top-level declaration that helps orient code review and focused test
 *   selection.
 * - `HarnessSteps` (function) — top-level declaration that helps orient code review and focused
 *   test selection.
 * - `harnessToolEvidence` (function) — top-level declaration that helps orient code review and
 *   focused test selection.
 * - `HarnessTurn` (type) — top-level declaration that helps orient code review and focused test
 *   selection.
 * - `HarnessTurnGraph` (function) — top-level declaration that helps orient code review and focused
 *   test selection.
 * - `HarnessTurnLayout` (type) — top-level declaration that helps orient code review and focused
 *   test selection.
 * - `harnessViewLens` (function) — top-level declaration that helps orient code review and focused
 *   test selection.
 * - `layoutHarnessGraph` (function) — top-level declaration that helps orient code review and
 *   focused test selection.
 * - `layoutHarnessTurn` (function) — top-level declaration that helps orient code review and
 *   focused test selection.
 * - `overviewHarnessGraph` (function) — top-level declaration that helps orient code review and
 *   focused test selection.
 * - `PURPOSE_ICONS` (variable) — top-level declaration that helps orient code review and focused
 *   test selection.
 * - `SessionDetail` (function) — top-level declaration that helps orient code review and focused
 *   test selection.
 * - `SessionHarness` (function) — top-level declaration that helps orient code review and focused
 *   test selection.
 * - `summarizeHarnessResponse` (function) — top-level declaration that helps orient code review and
 *   focused test selection.
 * - `TOOL_STEPS` (variable) — top-level declaration that helps orient code review and focused test
 *   selection.
 * - `TURN_GAP` (variable) — top-level declaration that helps orient code review and focused test
 *   selection.
 * - `TURN_HEADER_HEIGHT` (variable) — top-level declaration that helps orient code review and
 *   focused test selection.
 *
 * ## React and framework hooks
 * - `useCallback` — lifecycle/state dependency detected in this module; preserve dependency
 *   freshness and cleanup semantics.
 * - `useDataScope` — lifecycle/state dependency detected in this module; preserve dependency
 *   freshness and cleanup semantics.
 * - `useEffect` — lifecycle/state dependency detected in this module; preserve dependency freshness
 *   and cleanup semantics.
 * - `useId` — lifecycle/state dependency detected in this module; preserve dependency freshness and
 *   cleanup semantics.
 * - `useLayoutEffect` — lifecycle/state dependency detected in this module; preserve dependency
 *   freshness and cleanup semantics.
 * - `useMemo` — lifecycle/state dependency detected in this module; preserve dependency freshness
 *   and cleanup semantics.
 * - `useNavigate` — lifecycle/state dependency detected in this module; preserve dependency
 *   freshness and cleanup semantics.
 * - `usePaletteAction` — lifecycle/state dependency detected in this module; preserve dependency
 *   freshness and cleanup semantics.
 * - `useParams` — lifecycle/state dependency detected in this module; preserve dependency freshness
 *   and cleanup semantics.
 * - `useRef` — lifecycle/state dependency detected in this module; preserve dependency freshness
 *   and cleanup semantics.
 * - `useState` — lifecycle/state dependency detected in this module; preserve dependency freshness
 *   and cleanup semantics.
 * - `useTranslation` — lifecycle/state dependency detected in this module; preserve dependency
 *   freshness and cleanup semantics.
 * - `useUrlTab` — lifecycle/state dependency detected in this module; preserve dependency freshness
 *   and cleanup semantics.
 *
 * ## Translation namespaces
 * - `sessions` — visible copy resolves through this namespace; key and interpolation parity applies
 *   to every supported locale.
 * - `workflows` — visible copy resolves through this namespace; key and interpolation parity
 *   applies to every supported locale.
 *
 * ## Area invariants
 * - Represent loading, empty, partial, error, and refreshed states deliberately; a blank panel is
 *   not an error strategy.
 * - Cancel or ignore stale asynchronous work when parameters, source scope, or component lifetime
 *   changes.
 * - Merge WebSocket deltas without duplicating entities already returned by the REST snapshot.
 * - Keep query parameters and route state shareable when the surrounding router already exposes
 *   that state in URLs.
 * - Use translation keys for visible copy and preserve interpolation tokens across every supported
 *   locale.
 * - Keep expensive derivations memoized only when profiling or dependency stability justifies the
 *   extra contract.
 * - Preserve keyboard focus and useful headings when switching tabs, filters, drawers, or modal
 *   states.
 * - Do not make destructive requests without the confirmation and server-side gate required by the
 *   underlying API.
 * - Use canonical formatting helpers for timestamps, durations, token counts, costs, and provider
 *   labels.
 * - Keep page-level polling and event subscriptions bounded; cleanup must run on unmount and scope
 *   changes.
 *
 * ## Change-review checklist
 * - Read the file header and this generated index before changing code; both describe the intended
 *   ownership boundary.
 * - Trace every local import listed here to distinguish data contracts from presentation helpers
 *   and avoid circular dependencies.
 * - Search every exported symbol before changing its signature; callers may live in tests, route
 *   components, desktop code, or MCP wiring.
 * - Keep observable behavior stable unless the task explicitly requests a behavior change and
 *   includes regression coverage.
 * - Prefer the repository's existing helpers and types over parallel abstractions that encode the
 *   same contract twice.
 * - Keep failure behavior explicit: recoverable local failures should degrade visibly without
 *   hiding actionable diagnostics.
 * - Preserve deterministic ordering for lists, maps, serialized values, snapshots, and generated
 *   output where this module participates.
 * - Treat identifiers, API paths, event names, translation keys, and persisted field names as
 *   compatibility surfaces.
 * - Update the truthful file overview when the module's responsibility changes; never let the
 *   header become historical fiction.
 * - Run the narrowest relevant test first, then the area gate, then the full repository
 *   verification before merging.
 *
 * ## Focused validation
 * - Run `npm run typecheck:client` and resolve failures before widening the verification scope.
 * - Run `npm run test:client` and resolve failures before widening the verification scope.
 * - Run `npm run verify` and resolve failures before widening the verification scope.
 *
 * ## Reference maintenance
 * - Regenerate all tracked references with `node scripts/maintain-typescript-docs.ts --write` .
 * - Check this module without writing via
 *   `node scripts/maintain-typescript-docs.ts --check client/src/pages/SessionDetail.tsx` .
 * - Prove existing-file edits are comments/trivia only with
 *   `node scripts/verify-typescript-comment-only.ts origin/master` .
 * - Review the regenerated diff: generated structure is evidence, not a substitute for
 *   understanding runtime behavior.
 *
 * GENERATED_MAINTAINER_REFERENCE:END
 */

/* =============================================================================
 * MODULE_GUIDE — extended in-file reference (comments only; safe to read, never executed)
 * =============================================================================
 * **Path:** `/Users/davidnguyen/WebstormProjects/Claude-Code-Agent-Monitor/client/src/pages/SessionDetail.tsx`
 * **Purpose:** Dashboard module consumed by the React client, MCP tools, or desktop shell depending on deployment mode.
 *
 * ## Design constraints
 * - Local-first: no telemetry leaves the machine unless the user configures webhooks.
 * - Fail-safe hooks path on the server must never block Claude Code; UI mirrors that
 *   philosophy by degrading gracefully (empty states, stale badges, reconnect loops).
 * - Destructive flows stay behind explicit confirmation modals and server-side gates.
 * - Internationalization: user-visible strings belong in i18n JSON, not literals here.
 *
 * ## Remote data & SSH
 * Remote Data Sources let operators aggregate multiple machines. SSH entries describe
 * how to reach a peer dashboard; the global data scope (`dataScope.ts`) narrows every
 * scoped GET via `?sources=`. Health checks and import history surface in Settings.
 *
 * ## Observability
 * Prometheus scrapes `GET /api/metrics` (see `monitoring/`). Grafana ships four
 * provisioned boards (overview, sessions, tools, alerts). Native npm scripts and
 * Docker Compose profiles are documented in `monitoring/README.md`.
 *
 * ## Internal dependencies
 * - `../lib/api`
 * - `../lib/eventBus`
 * - `../components/AgentCard`
 * - `../components/SessionOverview`
 * - `../components/conversation/ConversationView`
 * - `../components/StatusBadge`
 * - `../lib/types`
 * - `../components/EventDetail`
 * - `../components/EventFilters`
 * - `../components/EventFiltersInfo`
 * - `../components/Skeleton`
 * - `../lib/event-grouping`
 *
 * ## Public surface
 * - `SessionDetail` — exported API; see TSDoc on the symbol for behavior.
 *
 * ## Testing pointers
 * - Prefer colocated `__tests__` with Vitest + Testing Library for UI.
 * - Server contract changes require `npm run test:server` and OpenAPI sync.
 * - MCP edits: `npm run mcp:typecheck` and `npm run mcp:build`.
 *
 * ## Related docs
 * - `ARCHITECTURE.md` — hooks → API → SQLite → WebSocket → UI pipeline.
 * - `docs/API.md` — REST reference.
 * - `.claude/skills/file-headers/` — mandatory `@author` header policy.
 * ============================================================================= */
/* -----------------------------------------------------------------------------
 * EXPORT CATALOG — quick index of symbols defined below (documentation only).
 * -----------------------------------------------------------------------------
 * **SessionDetail**
 *   Part of this module's public contract. Downstream imports should treat
 *   the signature and return type as stable unless release notes say otherwise.
 *   When behavior changes, update the `@file` overview and relevant tests.
 *
 * ----------------------------------------------------------------------------- */

import {
  useEffect,
  useState,
  useCallback,
  useMemo,
  useRef,
  useLayoutEffect,
  useId,
  type ReactNode,
} from "react";
import { Link, useParams, useNavigate, useSearchParams } from "react-router";
import { useTranslation } from "react-i18next";
import {
  ArrowLeft,
  Bot,
  Clock,
  FolderOpen,
  Cpu,
  RefreshCw,
  DollarSign,
  ChevronDown,
  ChevronUp,
  ChevronRight,
  GitBranch,
  MessageSquare,
  List,
  AlertCircle,
  Info,
  Play,
  ExternalLink,
  Workflow,
  Hourglass,
  Terminal,
  FileText,
  Search,
  Pencil,
  Globe,
  Monitor,
  Sparkles,
  Wrench,
  BrainCircuit,
  Crosshair,
} from "lucide-react";
import { api } from "../lib/api";
import { useUrlTab } from "../hooks/usePageShortcuts";
import { usePaletteAction } from "../components/PaletteActionProvider";
import { announceAction } from "../lib/appEvents";
import { eventBus } from "../lib/eventBus";
import { isRemoteDataRefreshMessage } from "../lib/remoteDataEvents";
import { useDataScope } from "../lib/dataScope";
import { AgentCard } from "../components/AgentCard";
import { SessionOverview } from "../components/SessionOverview";
import { TodoProgressPanel } from "../components/TodoProgressPanel";
import { ConversationView } from "../components/conversation/ConversationView";
import { AnchoredTranscript } from "../components/work-memory/AnchoredTranscript";
import { EvidenceCandidates } from "../components/work-memory/EvidenceCandidates";
import { mcpForTool, purposeForTool } from "../components/conversation/toolStyle";
import { SessionStatusBadge, AgentStatusBadge, REASON_ICONS } from "../components/StatusBadge";
import { OpenInEditor } from "../components/OpenInEditor";
import { CopyButton } from "../components/event-views/primitives";
import {
  effectiveSessionStatus,
  isSessionAwaitingInput,
  sessionAwaitingReason,
  AWAITING_REASON_CONFIG,
} from "../lib/types";
import { EventDetail } from "../components/EventDetail";
import {
  EventFilters,
  EMPTY_FILTERS,
  isEmptyFilters,
  expandStatusToEventTypes,
} from "../components/EventFilters";
import type { EventFiltersValue } from "../components/EventFilters";
import { EventFiltersInfo } from "../components/EventFiltersInfo";
import { Skeleton } from "../components/Skeleton";
import {
  agentOriginLabel,
  buildEventTitle,
  buildOriginLabel,
  projectFromCwd,
  projectFromEvent,
  statusFromEventType,
} from "../lib/event-grouping";
import type { AgentInfo } from "../lib/event-grouping";
import {
  formatDateTime,
  formatDuration,
  fmtCostFull,
  timeAgo,
  formatModelName,
} from "../lib/format";
import type {
  Session,
  Agent,
  DashboardEvent,
  CostResult,
  TranscriptInfo,
  TranscriptMessage,
  TranscriptResult,
  WorkflowRun,
} from "../lib/types";
import { WorkflowRunsPanel } from "../components/workflows/WorkflowRunsPanel";

/** Tab keys in render order, shared by keyboard navigation. */
const DETAIL_TABS = ["agents", "conversation", "timeline", "harness"] as const;
type DetailTab = (typeof DETAIL_TABS)[number];

/** Events loaded when the timeline first opens. */
const EVENTS_INITIAL_BATCH = 50;
/** Events added each time "load more" is clicked. */
const EVENTS_MORE_BATCH = 500;
/**
 * Live-refresh bounds (see ActivityFeed for the rationale). This is the most events one refresh
 * reloads, the server's per-request cap.
 */
const EVENTS_MAX_REFRESH = 500;
/** Delay that coalesces a burst of live events into one refresh. */
const EVENTS_REFRESH_DEBOUNCE_MS = 500;

const HARNESS_EVENTS = {
  SessionStart: "start",
  UserPromptSubmit: "prompt",
  cursor_user_message: "prompt",
  codex_user_message: "prompt",
  opencode_user_message: "prompt",
  PreToolUse: "toolCall",
  codex_tool_call: "toolCall",
  opencode_tool_call: "toolCall",
  RemoteToolEvent: "toolCall",
  PostToolUse: "toolResult",
  PostToolUseFailure: "toolError",
  codex_exec_command_end: "toolResult",
  codex_mcp_tool_call_end: "toolResult",
  codex_web_search_end: "toolResult",
  SubagentStart: "agentStart",
  SubagentStop: "agentStop",
  Compaction: "compact",
  codex_context_compacted: "compact",
  PermissionRequest: "approval",
  Notification: "notice",
  APIError: "error",
  codex_error: "error",
  Stop: "turnEnd",
  RemoteTurn: "turnEnd",
  codex_task_complete: "turnEnd",
  codex_turn_aborted: "interrupted",
  Interrupted: "interrupted",
  SessionEnd: "end",
} as const;

type HarnessStepKind = (typeof HARNESS_EVENTS)[keyof typeof HARNESS_EVENTS] | "model";
type HarnessStep = {
  key: string;
  kind: HarnessStepKind;
  timestamp: string | null;
  detail?: string;
  message?: string;
  hasImage?: boolean;
  promptId?: string;
  tool?: string;
  command?: string;
  callId?: string;
  modelId?: string;
  delegatedAgentId?: string;
  eventAgentId?: string;
  skill?: string;
  skillRead?: boolean;
  mcp?: { server: string; method: string };
  request?: Record<string, string>;
  context?: Record<string, string>;
  contextSource?: "turn_context";
  evidence?: HarnessEvidence[];
};
type HarnessEvidence = {
  id: number;
  type: string;
  timestamp: string;
  hook: boolean;
  callId?: string;
  request: Record<string, string>;
  context: Record<string, string>;
};

function harnessRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

// Only known policy values are rendered. Never dump hook payloads, env, auth or tool responses.
function harnessPolicy(value: unknown) {
  const record = harnessRecord(value);
  const policy: Record<string, string> = {};
  const allowed: Record<string, readonly string[]> = {
    sandbox_mode: ["read-only", "workspace-write", "danger-full-access"],
    sandbox_permissions: ["use_default", "require_escalated"],
    permission_mode: ["default", "acceptEdits", "bypassPermissions", "plan", "dontAsk", "auto"],
    approval_policy: ["untrusted", "on-failure", "on-request", "never"],
    network_access: ["restricted", "enabled", "disabled"],
  };
  for (const [key, values] of Object.entries(allowed)) {
    if (typeof record[key] === "string")
      policy[key] = values.includes(record[key] as string) ? (record[key] as string) : "unknown";
  }
  for (const key of ["dangerouslyDisableSandbox", "network_access"])
    if (typeof record[key] === "boolean") policy[key] = String(record[key]);
  const sandbox = record.sandbox_policy;
  const sandboxType = typeof sandbox === "string" ? sandbox : harnessRecord(sandbox).type;
  if (typeof sandboxType === "string")
    policy.sandbox_policy = [
      "read-only",
      "workspace-write",
      "danger-full-access",
      "external-sandbox",
    ].includes(sandboxType)
      ? sandboxType
      : "unknown";
  return policy;
}

function harnessToolEvidence(tool: string | undefined, input: unknown) {
  const record = harnessRecord(input);
  const name = record.skill ?? record.name;
  return {
    command:
      tool && purposeForTool(tool) === "command" && typeof record.command === "string"
        ? record.command
        : undefined,
    mcp: mcpForTool(tool),
    skill:
      tool && purposeForTool(tool) === "skill" && typeof name === "string"
        ? name.slice(0, 120)
        : undefined,
    request: harnessPolicy(record),
  };
}
const HARNESS_PAGE = 100;
const HARNESS_EVENT_TYPES = Object.keys(HARNESS_EVENTS);
const HARNESS_TURN_EVENT_TYPES = HARNESS_EVENT_TYPES.filter((name) =>
  ["prompt", "turnEnd", "interrupted"].includes(HARNESS_EVENTS[name as keyof typeof HARNESS_EVENTS])
);
const TOOL_STEPS = new Set<HarnessStepKind>(["toolCall", "toolResult", "toolError"]);
const HARNESS_HOOK_TYPES = new Set([
  "SessionStart",
  "SessionEnd",
  "UserPromptSubmit",
  "PreToolUse",
  "PostToolUse",
  "PostToolUseFailure",
  "SubagentStart",
  "SubagentStop",
  "PermissionRequest",
  "Notification",
  "Stop",
]);

export function buildHarnessSteps(messages: TranscriptMessage[], events: DashboardEvent[]) {
  const steps: HarnessStep[] = [];
  const models = new Map<string, HarnessStep>();
  const tools = new Map<string, string>();
  const results = new Set<string>();
  const includes = new Set<HarnessStepKind>();
  const promptKeys = new Map<string, number>();
  let firstRecorded = Infinity;
  let lastRecorded = -Infinity;
  let lastModel: HarnessStep | undefined;
  messages.forEach((message, i) => {
    const sender = message.sender || message.type;
    const text = message.content
      .flatMap((block) => (block.type === "text" && block.text?.trim() ? [block.text.trim()] : []))
      .join("\n\n");
    const at = Date.parse(message.timestamp || "");
    if (Number.isFinite(at)) {
      firstRecorded = Math.min(firstRecorded, at);
      lastRecorded = Math.max(lastRecorded, at);
    }
    const add = (
      kind: HarnessStepKind,
      part: string,
      detail?: string,
      tool?: string,
      callId?: string
    ) => {
      const step: HarnessStep = {
        key: `message-${message.line ?? message.id ?? i}-${part}`,
        kind,
        timestamp: message.timestamp,
        detail,
        tool,
        callId,
        modelId: message.model_call_id,
        promptId: message.harness_turn_id,
        ...(message.harness_context && (kind === "model" || TOOL_STEPS.has(kind))
          ? {
              context: harnessPolicy(message.harness_context),
              contextSource: "turn_context" as const,
            }
          : {}),
      };
      steps.push(step);
      includes.add(kind);
      return step;
    };
    if (
      sender === "orchestrator" ||
      (sender === "user" && !message.content.some((block) => block.type === "tool_result"))
    ) {
      const prompt = add("prompt", "prompt", text.slice(0, 180));
      prompt.message = text || undefined;
      prompt.hasImage = message.content.some((block) => block.type === "image");
      if (message.line == null && !message.id && message.timestamp) {
        const occurrence = promptKeys.get(message.timestamp) || 0;
        promptKeys.set(message.timestamp, occurrence + 1);
        prompt.key = `prompt-${message.timestamp}-${occurrence}`;
      }
      lastModel = undefined;
    } else if (sender === "system") {
      add("notice", "harness", text.slice(0, 180));
    } else if (sender === "assistant" && message.model !== "<synthetic>") {
      const previous = message.model_call_id ? models.get(message.model_call_id) : lastModel;
      const response =
        previous || add("model", "model", formatModelName(message.model) ?? undefined);
      if (text && response.message !== text) {
        response.message = response.message ? `${response.message}\n\n${text}` : text;
      }
      if (message.model_call_id) models.set(message.model_call_id, response);
      lastModel = response;
    }
    message.content.forEach((block, index) => {
      if (block.type === "tool_use") {
        if (block.id && tools.has(block.id)) return;
        if (block.id) tools.set(block.id, block.name || "");
        const input = block.input as Record<string, unknown> | undefined;
        const target = [
          input?.command,
          input?.file_path,
          input?.path,
          input?.skill,
          input?.description,
          input?.query,
          input?.pattern,
          input?.url,
        ].find((value): value is string => typeof value === "string" && value.trim().length > 0);
        const detail = [block.name, target?.slice(0, 180)].filter(Boolean).join(" · ");
        add("toolCall", String(index), detail, block.name, block.id);
        Object.assign(steps[steps.length - 1]!, harnessToolEvidence(block.name, input), {
          skillRead: block.harness_evidence === "skill-read",
        });
        if (block.harness_mcp) steps[steps.length - 1]!.mcp = block.harness_mcp;
      } else if (block.type === "tool_result") {
        if (block.id && results.has(block.id)) return;
        if (block.id) results.add(block.id);
        const tool = tools.get(block.id || "");
        add(
          block.is_error ? "toolError" : "toolResult",
          String(index),
          [tool, block.output?.slice(0, 180)].filter(Boolean).join(" · "),
          tool,
          block.id
        );
        lastModel = undefined;
      }
    });
  });
  const transcriptPrompts = steps.filter((step) => step.kind === "prompt");
  const normalize = (value: string) =>
    value
      .replace(/\[Image #\d+\]/gi, "")
      .replace(/\s+/g, " ")
      .trim()
      .replace(/…$/, "");
  for (const event of [...events].reverse()) {
    let kind: HarnessStepKind = HARNESS_EVENTS[event.event_type as keyof typeof HARNESS_EVENTS];
    if (!kind) continue;
    const at = Date.parse(event.created_at);
    const overlapsTranscript = at >= firstRecorded && at <= lastRecorded;
    let payload: Record<string, unknown> = {};
    try {
      payload = harnessRecord(JSON.parse(event.data || "null"));
    } catch {
      /* Malformed or older event payloads are unknown, never execution evidence. */
    }
    let tool =
      typeof payload.raw_tool_name === "string"
        ? payload.raw_tool_name
        : event.tool_name || undefined;
    const rawId = payload.tool_use_id ?? payload.call_id;
    const toolId = typeof rawId === "string" && rawId ? rawId : undefined;
    const rawPromptId = payload.prompt_id ?? payload.turn_id;
    const promptId = typeof rawPromptId === "string" && rawPromptId ? rawPromptId : undefined;
    const hook =
      HARNESS_HOOK_TYPES.has(event.event_type) ||
      (typeof payload.hook_event_name === "string" &&
        HARNESS_HOOK_TYPES.has(payload.hook_event_name)) ||
      payload.source === "hook";
    const evidence: HarnessEvidence = {
      id: event.id,
      type: event.event_type,
      timestamp: event.created_at,
      hook,
      callId: toolId,
      request: harnessPolicy(payload.tool_input),
      context: harnessPolicy(payload),
    };
    const attach = (step: HarnessStep) => {
      step.evidence ??= [];
      if (!step.evidence.some((item) => item.id === event.id)) step.evidence.push(evidence);
      const metadata = harnessToolEvidence(tool || step.tool, payload.tool_input);
      step.tool =
        step.mcp && !metadata.mcp
          ? step.tool
          : typeof payload.raw_tool_name === "string"
            ? tool
            : step.tool || tool;
      step.command ||= metadata.command;
      step.mcp = metadata.mcp || step.mcp;
      step.skill = metadata.skill || step.skill;
      step.request = { ...metadata.request, ...step.request };
      step.context = { ...step.context, ...evidence.context };
    };
    let message: string | undefined;
    if (kind === "prompt") {
      message =
        typeof payload.prompt === "string" && payload.prompt.trim()
          ? payload.prompt.trim()
          : event.event_type !== "UserPromptSubmit"
            ? event.summary?.trim()
            : undefined;
      const promptText = normalize(message || "");
      const matchingTranscript =
        (promptId && transcriptPrompts.find((step) => step.promptId === promptId)) ||
        transcriptPrompts.find((step) => {
          if (promptId && step.promptId && promptId !== step.promptId) return false;
          if (!(Math.abs(at - Date.parse(step.timestamp || "")) <= 2000)) return false;
          const transcriptText = normalize(step.message || "");
          return (
            !promptText ||
            !transcriptText ||
            transcriptText.startsWith(promptText) ||
            promptText.startsWith(transcriptText)
          );
        });
      if (matchingTranscript) {
        matchingTranscript.message ||= message;
        matchingTranscript.detail ||= message?.slice(0, 180);
        matchingTranscript.promptId ||= promptId;
        attach(matchingTranscript);
        continue;
      }
    } else if (kind === "turnEnd" && typeof payload.last_assistant_message === "string") {
      message = payload.last_assistant_message.trim() || undefined;
    }
    if (TOOL_STEPS.has(kind)) {
      if (toolId) {
        if ((kind === "toolCall" ? tools : results).has(toolId)) {
          const existing = steps.find(
            (step) =>
              step.callId === toolId &&
              (kind === "toolCall"
                ? step.kind === "toolCall"
                : step.kind === "toolResult" || step.kind === "toolError")
          );
          if (existing) {
            attach(existing);
            if (kind === "toolError") existing.kind = "toolError";
          }
          if (kind === "toolCall" && tool && purposeForTool(tool) === "agent") {
            const call = steps.find((step) => step.kind === "toolCall" && step.callId === toolId);
            if (call && event.agent_id) call.delegatedAgentId = event.agent_id;
          }
          continue;
        }
        tool ??= tools.get(toolId);
        if (kind === "toolCall") tools.set(toolId, tool || "");
        if (kind !== "toolCall") results.add(toolId);
      } else if (
        overlapsTranscript &&
        (includes.has(kind) || (kind === "toolResult" && includes.has("toolError")))
      ) {
        // Retain uncorrelated evidence without counting a second invocation/observation.
        kind = "notice";
      }
    }
    steps.push({
      key: `event-${event.id}`,
      kind,
      timestamp: event.created_at,
      detail: ((kind === "prompt" ? message : event.summary || tool) || "").slice(0, 180),
      message,
      promptId,
      tool,
      callId: toolId,
      eventAgentId: event.agent_id || undefined,
      delegatedAgentId:
        tool && purposeForTool(tool) === "agent" ? event.agent_id || undefined : undefined,
    });
    attach(steps[steps.length - 1]!);
  }
  // Share call metadata with its observation; correlation is always by the recorded ID.
  for (const step of steps) {
    if (!step.callId || !TOOL_STEPS.has(step.kind)) continue;
    const call = steps.find(
      (candidate) => candidate.kind === "toolCall" && candidate.callId === step.callId
    );
    if (call && step !== call) {
      step.tool ||= call.tool;
      step.mcp ||= call.mcp;
      step.skill ||= call.skill;
      step.request = { ...call.request, ...step.request };
    }
  }
  for (const step of steps.filter((item) => item.kind === "approval" && item.callId)) {
    const call = steps.find((item) => item.kind === "toolCall" && item.callId === step.callId);
    if (call) call.evidence = [...(call.evidence || []), ...(step.evidence || [])];
  }
  for (const step of steps) {
    if (step.kind !== "prompt" || !step.message?.startsWith("# Files mentioned by the user:"))
      continue;
    const request = /(?:^|\n)## My request:[^\S\n]*\n?([\s\S]*)$/.exec(step.message);
    if (request) {
      step.hasImage = true;
      step.message = request[1]?.trim() || undefined;
      step.detail = step.message?.slice(0, 180);
    }
  }
  // A missing timestamp keeps the node attached to its recorded transcript neighbor.
  let previous = steps.find((step) => step.timestamp)?.timestamp;
  return steps
    .map((step) => {
      if (step.timestamp) previous = step.timestamp;
      return { step, order: Date.parse(previous || "") || 0 };
    })
    .sort((a, b) => a.order - b.order)
    .map(({ step }) => step);
}

type HarnessTurn = { key: string; prompt?: HarnessStep; steps: HarnessStep[] };

/** Keep late tool results and approval evidence in the turn that issued their call. */
function buildHarnessTurns(steps: HarnessStep[], agents: Agent[]) {
  let current: HarnessTurn = { key: "initial", steps: [] };
  const turns = [current];
  const calls = new Map<string, HarnessTurn>();
  const models = new Map<string, HarnessTurn>();
  const prompts = new Map<string, HarnessTurn>();
  const assigned = new Map<HarnessStep, HarnessTurn>();
  let closed = false;
  let worked = false;
  for (const step of steps) {
    const explicitTurn = step.promptId ? prompts.get(step.promptId) : undefined;
    const related =
      explicitTurn ||
      (step.callId && calls.get(step.callId)) ||
      (step.modelId && models.get(step.modelId));
    const work = step.kind === "model" || TOOL_STEPS.has(step.kind) || step.kind === "error";
    if (
      (step.kind === "prompt" && !explicitTurn) ||
      (closed && !related && !step.promptId && (step.kind === "model" || step.kind === "toolCall"))
    ) {
      const prompt = step.kind === "prompt" ? step : undefined;
      if (current.prompt || worked || closed) {
        current = { key: step.key, prompt, steps: [] };
        turns.push(current);
      } else {
        current.key = step.key;
        current.prompt = prompt;
      }
      closed = false;
      worked = false;
    }
    const turn = related || current;
    assigned.set(step, turn);
    if (step.kind === "toolCall" && step.callId) calls.set(step.callId, turn);
    if (step.kind === "model" && step.modelId) models.set(step.modelId, turn);
    if (step.kind === "prompt" && step.promptId) prompts.set(step.promptId, turn);
    if (turn === current) worked ||= work;
    if (turn === current && (step.kind === "turnEnd" || step.kind === "interrupted")) closed = true;
  }
  const owners = new Map<string, HarnessTurn>();
  for (const step of steps) {
    if (step.kind === "toolCall" && step.delegatedAgentId)
      owners.set(step.delegatedAgentId, assigned.get(step)!);
  }
  for (const step of steps) {
    if (step.kind === "agentStart" && step.eventAgentId && !owners.has(step.eventAgentId))
      owners.set(step.eventAgentId, assigned.get(step)!);
  }
  for (const step of steps) {
    const turn =
      (step.callId && calls.get(step.callId)) ||
      ((step.kind === "agentStart" || step.kind === "agentStop") &&
        step.eventAgentId &&
        owners.get(step.eventAgentId)) ||
      assigned.get(step)!;
    turn.steps.push(step);
  }
  const agentsById = new Map(agents.map((agent) => [agent.id, agent]));
  const starts = turns.map((turn) =>
    Date.parse(turn.prompt?.timestamp || turn.steps.find((step) => step.timestamp)?.timestamp || "")
  );
  const ownerOf = (agent: Agent): HarnessTurn | undefined => {
    const chain = new Set([agent.id]);
    let ancestor = agent;
    while (true) {
      const owner = owners.get(ancestor.id);
      if (owner) return owner;
      const parent = agentsById.get(ancestor.parent_agent_id || "");
      if (parent?.type !== "subagent" || chain.has(parent.id)) break;
      chain.add(parent.id);
      ancestor = parent;
    }
    const at = Date.parse(ancestor.started_at || "");
    for (let index = starts.length - 1; index >= 0; index--) {
      if (starts[index]! <= at) return turns[index];
    }
    return turns.length === 1 && (!Number.isFinite(at) || !Number.isFinite(starts[0]))
      ? turns[0]
      : undefined;
  };
  const scopedAgents = new Map(turns.map((turn) => [turn, [] as Agent[]]));
  for (const agent of agents) {
    if (agent.type !== "subagent") continue;
    const turn = ownerOf(agent);
    if (turn) scopedAgents.get(turn)!.push(agent);
  }
  const sharedAgents = agents.filter((agent) => agent.type !== "subagent");
  return turns.map((turn) => ({ ...turn, agents: [...sharedAgents, ...scopedAgents.get(turn)!] }));
}

type HarnessGraphNode = HarnessStep & {
  column: number;
  row: number;
  branch: number;
  iteration?: number;
  members?: HarnessGraphNode[];
  callCount?: number;
  failureCount?: number;
  status?: string;
  agentId?: string;
  modelResponses?: number;
};
type HarnessGraphEdge = {
  from: string;
  to: string;
  kind: "flow" | "react" | "delegate";
  branch: number;
};

/** Unroll recorded ReAct iterations into an acyclic dependency graph. */
export function buildHarnessGraph(steps: HarnessStep[], agents: Agent[], ownerId?: string) {
  const nodes: HarnessGraphNode[] = [];
  const edges: HarnessGraphEdge[] = [];
  const root =
    ownerId && ownerId !== "main"
      ? agents.find((agent) => agent.id === ownerId)
      : agents.find((agent) => agent.type === "main");
  const rootId = `agent:${root?.id || "main"}`;
  nodes.push({
    key: rootId,
    kind: "agentStart",
    timestamp: root?.started_at || null,
    detail: root?.name,
    agentId: root?.id,
    status: root?.status,
    column: 0,
    row: 0,
    branch: 0,
  });
  const lookup = new Map(nodes.map((node) => [node.key, node]));
  const calls = new Map<string, string>();
  const responses = new Map<string, string>();
  const occupied = new Map<number, number>([[0, 1]]);
  let frontier = [rootId];
  let model = rootId;
  let iteration = 0;
  let observed = false;
  const add = (
    step: HarnessStep,
    parents: string[],
    kind: HarnessGraphEdge["kind"] = "flow",
    branch = 0
  ) => {
    const column = Math.max(...parents.map((id) => lookup.get(id)?.column ?? 0)) + 1;
    const row = occupied.get(column) || 0;
    occupied.set(column, row + 1);
    const node: HarnessGraphNode = { ...step, column, row, branch };
    nodes.push(node);
    lookup.set(node.key, node);
    for (const from of parents) edges.push({ from, to: node.key, kind, branch });
    return node;
  };
  for (const step of steps) {
    if (step.kind === "agentStart" || step.kind === "agentStop") continue;
    // Approval is an annotation of a recorded call, not a new model/tool iteration.
    if (step.kind === "approval" || (step.kind === "notice" && step.evidence?.length)) continue;
    if (step.kind === "model") {
      if (step.modelId && responses.has(step.modelId)) {
        model = responses.get(step.modelId)!;
        continue;
      }
      const node = add(step, frontier, observed ? "react" : "flow");
      if (observed) node.iteration = ++iteration;
      if (step.modelId) responses.set(step.modelId, node.key);
      model = node.key;
      frontier = [model];
      observed = false;
    } else if (step.kind === "toolCall") {
      const parent = step.modelId ? responses.get(step.modelId) || model : model;
      const siblings = edges.filter(
        (edge) => edge.from === parent && lookup.get(edge.to)?.kind === "toolCall"
      );
      const node = add(step, [parent], "flow", siblings.length + 1);
      node.status = root?.status === "working" ? "working" : undefined;
      if (step.callId) calls.set(step.callId, node.key);
      if (frontier.length === 1 && frontier[0] === parent) frontier = [];
      frontier.push(node.key);
    } else if (step.kind === "toolResult" || step.kind === "toolError") {
      const call = step.callId ? calls.get(step.callId) : undefined;
      // An unmatched result remains attached to the agent, without inventing a tool dependency.
      if (call) lookup.get(call)!.status = step.kind === "toolError" ? "error" : "completed";
      const node = add(step, [call || rootId], "flow", call ? lookup.get(call)!.branch : 0);
      frontier = frontier.filter((id) => id !== call);
      frontier.push(node.key);
      observed = true;
    } else {
      const node = add(step, frontier.length ? frontier : [rootId]);
      frontier = [node.key];
      if (step.kind === "prompt") {
        model = node.key;
        iteration = 0;
        observed = false;
      }
    }
  }
  for (const step of steps.filter(
    (item) => item.kind === "approval" || (item.kind === "notice" && item.evidence?.length)
  )) {
    const call = step.callId ? calls.get(step.callId) : undefined;
    add(step, [call || rootId], "flow", call ? lookup.get(call)!.branch : 0);
  }
  if (!ownerId || ownerId === "main") {
    // Parent-agent IDs are explicit delegation links even when its tool call is outside the loaded page.
    const pending = agents.filter(
      (agent) => agent.type === "subagent" && agent.subagent_type !== "compaction"
    );
    const agentNodes = new Map(root ? [[root.id, rootId]] : []);
    for (let pass = 0; pass < pending.length + 1; pass++) {
      let added = false;
      for (const agent of pending) {
        if (agentNodes.has(agent.id)) continue;
        const parent =
          nodes.find((node) => node.delegatedAgentId === agent.id)?.key ||
          (agent.parent_agent_id ? agentNodes.get(agent.parent_agent_id) : undefined);
        if (!parent) continue;
        const node = add(
          {
            key: `agent:${agent.id}`,
            kind: "agentStart",
            timestamp: agent.started_at,
            detail: agent.name,
          },
          [parent],
          "delegate",
          agentNodes.size
        );
        node.agentId = agent.id;
        node.status = agent.status;
        agentNodes.set(agent.id, node.key);
        added = true;
      }
      if (!added) break;
    }
    for (const agent of pending) {
      if (agentNodes.has(agent.id)) continue;
      const row = occupied.get(0) || 1;
      occupied.set(0, row + 1);
      nodes.push({
        key: `agent:${agent.id}`,
        kind: "agentStart",
        timestamp: agent.started_at,
        detail: agent.name,
        agentId: agent.id,
        status: agent.status,
        column: 0,
        row,
        branch: row,
      });
    }
  }
  for (const step of steps.filter(
    (item) => item.kind === "agentStart" || item.kind === "agentStop"
  )) {
    const node = nodes.find((item) => item.agentId && item.agentId === step.eventAgentId);
    if (node) node.evidence = [...(node.evidence || []), ...(step.evidence || [])];
    else add(step, [rootId]);
  }
  return { nodes, edges };
}

const HARNESS_COLORS = [
  "#a78bfa",
  "#38bdf8",
  "#34d399",
  "#fbbf24",
  "#fb7185",
  "#22d3ee",
  "#c084fc",
];
const PURPOSE_ICONS = {
  command: Terminal,
  read: FileText,
  search: Search,
  edit: Pencil,
  web: Globe,
  browser: Monitor,
  plan: List,
  agent: Bot,
  parallel: GitBranch,
  skill: Sparkles,
  interaction: MessageSquare,
  schedule: Clock,
  mcp: Workflow,
  other: Wrench,
};

/** Collapse calls with the same recorded parent and policy into counted action nodes. */
export function compactHarnessGraph(graph: ReturnType<typeof buildHarnessGraph>) {
  const byId = new Map(graph.nodes.map((node) => [node.key, node]));
  const callGroups = new Map<string, HarnessGraphNode[]>();
  for (const node of graph.nodes) {
    if (node.kind !== "toolCall") continue;
    const parents = graph.edges
      .filter((edge) => edge.to === node.key)
      .map((edge) => edge.from)
      .sort();
    const key = JSON.stringify([
      parents,
      purposeForTool(node.tool || ""),
      node.mcp,
      node.skill,
      node.context || {},
      node.request || {},
    ]);
    const group = callGroups.get(key) || [];
    group.push(node);
    callGroups.set(key, group);
  }
  const replacements = new Map<string, string>();
  const summaries: HarnessGraphNode[] = [];
  for (const calls of callGroups.values()) {
    const first = calls[0]!;
    const callIds = new Set(calls.map((node) => node.key));
    const resultIds = new Set(
      graph.edges
        .filter(
          (edge) =>
            callIds.has(edge.from) &&
            ["toolResult", "toolError"].includes(byId.get(edge.to)?.kind || "")
        )
        .map((edge) => edge.to)
    );
    const members = [...calls, ...graph.nodes.filter((node) => resultIds.has(node.key))];
    const key = `group:${first.key}`;
    for (const member of members) replacements.set(member.key, key);
    const failures = calls.filter((node) => node.status === "error").length;
    summaries.push({
      ...first,
      key,
      kind: "toolCall",
      callId: calls.length === 1 ? first.callId : undefined,
      detail: calls.length === 1 ? first.detail : undefined,
      members,
      callCount: calls.length,
      failureCount: failures,
      status: failures
        ? "error"
        : calls.some((node) => node.status === "working")
          ? "working"
          : calls.every((node) => node.status === "completed")
            ? "completed"
            : undefined,
      evidence: [
        ...new Map(
          members.flatMap((node) => node.evidence || []).map((item) => [item.id, item])
        ).values(),
      ],
    });
  }
  const nodes = [
    ...graph.nodes.filter((node) => !replacements.has(node.key)).map((node) => ({ ...node })),
    ...summaries,
  ].sort((a, b) => a.column - b.column || a.row - b.row);
  const edges = [
    ...new Map(
      graph.edges
        .map((edge) => ({
          ...edge,
          from: replacements.get(edge.from) || edge.from,
          to: replacements.get(edge.to) || edge.to,
        }))
        .filter((edge) => edge.from !== edge.to)
        .map((edge) => [JSON.stringify([edge.from, edge.to, edge.kind]), edge])
    ).values(),
  ];
  layoutHarnessGraph(nodes, edges);
  return { nodes, edges };
}

/** Overview keeps the recorded control flow while tool details live in the Tools tab. */
export function overviewHarnessGraph(graph: ReturnType<typeof compactHarnessGraph>) {
  const byId = new Map(graph.nodes.map((node) => [node.key, { ...node }]));
  let edges = [...graph.edges];
  for (const node of graph.nodes) {
    if (!node.members) continue;
    const incoming = edges.filter((edge) => edge.to === node.key);
    const outgoing = edges.filter((edge) => edge.from === node.key);
    edges = edges.filter((edge) => edge.from !== node.key && edge.to !== node.key);
    for (const from of incoming)
      for (const to of outgoing) {
        if (from.from === to.to) continue;
        edges.push({
          from: from.from,
          to: to.to,
          kind:
            to.kind === "delegate"
              ? "delegate"
              : from.kind === "react" || to.kind === "react"
                ? "react"
                : "flow",
          branch: to.branch,
        });
      }
    byId.delete(node.key);
  }
  edges = [
    ...new Map(
      edges.map((edge) => [JSON.stringify([edge.from, edge.to, edge.kind]), edge])
    ).values(),
  ];
  const nodes = [...byId.values()].sort((a, b) => a.column - b.column || a.row - b.row);
  layoutHarnessGraph(nodes, edges);
  return { nodes, edges };
}

function layoutHarnessGraph(nodes: HarnessGraphNode[], edges: HarnessGraphEdge[]) {
  const parents = new Map<string, string[]>();
  for (const { from, to } of edges) {
    const incoming = parents.get(to) || [];
    incoming.push(from);
    parents.set(to, incoming);
  }
  const levels = new Map<string, number>();
  const rows = new Map<number, number>();
  for (const node of nodes) {
    const incoming = parents.get(node.key);
    node.column = incoming ? Math.max(...incoming.map((from) => levels.get(from) ?? 0)) + 1 : 0;
    node.row = rows.get(node.column) || 0;
    levels.set(node.key, node.column);
    rows.set(node.column, node.row + 1);
  }
}

/** Contract the response span so all view tabs share the same canvas. */
function summarizeHarnessResponse(graph: ReturnType<typeof overviewHarnessGraph>) {
  const models = graph.nodes.filter((node) => node.kind === "model");
  const first = models[0];
  const last = models[models.length - 1];
  if (!first || !last) return graph;
  const toolNotices = new Set(
    graph.nodes
      .filter(
        (node) =>
          node.kind === "notice" &&
          node.evidence?.some((item) =>
            TOOL_STEPS.has(HARNESS_EVENTS[item.type as keyof typeof HARNESS_EVENTS])
          )
      )
      .map((node) => node.key)
  );
  const merged = new Set(
    graph.nodes
      .filter(
        (node) =>
          node.kind !== "agentStart" &&
          (node.kind === "model" ||
            (node.column > first.column && node.column < last.column) ||
            toolNotices.has(node.key))
      )
      .map((node) => node.key)
  );
  const nodes = graph.nodes
    .filter((node) => node.key === first.key || !merged.has(node.key))
    .map((node) =>
      node.key === first.key ? { ...node, modelResponses: models.length } : { ...node }
    );
  const edges = [
    ...new Map(
      graph.edges
        .filter((edge) => !toolNotices.has(edge.to))
        .map((edge) => ({
          ...edge,
          from: merged.has(edge.from) ? first.key : edge.from,
          to: merged.has(edge.to) ? first.key : edge.to,
        }))
        .filter((edge) => edge.from !== edge.to)
        .map((edge) => [JSON.stringify([edge.from, edge.to, edge.kind]), edge])
    ).values(),
  ];
  layoutHarnessGraph(nodes, edges);
  return { nodes, edges };
}

function harnessBatches(graph: ReturnType<typeof buildHarnessGraph>) {
  const calls = new Map(
    graph.nodes.filter((node) => node.kind === "toolCall").map((node) => [node.key, node])
  );
  const groups = new Map<string, HarnessGraphNode[]>();
  for (const { from, to } of graph.edges) {
    const call = calls.get(to);
    if (!call) continue;
    const group = groups.get(from) || [];
    group.push(call);
    groups.set(from, group);
  }
  return [...groups].map(([parent, calls], index) => ({
    parent,
    number: index + 1,
    calls,
    tools: calls.filter((call) => purposeForTool(call.tool || "") !== "command"),
    commands: calls.filter((call) => purposeForTool(call.tool || "") === "command"),
  }));
}

type HarnessBatch = ReturnType<typeof harnessBatches>[number];
type HarnessHighlight = "match" | "muted" | undefined;

function HarnessBatchPane({
  category,
  batches,
  selected,
  onSelect,
  matchedCalls,
}: {
  category: "tools" | "commands";
  batches: HarnessBatch[];
  selected?: string;
  onSelect: (id: string) => void;
  matchedCalls?: ReadonlySet<string>;
}) {
  const { t } = useTranslation("sessions");
  const list = useRef<HTMLDivElement>(null);
  const followEnd = useRef(false);
  const items = batches.filter((batch) => batch[category].length);
  const count = items.reduce((sum, batch) => sum + batch[category].length, 0);
  const label = t(category === "tools" ? "detail.dag.nonCommandTools" : "detail.dag.commands");
  const Icon = category === "tools" ? Wrench : Terminal;
  useLayoutEffect(() => {
    if (list.current && followEnd.current) list.current.scrollTop = list.current.scrollHeight;
  }, [count]);

  return (
    <section aria-label={`${label} ${count}`} className="flex min-h-0 min-w-0 flex-col">
      <h4 className="flex items-center gap-2 border-b border-border bg-surface-3 px-3 py-2 text-xs font-medium text-gray-200">
        <Icon
          size={14}
          className={category === "commands" ? "text-emerald-300" : "text-violet-300"}
        />
        {label}
        <span className="ml-auto font-mono text-gray-400">{count}</span>
      </h4>
      <div
        ref={list}
        tabIndex={count ? 0 : undefined}
        aria-label={label}
        data-batch-pane={category}
        className="min-h-0 flex-1 overflow-y-auto divide-y divide-border [scrollbar-gutter:stable]"
        onScroll={(event) => {
          const el = event.currentTarget;
          followEnd.current = el.scrollHeight - el.clientHeight - el.scrollTop < 8;
        }}
      >
        {items.length === 0 && (
          <p className="p-3 text-xs text-gray-400">{t("detail.dag.noBatchCalls")}</p>
        )}
        {items.map((batch) => {
          const matched = batch[category].some((call) => matchedCalls?.has(call.key));
          return (
            <section key={batch.parent} data-batch-number={batch.number}>
              <h5
                className={`sticky top-0 z-10 flex flex-wrap items-center gap-x-2 gap-y-0.5 px-3 py-1.5 text-[11px] ${matched ? "bg-violet-950 text-violet-100" : "bg-surface-2"}`}
              >
                <span className="font-medium text-gray-200">
                  {t("detail.dag.batchNumber", { number: batch.number })}
                </span>
                <span className="text-gray-400">
                  {t("detail.dag.batchTotal", { count: batch.calls.length })}
                </span>
                <span className="ml-auto text-gray-400">
                  {t("detail.dag.batchInColumn", { count: batch[category].length })}
                </span>
              </h5>
              <ul className="divide-y divide-border">
                {batch[category].map((call) => {
                  const ActionIcon = PURPOSE_ICONS[purposeForTool(call.tool || "")];
                  const match = matchedCalls?.has(call.key);
                  const prefix = `${call.tool} · `;
                  const description =
                    call.command ||
                    (call.detail?.startsWith(prefix)
                      ? call.detail.slice(prefix.length)
                      : call.detail === call.tool
                        ? undefined
                        : call.detail);
                  return (
                    <li key={call.key}>
                      <button
                        type="button"
                        aria-pressed={selected === call.key}
                        data-harness-call={call.key}
                        data-harness-highlight={
                          match ? "match" : matchedCalls ? "muted" : undefined
                        }
                        onClick={() => onSelect(call.key)}
                        className={`flex w-full items-center gap-1.5 border-l-2 py-1.5 pl-2.5 pr-3 text-left text-xs ${match ? "border-violet-300 bg-violet-500/25 font-semibold text-white hover:bg-violet-500/35" : selected === call.key ? "border-transparent bg-surface-3 text-violet-200" : "border-transparent text-gray-300 hover:bg-surface-3"} ${matchedCalls && !match && selected !== call.key ? "opacity-[.35] focus-visible:opacity-100" : ""}`}
                      >
                        <ActionIcon size={13} className="shrink-0 text-gray-400" />
                        <span className="max-w-[45%] shrink-0 truncate" title={call.tool}>
                          {call.tool || t("detail.harnessSteps.toolCall")}
                        </span>
                        <span
                          className="min-w-0 flex-1 truncate font-mono text-gray-400"
                          title={description}
                        >
                          {description}
                        </span>
                        {call.status === "error" && (
                          <span className="shrink-0 text-rose-300">{t("common:status.error")}</span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>
    </section>
  );
}

function HarnessResponse({
  node,
  batches,
  selected,
  onSelect,
  highlight,
  matchedCalls,
  style,
}: {
  node: HarnessGraphNode;
  batches: HarnessBatch[];
  selected?: string;
  onSelect: (id: string) => void;
  highlight: HarnessHighlight;
  matchedCalls?: ReadonlySet<string>;
  style: React.CSSProperties;
}) {
  const { t } = useTranslation("sessions");
  const calls = batches.flatMap((batch) => batch.calls);
  const failures = calls.filter((call) => call.status === "error").length;
  return (
    <section
      aria-label={t("detail.harnessSteps.model")}
      data-node-id={node.key}
      data-node-kind="model"
      data-action-count={calls.length}
      data-harness-highlight={highlight}
      style={style}
      className={`absolute flex flex-col overflow-hidden rounded-xl border bg-surface-2 shadow-lg ${highlight === "match" ? "border-violet-200 ring-2 ring-violet-400" : "border-violet-400"} ${highlight === "muted" ? "opacity-30 focus-within:opacity-100" : ""}`}
    >
      <header
        className={`flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-border px-3 py-2.5 ${highlight === "match" ? "bg-violet-500/25" : ""}`}
      >
        <h3 className="flex items-center gap-2 text-sm font-medium text-gray-100">
          <BrainCircuit size={17} className="text-violet-300" />
          {t("detail.harnessSteps.model")}
        </h3>
        <div className="flex flex-wrap items-center gap-2 text-xs text-gray-400">
          {t("detail.dag.modelSteps", { count: node.modelResponses })}
          <span>{t("detail.dag.batchTotal", { count: calls.length })}</span>
          {failures > 0 && (
            <span className="text-rose-300">
              {t("detail.harnessGroupFailures", { count: failures })}
            </span>
          )}
        </div>
      </header>
      <div className="grid min-h-0 flex-1 grid-cols-2 divide-x divide-border">
        <HarnessBatchPane
          category="tools"
          batches={batches}
          selected={selected}
          onSelect={onSelect}
          matchedCalls={matchedCalls}
        />
        <HarnessBatchPane
          category="commands"
          batches={batches}
          selected={selected}
          onSelect={onSelect}
          matchedCalls={matchedCalls}
        />
      </div>
    </section>
  );
}

type HarnessReply = ReturnType<typeof buildHarnessTurns>[number];

function layoutHarnessTurn(turn: HarnessReply, latest: boolean, ownerId?: string) {
  const fullGraph = buildHarnessGraph(turn.steps, turn.agents, ownerId);
  if (!latest) {
    for (const node of fullGraph.nodes) {
      if (node.status === "working" && (node === fullGraph.nodes[0] || node.kind === "toolCall"))
        node.status = undefined;
    }
  }
  const transcriptReplies = turn.steps.flatMap((step) =>
    step.kind === "model" && step.message ? [step.message] : []
  );
  const finalReply = [...turn.steps]
    .reverse()
    .find((step) => step.kind === "turnEnd" && step.message)?.message;
  const conversation = {
    input: turn.prompt?.message,
    hasImage: turn.prompt?.hasImage,
    reply: [...new Set(finalReply ? [...transcriptReplies, finalReply] : transcriptReplies)].join(
      "\n\n"
    ),
  };
  const compact = compactHarnessGraph(fullGraph);
  const graph = summarizeHarnessResponse(overviewHarnessGraph(compact));
  const batches = harnessBatches(fullGraph);
  const nodeWidth = 220;
  const responseWidth = 520;
  const nodeHeight = 108;
  const responseHeight = batches.length ? 284 : 132;
  const hasResponse = graph.nodes.some((node) => node.modelResponses);
  const columnWidth = hasResponse ? responseWidth + 42 : nodeWidth + 50;
  const heightOf = (node: HarnessGraphNode) => (node.modelResponses ? responseHeight : nodeHeight);
  const laneCount = Math.max(...graph.nodes.map((node) => node.row), 0) + 1;
  const levels = Math.max(...graph.nodes.map((node) => node.column), 0) + 1;
  const levelCount = new Map<number, number>();
  const levelHeights = new Map<number, number>();
  for (const node of graph.nodes) {
    levelCount.set(node.column, (levelCount.get(node.column) || 0) + 1);
    levelHeights.set(node.column, Math.max(levelHeights.get(node.column) || 0, heightOf(node)));
  }
  let height = 20;
  const levelOffsets = Array.from({ length: levels }, (_, index) => {
    const offset = height;
    height += (levelHeights.get(index) || nodeHeight) + (index < levels - 1 ? 44 : 20);
    return offset;
  });
  const width = laneCount * columnWidth + 40;
  const position = (node: HarnessGraphNode) => ({
    x: ((laneCount - levelCount.get(node.column)!) / 2 + node.row + 0.5) * columnWidth + 20,
    y: levelOffsets[node.column]!,
  });
  const nodeMap = new Map(graph.nodes.map((node) => [node.key, node]));
  return {
    ...turn,
    conversation,
    fullGraph,
    compact,
    graph,
    batches,
    nodeMap,
    width,
    height,
    position,
    heightOf,
    nodeWidth,
    nodeHeight,
    responseWidth,
    responseHeight,
  };
}

type HarnessTurnLayout = ReturnType<typeof layoutHarnessTurn>;

function HarnessTurnGraph({
  layout,
  markerId,
  selected,
  highlightFor,
  matchedCalls,
  onSelect,
}: {
  layout: HarnessTurnLayout;
  markerId: string;
  selected?: string;
  highlightFor: (node: HarnessGraphNode) => HarnessHighlight;
  matchedCalls?: ReadonlySet<string>;
  onSelect: (id: string) => void;
}) {
  const { t } = useTranslation("sessions");
  const {
    graph,
    batches,
    agents,
    nodeMap,
    width,
    height,
    position,
    heightOf,
    nodeWidth,
    nodeHeight,
    responseWidth,
    responseHeight,
  } = layout;
  return (
    <div style={{ width, height }} className="relative mx-auto">
      <svg
        width={width}
        height={height}
        className="absolute inset-0 pointer-events-none"
        aria-label={t("detail.dag.dependencies")}
      >
        {graph.edges.map((edge) => {
          const fromNode = nodeMap.get(edge.from)!;
          const toNode = nodeMap.get(edge.to)!;
          const from = position(fromNode);
          const to = position(toNode);
          const x = from.x;
          const y = from.y + heightOf(fromNode);
          const color = HARNESS_COLORS[edge.branch % HARNESS_COLORS.length];
          const fromHighlight = highlightFor(fromNode);
          const toHighlight = highlightFor(toNode);
          const matched = fromHighlight === "match" || toHighlight === "match";
          return (
            <g
              key={`${edge.from}-${edge.to}-${edge.kind}`}
              data-edge-from={edge.from}
              data-edge-to={edge.to}
              data-edge-kind={edge.kind}
              opacity={fromHighlight === "muted" && toHighlight === "muted" ? 0.14 : 1}
            >
              <path
                d={`M${x},${y} C${x},${y + 25} ${to.x},${to.y - 25} ${to.x},${to.y - 4}`}
                fill="none"
                stroke={color}
                strokeWidth={matched ? 2.4 : 1.6}
                strokeDasharray={edge.kind === "react" ? "5 4" : undefined}
                markerEnd={`url(#${markerId}-${edge.branch % HARNESS_COLORS.length})`}
              />
              {edge.kind === "react" && (
                <text x={x + 8} y={y + 24} fill={color} fontSize="10">
                  ReAct ↻
                </text>
              )}
            </g>
          );
        })}
      </svg>
      {graph.nodes.map((node) => {
        const point = position(node);
        const highlight = highlightFor(node);
        const isRoot = node.key === layout.fullGraph.nodes[0]?.key;
        const { input, reply, hasImage } = layout.conversation;
        if (node.modelResponses) {
          return (
            <HarnessResponse
              key={node.key}
              node={node}
              batches={batches}
              selected={selected}
              onSelect={onSelect}
              highlight={highlight}
              matchedCalls={matchedCalls}
              style={{
                left: point.x - responseWidth / 2,
                top: point.y,
                width: responseWidth,
                height: responseHeight,
              }}
            />
          );
        }
        const color = HARNESS_COLORS[node.branch % HARNESS_COLORS.length];
        const Icon = node.agentId
          ? Bot
          : node.tool
            ? PURPOSE_ICONS[purposeForTool(node.tool)]
            : node.kind === "model"
              ? BrainCircuit
              : node.kind === "prompt"
                ? MessageSquare
                : GitBranch;
        const failed =
          node.kind === "toolError" ||
          node.kind === "error" ||
          node.status === "error" ||
          !!node.evidence?.some((item) => item.type === "PostToolUseFailure");
        return (
          <button
            type="button"
            key={node.key}
            data-node-id={node.key}
            data-node-kind={node.kind}
            data-turn-conversation={isRoot || undefined}
            data-tool-group={node.callCount}
            data-tool-failures={node.failureCount}
            data-harness-highlight={highlight}
            aria-pressed={selected === node.key}
            onClick={() => onSelect(node.key)}
            className={`absolute rounded-xl border p-3 text-left shadow-lg ${highlight === "match" ? "bg-violet-950 ring-2 ring-violet-400" : "bg-surface-2"} ${highlight === "muted" && selected !== node.key ? "opacity-30 focus-visible:opacity-100" : ""} ${node.status === "working" && !highlight ? "animate-pulse" : ""} ${selected === node.key ? "ring-2 ring-violet-400" : ""}`}
            style={{
              left: point.x - nodeWidth / 2,
              top: point.y,
              width: nodeWidth,
              height: nodeHeight,
              borderColor: failed ? "#fb7185" : highlight === "match" ? "#ddd6fe" : color,
            }}
          >
            <span className="flex items-center gap-2 text-xs font-medium text-gray-100">
              <Icon size={16} style={{ color }} />
              <span>
                {node.agentId
                  ? agents.find((agent) => agent.id === node.agentId)?.type === "main"
                    ? t("detail.harnessMain")
                    : t("detail.dag.subagent")
                  : node.members && (node.callCount || 0) > 1
                    ? t(`detail.harnessToolPurposes.${purposeForTool(node.tool || "")}`)
                    : isRoot
                      ? t("detail.harnessMain")
                      : t(`detail.harnessSteps.${node.kind}`)}
              </span>
              {node.iteration && (
                <span className="ml-auto text-violet-300">↻ {node.iteration}</span>
              )}
            </span>
            {isRoot ? (
              <span className="mt-2 block space-y-1 text-[11px] text-gray-300">
                <span className="block truncate" data-turn-input>
                  <span className="mr-1 text-violet-300">{t("detail.dag.turnInput")}</span>
                  {input ||
                    t(hasImage ? "detail.dag.turnAttachment" : "detail.dag.turnInputMissing")}
                </span>
                <span className="block truncate" data-turn-reply>
                  <span className="mr-1 text-violet-300">{t("detail.dag.turnReply")}</span>
                  {reply || t("detail.dag.turnReplyMissing")}
                </span>
              </span>
            ) : (
              <>
                <span className="mt-2 block truncate text-xs text-gray-400">
                  {node.members && (node.callCount || 0) > 1
                    ? t("detail.dag.groupCalls", { count: node.callCount })
                    : node.skill
                      ? `${t("detail.harnessToolPurposes.skill")} · ${node.skill}`
                      : node.mcp
                        ? `MCP · ${node.mcp.server} / ${node.mcp.method}`
                        : node.tool || node.detail || t("detail.harnessMain")}
                </span>
                <span className="mt-1 block truncate text-[10px] text-violet-300">
                  {node.evidence
                    ?.map((item) => item.type)
                    .filter((type, i, types) => types.indexOf(type) === i)
                    .join(" · ") ||
                    node.contextSource ||
                    (node.mcp
                      ? "MCP"
                      : node.tool && purposeForTool(node.tool) === "skill"
                        ? t(node.skillRead ? "detail.dag.skillRead" : "detail.dag.skillRequested")
                        : "")}
                </span>
              </>
            )}
            <span
              className={`mt-1 block text-[10px] ${failed ? "text-rose-300" : "text-gray-500"}`}
            >
              {(node.status
                ? t(`common:status.${node.status}`, { defaultValue: node.status })
                : undefined) ||
                (node.tool
                  ? t(`detail.harnessToolPurposes.${purposeForTool(node.tool)}`)
                  : node.timestamp
                    ? formatDateTime(node.timestamp)
                    : "")}
            </span>
          </button>
        );
      })}
    </div>
  );
}

const TURN_HEADER_HEIGHT = 38;
const TURN_GAP = 34;

function harnessViewLens(layout: HarnessTurnLayout, filter: string, purpose: string) {
  const { compact, nodeMap, batches } = layout;
  const calls = batches.flatMap((batch) => batch.calls);
  const matches = (node: HarnessGraphNode) => {
    if (filter === "react") return node.kind === "model" || !!node.iteration;
    if (filter === "tools") return node.kind === "toolCall";
    if (filter === "agents")
      return (
        (!!node.agentId && node.key !== layout.fullGraph.nodes[0]?.key) ||
        (node.kind === "toolCall" && purposeForTool(node.tool || "") === "agent")
      );
    if (filter === "hooks") return !!node.evidence?.some((item) => item.hook);
    if (filter === "skills")
      return node.kind === "toolCall" && !!node.tool && purposeForTool(node.tool) === "skill";
    if (filter === "mcp") return !!node.mcp || (!!node.tool && purposeForTool(node.tool) === "mcp");
    if (filter === "sandbox")
      return TOOL_STEPS.has(node.kind) || !!Object.keys(node.context || {}).length;
    if (filter === "approvals") return node.kind === "approval";
    if (filter === "harness")
      return !!node.evidence?.length || !!node.contextSource || node.kind === "notice";
    if (filter === "errors")
      return (
        node.kind === "toolError" ||
        node.kind === "error" ||
        node.status === "error" ||
        !!node.evidence?.some((item) => item.type === "PostToolUseFailure")
      );
    return true;
  };
  const candidates = filter === "all" ? [] : compact.nodes.filter(matches);
  const categories = [
    ...new Set(candidates.flatMap((node) => (node.tool ? [purposeForTool(node.tool)] : []))),
  ];
  const inspected = candidates.filter(
    (node) => purpose === "all" || (!!node.tool && purposeForTool(node.tool) === purpose)
  );
  const inspectedIds = new Set(inspected.map((node) => node.key));
  const matchedFacts = inspected.flatMap((node) => node.members?.filter(matches) || [node]);
  const matchedCallIds = new Set(
    matchedFacts.flatMap((node) => (node.callId ? [node.callId] : []))
  );
  const matchedFactKeys = new Set(matchedFacts.map((node) => node.key));
  const matchedCalls = new Set(
    calls
      .filter(
        (call) =>
          matchedFactKeys.has(call.key) || (!!call.callId && matchedCallIds.has(call.callId))
      )
      .map((call) => call.key)
  );
  const responseHighlighted =
    matchedCalls.size > 0 ||
    inspected.some((node) => !nodeMap.has(node.key) || node.kind === "model");
  const highlightFor = (node: HarnessGraphNode): HarnessHighlight =>
    filter === "all"
      ? undefined
      : inspectedIds.has(node.key) || (node.modelResponses && responseHighlighted)
        ? "match"
        : "muted";
  return { categories, inspected, highlightFor, matchedCalls };
}

function HarnessDag({
  turns,
  ownerId,
  onSelectAgent,
}: {
  turns: HarnessReply[];
  ownerId?: string;
  onSelectAgent: (id: string) => void;
}) {
  const { t } = useTranslation("sessions");
  const [filter, setFilter] = useState("all");
  const [purpose, setPurpose] = useState("all");
  const [selection, setSelected] = useState<{ turn: string; id: string }>();
  const [zoom, setZoom] = useState(1);
  const markerId = useId();
  const canvas = useRef<HTMLDivElement>(null);
  const detailsPanel = useRef<HTMLElement>(null);
  const evidenceDetails = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; left: number; top: number } | undefined>(undefined);
  const multiple = turns.length > 1;
  const headerHeight = multiple ? TURN_HEADER_HEIGHT : 0;
  const { layouts, width, height } = useMemo(() => {
    let start = 0;
    const layouts = turns.map((turn, index) => {
      const layout = layoutHarnessTurn(turn, index === turns.length - 1, ownerId);
      const size = headerHeight + layout.height + (index < turns.length - 1 ? TURN_GAP : 0);
      const positioned = { ...layout, start, size };
      start += size;
      return positioned;
    });
    return { layouts, width: Math.max(...layouts.map((layout) => layout.width)), height: start };
  }, [turns, ownerId, headerHeight]);
  const latest = layouts[layouts.length - 1]!;
  const [activeTurn, setActiveTurn] = useState(latest.key);
  const current = layouts.find((layout) => layout.key === activeTurn) || latest;
  const activeIndex = layouts.indexOf(current);
  const anchor = useRef<
    { key: string; offset: number; latest: string; zoom: number; width: number } | undefined
  >(undefined);

  useLayoutEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const previous = anchor.current;
    const followLatest =
      !previous || (previous.key === previous.latest && previous.latest !== latest.key);
    const target = followLatest
      ? latest
      : layouts.find((layout) => layout.key === previous.key) || layouts[0]!;
    const offset =
      !followLatest && target.key === previous?.key
        ? Math.min(previous.offset, target.size - 1)
        : 0;
    const center = Math.max(0, (width * zoom - el.clientWidth) / 2);
    if (!previous || previous.zoom !== zoom || previous.width !== width || followLatest) {
      const oldCenter = previous
        ? Math.max(0, (previous.width * previous.zoom - el.clientWidth) / 2)
        : 0;
      el.scrollLeft = followLatest
        ? center
        : center + ((el.scrollLeft - oldCenter) * zoom) / (previous?.zoom || 1);
    }
    const top = (target.start + offset) * zoom;
    if (Math.abs(el.scrollTop - top) > 1) el.scrollTop = top;
    if (previous && previous.key !== target.key) setSelected(undefined);
    anchor.current = { key: target.key, offset, latest: latest.key, zoom, width };
    setActiveTurn(target.key);
  }, [layouts, latest, width, zoom]);

  function recordPosition(el: HTMLDivElement) {
    const top = el.scrollTop / zoom;
    let index = layouts.length - 1;
    while (index > 0 && layouts[index]!.start > top + 1) index--;
    const target = layouts[index]!;
    if (anchor.current?.key !== target.key) setSelected(undefined);
    anchor.current = {
      key: target.key,
      offset: Math.max(0, top - target.start),
      latest: latest.key,
      zoom,
      width,
    };
    setActiveTurn(target.key);
  }

  function jumpTo(index: number) {
    const target = layouts[Math.max(0, Math.min(layouts.length - 1, index))]!;
    const el = canvas.current;
    if (!el) return;
    if (anchor.current?.key !== target.key) setSelected(undefined);
    el.scrollTop = target.start * zoom;
    el.scrollLeft = Math.max(0, (width * zoom - el.clientWidth) / 2);
    anchor.current = { key: target.key, offset: 0, latest: latest.key, zoom, width };
    setActiveTurn(target.key);
  }

  const { batches } = current;
  const batchByParent = new Map(batches.map((batch) => [batch.parent, batch]));
  const [toolCategory, setToolCategory] = useState<string>();
  const calls = batches.flatMap((batch) => batch.calls);
  const commandCount = batches.reduce((total, batch) => total + batch.commands.length, 0);
  const failures = calls.filter((node) => node.status === "error").length;
  const toolsByPurpose = [...new Set(calls.map((node) => purposeForTool(node.tool || "")))];
  const evidence = selection && layouts.find((layout) => layout.key === selection.turn);
  const active =
    evidence &&
    (evidence.compact.nodes.find((node) => node.key === selection?.id) ||
      evidence.fullGraph.nodes.find((node) => node.key === selection?.id));
  const selected = selection?.turn === current.key ? selection.id : undefined;
  const turnConversation =
    active && active.key === evidence?.fullGraph.nodes[0]?.key ? evidence.conversation : undefined;
  const lenses = useMemo(
    () => layouts.map((layout) => harnessViewLens(layout, filter, purpose)),
    [layouts, filter, purpose]
  );
  const { categories, inspected } = lenses[activeIndex]!;
  const matching = lenses.flatMap((lens, index) => {
    const calls = layouts[index]!.batches.flatMap((batch) => batch.calls);
    const concreteCalls = calls.filter((call) => lens.matchedCalls.has(call.key));
    const nodes =
      filter === "tools"
        ? calls
        : (filter === "skills" || filter === "mcp") && concreteCalls.length
          ? concreteCalls
          : lens.inspected;
    return nodes.map((node) => ({ index, key: node.key }));
  });
  const matchCount = matching.filter((match) => match.index === activeIndex).length;
  const otherMatchingTurns = new Set(
    matching.filter((item) => item.index !== activeIndex).map((item) => item.index)
  );
  const located = useRef<{ filter: string; purpose: string; key: string }>(undefined);
  const [railPreview, setRailPreview] = useState<{ index: number; top: number; left: number }>();
  const locateMatch = (direction: -1 | 0 | 1 = 0) => {
    if (!matching.length) return;
    const previous = located.current;
    const last =
      previous?.filter === filter && previous.purpose === purpose
        ? matching.findIndex((item) => item.index === activeIndex && item.key === previous.key)
        : -1;
    const next =
      last >= 0 && direction !== 0
        ? matching[(last + direction + matching.length) % matching.length]
        : direction < 0
          ? ([...matching].reverse().find((item) => item.index < activeIndex) ??
            matching[matching.length - 1])
          : (matching.find((item) => item.index >= activeIndex + (direction > 0 ? 1 : 0)) ??
            matching[0]);
    if (!next) return;
    located.current = { filter, purpose, key: next.key };
    if (next.index !== activeIndex) jumpTo(next.index);
    setSelected({ id: next.key, turn: layouts[next.index]!.key });
    requestAnimationFrame(() => {
      const viewport = canvas.current;
      const section = viewport?.querySelector<HTMLElement>(
        '[data-harness-turn="' + (next.index + 1) + '"]'
      );
      const call = Array.from(
        section?.querySelectorAll<HTMLElement>("[data-harness-call]") ?? []
      ).find((element) => element.dataset.harnessCall === next.key);
      const direct = Array.from(
        section?.querySelectorAll<HTMLElement>("[data-node-id]") ?? []
      ).find((element) => element.dataset.nodeId === next.key);
      const node =
        call?.closest<HTMLElement>("[data-node-id]") ??
        direct ??
        section?.querySelector<HTMLElement>('[data-node-id][data-harness-highlight="match"]');
      if (!viewport || !node) {
        detailsPanel.current?.scrollIntoView?.({ block: "nearest" });
        return;
      }
      const area = viewport.getBoundingClientRect();
      const target = node.getBoundingClientRect();
      if (target.top < area.top + 12 || target.bottom > area.bottom - 12) {
        const top = viewport.scrollTop + target.top - area.top - 16;
        viewport.scrollTop = Math.max(layouts[next.index]!.start * zoom, top);
      }
      if (target.left < area.left || target.right > area.right) {
        viewport.scrollLeft += (target.left + target.right - area.left - area.right) / 2;
      }
      const pane = call?.closest<HTMLElement>("[data-batch-pane]");
      if (call && pane) {
        pane.scrollTop +=
          call.getBoundingClientRect().top - pane.getBoundingClientRect().top - 26 * zoom;
      }
    });
  };
  const selectEvidence = (id: string, turn = current.key) => {
    setSelected({ id, turn });
    requestAnimationFrame(() => evidenceDetails.current?.scrollIntoView?.({ block: "nearest" }));
  };
  const turnLabel = (index: number) =>
    t("detail.dag.turnNumber", { number: index + 1, total: layouts.length });
  const turnPreview =
    current.prompt?.detail || (!current.prompt ? t("detail.dag.turnWithoutPrompt") : undefined);
  const pointerTurn = (event: React.PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const index = Math.min(
      layouts.length - 1,
      Math.max(
        0,
        Math.floor(((event.clientY - rect.top) * layouts.length) / Math.max(1, rect.height))
      )
    );
    setRailPreview({
      index,
      left: Math.min(rect.right + 12, Math.max(8, window.innerWidth - 344)),
      top: Math.max(8, Math.min(event.clientY - 20, window.innerHeight - 200)),
    });
    return index;
  };
  const previewConversation = railPreview && layouts[railPreview.index]?.conversation;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap justify-between gap-3">
        <div
          role="tablist"
          aria-label={t("detail.dag.filters")}
          className="flex flex-wrap gap-1 rounded-lg bg-surface-2 p-1"
        >
          {[
            "all",
            "react",
            "tools",
            "agents",
            "hooks",
            "skills",
            "mcp",
            "sandbox",
            "approvals",
            "harness",
            "errors",
          ].map((tab) => (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={filter === tab}
              onClick={() => {
                setFilter(tab);
                setPurpose("all");
                setSelected(undefined);
              }}
              className={`rounded-md border px-3 py-1.5 text-xs font-medium ${filter === tab ? "border-violet-400/70 bg-violet-500/25 text-violet-50" : "border-transparent text-gray-400 hover:bg-surface-3 hover:text-gray-100"}`}
            >
              {t(`detail.dag.${tab}`)}
              {tab === "tools" && (
                <span aria-hidden="true" className="ml-1.5 font-mono text-gray-500">
                  {calls.length}
                </span>
              )}
              {tab === "errors" && failures > 0 && (
                <span aria-hidden="true" className="ml-1.5 font-mono text-rose-300">
                  {failures}
                </span>
              )}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className="btn-ghost text-xs"
            onClick={() =>
              setZoom(
                Math.min(
                  1,
                  (canvas.current?.clientWidth || 1000) / current.width,
                  520 / (headerHeight + current.height)
                )
              )
            }
          >
            {t(multiple ? "detail.dag.fitTurn" : "detail.dag.fit")}
          </button>
          <button
            type="button"
            className="btn-ghost"
            aria-label={t("detail.dag.zoomOut")}
            onClick={() => setZoom((value) => Math.max(0.1, value - 0.15))}
          >
            −
          </button>
          <button type="button" className="btn-ghost text-xs" onClick={() => setZoom(1)}>
            {Math.round(zoom * 100)}%
          </button>
          <button
            type="button"
            className="btn-ghost"
            aria-label={t("detail.dag.zoomIn")}
            onClick={() => setZoom((value) => Math.min(1.6, value + 0.15))}
          >
            +
          </button>
        </div>
      </div>
      <div className="flex min-h-7 items-center justify-between gap-3 text-xs">
        <div className="flex min-w-0 items-center gap-2">
          {multiple ? (
            <>
              <span
                className="h-2 w-2 shrink-0 rounded-full"
                style={{ backgroundColor: HARNESS_COLORS[activeIndex % HARNESS_COLORS.length] }}
              />
              <span className="shrink-0 font-medium text-gray-200">{turnLabel(activeIndex)}</span>
              {turnPreview && (
                <span className="min-w-0 truncate text-gray-400" title={turnPreview}>
                  {turnPreview}
                </span>
              )}
            </>
          ) : (
            filter === "all" && (
              <span className="text-gray-400">
                {t("detail.dag.loadedCalls", { count: calls.length })}
              </span>
            )
          )}
        </div>
        {filter !== "all" && (
          <div className="flex shrink-0 items-center gap-2" role="status">
            <span className={matchCount ? "font-medium text-violet-200" : "text-gray-400"}>
              {matchCount
                ? t("detail.dag.matchedRecords", { count: matchCount })
                : otherMatchingTurns.size
                  ? t("detail.dag.matchesInOtherTurns", { count: otherMatchingTurns.size })
                  : t("detail.dag.noMatchingRecords")}
            </span>
            {(matchCount > 0 || otherMatchingTurns.size > 0) && (
              <div className="inline-flex items-center gap-1">
                <button
                  type="button"
                  className="btn-ghost px-1.5 py-1"
                  title={t("detail.dag.previousMatch")}
                  aria-label={t("detail.dag.previousMatch")}
                  disabled={matching.length < 2}
                  onClick={() => locateMatch(-1)}
                >
                  <ChevronUp size={14} />
                </button>
                <button
                  type="button"
                  className="inline-flex items-center gap-1 rounded-md border border-violet-400/40 px-2 py-1 text-violet-200 hover:bg-violet-500/20"
                  onClick={() => locateMatch()}
                >
                  <Crosshair size={13} /> {t("detail.dag.locateMatch")}
                </button>
                <button
                  type="button"
                  className="btn-ghost px-1.5 py-1"
                  title={t("detail.dag.nextMatch")}
                  aria-label={t("detail.dag.nextMatch")}
                  disabled={matching.length < 2}
                  onClick={() => locateMatch(1)}
                >
                  <ChevronDown size={14} />
                </button>
              </div>
            )}
          </div>
        )}
      </div>
      <div
        className={`grid min-w-0 overflow-hidden rounded-xl border border-border bg-[#0d0e16] ${multiple ? "grid-cols-[28px_minmax(0,1fr)]" : "grid-cols-1"}`}
      >
        {multiple && (
          <div className="flex min-h-0 border-r border-border bg-surface-2 px-2 py-2">
            <div
              role="slider"
              aria-label={t("detail.dag.turns")}
              aria-orientation="vertical"
              aria-controls={`${markerId}-canvas`}
              aria-valuemin={1}
              aria-valuemax={layouts.length}
              aria-valuenow={activeIndex + 1}
              aria-valuetext={[turnLabel(activeIndex), turnPreview].filter(Boolean).join(" · ")}
              tabIndex={0}
              className="flex min-h-0 w-full cursor-ns-resize touch-none flex-col overflow-hidden rounded-full bg-surface-3 outline-none focus-visible:ring-2 focus-visible:ring-violet-300"
              onPointerDown={(event) => {
                if (event.button !== 0) return;
                event.preventDefault();
                event.currentTarget.focus({ preventScroll: true });
                event.currentTarget.setPointerCapture?.(event.pointerId);
                jumpTo(pointerTurn(event));
              }}
              onPointerMove={(event) => {
                const index = pointerTurn(event);
                if (event.currentTarget.hasPointerCapture?.(event.pointerId)) jumpTo(index);
              }}
              onPointerLeave={() => setRailPreview(undefined)}
              onPointerCancel={() => setRailPreview(undefined)}
              onBlur={() => setRailPreview(undefined)}
              onKeyDown={(event) => {
                const target = {
                  ArrowUp: activeIndex - 1,
                  ArrowLeft: activeIndex - 1,
                  ArrowDown: activeIndex + 1,
                  ArrowRight: activeIndex + 1,
                  Home: 0,
                  End: layouts.length - 1,
                  PageUp: activeIndex - 5,
                  PageDown: activeIndex + 5,
                }[event.key];
                if (target !== undefined) {
                  event.preventDefault();
                  jumpTo(target);
                }
              }}
            >
              {layouts.map((layout, index) => (
                <span
                  key={layout.key}
                  aria-hidden="true"
                  data-turn-segment={index + 1}
                  data-active={index === activeIndex || undefined}
                  className="flex-1 border-b border-[#0d0e16] last:border-b-0"
                  style={{
                    opacity: index === activeIndex ? 1 : 0.52,
                    backgroundColor: HARNESS_COLORS[index % HARNESS_COLORS.length],
                  }}
                />
              ))}
            </div>
          </div>
        )}
        <div
          id={`${markerId}-canvas`}
          className="min-w-0 max-h-[65vh] overflow-auto overscroll-contain [overflow-anchor:none]"
          role="region"
          aria-label={t("detail.dag.graph")}
          tabIndex={0}
          ref={canvas}
          onScroll={(event) => recordPosition(event.currentTarget)}
          onPointerDown={(event) => {
            if (
              event.button !== 0 ||
              (event.target as Element).closest("button, [data-batch-pane]")
            )
              return;
            const element = event.currentTarget;
            drag.current = {
              x: event.clientX,
              y: event.clientY,
              left: element.scrollLeft,
              top: element.scrollTop,
            };
            element.setPointerCapture?.(event.pointerId);
          }}
          onPointerMove={(event) => {
            if (!drag.current) return;
            event.currentTarget.scrollLeft = drag.current.left - (event.clientX - drag.current.x);
            event.currentTarget.scrollTop = drag.current.top - (event.clientY - drag.current.y);
          }}
          onPointerUp={() => {
            drag.current = undefined;
          }}
          onPointerCancel={() => {
            drag.current = undefined;
          }}
        >
          <div
            style={{
              width: width * zoom,
              height: Math.max(260, height * zoom),
              position: "relative",
              overflow: "clip",
              marginInline: "auto",
            }}
          >
            <div
              className="relative"
              style={{
                width,
                height,
                transform: `scale(${zoom})`,
                transformOrigin: "top left",
                backgroundImage: "radial-gradient(#252735 1px, transparent 1px)",
                backgroundSize: "20px 20px",
              }}
            >
              <svg width="0" height="0" className="absolute" aria-hidden="true">
                <defs>
                  {HARNESS_COLORS.map((color, index) => (
                    <marker
                      key={color}
                      id={`${markerId}-${index}`}
                      markerWidth="8"
                      markerHeight="8"
                      refX="7"
                      refY="4"
                      orient="auto"
                    >
                      <path d="M0,0 L8,4 L0,8 z" fill={color} />
                    </marker>
                  ))}
                </defs>
              </svg>
              {multiple && (
                <svg
                  width={width}
                  height={height}
                  className="pointer-events-none absolute inset-0"
                  aria-label={t("detail.dag.turnOrder")}
                >
                  {layouts.slice(0, -1).map((layout, index) => {
                    const next = layouts[index + 1]!;
                    const tail =
                      [...layout.graph.nodes]
                        .reverse()
                        .find((node) => ["turnEnd", "interrupted", "end"].includes(node.kind)) ||
                      [...layout.graph.nodes]
                        .reverse()
                        .find((node) => node.kind === "model" || node.kind === "prompt") ||
                      layout.graph.nodes[0]!;
                    const source = layout.position(tail);
                    const destination = next.position(next.graph.nodes[0]!);
                    const x1 = source.x + (width - layout.width) / 2;
                    const x2 = destination.x + (width - next.width) / 2;
                    const y1 = layout.start + headerHeight + source.y + layout.heightOf(tail);
                    const y2 = next.start + headerHeight + destination.y - 5;
                    const bend = next.start - TURN_GAP / 2;
                    const color = (index + 1) % HARNESS_COLORS.length;
                    return (
                      <path
                        key={layout.key}
                        data-edge-kind="turn-order"
                        d={`M${x1},${y1} C${x1},${bend} ${x2},${bend} ${x2},${y2}`}
                        fill="none"
                        stroke={HARNESS_COLORS[color]}
                        strokeWidth="1.5"
                        strokeDasharray="4 6"
                        markerEnd={`url(#${markerId}-${color})`}
                      />
                    );
                  })}
                </svg>
              )}
              {layouts.map((layout, index) => (
                <section
                  key={layout.key}
                  data-harness-turn={index + 1}
                  aria-current={index === activeIndex || undefined}
                  aria-label={turnLabel(index)}
                  className="relative"
                  style={{ height: layout.size }}
                >
                  {multiple && (
                    <div
                      className="flex items-center justify-center"
                      style={{ height: headerHeight }}
                    >
                      <span
                        className="rounded-full border bg-surface-2 px-3 py-1 text-xs font-medium text-gray-200"
                        style={{ borderColor: HARNESS_COLORS[index % HARNESS_COLORS.length] }}
                      >
                        {turnLabel(index)}
                      </span>
                    </div>
                  )}
                  <HarnessTurnGraph
                    layout={layout}
                    markerId={markerId}
                    selected={selection?.turn === layout.key ? selection.id : undefined}
                    highlightFor={lenses[index]!.highlightFor}
                    matchedCalls={
                      filter !== "all" && filter !== "react"
                        ? lenses[index]!.matchedCalls
                        : undefined
                    }
                    onSelect={(id) => selectEvidence(id, layout.key)}
                  />
                </section>
              ))}
            </div>
          </div>
          {multiple && (
            <div
              aria-hidden="true"
              style={{ height: `max(0px, calc(65vh - ${latest.size * zoom}px))` }}
            />
          )}
        </div>
      </div>
      {railPreview && previewConversation && (
        <div
          role="tooltip"
          className="pointer-events-none fixed z-50 w-80 max-w-[calc(100vw-16px)] space-y-2 rounded-lg border border-violet-400/35 bg-surface-2 p-3 text-xs shadow-xl"
          style={{ top: railPreview.top, left: railPreview.left }}
        >
          <p className="font-semibold text-violet-200">{turnLabel(railPreview.index)}</p>
          <p className="line-clamp-2 break-words text-gray-200">
            {t("detail.dag.turnInput")} ·{" "}
            {previewConversation.input || t("detail.dag.turnWithoutPrompt")}
          </p>
          <p className="line-clamp-3 break-words text-gray-300">
            {t("detail.dag.turnReply")} ·{" "}
            {previewConversation.reply || t("detail.dag.turnReplyMissing")}
          </p>
        </div>
      )}
      {filter === "tools" ? (
        <section
          ref={detailsPanel}
          role="tabpanel"
          aria-label={t("detail.dag.tools")}
          className="rounded-xl border border-border bg-surface-2 p-4 space-y-3"
        >
          <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-gray-400">
            <span>{t("detail.dag.loadedCalls", { count: calls.length })}</span>
            <span>{t("detail.dag.commandCount", { count: commandCount })}</span>
            <span>{t("detail.harnessGroupFailures", { count: failures })}</span>
          </div>
          {toolsByPurpose.map((category) => {
            const rows = calls.filter((node) => purposeForTool(node.tool || "") === category);
            const Icon = PURPOSE_ICONS[category];
            return (
              <details
                key={category}
                open={toolCategory === category}
                className="rounded-lg border border-border"
              >
                <summary
                  className="flex cursor-pointer items-center gap-2 px-3 py-2.5 text-sm text-gray-300"
                  onClick={(event) => {
                    event.preventDefault();
                    setToolCategory((current) => (current === category ? undefined : category));
                  }}
                >
                  <Icon size={15} />
                  <span>{t(`detail.harnessToolPurposes.${category}`)}</span>
                  <span className="ml-auto text-xs font-mono text-gray-400">
                    {t("detail.harnessGroupCalls", { count: rows.length })}
                  </span>
                </summary>
                <div className="max-h-80 overflow-auto border-t border-border">
                  {rows.map((node, index) => (
                    <button
                      type="button"
                      key={node.key}
                      onClick={() => selectEvidence(node.key)}
                      className="grid w-full grid-cols-[2rem_minmax(0,1fr)_auto] gap-3 border-b border-border px-3 py-2 text-left last:border-0 hover:bg-white/5"
                    >
                      <span className="text-xs font-mono text-gray-500">{index + 1}</span>
                      <span className="min-w-0">
                        <span className="block text-xs text-gray-300">{node.tool}</span>
                        <span className="mt-1 block truncate text-xs text-gray-500">
                          {node.detail}
                        </span>
                      </span>
                      <span
                        className={`text-[11px] ${node.status === "error" ? "text-rose-300" : "text-gray-500"}`}
                      >
                        {node.status
                          ? t(`common:status.${node.status}`, { defaultValue: node.status })
                          : t("detail.dag.unknown")}
                      </span>
                    </button>
                  ))}
                </div>
              </details>
            );
          })}
        </section>
      ) : filter !== "all" ? (
        <section
          ref={detailsPanel}
          role="tabpanel"
          aria-label={t(`detail.dag.${filter}`)}
          className="space-y-2 rounded-xl border border-border bg-surface-2 p-3"
        >
          <h3 className="text-sm font-medium text-gray-200">{t(`detail.dag.${filter}`)}</h3>
          {categories.length > 0 && (
            <div
              className="flex flex-wrap gap-2"
              role="group"
              aria-label={t("detail.dag.categories")}
            >
              <button
                className={`rounded-full border px-3 py-1 text-xs ${purpose === "all" ? "border-violet-400 text-violet-200" : "border-border text-gray-400"}`}
                onClick={() => setPurpose("all")}
              >
                {t("detail.dag.all")}
              </button>
              {categories.map((category) => {
                const Icon = PURPOSE_ICONS[category];
                return (
                  <button
                    key={category}
                    aria-pressed={purpose === category}
                    onClick={() => setPurpose(category)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs ${purpose === category ? "border-violet-400 text-violet-200" : "border-border text-gray-400"}`}
                  >
                    <Icon size={13} />
                    {t(`detail.harnessToolPurposes.${category}`)}
                  </button>
                );
              })}
            </div>
          )}

          <div className="max-h-72 overflow-auto overscroll-contain divide-y divide-border">
            {inspected.length === 0 && (
              <p className="py-2 text-xs text-gray-400">{t("detail.dag.noMatchingRecords")}</p>
            )}
            {inspected.map((node) => {
              const batch = batchByParent.get(node.key);
              const Icon = node.tool
                ? PURPOSE_ICONS[purposeForTool(node.tool)]
                : node.kind === "model"
                  ? BrainCircuit
                  : node.agentId
                    ? Bot
                    : GitBranch;
              return (
                <button
                  type="button"
                  key={node.key}
                  data-detail-id={node.key}
                  data-detail-kind={node.kind}
                  data-tool-group={node.callCount}
                  data-tool-failures={node.failureCount}
                  data-batch-number={batch?.number}
                  aria-pressed={selected === node.key}
                  onClick={() => selectEvidence(node.key)}
                  className={`flex w-full flex-wrap items-center gap-x-3 gap-y-1 px-2 py-2 text-left text-xs hover:bg-surface-3 ${selected === node.key ? "bg-surface-3 text-violet-200" : "text-gray-300"}`}
                >
                  <Icon size={14} className="shrink-0 text-violet-300" />
                  <span className="font-medium">
                    {batch
                      ? t("detail.dag.batchNumber", { number: batch.number })
                      : node.tool || t(`detail.harnessSteps.${node.kind}`)}
                  </span>
                  {node.iteration && (
                    <span className="text-violet-300">ReAct ↻ {node.iteration}</span>
                  )}
                  <span className="min-w-0 break-words text-gray-400">
                    {node.mcp
                      ? `${node.mcp.server} / ${node.mcp.method}`
                      : node.skill ||
                        node.detail ||
                        (batch ? t("detail.harnessSteps.model") : undefined)}
                  </span>
                  {node.contextSource && (
                    <span className="text-gray-400">{node.contextSource}</span>
                  )}
                  {!!node.evidence?.length && (
                    <span className="min-w-0 truncate text-gray-400">
                      {[...new Set(node.evidence.map((item) => item.type))].join(" · ")}
                    </span>
                  )}
                  {node.callCount && (
                    <span className="ml-auto text-gray-400">
                      {t("detail.dag.groupCalls", { count: node.callCount })}
                    </span>
                  )}
                  {(node.failureCount || node.status === "error") && (
                    <span className="text-rose-300">
                      {t("detail.harnessGroupFailures", { count: node.failureCount || 1 })}
                    </span>
                  )}
                  {filter === "react" && (
                    <span className="ml-auto flex flex-wrap gap-x-3 text-gray-400">
                      <span className="text-gray-200">
                        {t("detail.dag.batchTotal", { count: batch?.calls.length || 0 })}
                      </span>
                      {batch && (
                        <>
                          <span>
                            {t("detail.dag.nonCommandTools")} {batch.tools.length}
                          </span>
                          <span>
                            {t("detail.dag.commands")} {batch.commands.length}
                          </span>
                        </>
                      )}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </section>
      ) : null}
      {active && (
        <div
          ref={evidenceDetails}
          role="region"
          aria-label={t("detail.dag.evidenceDetails")}
          className="rounded-lg border border-border bg-surface-2 p-4 text-sm space-y-2"
        >
          <p className="font-medium text-gray-200">
            {turnConversation
              ? t("detail.dag.turnConversation")
              : active.members
                ? t("detail.dag.groupCalls", { count: active.callCount })
                : active.tool || active.detail || t(`detail.harnessSteps.${active.kind}`)}
          </p>
          {turnConversation ? (
            <dl className="grid gap-3 sm:grid-cols-2">
              <div className="min-w-0 rounded-md border border-border p-3">
                <dt className="text-xs font-medium text-violet-200">{t("detail.dag.turnInput")}</dt>
                <dd className="mt-1 max-h-64 overflow-auto whitespace-pre-wrap break-words text-xs text-gray-300">
                  {turnConversation.input ||
                    t(
                      turnConversation.hasImage
                        ? "detail.dag.turnAttachment"
                        : "detail.dag.turnInputMissing"
                    )}
                </dd>
              </div>
              <div className="min-w-0 rounded-md border border-border p-3">
                <dt className="text-xs font-medium text-violet-200">{t("detail.dag.turnReply")}</dt>
                <dd className="mt-1 max-h-64 overflow-auto whitespace-pre-wrap break-words text-xs text-gray-300">
                  {turnConversation.reply || t("detail.dag.turnReplyMissing")}
                </dd>
              </div>
            </dl>
          ) : active.command ? (
            <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-md bg-surface-3 p-3 text-xs text-gray-300">
              {active.command}
            </pre>
          ) : (
            active.detail && (
              <p className="whitespace-pre-wrap break-words text-xs text-gray-400">
                {active.detail}
              </p>
            )
          )}
          {!turnConversation && active.timestamp && (
            <time className="text-xs text-gray-500">{formatDateTime(active.timestamp)}</time>
          )}
          {active.callId && <p className="text-xs text-gray-400">callId: {active.callId}</p>}
          {active.tool && purposeForTool(active.tool) === "skill" && (
            <p className="text-xs text-gray-400">
              {t("detail.dag.skillName")}: {active.skill || t("detail.dag.unknown")} ·{" "}
              {t(active.skillRead ? "detail.dag.skillRead" : "detail.dag.skillRequested")}
            </p>
          )}
          {(active.mcp || (active.tool && purposeForTool(active.tool) === "mcp")) && (
            <dl className="text-xs text-gray-400">
              <dt>{t("detail.dag.mcpServer")}</dt>
              <dd>{active.mcp?.server || t("detail.dag.unknown")}</dd>
              <dt>{t("detail.dag.mcpMethod")}</dt>
              <dd>{active.mcp?.method || t("detail.dag.unknown")}</dd>
            </dl>
          )}
          {(active.tool ||
            active.kind === "approval" ||
            Object.keys(active.context || {}).length > 0) && (
            <p className="text-xs text-amber-200">{t("detail.dag.sandboxUnrecorded")}</p>
          )}
          {active.kind === "approval" && (
            <p className="text-xs text-amber-200">{t("detail.dag.approvalUnknown")}</p>
          )}
          {["request", "context"].map((source) => {
            const values = source === "request" ? active.request : active.context;
            return (
              !!Object.keys(values || {}).length && (
                <div key={source} className="text-xs text-gray-400">
                  <p>
                    {t(`detail.dag.${source}`)}
                    {source === "context" && active.contextSource
                      ? ` · ${active.contextSource}`
                      : ""}
                  </p>
                  <dl>
                    {Object.entries(values || {}).map(([key, value]) => (
                      <div key={key}>
                        <dt className="inline">{key}: </dt>
                        <dd className="inline">
                          {value === "unknown" ? t("detail.dag.unknown") : value}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </div>
              )
            );
          })}
          {!!active.evidence?.length && (
            <div className="space-y-2 text-xs text-gray-400">
              <p>{t("detail.dag.recordedEvents")}</p>
              {active.evidence.map((item) => (
                <div key={item.id}>
                  <p>
                    #{item.id} · {item.type}
                    {item.hook ? " · Hook" : ""} · <time>{formatDateTime(item.timestamp)}</time>
                  </p>
                  {(item.callId ||
                    TOOL_STEPS.has(HARNESS_EVENTS[item.type as keyof typeof HARNESS_EVENTS]) ||
                    item.type === "PermissionRequest") && (
                    <p>
                      {item.callId ? `callId: ${item.callId}` : t("detail.dag.correlationUnknown")}
                    </p>
                  )}
                  {Object.keys(item.request).length > 0 && (
                    <p>
                      {t("detail.dag.request")}:{" "}
                      {Object.entries(item.request)
                        .map(
                          ([key, value]) =>
                            `${key}=${value === "unknown" ? t("detail.dag.unknown") : value}`
                        )
                        .join(" · ")}
                    </p>
                  )}
                  {Object.keys(item.context).length > 0 && (
                    <p>
                      {t("detail.dag.context")}:{" "}
                      {Object.entries(item.context)
                        .map(
                          ([key, value]) =>
                            `${key}=${value === "unknown" ? t("detail.dag.unknown") : value}`
                        )
                        .join(" · ")}
                    </p>
                  )}
                </div>
              ))}
              {active.evidence.some((item) => item.hook) && <p>{t("detail.dag.hookUnknown")}</p>}
            </div>
          )}
          {TOOL_STEPS.has(active.kind) && !active.evidence?.some((item) => item.hook) && (
            <p className="text-xs text-gray-400">{t("detail.dag.hookUnrecorded")}</p>
          )}
          {active.agentId && (
            <button className="btn-ghost" onClick={() => onSelectAgent(active.agentId!)}>
              {t("detail.dag.openAgent")}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function HarnessSteps({
  sessionId,
  ownerId,
  transcriptId,
  mainId,
  childIds,
  agents,
  onSelectAgent,
}: {
  sessionId: string;
  ownerId?: string;
  transcriptId?: string;
  mainId?: string;
  childIds: string[];
  agents: Agent[];
  onSelectAgent: (id: string) => void;
}) {
  const { t } = useTranslation("sessions");
  const [messages, setMessages] = useState<TranscriptResult | null>();
  const [events, setEvents] = useState<{ events: DashboardEvent[]; total: number }>();
  const [turnEvents, setTurnEvents] = useState<DashboardEvent[]>([]);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);

  async function fetchPage(earlier = false) {
    setBusy(true);
    const noOlderTranscript = earlier && (!messages?.has_more || !messages.first_line);
    const noOlderEvents = earlier && events && events.events.length >= events.total;
    const [transcript, eventPage, turnPage] = await Promise.allSettled([
      transcriptId && !noOlderTranscript
        ? api.sessions.transcript(sessionId, {
            agent_id: transcriptId,
            harness: true,
            limit: HARNESS_PAGE,
            before: earlier ? messages?.first_line : undefined,
          })
        : Promise.resolve(null),
      ownerId && !noOlderEvents
        ? api.events.list({
            session_id: sessionId,
            event_type: HARNESS_EVENT_TYPES,
            agent_id: ownerId === "main" ? undefined : [ownerId],
            limit: HARNESS_PAGE,
            offset: earlier ? events?.events.length : undefined,
          })
        : Promise.resolve(null),
      // Tool-heavy turns can crowd prompts and replies out of the general event page.
      ownerId && !earlier
        ? api.events.list({
            session_id: sessionId,
            event_type: HARNESS_TURN_EVENT_TYPES,
            agent_id: ownerId === "main" ? undefined : [ownerId],
            limit: HARNESS_PAGE,
          })
        : Promise.resolve(null),
    ]);
    if (transcript.status === "fulfilled" && transcript.value) {
      const page = transcript.value;
      setMessages((current) =>
        current
          ? {
              ...page,
              first_line: Math.min(
                current.first_line ?? page.first_line ?? 0,
                page.first_line ?? current.first_line ?? 0
              ),
              has_more: earlier ? page.has_more : current.has_more,
              harness_messages: [
                ...new Map(
                  [...(current.harness_messages ?? []), ...(page.harness_messages ?? [])].map(
                    (message) => [message.line, message]
                  )
                ).values(),
              ],
              messages: [
                ...new Map(
                  [...current.messages, ...page.messages].map((message) => [
                    message.line ??
                      message.id ??
                      `${message.timestamp}-${message.type}-${JSON.stringify(message.content)}`,
                    message,
                  ])
                ).values(),
              ].sort((a, b) => (a.line ?? 0) - (b.line ?? 0)),
            }
          : page
      );
    }
    if (eventPage.status === "fulfilled" && eventPage.value) {
      const page = eventPage.value;
      setEvents((current) =>
        current
          ? {
              total: page.total,
              events: [
                ...new Map(
                  [...current.events, ...page.events].map((event) => [event.id, event])
                ).values(),
              ],
            }
          : page
      );
    }
    if (turnPage.status === "fulfilled" && turnPage.value) setTurnEvents(turnPage.value.events);
    setFailed([transcript, eventPage, turnPage].some((result) => result.status === "rejected"));
    setLoaded(true);
    setBusy(false);
  }

  useEffect(() => {
    void fetchPage();
  }, []);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      if (timer) return;
      timer = setTimeout(() => {
        timer = undefined;
        void fetchPage();
      }, 400);
    };
    const unsubscribe = eventBus.subscribe((message) => {
      const data = message.data as { session_id?: string; id?: string } | undefined;
      if (data?.session_id === sessionId || data?.id === sessionId) refresh();
    });
    const poll = setInterval(refresh, 10000);
    return () => {
      unsubscribe();
      clearInterval(poll);
      if (timer) clearTimeout(timer);
    };
  }, [sessionId, ownerId, transcriptId]);

  const turns = useMemo(() => {
    const uniqueEvents = new Map(
      [...turnEvents, ...(events?.events || [])].map((event) => [event.id, event])
    );
    const visibleEvents = [...uniqueEvents.values()]
      .sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id)
      .filter((event) => {
        if (ownerId !== "main" || !event.agent_id || event.agent_id === mainId) return true;
        return (
          (event.event_type === "SubagentStart" || event.event_type === "SubagentStop") &&
          childIds.includes(event.agent_id)
        );
      });
    return buildHarnessTurns(
      buildHarnessSteps(
        messages?.harness_messages?.length
          ? [
              ...new Map(
                [...messages.harness_messages, ...messages.messages].map((message) => [
                  message.line,
                  message,
                ])
              ).values(),
            ].sort((a, b) => (a.line ?? 0) - (b.line ?? 0))
          : (messages?.messages ?? []),
        visibleEvents
      ),
      agents
    ).filter((turn) => turn.steps.length > 0);
  }, [agents, childIds, events, mainId, messages, ownerId, turnEvents]);

  const earlier = messages?.has_more || (events && events.events.length < events.total);

  return (
    <div className="space-y-3" aria-busy={busy}>
      <div className="flex flex-wrap items-center gap-2">
        {earlier && (
          <button
            type="button"
            className="btn-ghost"
            disabled={busy}
            onClick={() => void fetchPage(true)}
          >
            {t("detail.harnessEarlier")}
          </button>
        )}
        <button
          type="button"
          className="btn-ghost"
          disabled={busy}
          onClick={() => void fetchPage()}
        >
          <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" /> {t("common:refresh")}
        </button>
      </div>
      {failed && (
        <p role="alert" className="text-sm text-amber-200">
          {t("detail.harnessLoadError")}
        </p>
      )}
      {!loaded ? (
        <Skeleton className="h-20 rounded-lg" />
      ) : turns.length === 0 ? (
        <p className="text-sm text-gray-400">{t("detail.harnessEmpty")}</p>
      ) : (
        <HarnessDag turns={turns} ownerId={ownerId} onSelectAgent={onSelectAgent} />
      )}
    </div>
  );
}

export function SessionHarness({
  sessionId,
  agents,
  transcripts,
}: {
  sessionId: string;
  agents: Agent[];
  transcripts: TranscriptInfo[];
}) {
  const { t } = useTranslation("sessions");
  const [selection, setSelection] = useState("main");
  const options = agents
    .filter((agent) => agent.type === "subagent")
    .map((agent) => ({
      id: agent.id,
      label: agent.name || agent.id,
      transcriptId: transcripts.find((info) => info.db_agent_id === agent.id && info.has_transcript)
        ?.id,
      ownerId: agent.id,
    }));
  const transcriptIds = new Set(options.map((option) => option.transcriptId));
  const extras = transcripts.filter(
    (info) => info.type === "subagent" && info.has_transcript && !transcriptIds.has(info.id)
  );
  const choices = [
    { id: "main", label: t("detail.harnessMain"), ownerId: "main", transcriptId: "main" },
    ...options,
    ...extras.map((info) => ({
      id: `transcript:${info.id}`,
      label: info.name,
      transcriptId: info.id,
      ownerId: undefined,
    })),
  ];
  const current = choices.find((option) => option.id === selection) || choices[0]!;
  const main = agents.find((agent) => agent.type === "main");
  return (
    <section className="card p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="text-sm text-gray-400 max-w-xl">{t("detail.harnessDescription")}</p>
        <label className="flex items-center gap-2 text-sm text-gray-300">
          {t("common:agent")}
          <select
            className="rounded-md bg-surface-3 border border-border px-2 py-1.5 max-w-48"
            value={current.id}
            onChange={(event) => setSelection(event.target.value)}
          >
            {choices.map((choice) => (
              <option key={choice.id} value={choice.id}>
                {choice.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <HarnessSteps
        key={`${sessionId}/${current.id}/${current.transcriptId}`}
        sessionId={sessionId}
        agents={agents}
        onSelectAgent={(id) =>
          setSelection(agents.find((agent) => agent.id === id)?.type === "main" ? "main" : id)
        }
        ownerId={current.ownerId}
        transcriptId={current.transcriptId}
        mainId={main?.id}
        childIds={agents
          .filter((agent) => agent.parent_agent_id === main?.id)
          .map((agent) => agent.id)}
      />
    </section>
  );
}

/**
 * Session Detail page (`/sessions/:id`). Shows the session header with cost and status, the
 * overview stats, and four tabs mirrored in the URL. The Agents tab is the agent tree. The
 * Conversation tab is the transcript, for the main agent or any subagent. The Timeline tab is the
 * filterable event list. Harness Flow draws the live tool, observation, ReAct and delegation DAG. A banner links to
 * the Run page when a live run is driving the session.
 * Session, agents, and events refresh on matching WebSocket messages; the timeline keeps however
 * many events were already loaded when it refreshes.
 */
export function SessionDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const routeIdRef = useRef(id);
  const loadSequenceRef = useRef(0);
  useEffect(
    () => () => {
      loadSequenceRef.current += 1;
    },
    []
  );
  useLayoutEffect(() => {
    routeIdRef.current = id;
  }, [id]);
  const { t } = useTranslation("sessions");
  const { t: wfT } = useTranslation("workflows");
  const [scope] = useDataScope();
  const [session, setSession] = useState<Session | null>(null);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [workflows, setWorkflows] = useState<WorkflowRun[]>([]);
  const [events, setEvents] = useState<DashboardEvent[]>([]);
  const [eventsTotal, setEventsTotal] = useState(0);
  const [eventsLoadingMore, setEventsLoadingMore] = useState(false);
  // Diagnostic links open the recorded instant. Clearing filters restores the full timeline.
  const [filters, setFilters] = useState<EventFiltersValue>(() => {
    const params = new URLSearchParams(window.location.search);
    const at = params.get("at");
    if (!params.has("event") || !at || !Number.isFinite(Date.parse(at))) return EMPTY_FILTERS;
    const instant = new Date(at).toISOString();
    return { ...EMPTY_FILTERS, from: instant, to: instant };
  });
  const [cost, setCost] = useState<CostResult | null>(null);
  const [loading, setLoading] = useState(true);
  // True when this session is currently being driven by an in-flight Run
  // handle on /run. Drives the "Open in Run page" banner up top.
  const [isDashboardRun, setIsDashboardRun] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expandedAgents, setExpandedAgents] = useState<Set<string>>(() => {
    return new Set<string>();
  });
  // URL-backed so a link can point at a session's conversation or timeline
  // directly, not just at the session.
  const [activeTab, setActiveTab] = useUrlTab(DETAIL_TABS, "agents");
  const [transcriptParams, setTranscriptParams] = useSearchParams();
  // Keep tabs mounted once visited so switching between them doesn't unmount/
  // remount their subtrees (which causes a perceptible flash on click).
  const [visitedTabs, setVisitedTabs] = useState<Set<DetailTab>>(() => new Set(["agents"]));
  useEffect(() => {
    setVisitedTabs((prev) => (prev.has(activeTab) ? prev : new Set(prev).add(activeTab)));
  }, [activeTab]);
  const [transcripts, setTranscripts] = useState<TranscriptInfo[]>([]);
  const [pendingTranscriptId, setPendingTranscriptId] = useState<string | null>(null);
  const [transcriptNotFound, setTranscriptNotFound] = useState(false);
  const notFoundTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [expandedEvents, setExpandedEvents] = useState<Set<number>>(() => {
    const event = Number(new URLSearchParams(window.location.search).get("event"));
    return new Set(Number.isSafeInteger(event) && event > 0 ? [event] : []);
  });

  function toggleEvent(id: number) {
    setExpandedEvents((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  // Refs let the websocket handler access latest state without re-subscribing.
  const eventApiParamsRef = useRef<Record<string, unknown> | null>(null);
  const eventsLoadedCountRef = useRef(0);
  const eventsRefreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  eventsLoadedCountRef.current = events.length;
  /**
   * Go back in history when the user arrived from inside the app, otherwise to the sessions list.
   */
  const goBack = useCallback(() => {
    const historyState =
      typeof window !== "undefined" ? (window.history.state as { idx?: number } | null) : null;
    if ((historyState?.idx ?? 0) > 0) {
      navigate(-1);
      return;
    }
    navigate("/sessions");
  }, [navigate]);

  // Auto-dismiss not-found warning after 8 seconds
  useEffect(() => {
    if (transcriptNotFound) {
      notFoundTimerRef.current = setTimeout(() => setTranscriptNotFound(false), 8000);
      return () => {
        if (notFoundTimerRef.current) clearTimeout(notFoundTimerRef.current);
      };
    }
  }, [transcriptNotFound]);

  // Probe /api/run to see whether THIS session is currently being driven by
  // an in-flight Run handle. If so, surface a banner so the user can hop
  // back to /run instead of viewing this as a passive transcript.
  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    /** Check whether a live Run is driving this session, to show the link back to the Run page. */
    const probe = () => {
      // Defensive: tests mock the api module without a `run` namespace.
      if (!api.run || typeof api.run.list !== "function") return;
      api.run
        .list()
        .then((r) => {
          if (cancelled) return;
          const live = r.items.some(
            (h) => h.sessionId === id && (h.status === "running" || h.status === "spawning")
          );
          setIsDashboardRun(live);
        })
        .catch(() => undefined);
    };
    probe();
    const t = setInterval(probe, 10000);
    const unsub = eventBus.subscribe((msg) => {
      if (msg.type === "run_status") probe();
    });
    return () => {
      cancelled = true;
      clearInterval(t);
      unsub();
    };
  }, [id]);

  /** Load the session with its agents and its cost; a failed cost request leaves cost empty. */
  const load = useCallback(async () => {
    if (!id) return;
    const requestedId = id;
    const sequence = ++loadSequenceRef.current;
    try {
      const [data, costData] = await Promise.all([
        api.sessions.get(requestedId),
        api.pricing.sessionCost(requestedId).catch(() => null),
      ]);
      if (sequence !== loadSequenceRef.current || routeIdRef.current !== requestedId) return;
      if (data.session.id !== requestedId) {
        navigate(
          {
            pathname: `/sessions/${encodeURIComponent(data.session.id)}`,
            search: typeof window !== "undefined" ? window.location.search : "",
          },
          { replace: true }
        );
      }
      setSession(data.session);
      setAgents(data.agents);
      setWorkflows(data.workflows || []);
      setCost(costData);
      setError(null);
    } catch (err) {
      if (sequence !== loadSequenceRef.current || routeIdRef.current !== requestedId) return;
      setError(err instanceof Error ? err.message : t("detail.failedLoad"));
    } finally {
      if (sequence === loadSequenceRef.current && routeIdRef.current === requestedId) {
        setLoading(false);
      }
    }
  }, [id, navigate, scope, t]);

  usePaletteAction("page.refresh", () => {
    void load();
  });
  // Contextual palette commands. Each declines (returns false) when the datum it
  // would copy is not loaded, so the palette never offers an empty clipboard.
  usePaletteAction("session.copyId", () => {
    if (!session) return false;
    void navigator.clipboard?.writeText(session.id);
    announceAction(session.id);
    return true;
  });
  usePaletteAction("session.copyPath", () => {
    if (!session?.cwd) return false;
    void navigator.clipboard?.writeText(session.cwd);
    announceAction(session.cwd);
    return true;
  });
  usePaletteAction("session.openInRun", () => {
    if (!session) return false;
    void navigate(`/run?session=${encodeURIComponent(session.id)}`);
    return true;
  });

  useEffect(() => {
    load();
  }, [load]);

  // Load transcripts list (for Agent → Conversation navigation ID mapping)
  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    api.sessions
      .transcripts(id)
      .then((result) => {
        if (!cancelled) setTranscripts(result.transcripts);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [id, scope]);

  // Navigate to Conversation tab and select the matching transcript when clicking an agent
  const navigateToAgentConversation = useCallback(
    (agent: Agent) => {
      // Clear any previous not-found warning
      setTranscriptNotFound(false);

      /**
       * Find the transcript for a clicked agent: exact match on the database agent id first, then
       * `main` for the main agent, then a match on subagent type narrowed by name.
       */
      const findTranscriptId = (ts: TranscriptInfo[]): string | null => {
        // 1. Exact match via db_agent_id (most reliable)
        const exactMatch = ts.find((t) => t.db_agent_id === agent.id);
        if (exactMatch) return exactMatch.id;

        // 2. Main agent fallback
        if (agent.type === "main") return "main";

        // 3. Fallback: match by subagent_type or type, then narrow by name
        let candidates = ts.filter((t) => t.type !== "main");
        if (agent.subagent_type) {
          const byType = candidates.filter(
            (t) => t.subagent_type === agent.subagent_type || t.type === agent.subagent_type
          );
          if (byType.length > 0) candidates = byType;
        }
        if (agent.name && candidates.length > 1) {
          const byName = candidates.filter((t) => t.name === agent.name);
          if (byName.length > 0) candidates = byName;
        }
        if (candidates.length === 1) return candidates[0]!.id;

        return null;
      };

      // Always switch to the conversation tab - the user clicked a leaf agent
      // and expects to see its conversation. If no exact transcript match is
      // found, the tab still opens and the not-found banner explains why.
      setTranscriptParams(
        (params) => {
          const next = new URLSearchParams(params);
          next.set("tab", "conversation");
          for (const key of [
            "message_id",
            "agent_id",
            "run_id",
            "revision",
            "source_identity",
            "start",
            "end",
            "context_cursor",
            "direction",
            "before_count",
            "after_count",
            "around_message_id",
            "segment_id",
          ])
            next.delete(key);
          return next;
        },
        { replace: true }
      );

      const transcriptId = findTranscriptId(transcripts);

      if (transcriptId) {
        setPendingTranscriptId(transcriptId);
      } else if (transcripts.length === 0 && id) {
        // Transcripts not loaded yet - fetch them and retry. The tab is
        // already showing; this just selects the right transcript when ready.
        api.sessions
          .transcripts(id)
          .then((result) => {
            setTranscripts(result.transcripts);
            const freshId = findTranscriptId(result.transcripts);
            if (freshId) {
              setPendingTranscriptId(freshId);
            } else {
              setTranscriptNotFound(true);
            }
          })
          .catch(() => {
            setTranscriptNotFound(true);
          });
      } else {
        // Transcripts are loaded but no specific match for this agent.
        setTranscriptNotFound(true);
      }
    },
    [transcripts, id, setTranscriptParams]
  );

  // Compute compaction labels: "#1", "#2", etc. based on started_at order
  const compactionLabels = useMemo(() => {
    const map = new Map<string, string>();
    const compactions = agents
      .filter((a) => a.subagent_type === "compaction")
      .sort((a, b) => (a.started_at || "").localeCompare(b.started_at || ""));
    compactions.forEach((a, i) => {
      const time = a.started_at
        ? new Date(a.started_at).toLocaleTimeString(undefined, {
            hour: "2-digit",
            minute: "2-digit",
          })
        : "";
      map.set(a.id, `#${i + 1}${time ? ` · ${time}` : ""}`);
    });
    return map;
  }, [agents]);

  // A Codex run started with `codex exec --ephemeral` never writes a rollout to
  // disk, so the server rebuilds its history from the lifecycle hooks and marks
  // the session `hook_only`. Saying so is the honest alternative to the generic
  // "transcript not found" warning, which reads like something went wrong.
  const hookOnly = useMemo(() => {
    if (!session?.metadata) return false;
    try {
      return JSON.parse(session.metadata)?.hook_only === true;
    } catch {
      return false;
    }
  }, [session?.metadata]);

  // Event list is fetched separately from the session metadata so it can
  // respect the user's filters and use the server-driven pagination. Status
  // presets expand into event_type values and merge with any explicit
  // event_type selection.
  const eventApiParams = useMemo(() => {
    if (!id) return null;
    const statusExpanded = expandStatusToEventTypes(filters.status);
    const eventTypeMerged = Array.from(new Set<string>([...filters.event_type, ...statusExpanded]));
    return {
      session_id: [id],
      event_type: eventTypeMerged.length > 0 ? eventTypeMerged : undefined,
      tool_name: filters.tool_name.length > 0 ? filters.tool_name : undefined,
      agent_id: filters.agent_id.length > 0 ? filters.agent_id : undefined,
      q: filters.q || undefined,
      from: filters.from ? new Date(filters.from).toISOString() : undefined,
      to: filters.to ? new Date(filters.to).toISOString() : undefined,
    };
  }, [id, filters]);

  eventApiParamsRef.current = eventApiParams;

  // Build an AgentInfo map from the already-fetched agents list so rows can
  // render the subagent pill (subagent_type) without an extra fetch.
  const agentInfoById = useMemo(() => {
    const map = new Map<string, AgentInfo>();
    for (const a of agents) {
      map.set(a.id, {
        type: a.type,
        subagent_type: a.subagent_type,
        name: a.name,
        parent_agent_id: a.parent_agent_id,
      });
    }
    return map;
  }, [agents]);

  // Single-entry session-name lookup so EventDetail can surface the session
  // label above the raw id, mirroring the agentInfoById pattern. Falls back
  // to "Session abcdefgh" when session.name is null/empty so the row always
  // shows *something* identifiable - matches the header's display logic.
  const sessionNameById = useMemo(() => {
    const map = new Map<string, string>();
    if (session?.id) {
      const label = session.name?.trim() || `Session ${session.id.slice(0, 8)}`;
      map.set(session.id, label);
    }
    return map;
  }, [session?.id, session?.name]);

  // Precompute project per event so flat-row rendering doesn't re-parse JSON.
  const projectByEventId = useMemo(() => {
    const map = new Map<number, string | null>();
    for (const e of events) map.set(e.id, projectFromEvent(e));
    return map;
  }, [events]);

  /** Load the first batch of events for the current filters. */
  const loadEvents = useCallback(async () => {
    if (!eventApiParams) return;
    try {
      const { events: data, total } = await api.events.list({
        ...eventApiParams,
        limit: EVENTS_INITIAL_BATCH,
        offset: 0,
      });
      setEvents(data);
      setEventsTotal(total);
    } catch (err) {
      console.error("Failed to load session events:", err);
    }
  }, [eventApiParams]);

  useEffect(() => {
    loadEvents();
  }, [loadEvents]);

  /** Append the next batch of events for the current filters. */
  const loadMoreEvents = useCallback(async () => {
    if (!eventApiParams) return;
    setEventsLoadingMore(true);
    try {
      const { events: data, total } = await api.events.list({
        ...eventApiParams,
        limit: EVENTS_MORE_BATCH,
        offset: events.length,
      });
      setEvents((prev) => [...prev, ...data]);
      setEventsTotal(total);
    } catch (err) {
      console.error("Failed to load more session events:", err);
    } finally {
      setEventsLoadingMore(false);
    }
  }, [eventApiParams, events.length]);
  // Auto-expand agents that have working subagents (at any depth)
  useEffect(() => {
    const parentsWithActiveChildren = new Set<string>();
    for (const a of agents) {
      if (a.parent_agent_id && a.status === "working") {
        parentsWithActiveChildren.add(a.parent_agent_id);
      }
    }
    if (parentsWithActiveChildren.size > 0) {
      const agentMap = new Map(agents.map((a) => [a.id, a]));
      const toExpand = new Set<string>();
      for (const pid of parentsWithActiveChildren) {
        let cur = pid;
        while (cur) {
          toExpand.add(cur);
          const parent = agentMap.get(cur);
          cur = parent?.parent_agent_id ?? "";
        }
      }
      setExpandedAgents((prev) => new Set([...prev, ...toExpand]));
    }
  }, [agents]);

  // Pagination-preserving filtered refresh, mirrors ActivityFeed's behavior.
  const refreshEventsWithPagination = useCallback(async () => {
    const params = eventApiParamsRef.current;
    if (!params) return;
    const target = Math.max(
      eventsLoadedCountRef.current || EVENTS_INITIAL_BATCH,
      EVENTS_INITIAL_BATCH
    );
    const size = Math.min(target, EVENTS_MAX_REFRESH);
    try {
      const { events: data, total } = await api.events.list({
        ...params,
        limit: size,
        offset: 0,
      });
      setEvents(data);
      setEventsTotal(total);
    } catch (err) {
      console.error("Failed to refresh session events:", err);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = eventBus.subscribe((msg) => {
      if (isRemoteDataRefreshMessage(msg)) {
        load();
        if (eventsRefreshTimerRef.current) clearTimeout(eventsRefreshTimerRef.current);
        eventsRefreshTimerRef.current = setTimeout(() => {
          eventsRefreshTimerRef.current = null;
          refreshEventsWithPagination();
        }, EVENTS_REFRESH_DEBOUNCE_MS);
        return;
      }
      if (
        msg.type === "agent_created" ||
        msg.type === "agent_updated" ||
        msg.type === "session_updated"
      ) {
        load();
      }
      if (msg.type === "new_event") {
        const event = msg.data as DashboardEvent;
        if (
          event.session_id === id &&
          (event.event_type === "TaskCreated" ||
            event.event_type === "TaskCompleted" ||
            [
              "TaskCreate",
              "TaskGet",
              "TaskUpdate",
              "TaskList",
              "TodoWrite",
              "update_plan",
            ].includes(event.tool_name || ""))
        ) {
          load();
        }
        // Debounce bursts into one filter-aware refetch that preserves the
        // current "Load more" pagination size.
        if (eventsRefreshTimerRef.current) clearTimeout(eventsRefreshTimerRef.current);
        eventsRefreshTimerRef.current = setTimeout(() => {
          eventsRefreshTimerRef.current = null;
          refreshEventsWithPagination();
        }, EVENTS_REFRESH_DEBOUNCE_MS);
      }
    });
    return () => {
      unsubscribe();
      if (eventsRefreshTimerRef.current) {
        clearTimeout(eventsRefreshTimerRef.current);
        eventsRefreshTimerRef.current = null;
      }
    };
  }, [load, refreshEventsWithPagination]);

  if (loading) {
    return (
      <div className="animate-fade-in space-y-8" aria-busy="true">
        <div className="flex items-start gap-4">
          <Skeleton className="w-8 h-8" rounded="md" />
          <div className="flex-1 space-y-3">
            <div className="flex items-center gap-3">
              <Skeleton className="h-6 w-64" />
              <Skeleton className="h-5 w-16" rounded="full" />
            </div>
            <div className="flex flex-wrap gap-3">
              <Skeleton className="h-5 w-40" />
              <Skeleton className="h-5 w-32" />
              <Skeleton className="h-5 w-24" />
            </div>
          </div>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="card p-5 space-y-2">
              <Skeleton className="h-3 w-20" />
              <Skeleton className="h-7 w-24" />
            </div>
          ))}
        </div>
        {Array.from({ length: 2 }).map((_, i) => (
          <div key={i} className="card p-5 space-y-3">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-3 w-full" />
            <Skeleton className="h-3 w-11/12" />
            <Skeleton className="h-3 w-5/6" />
          </div>
        ))}
      </div>
    );
  }

  if (error || !session) {
    return (
      <div className="text-center py-20">
        <p className="text-red-400 mb-2">{error || t("detail.notFound")}</p>
        <button onClick={goBack} className="btn-ghost mt-4">
          <ArrowLeft className="w-4 h-4" /> {t("detail.backToSessions")}
        </button>
      </div>
    );
  }

  return (
    <div className="animate-fade-in space-y-8">
      {/* Header */}
      <div className="flex items-start gap-4">
        <button onClick={goBack} className="btn-ghost mt-1">
          <ArrowLeft className="w-4 h-4" />
        </button>
        <div className="flex-1">
          <div className="flex items-center gap-3 mb-2">
            <h2 className="text-xl font-semibold text-gray-100">
              {session.name || `${t("defaultName")}${session.id.slice(0, 8)}`}
            </h2>
            <SessionStatusBadge
              status={effectiveSessionStatus(session)}
              reason={sessionAwaitingReason(session)}
              provider={session.provider}
            />
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-1">
            <span className="inline-flex items-center gap-1 text-xs text-gray-500 font-mono bg-surface-2 px-2 py-1 rounded">
              <span title={session.id}>{session.id.slice(0, 16)}</span>
              <CopyButton text={session.id} />
            </span>
            {session.model && (
              <span className="inline-flex items-center gap-1.5 text-xs text-gray-400 bg-surface-2 px-2 py-1 rounded">
                <Cpu className="w-3 h-3 text-gray-500" />
                {formatModelName(session.model)}
              </span>
            )}
            <span className="inline-flex items-center gap-1.5 text-xs text-gray-400 bg-surface-2 px-2 py-1 rounded">
              <Clock className="w-3 h-3 text-gray-500" />
              {formatDateTime(session.started_at)}
              {session.ended_at && (
                <span className="text-gray-500 ml-1">
                  ({formatDuration(session.started_at, session.ended_at)})
                </span>
              )}
            </span>
            {cost && cost.total_cost > 0 && (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400 bg-emerald-500/10 px-2 py-1 rounded">
                <DollarSign className="w-3 h-3" />
                {fmtCostFull(cost.total_cost).slice(1)}
              </span>
            )}
          </div>
          {session.cwd && (
            <div className="flex items-center gap-1.5 text-xs text-gray-500 mt-2 min-w-0">
              <FolderOpen className="w-3 h-3 flex-shrink-0" />
              <span className="font-mono truncate" title={session.cwd}>
                {session.cwd}
              </span>
              <CopyButton text={session.cwd} />
            </div>
          )}
          <div className="mt-2">
            <OpenInEditor session={session} />
          </div>
        </div>
        <button onClick={load} className="btn-ghost">
          <RefreshCw className="w-4 h-4" />
        </button>
      </div>

      {/* Waiting-for-input callout: WHY the session sits in the yellow Waiting
          state (awaiting_reason) and for how long. Reason-specific icon/label
          when the server sent a known reason; a generic hourglass fallback for
          legacy rows that predate the awaiting_reason column. Urgent reasons
          (permission prompt / interruption) render hotter amber than the calm
          idle-between-turns ones. */}
      {isSessionAwaitingInput(session) &&
        (() => {
          const reason = sessionAwaitingReason(session);
          const cfg = reason ? AWAITING_REASON_CONFIG[reason] : null;
          const ReasonIcon = reason ? REASON_ICONS[reason] : Hourglass;
          const urgent = cfg?.urgent ?? false;
          return (
            <div
              className={`flex items-center gap-3 rounded-lg border px-4 py-2.5 ${
                urgent
                  ? "border-amber-500/40 bg-amber-500/[0.08]"
                  : "border-yellow-500/25 bg-yellow-500/[0.05]"
              }`}
            >
              <span
                className={`w-7 h-7 rounded-md inline-flex items-center justify-center flex-shrink-0 border ${
                  urgent
                    ? "bg-amber-500/15 border-amber-500/30"
                    : "bg-yellow-500/10 border-yellow-500/25"
                }`}
              >
                <ReasonIcon
                  className={`w-3.5 h-3.5 ${urgent ? "text-amber-300" : "text-yellow-300"}`}
                />
              </span>
              <div className="flex-1 min-w-0">
                <div
                  className={`text-sm font-medium ${urgent ? "text-amber-200" : "text-yellow-200"}`}
                >
                  {t("detail.waitingBanner.title")}
                  {cfg && (
                    <span className={urgent ? "text-amber-300/90" : "text-yellow-300/80"}>
                      {" · "}
                      {t(cfg.labelKey)}
                    </span>
                  )}
                </div>
                <div
                  className={`text-[11px] ${urgent ? "text-amber-400/70" : "text-yellow-400/60"}`}
                >
                  {cfg
                    ? t(cfg.descKey, {
                        provider:
                          session.provider === "codex"
                            ? "Codex"
                            : session.provider === "cursor"
                              ? "Cursor"
                              : session.provider === "opencode"
                                ? "OpenCode"
                                : "Claude",
                      })
                    : t("detail.waitingBanner.generic")}
                </div>
              </div>
              {session.awaiting_input_since && (
                <span
                  className={`text-[11px] flex-shrink-0 flex items-center gap-1.5 ${
                    urgent ? "text-amber-300/80" : "text-yellow-400/70"
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full animate-pulse-dot ${
                      urgent ? "bg-amber-400" : "bg-yellow-400"
                    }`}
                    aria-hidden="true"
                  />
                  {timeAgo(session.awaiting_input_since)}
                </span>
              )}
            </div>
          );
        })()}

      {isDashboardRun && (
        <Link
          to={`/run?session=${encodeURIComponent(id || "")}`}
          className="flex items-center gap-3 rounded-lg border border-emerald-500/30 bg-emerald-500/[0.06] hover:bg-emerald-500/[0.12] hover:border-emerald-500/50 px-4 py-2.5 transition-colors group"
        >
          <span className="w-7 h-7 rounded-md bg-emerald-500/15 border border-emerald-500/30 inline-flex items-center justify-center flex-shrink-0">
            <Play className="w-3.5 h-3.5 text-emerald-300" />
          </span>
          <div className="flex-1 min-w-0">
            <div className="text-sm font-medium text-emerald-200">
              {t("detail.dashboardRun.title", "This session is being driven from the Run page")}
            </div>
            <div className="text-[11px] text-emerald-400/70">
              {t(
                "detail.dashboardRun.body",
                "Send follow-ups, watch streaming output, or stop the run from there."
              )}
            </div>
          </div>
          <ExternalLink className="w-4 h-4 text-emerald-300/70 group-hover:text-emerald-200 flex-shrink-0" />
        </Link>
      )}

      {/* Tab Navigation */}
      <div className="flex items-center gap-1 border-b border-border overflow-x-auto whitespace-nowrap">
        <button
          onClick={() => {
            setActiveTab("agents");
            setTranscriptNotFound(false);
          }}
          className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
            activeTab === "agents"
              ? "border-violet-500 text-violet-400"
              : "border-transparent text-gray-500 hover:text-gray-300"
          }`}
        >
          <Bot className="w-4 h-4" />
          {t("detail.agents")} ({agents.length})
        </button>
        <button
          onClick={() => {
            setActiveTab("conversation");
            setTranscriptNotFound(false);
          }}
          className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
            activeTab === "conversation"
              ? "border-violet-500 text-violet-400"
              : "border-transparent text-gray-500 hover:text-gray-300"
          }`}
        >
          <MessageSquare className="w-4 h-4" />
          {t("detail.conversation")}
        </button>
        <button
          onClick={() => {
            setActiveTab("timeline");
            setTranscriptNotFound(false);
          }}
          className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
            activeTab === "timeline"
              ? "border-violet-500 text-violet-400"
              : "border-transparent text-gray-500 hover:text-gray-300"
          }`}
        >
          <List className="w-4 h-4" />
          {t("detail.timeline", { shown: events.length, total: eventsTotal })}
        </button>
        <button
          type="button"
          aria-pressed={activeTab === "harness"}
          onClick={() => {
            setActiveTab("harness");
            setTranscriptNotFound(false);
          }}
          className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
            activeTab === "harness"
              ? "border-violet-500 text-violet-400"
              : "border-transparent text-gray-500 hover:text-gray-300"
          }`}
        >
          <Workflow className="w-4 h-4" aria-hidden="true" />
          {t("detail.harness")}
        </button>
      </div>

      {/* Tab Content */}
      {hookOnly && (
        <div className="flex items-start gap-2 px-4 py-2.5 mb-3 text-sm text-sky-300 bg-sky-500/10 border border-sky-500/20 rounded-lg">
          <Info className="w-4 h-4 flex-shrink-0 mt-0.5" />
          <span>{t("detail.hookOnlySession")}</span>
        </div>
      )}
      {transcriptNotFound && !hookOnly && (
        <div className="flex items-center gap-2 px-4 py-2.5 mb-3 text-sm text-amber-400 bg-amber-500/10 border border-amber-500/20 rounded-lg">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          <span>{t("detail.transcriptNotFound")}</span>
          <button
            onClick={() => setTranscriptNotFound(false)}
            className="ml-auto text-amber-400/60 hover:text-amber-400 transition-colors"
          >
            <List className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {visitedTabs.has("agents") && (
        <div hidden={activeTab !== "agents"}>
          <SessionOverview session={session} agents={agents} />
          {session.todo_snapshot && <TodoProgressPanel snapshot={session.todo_snapshot} />}

          {workflows.length > 0 && (
            <div className="mb-4">
              <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                <Workflow className="w-3.5 h-3.5 text-violet-400" />
                {wfT("runs.sessionTitle")}
                <span className="text-gray-600 font-mono">· {workflows.length}</span>
              </h3>
              <WorkflowRunsPanel runs={workflows} hideSessionLink />
            </div>
          )}

          {agents.length === 0 ? (
            <p className="text-sm text-gray-500">{t("detail.noAgents")}</p>
          ) : (
            <>
              <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-3 flex items-center gap-1.5">
                <Bot className="w-3.5 h-3.5 text-violet-400" />
                {t("detail.agents")}
                <span className="text-gray-600 font-mono">· {agents.length}</span>
              </h3>
              <div className="space-y-2" data-testid="agent-tree">
                {(() => {
                  // Build parent→children map for the full tree (works at any depth)
                  const agentMap = new Map(agents.map((a) => [a.id, a]));
                  const childrenByParent = new Map<string, Agent[]>();
                  const rootAgents: Agent[] = [];
                  for (const a of agents) {
                    if (a.parent_agent_id && agentMap.has(a.parent_agent_id)) {
                      const list = childrenByParent.get(a.parent_agent_id) || [];
                      list.push(a);
                      childrenByParent.set(a.parent_agent_id, list);
                    } else if (!a.parent_agent_id || !agentMap.has(a.parent_agent_id)) {
                      rootAgents.push(a);
                    }
                  }
                  // Sort roots and children by started_at ascending (chronological order)
                  rootAgents.sort((a, b) => (a.started_at || "").localeCompare(b.started_at || ""));
                  for (const key of childrenByParent.keys()) {
                    childrenByParent
                      .get(key)!
                      .sort((a, b) => (a.started_at || "").localeCompare(b.started_at || ""));
                  }

                  // Count all descendants (recursive) for collapsed badge.
                  // `seen` guards against a cyclic parent_agent_id (corrupt data)
                  // that would otherwise recurse forever and crash the page.
                  function countDescendants(id: string, seen = new Set<string>()): number {
                    if (seen.has(id)) return 0;
                    seen.add(id);
                    const kids = childrenByParent.get(id) || [];
                    return kids.reduce((sum, k) => sum + 1 + countDescendants(k.id, seen), 0);
                  }

                  // Recursive agent node renderer. `ancestors` guards against a
                  // cyclic parent_agent_id so a bad link can't stack-overflow.
                  function renderAgentNode(
                    agent: Agent,
                    depth: number,
                    ancestors: Set<string> = new Set()
                  ): ReactNode {
                    if (ancestors.has(agent.id)) return null;
                    const childAncestors = new Set(ancestors).add(agent.id);
                    const children = childrenByParent.get(agent.id) || [];
                    const isExpanded = expandedAgents.has(agent.id);
                    const hasChildren = children.length > 0;
                    const isSubagent = depth > 0;
                    const totalDesc = hasChildren ? countDescendants(agent.id) : 0;
                    /** Expand or collapse this agent's subagent tree. */
                    const toggleExpanded = () =>
                      setExpandedAgents((prev) => {
                        const next = new Set(prev);
                        if (next.has(agent.id)) next.delete(agent.id);
                        else next.add(agent.id);
                        return next;
                      });

                    return (
                      <div key={agent.id}>
                        <div className="flex items-center gap-1 min-w-0">
                          {hasChildren && (
                            <button
                              onClick={toggleExpanded}
                              className="p-1 text-gray-500 hover:text-gray-300 transition-colors flex-shrink-0"
                              aria-label={isExpanded ? "Collapse subagents" : "Expand subagents"}
                              aria-expanded={isExpanded}
                            >
                              {isExpanded ? (
                                <ChevronDown className="w-4 h-4" />
                              ) : (
                                <ChevronRight className="w-4 h-4" />
                              )}
                            </button>
                          )}
                          {isSubagent && !hasChildren && <span className="w-6 flex-shrink-0" />}
                          {isSubagent && (
                            <GitBranch className="w-3 h-3 text-violet-400 flex-shrink-0" />
                          )}
                          <div className="flex-1 min-w-0">
                            <AgentCard
                              agent={agent}
                              // The /api/sessions/:id session row has no `cost`
                              // column (cost is loaded separately into `cost`
                              // state), so inject the computed session total here
                              // — otherwise the MAIN agent card, which shows
                              // session.cost, renders no cost on this page.
                              // Subagent cards ignore session.cost (they use
                              // agent.cost), so this only affects the main card.
                              session={
                                session
                                  ? { ...session, cost: cost?.total_cost ?? session.cost }
                                  : undefined
                              }
                              label={compactionLabels.get(agent.id)}
                              // Card click always opens the agent conversation —
                              // same behavior whether or not it has children.
                              // Expand/collapse of the subagent list is handled
                              // solely by the chevron button, so clicking a
                              // parent (incl. the main agent) no longer toggles.
                              onClick={() => navigateToAgentConversation(agent)}
                            />
                          </div>
                        </div>

                        {/* Recursive children (collapsible) */}
                        {hasChildren && isExpanded && (
                          <div className="ml-6 mt-1 space-y-1 border-l-2 border-violet-500/20 pl-3">
                            {children.map((child) =>
                              renderAgentNode(child, depth + 1, childAncestors)
                            )}
                          </div>
                        )}

                        {/* Descendant count badge when collapsed */}
                        {hasChildren && !isExpanded && (
                          <button
                            onClick={() =>
                              setExpandedAgents((prev) => new Set([...prev, agent.id]))
                            }
                            className="ml-7 mt-1 text-[11px] text-violet-400 hover:text-violet-300 transition-colors"
                          >
                            {t("common:subagent_label", { count: totalDesc })}
                          </button>
                        )}
                      </div>
                    );
                  }

                  // Separate true orphans (subagent whose parent_agent_id references a missing agent)
                  const orphans = rootAgents.filter(
                    (a) =>
                      a.type === "subagent" && a.parent_agent_id && !agentMap.has(a.parent_agent_id)
                  );
                  const roots = rootAgents.filter(
                    (a) =>
                      !(
                        a.type === "subagent" &&
                        a.parent_agent_id &&
                        !agentMap.has(a.parent_agent_id)
                      )
                  );

                  return (
                    <>
                      {roots.map((agent) => renderAgentNode(agent, 0))}

                      {/* Orphaned subagents */}
                      {orphans.length > 0 && (
                        <div className="mt-4">
                          <p className="text-[11px] text-gray-500 mb-2 uppercase tracking-wider">
                            {t("detail.unparented")}
                          </p>
                          <div className="space-y-1">
                            {orphans.map((agent) => renderAgentNode(agent, 1))}
                          </div>
                        </div>
                      )}
                    </>
                  );
                })()}
              </div>
            </>
          )}

          {/* Cost Breakdown - shown under Agents tab */}
          {cost && cost.breakdown.length > 0 && cost.total_cost > 0 && (
            <div className="mt-8">
              <h3 className="text-sm font-medium text-gray-300 mb-4 flex items-center gap-2">
                <DollarSign className="w-4 h-4" />
                {t("detail.costBreakdown")}
              </h3>
              <div className="card overflow-x-auto">
                <table className="w-full min-w-[600px]">
                  <thead>
                    <tr className="border-b border-border text-left">
                      <th className="px-5 py-2.5 text-[11px] font-semibold text-gray-500 uppercase tracking-wider">
                        {t("common:cost.model")}
                      </th>
                      <th className="px-5 py-2.5 text-[11px] font-semibold text-gray-500 uppercase tracking-wider text-right">
                        {t("common:token.input")}
                      </th>
                      <th className="px-5 py-2.5 text-[11px] font-semibold text-gray-500 uppercase tracking-wider text-right">
                        {t("common:token.output")}
                      </th>
                      <th className="px-5 py-2.5 text-[11px] font-semibold text-gray-500 uppercase tracking-wider text-right">
                        {t("common:token.cacheRead")}
                      </th>
                      <th className="px-5 py-2.5 text-[11px] font-semibold text-gray-500 uppercase tracking-wider text-right">
                        {t("common:token.cacheWrite")}
                      </th>
                      <th className="px-5 py-2.5 text-[11px] font-semibold text-gray-500 uppercase tracking-wider text-right">
                        {t("common:cost.cost")}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {cost.breakdown.map((row) => (
                      <tr key={row.model} className="hover:bg-surface-4 transition-colors">
                        <td className="px-5 py-2.5 text-sm font-mono text-gray-300">
                          {formatModelName(row.model)}
                        </td>
                        <td className="px-5 py-2.5 text-sm text-gray-400 text-right font-mono">
                          {row.input_tokens.toLocaleString()}
                        </td>
                        <td className="px-5 py-2.5 text-sm text-gray-400 text-right font-mono">
                          {row.output_tokens.toLocaleString()}
                        </td>
                        <td className="px-5 py-2.5 text-sm text-gray-400 text-right font-mono">
                          {row.cache_read_tokens.toLocaleString()}
                        </td>
                        <td className="px-5 py-2.5 text-sm text-gray-400 text-right font-mono">
                          {row.cache_write_tokens.toLocaleString()}
                        </td>
                        <td className="px-5 py-2.5 text-sm text-emerald-400 text-right font-mono font-medium">
                          {fmtCostFull(row.cost, 4)}
                        </td>
                      </tr>
                    ))}
                    <tr className="bg-surface-2">
                      <td className="px-5 py-2.5 text-sm font-medium text-gray-200" colSpan={5}>
                        {t("common:total")}
                      </td>
                      <td className="px-5 py-2.5 text-sm text-emerald-400 text-right font-mono font-semibold">
                        {fmtCostFull(cost.total_cost, 4)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {visitedTabs.has("conversation") && (
        <div hidden={activeTab !== "conversation"}>
          {transcriptParams.has("message_id") ? (
            activeTab === "conversation" && <AnchoredTranscript sessionId={session.id} />
          ) : (
            <>
              {activeTab === "conversation" && (
                <EvidenceCandidates key={session.id} sessionId={session.id} />
              )}
              <ConversationView sessionId={session.id} initialTranscriptId={pendingTranscriptId} />
            </>
          )}
        </div>
      )}

      {activeTab === "harness" && (
        <SessionHarness
          key={session.id}
          sessionId={session.id}
          agents={agents}
          transcripts={transcripts}
        />
      )}

      {visitedTabs.has("timeline") && (
        <div hidden={activeTab !== "timeline"}>
          <div className="mb-3">
            <EventFiltersInfo />
          </div>
          <div className="mb-3">
            <EventFilters
              value={filters}
              onChange={setFilters}
              hideSessionFilter
              agentOptions={agents.map((a) => ({ id: a.id, label: a.name || a.id }))}
            />
          </div>
          {events.length === 0 ? (
            <p className="text-sm text-gray-500">
              {isEmptyFilters(filters) ? t("detail.noEvents") : t("common:eventFilters.noResults")}
            </p>
          ) : (
            <div className="card overflow-hidden">
              <div className="divide-y divide-border max-h-[600px] overflow-y-auto overflow-x-auto">
                {events.map((event, i) => {
                  const key = event.id ?? i;
                  const isOpen = event.id != null && expandedEvents.has(event.id);
                  return (
                    <div key={key}>
                      <button
                        type="button"
                        onClick={() => event.id != null && toggleEvent(event.id)}
                        aria-expanded={isOpen}
                        aria-label={
                          isOpen ? t("common:eventDetail.collapse") : t("common:eventDetail.expand")
                        }
                        className="w-full text-left px-5 py-3 flex items-center gap-4 hover:bg-surface-4 transition-colors min-w-0 cursor-pointer"
                      >
                        <span
                          className={`text-gray-500 text-[10px] w-3 flex-shrink-0 transition-transform ${isOpen ? "rotate-90" : ""}`}
                          aria-hidden="true"
                        >
                          ▶
                        </span>
                        <div className="w-16 text-[11px] text-gray-600 font-mono flex-shrink-0">
                          {timeAgo(event.created_at)}
                        </div>
                        <AgentStatusBadge status={statusFromEventType(event.event_type)} />
                        {(() => {
                          // Session is implicit on this page - project is
                          // still shown so the row identifies the working
                          // directory when you share / search. Events without
                          // their own cwd (e.g. TurnDuration) fall back to the
                          // session's cwd so every row carries the dir prefix.
                          const project =
                            projectByEventId.get(event.id) ?? projectFromCwd(session?.cwd) ?? null;
                          const origin = buildOriginLabel(
                            project,
                            null,
                            agentOriginLabel(event.agent_id, agentInfoById)
                          );
                          return (
                            <span className="text-sm text-gray-300 flex-1 truncate">
                              {origin && (
                                <span
                                  className="text-gray-500 mr-1"
                                  title={event.agent_id ?? undefined}
                                >
                                  {origin} ·
                                </span>
                              )}
                              {buildEventTitle(event)}
                            </span>
                          );
                        })()}
                        {event.tool_name && (
                          <span className="text-[11px] px-2 py-0.5 bg-surface-2 rounded text-gray-500 font-mono">
                            {event.tool_name}
                          </span>
                        )}
                      </button>
                      {isOpen && (
                        <EventDetail
                          event={event}
                          agentInfoById={agentInfoById}
                          sessionNameById={sessionNameById}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
          {events.length < eventsTotal && (
            <div className="flex items-center justify-between mt-3 px-1">
              <span className="text-xs text-gray-500">
                {t("common:eventFilters.showing", { shown: events.length, total: eventsTotal })}
              </span>
              <button
                type="button"
                onClick={loadMoreEvents}
                disabled={eventsLoadingMore}
                className="px-3 py-1.5 text-xs font-medium rounded-md bg-accent/15 text-accent hover:bg-accent/25 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                {eventsLoadingMore
                  ? t("common:eventFilters.loading")
                  : t("common:eventFilters.loadMore")}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

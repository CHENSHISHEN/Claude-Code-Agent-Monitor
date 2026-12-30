/**
 * @file Dashboard.tsx
 * @description Main dashboard page showing real-time stats, active agents with
 * session task-progress indicators, and recent activity for Claude and Codex.
 * @author Son Nguyen <hoangson091104@gmail.com>
 */
/*
 * GENERATED_MAINTAINER_REFERENCE:BEGIN
 *
 * AUTO-GENERATED MAINTAINER REFERENCE — DO NOT EDIT THIS BLOCK BY HAND.
 * It is derived from the current TypeScript AST and repository-area contracts.
 * Regenerate after structural edits so imports, exports, landmarks, and checks stay current.
 *
 * **Module:** client/src/pages/Dashboard.tsx
 * **Area:** client page
 * **Responsibility:**
 * Main dashboard page showing real-time stats, active agents with session task-progress indicators,
 * and recent activity for Claude and Codex.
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
 * - `../components/CostCoverage` — repository-local contract consumed by this module; review its
 *   exports before changing assumptions here.
 * - `../components/EmptyState` — repository-local contract consumed by this module; review its
 *   exports before changing assumptions here.
 * - `../components/PaletteActionProvider` — repository-local contract consumed by this module;
 *   review its exports before changing assumptions here.
 * - `../components/StatCard` — repository-local contract consumed by this module; review its
 *   exports before changing assumptions here.
 * - `../components/StatusBadge` — repository-local contract consumed by this module; review its
 *   exports before changing assumptions here.
 * - `../components/Tip` — repository-local contract consumed by this module; review its exports
 *   before changing assumptions here.
 * - `../hooks/usePageShortcuts` — repository-local contract consumed by this module; review its
 *   exports before changing assumptions here.
 * - `../lib/api` — repository-local contract consumed by this module; review its exports before
 *   changing assumptions here.
 * - `../lib/dataScope` — repository-local contract consumed by this module; review its exports
 *   before changing assumptions here.
 * - `../lib/event-grouping` — repository-local contract consumed by this module; review its exports
 *   before changing assumptions here.
 * - `../lib/eventBus` — repository-local contract consumed by this module; review its exports
 *   before changing assumptions here.
 * - `../lib/format` — repository-local contract consumed by this module; review its exports before
 *   changing assumptions here.
 * - `../lib/merge-by-id` — repository-local contract consumed by this module; review its exports
 *   before changing assumptions here.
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
 * - `Dashboard` (function) — exported contract; search downstream imports and tests before changing
 *   its name, shape, or timing.
 *
 * ## Top-level implementation landmarks
 * - `Dashboard` (function) — top-level declaration that helps orient code review and focused test
 *   selection.
 * - `DASHBOARD_TABS` (variable) — top-level declaration that helps orient code review and focused
 *   test selection.
 * - `formatBytes` (function) — top-level declaration that helps orient code review and focused test
 *   selection.
 * - `formatUptime` (function) — top-level declaration that helps orient code review and focused
 *   test selection.
 * - `SystemHealthTab` (function) — top-level declaration that helps orient code review and focused
 *   test selection.
 * - `SystemInfo` (interface) — top-level declaration that helps orient code review and focused test
 *   selection.
 *
 * ## React and framework hooks
 * - `useCallback` — lifecycle/state dependency detected in this module; preserve dependency
 *   freshness and cleanup semantics.
 * - `useDataScope` — lifecycle/state dependency detected in this module; preserve dependency
 *   freshness and cleanup semantics.
 * - `useEffect` — lifecycle/state dependency detected in this module; preserve dependency freshness
 *   and cleanup semantics.
 * - `useMemo` — lifecycle/state dependency detected in this module; preserve dependency freshness
 *   and cleanup semantics.
 * - `useNavigate` — lifecycle/state dependency detected in this module; preserve dependency
 *   freshness and cleanup semantics.
 * - `usePaletteAction` — lifecycle/state dependency detected in this module; preserve dependency
 *   freshness and cleanup semantics.
 * - `useRef` — lifecycle/state dependency detected in this module; preserve dependency freshness
 *   and cleanup semantics.
 * - `useState` — lifecycle/state dependency detected in this module; preserve dependency freshness
 *   and cleanup semantics.
 * - `useSyncExternalStore` — lifecycle/state dependency detected in this module; preserve
 *   dependency freshness and cleanup semantics.
 * - `useTranslation` — lifecycle/state dependency detected in this module; preserve dependency
 *   freshness and cleanup semantics.
 * - `useUrlTab` — lifecycle/state dependency detected in this module; preserve dependency freshness
 *   and cleanup semantics.
 *
 * ## Translation namespaces
 * - `dashboard` — visible copy resolves through this namespace; key and interpolation parity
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
 *   `node scripts/maintain-typescript-docs.ts --check client/src/pages/Dashboard.tsx` .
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
 * **Path:** `/Users/davidnguyen/WebstormProjects/Claude-Code-Agent-Monitor/client/src/pages/Dashboard.tsx`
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
 * - `../lib/dataScope`
 * - `../components/StatCard`
 * - `../components/AgentCard`
 * - `../components/StatusBadge`
 * - `../components/EmptyState`
 * - `../components/Tip`
 * - `../lib/format`
 * - `../lib/event-grouping`
 * - `../lib/types`
 *
 * ## Public surface
 * - `Dashboard` — exported API; see TSDoc on the symbol for behavior.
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
 * **Dashboard**
 *   Part of this module's public contract. Downstream imports should treat
 *   the signature and return type as stable unless release notes say otherwise.
 *   When behavior changes, update the `@file` overview and relevant tests.
 *
 * ----------------------------------------------------------------------------- */

import {
  useEffect,
  useState,
  useCallback,
  useSyncExternalStore,
  useMemo,
  useRef,
  type ReactNode,
} from "react";
import { Link, useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import {
  LayoutDashboard,
  FolderOpen,
  Bot,
  Zap,
  DollarSign,
  Activity,
  ArrowRight,
  RefreshCw,
  GitBranch,
  ChevronDown,
  ChevronRight,
  CircleDot,
  Server,
  HardDrive,
  Plug,
  Cpu,
  BarChart3,
  ShieldCheck,
  Database,
  Search,
} from "lucide-react";
import { api, type OrcaSnapshot, type DeskSession, type DeskSnapshot } from "../lib/api";
import { eventBus } from "../lib/eventBus";
import { isRemoteDataRefreshMessage } from "../lib/remoteDataEvents";
import { mergeFreshestById } from "../lib/merge-by-id";
import { useDataScope } from "../lib/dataScope";
import { StatCard } from "../components/StatCard";
import { CostEstimateInfo } from "../components/CostCoverage";
import { AgentCard } from "../components/AgentCard";
import { AgentStatusBadge } from "../components/StatusBadge";
import { EmptyState } from "../components/EmptyState";
import { Tip } from "../components/Tip";
import { useUrlTab } from "../hooks/usePageShortcuts";
import { WorkOverview } from "../components/work-memory/WorkOverview";
import { usePaletteAction } from "../components/PaletteActionProvider";
import { timeAgo, fmt, fmtCostFull, formatModelName, pathBasename } from "../lib/format";
import {
  isSessionAwaitingInput,
  sessionAwaitingReason,
  type Analytics,
  type CostResult,
} from "../lib/types";
import { activityStatusFromEvent } from "../lib/event-grouping";
import type { Stats, Agent, DashboardEvent, WSMessage, WorkflowData, Session } from "../lib/types";

/** Tab keys in render order. */
const DASHBOARD_TABS = ["monitor", "desk", "health", "overview"] as const;

const focusStates = ["reply", "interrupted", "unknown", "active", "idle"] as const;
type FocusState = (typeof focusStates)[number];
const focusColors: Record<FocusState, string> = {
  reply: "text-amber-400",
  interrupted: "text-rose-400",
  unknown: "text-violet-400",
  active: "text-emerald-400",
  idle: "text-gray-400",
};

function focusState(session: Session): FocusState {
  if (!isSessionAwaitingInput(session)) return "active";
  switch (sessionAwaitingReason(session)) {
    case "notification":
      return "reply";
    case "interrupted":
      return "interrupted";
    case "stop":
    case "session_start":
      return "idle";
    default:
      return "unknown";
  }
}

function OrcaPanel({
  data,
  choose,
}: {
  data: OrcaSnapshot | undefined;
  choose: (id: string, task?: string) => void;
}) {
  const { t } = useTranslation("dashboard");
  const [tab, setTab] = useState<"tasks" | "sessions" | "usage">("tasks");
  const [focusedUsage, setFocusedUsage] = useState<string>();
  const focusedRow = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (tab === "usage" && focusedUsage) focusedRow.current?.scrollIntoView?.({ block: "nearest" });
  }, [tab, focusedUsage]);
  if (data?.excluded) return null;
  const attempts = data?.tasks.flatMap((task) => task.attempts) ?? [];
  const matches = (row: { sessionId?: string; provider?: string }) =>
    data?.usage.find((u) => u.id === row.sessionId && u.provider === row.provider);
  function badge(state: string) {
    const color =
      state === "failed" || state === "blocked"
        ? "text-amber-400 bg-amber-400/10"
        : state === "done" || state === "completed"
          ? "text-emerald-400 bg-emerald-400/10"
          : "text-sky-400 bg-sky-400/10";
    return (
      <span className={"rounded-md px-2 py-1 text-xs shrink-0 " + color}>
        {t("desk.states." + state, { defaultValue: state })}
      </span>
    );
  }
  function sessionLink(u: OrcaSnapshot["usage"][number]) {
    return (
      <Link
        to={"/sessions/" + encodeURIComponent(u.id)}
        className="text-accent hover:underline break-all"
      >
        {u.provider} · {u.id.slice(0, 8)} · {t("desk.events", { n: fmt(u.events) })} →
      </Link>
    );
  }
  return (
    <section className="card min-w-0 overflow-hidden">
      <div className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 font-semibold text-gray-100">
            <GitBranch className="w-4 h-4 text-accent" />
            {t("desk.orca")}
          </h2>
          <span
            role="status"
            className={
              "text-xs " + (data?.stale || data?.partial ? "text-amber-400" : "text-gray-400")
            }
          >
            {!data || data.loading
              ? t("desk.syncing")
              : data.stale
                ? t("desk.offline")
                : data.partial
                  ? t("desk.incomplete")
                  : t("desk.fresh")}
            {data?.updatedAt && " · " + timeAgo(data.updatedAt)}
          </span>
        </div>
        {data?.updatedAt && (
          <>
            <p className="mt-2 text-xs text-gray-400">
              {t("desk.coverage", {
                linked: attempts.filter(matches).length,
                total: attempts.length,
              })}
            </p>
            <div className="flex flex-wrap gap-1 mt-4">
              {(["tasks", "sessions", "usage"] as const).map((k) => (
                <button
                  key={k}
                  aria-pressed={tab === k}
                  onClick={() => {
                    setFocusedUsage(undefined);
                    setTab(k);
                  }}
                  className={
                    "rounded-md px-3 py-1.5 text-xs " +
                    (tab === k ? "bg-accent/15 text-accent" : "text-gray-400 hover:bg-surface-4")
                  }
                >
                  {t("desk." + k)} · {data[k].length}
                </button>
              ))}
            </div>
            {tab === "usage" && (
              <p className="mt-3 text-xs leading-5 text-gray-400">{t("desk.usageHint")}</p>
            )}
          </>
        )}
      </div>
      {data?.updatedAt && (
        <div className="max-h-80 overflow-y-auto text-xs">
          {!data[tab].length && <p className="px-5 pb-4 text-gray-400">{t("desk.none")}</p>}
          {tab === "tasks" &&
            data.tasks.map((task) => (
              <details key={task.runId + ":" + task.id} className="group border-t border-border">
                <summary className="flex cursor-pointer items-center gap-2 px-4 py-3 hover:bg-surface-3">
                  <ChevronRight className="w-4 h-4 shrink-0 group-open:rotate-90 text-gray-500" />
                  <span
                    className="flex-1 min-w-0 truncate text-sm text-gray-200"
                    title={task.title}
                  >
                    {task.title || task.id}
                  </span>
                  <span className="text-gray-400">
                    {t("desk.runs", { n: task.attempts.length })}
                  </span>
                  {badge(task.status)}
                </summary>
                <div className="px-5 pb-4 pl-10 break-words text-gray-400">
                  <p className="text-gray-200">{task.title}</p>
                  <p className="mt-1 font-mono break-all">
                    {task.runId} / {task.id}
                  </p>
                  {task.attempts.map((a) => {
                    const u = matches(a);
                    const part = u?.verified?.find((v) => v.id === a.id);
                    return (
                      <div key={a.id} className="mt-3 border-l-2 border-border pl-3 space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          {badge(a.status)}
                          <span className="font-mono">{a.id}</span>
                          {a.start && (
                            <span>
                              {new Date(a.start).toLocaleString()}{" "}
                              {a.end && " → " + new Date(a.end).toLocaleString()}
                            </span>
                          )}
                        </div>
                        <div>
                          {u
                            ? sessionLink(u)
                            : t(
                                data.loading
                                  ? "desk.syncing"
                                  : a.sessionId
                                    ? "desk.noLocal"
                                    : a.orcaId
                                      ? "desk.noMatch"
                                      : "desk.noOwner"
                              )}
                        </div>
                        {u && (
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <button className={deskBtn} onClick={() => choose(u.id, task.id)}>
                              {t("ops.review")}
                            </button>
                            {part ? (
                              <span className="text-accent">
                                {t("ops.verified")} · {fmtCostFull(part.cost, 4)} ·{" "}
                                {t("desk.requests", { n: part.requests })}
                              </span>
                            ) : (
                              <span>{t("ops.noSplit")}</span>
                            )}
                          </div>
                        )}
                        {u && (
                          <button
                            className="text-gray-400 hover:text-accent"
                            onClick={() => {
                              setFocusedUsage(u.id);
                              setTab("usage");
                            }}
                          >
                            {t(u.attempts > 1 ? "desk.shared" : "desk.usage")} →
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </details>
            ))}
          {tab === "sessions" &&
            data.sessions.map((s) => {
              const u = matches(s);
              return (
                <div
                  key={s.id}
                  className="flex gap-3 items-center justify-between border-t border-border px-5 py-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm text-gray-200 truncate" title={s.title}>
                      {s.title || s.id}
                    </p>
                    <p className="text-gray-400 mt-1">
                      {s.provider} · {s.kind} · {u ? sessionLink(u) : s.id.slice(0, 8)}
                    </p>
                  </div>
                  {badge(s.status)}
                </div>
              );
            })}
          {tab === "usage" &&
            data.usage.map((u) => (
              <div
                key={u.id}
                ref={focusedUsage === u.id ? focusedRow : undefined}
                className={
                  "flex flex-wrap items-center justify-between gap-2 px-5 py-3 border-t border-border " +
                  (focusedUsage === u.id ? "bg-accent/10 border-l-2 border-l-accent" : "")
                }
              >
                <div className="min-w-0">
                  <p className="truncate text-sm text-gray-200 mb-1">
                    {u.name || u.id.slice(0, 8)}
                  </p>
                  {sessionLink(u)}
                  {u.attempts > 1 && (
                    <p className="mt-1 text-amber-400">
                      {t("desk.shared")} · {t("desk.runs", { n: u.attempts })}
                    </p>
                  )}
                </div>
                <div className="text-right text-gray-400 tabular-nums">
                  <p className="text-sm text-gray-100">
                    {u.cost && u.cost > 0 ? fmtCostFull(u.cost, 4) : t("desk.noPrice")}
                  </p>
                  {u.verified?.length && (
                    <p>
                      {t("ops.noSplit")} ·{" "}
                      {fmtCostFull((u.cost || 0) - u.verified.reduce((n, c) => n + c.cost, 0), 4)}
                    </p>
                  )}
                  {u.requests > 0 && (
                    <p className="mt-1">
                      {fmt(u.tokens || 0)} tokens · {t("desk.requests", { n: fmt(u.requests) })}
                    </p>
                  )}
                </div>
              </div>
            ))}
        </div>
      )}
    </section>
  );
}

type DeskTab = "overview" | "inbox" | "projects" | "agents" | "ledger" | "review" | "report";
type Period = "day" | "week" | "month";
const deskBtn =
  "rounded-md border border-border px-2.5 py-1.5 text-xs text-gray-300 hover:bg-surface-4 disabled:opacity-40";
const deskField = "input min-w-0 w-full text-sm";
function deskDates(period: Period, offset: number) {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  if (period === "month") start.setMonth(start.getMonth() + offset, 1);
  else if (period === "week")
    start.setDate(start.getDate() - ((start.getDay() + 6) % 7) + offset * 7);
  else start.setDate(start.getDate() + offset);
  const end = new Date(start);
  if (period === "month") end.setMonth(end.getMonth() + 1);
  else end.setDate(end.getDate() + (period === "week" ? 7 : 1));
  return [start.getTime(), Math.min(Date.now() + 1, end.getTime())] as const;
}
function deskGroups<T>(items: T[], key: (item: T) => string) {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const k = key(item);
    const group = map.get(k) ?? [];
    group.push(item);
    map.set(k, group);
  }
  return map;
}
function deskItems(data: DeskSnapshot, orca?: OrcaSnapshot) {
  type Issue = {
    id: string;
    session: DeskSession;
    kind: string;
    when: string;
    state: string;
    events: DeskSnapshot["alerts"][number]["events"];
    task: string;
  };
  const items = new Map<string, Issue>();
  const sessions = new Map(data.sessions.map((s) => [s.id, s]));
  const add = (
    s: DeskSession,
    kind: string,
    when: string,
    events: Issue["events"] = [],
    task = ""
  ) => {
    const id = JSON.stringify([s.id, kind, when, task, events[0]?.tool]);
    const saved = data.triage.find(
      (x) => x.source === s.source && x.provider === s.provider && x.item === id
    );
    const state =
      saved && (saved.state !== "later" || Date.now() - saved.changed < 3600000)
        ? saved.state
        : "open";
    items.set(id, { id, session: s, kind, when, events, state, task });
  };
  for (const s of data.sessions) {
    if (s.status === "active" && s.awaiting_input_since && focusState(s) !== "idle")
      add(s, focusState(s), s.awaiting_input_since);
    if (
      s.status === "error" &&
      Date.parse(s.last_activity || s.started_at) >= data.from &&
      Date.parse(s.last_activity || s.started_at) < data.to
    )
      add(s, "failed", s.last_activity || s.started_at);
  }
  for (const a of data.alerts) {
    const s = sessions.get(a.sessionId);
    if (s && a.events[0]) add(s, a.kind, a.events[0].at, a.events);
  }
  for (const r of data.reviews) {
    const s = sessions.get(r.session_id);
    if (s && r.decision === "pending")
      add(s, "pending", new Date(r.submitted).toISOString(), [], r.task);
  }
  const rank = [
    "reply",
    "interrupted",
    "unknown",
    "failed",
    "pending",
    "repeat",
    "stall",
    "conflict",
  ];
  const queue = [...items.values()].sort(
    (a, b) => rank.indexOf(a.kind) - rank.indexOf(b.kind) || a.when.localeCompare(b.when)
  );
  const blocked = orca?.stale
    ? []
    : orca?.tasks.filter((t) => ["blocked", "failed", "waiting"].includes(t.status)) || [];
  const waiting = orca?.stale
    ? []
    : orca?.sessions.filter((s) => ["blocked", "waiting"].includes(s.status)) || [];
  return { queue, blocked, waiting };
}

function DeskBoard({
  tab,
  data,
  orca,
  period,
  onChange,
  choose,
  selected,
}: {
  tab: DeskTab;
  data: DeskSnapshot;
  orca?: OrcaSnapshot;
  period: Period;
  onChange: () => void;
  choose: (id: string, task?: string) => void;
  selected: { id: string; task: string };
}) {
  const { t } = useTranslation("dashboard");
  const l = (k: string) => t("ops." + k);
  const [history, setHistory] = useState(false);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const [copied, setCopied] = useState(false);
  const save = async (id: string, action: string, values: Record<string, unknown>) => {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      await api.analytics.annotate({ id, action, ...values });
      setMessage("saved");
      onChange();
    } catch {
      setMessage("saveError");
    } finally {
      setBusy(false);
    }
  };
  const byId = new Map(data.sessions.map((s) => [s.id, s]));
  const costs = deskGroups(data.costs, (c) => c.sessionId || "");
  const sum = (rows: DeskSnapshot["costs"]) => rows.reduce((a, b) => a + b.cost, 0);
  const keyOf = (s: DeskSession) => JSON.stringify([s.source, s.root]);
  const groups = deskGroups(
    data.sessions.filter((s) => !!s.root),
    keyOf
  );
  const charges = (s: DeskSession) => sum(costs.get(s.id) || []);
  const total = sum(data.costs);
  const unassigned = data.costs.filter((c) => !c.sessionId || !byId.get(c.sessionId)?.root);
  const tasks = (s: DeskSession) =>
    s.source !== "local"
      ? []
      : orca?.tasks.filter((task) =>
          task.attempts.some((a) => a.sessionId === s.id && a.provider === s.provider)
        ) || [];
  const { queue, blocked, waiting } = deskItems(data, orca);
  const visible = queue.filter((i) => history === ["later", "handled"].includes(i.state));
  const pending = queue.filter((i) => i.kind === "pending");
  const inRange = (ms: number | null) => ms !== null && ms >= data.from && ms < data.to;
  const accepted = data.reviews.filter((r) => r.decision === "accept" && inRange(r.decided));
  const returned = data.reviews.filter((r) => r.decision === "return" && inRange(r.decided));
  const projectRows = [...groups.values()]
    .map((ss) => {
      const s = ss[0]!;
      const rule = data.projects.find((p) => s.source === p.source && s.root === p.root);
      const amount = ss.reduce((n, x) => n + charges(x), 0);
      const ratio = period === "month" && rule?.budget ? amount / rule.budget : 0;
      return { ss, s, rule, amount, ratio };
    })
    .sort((a, b) => b.ratio - a.ratio || b.amount - a.amount);
  const name = (s: DeskSession) => s.name || s.id.slice(0, 12);
  const link = (s: DeskSession) => (
    <Link
      className="text-accent hover:underline break-all"
      to={"/sessions/" + encodeURIComponent(s.id)}
    >
      {name(s)} →
    </Link>
  );
  const sessionRow = (s: DeskSession) => (
    <div
      className="flex items-center justify-between gap-2 border-t border-border py-2 flex-wrap"
      key={s.id}
    >
      <div className="min-w-0 flex-1">
        {link(s)}
        <div className="text-gray-400 mt-1">
          {s.provider} · {s.model || "—"} ·{" "}
          {s.status === "active" ? t("desk." + focusState(s)) : s.status} ·{" "}
          {timeAgo(s.last_activity || s.started_at)}
        </div>
      </div>
      <span>{costs.has(s.id) ? fmtCostFull(charges(s), 4) : "—"}</span>
      <button className={deskBtn} onClick={() => choose(s.id)}>
        {l("review")}
      </button>
    </div>
  );
  const stale = data.gateways.some(
    (g) => g.status === "error" || !g.last_sync_at || Date.now() - g.last_sync_at > 900000
  );
  const origins = data.origins.filter(
    (o) =>
      o.status === "error" || !o.last_sync_at || Date.now() - Date.parse(o.last_sync_at) > 900000
  );
  const title = (kind: string) =>
    ["reply", "unknown", "interrupted"].includes(kind) ? t("desk." + kind) : l(kind);
  const report = [
    l(period) +
      " · " +
      new Date(data.from).toLocaleDateString() +
      " – " +
      new Date(data.to - 1).toLocaleDateString(),
    l("inbox") + " · " + visibleCount(queue) + " + Orca " + (blocked.length + waiting.length),
    ...queue
      .filter((i) => !["handled", "later"].includes(i.state))
      .map(
        (i) => "• " + title(i.kind) + " · " + i.session.provider + " · " + i.session.id.slice(0, 8)
      ),
    ...blocked.map((x) => "• Orca · " + x.id + " · " + x.status),
    ...waiting.map((x) => "• Orca · " + x.provider + " · " + x.status),
    l("ledger") +
      " · " +
      fmtCostFull(total, 4) +
      " · " +
      l("unassigned") +
      " " +
      fmtCostFull(sum(unassigned), 4),
    ...projectRows
      .filter((x) => x.amount > 0)
      .map(
        (x) =>
          "• " + x.s.source + " / " + pathBasename(x.s.root!) + " · " + fmtCostFull(x.amount, 4)
      ),
    l("accept") + " " + accepted.length + " · " + l("return") + " " + returned.length,
    ...accepted.map((r) => "• v" + r.version + " · " + r.summary + " · " + r.revision),
    ...(stale || !data.gateways.length || origins.length || orca?.stale || orca?.partial
      ? [t("desk.lag")]
      : []),
    l("reportHint"),
  ].join("\n");
  function visibleCount(a: typeof queue) {
    return a.filter((i) => !["handled", "later"].includes(i.state)).length;
  }
  const reviewSession = byId.get(selected.id);
  const versions = data.reviews.filter(
    (r) => r.session_id === selected.id && r.task === selected.task
  );
  const last = versions[0];
  const summary = (label: string, value: string | number) => (
    <div className="p-3 bg-surface-1 rounded-lg border border-border">
      <div className="text-gray-400 mb-1">{label}</div>
      <strong className="text-gray-100 text-base tabular-nums break-words">{value}</strong>
    </div>
  );
  const empty = <p className="py-4 text-gray-400">{t("desk.none")}</p>;
  return (
    <section className="card p-4 sm:p-5 text-sm text-gray-300 min-w-0 space-y-4">
      <div className="flex flex-wrap gap-2 items-center justify-between">
        <h2 className="font-semibold text-gray-100">{l(tab)}</h2>
        {message && (
          <span
            role="status"
            className={message === "saved" ? "text-emerald-400" : "text-amber-400"}
          >
            {l(message)}
          </span>
        )}
        {tab === "inbox" && (
          <button className={deskBtn} onClick={() => setHistory(!history)}>
            {history ? l("open") : l("history")}
          </button>
        )}
        {["projects", "agents"].includes(tab) && (
          <input
            type="search"
            className="input max-w-xs w-full"
            placeholder={t("desk.search")}
            aria-label={t("desk.search")}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        )}
      </div>
      {origins.map((o) => (
        <p key={o.id} className="text-amber-400 text-xs">
          {o.id} · {t("desk.stale")} · {o.last_sync_at ? timeAgo(o.last_sync_at) : t("desk.never")}
        </p>
      ))}
      {tab === "inbox" && (
        <>
          {!history && (
            <>
              <p className="text-xs text-gray-400">{l("liveHint")}</p>
              {orca?.stale && <p className="text-amber-400">{t("desk.offline")}</p>}
              {[...blocked, ...waiting].map((a) => (
                <div className="text-amber-400 break-all" key={a.id}>
                  Orca · {a.title || a.id} · {a.status}
                </div>
              ))}
              {projectRows
                .filter((x) => x.ratio >= 0.8)
                .map((x) => (
                  <div className="text-amber-400 break-all" key={keyOf(x.s)}>
                    {x.s.root} · {l("budget")} · {Math.floor(x.ratio * 100)}%
                  </div>
                ))}
            </>
          )}
          {visible.map((i) => (
            <article key={i.id} className="border-t border-border pt-3">
              <div className="flex flex-wrap gap-2 items-center">
                <b className={i.state === "read" ? "text-gray-400" : "text-amber-400"}>
                  {title(i.kind)}
                </b>
                <span className="text-xs text-gray-400">
                  {i.session.source} · {i.session.provider} · {timeAgo(i.when)}
                </span>
                {link(i.session)}
              </div>
              {i.events.length > 0 && (
                <div className="mt-2 text-xs text-gray-400 break-all">
                  {i.events.map((e) => (
                    <Link
                      key={e.id}
                      className="block text-accent hover:underline"
                      to={`/sessions/${encodeURIComponent(i.session.id)}?tab=timeline&event=${e.id}&at=${encodeURIComponent(e.at)}`}
                    >
                      #{e.id} · {new Date(e.at).toLocaleString()} · {e.type} · {e.tool} →
                    </Link>
                  ))}
                  <p>{l("diagnosis")}</p>
                </div>
              )}
              <div className="mt-2 flex flex-wrap gap-2">
                {i.kind === "pending" ? (
                  <button className={deskBtn} onClick={() => choose(i.session.id, i.task)}>
                    {l("review")} →
                  </button>
                ) : (
                  (history ? ["open"] : ["read", "later", "handled"]).map((state) => (
                    <button
                      key={state}
                      className={deskBtn}
                      disabled={busy || i.state === state}
                      onClick={() => save(i.session.id, "triage", { state, item: i.id })}
                    >
                      {l(state)}
                    </button>
                  ))
                )}
              </div>
            </article>
          ))}
          {!visible.length &&
            (history ||
              (!(blocked.length + waiting.length) && !projectRows.some((x) => x.ratio >= 0.8))) &&
            empty}
        </>
      )}
      {tab === "projects" && (
        <>
          <p className="text-xs leading-5 text-gray-400">{l("rootHint")}</p>
          {projectRows
            .filter(({ ss }) =>
              ss.some((s) =>
                [s.cwd, name(s), s.provider, s.model, s.source]
                  .join(" ")
                  .toLowerCase()
                  .includes(query.toLowerCase())
              )
            )
            .map(({ s, ss, rule, amount, ratio }) => {
              const ids = new Set(ss.map((x) => x.id));
              const memory = data.reviews.filter(
                (r) => r.decision === "accept" && ids.has(r.session_id)
              );
              const work = Array.from(new Map(ss.flatMap(tasks).map((t) => [t.id, t])).values());
              return (
                <details className="border-t border-border pt-3" key={keyOf(s)}>
                  <summary className="cursor-pointer">
                    <b className="text-gray-100 break-all">{pathBasename(s.root!)} </b>
                    <span className="text-xs text-gray-400">
                      {" "}
                      · {s.source} · {t("desk.sessions")} {ss.length} · {t("desk.tasks")}{" "}
                      {work.length}
                    </span>
                    <span
                      className={
                        ratio >= 1
                          ? "text-red-400"
                          : ratio >= 0.8
                            ? "text-amber-400"
                            : "text-accent"
                      }
                    >
                      {" "}
                      · {fmtCostFull(amount)}{" "}
                      {rule?.budget &&
                        period === "month" &&
                        " / " + fmtCostFull(rule.budget) + " · " + Math.floor(ratio * 100) + "%"}
                    </span>
                    <p className="text-xs text-gray-400 mt-1 break-all">{s.root}</p>
                  </summary>
                  <form
                    key={JSON.stringify(rule)}
                    className="my-4 grid gap-2 text-xs"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const v = new FormData(e.currentTarget);
                      void save(s.id, "project", {
                        root: v.get("root"),
                        charter: v.get("charter"),
                        budget: v.get("budget") ? Number(v.get("budget")) : null,
                      });
                    }}
                  >
                    <label>
                      {l("root")}
                      <input
                        className={deskField}
                        required
                        name="root"
                        defaultValue={s.root || ""}
                      />
                    </label>
                    <div className="grid sm:grid-cols-2 gap-3">
                      <label>
                        {l("budget")}
                        <input
                          className={deskField}
                          type="number"
                          min=".01"
                          step=".01"
                          name="budget"
                          defaultValue={rule?.budget ?? ""}
                        />
                      </label>
                      <label>
                        {l("charter")}
                        <input
                          className={deskField}
                          placeholder="AGENTS.md"
                          maxLength={300}
                          name="charter"
                          defaultValue={rule?.charter || ""}
                        />
                      </label>
                    </div>
                    <div className="flex gap-2">
                      <button className={deskBtn} disabled={busy}>
                        {l("save")}
                      </button>
                      {rule && (
                        <button
                          type="button"
                          className={deskBtn}
                          disabled={busy}
                          onClick={() => {
                            if (window.confirm(l("clear")))
                              void save(s.id, "project", { root: s.root, clear: true });
                          }}
                        >
                          {l("clear")}
                        </button>
                      )}
                    </div>
                  </form>
                  {memory.length > 0 && <h3 className="text-emerald-400">{l("memory")}</h3>}
                  {memory.map((r) => (
                    <p
                      className="break-all text-xs my-2"
                      key={JSON.stringify([r.session_id, r.task, r.version])}
                    >
                      v{r.version} · {r.summary} · {r.revision} · {r.evidence}
                    </p>
                  ))}
                  {work.map((t) => (
                    <p key={t.id} className="text-xs break-all py-1">
                      Orca · {t.title} · {t.status}
                    </p>
                  ))}
                  {ss.map(sessionRow)}
                </details>
              );
            })}
          {!projectRows.length && empty}
        </>
      )}
      {tab === "agents" && (
        <>
          <p className="text-gray-400 text-xs">{l("observed")}</p>
          {[...deskGroups(data.sessions, (s) => JSON.stringify([s.source, s.provider]))].map(
            ([k, ss]) => {
              const s = ss[0]!;
              const children = ss.reduce((a, x) => a + x.children, 0);
              const rows = ss.filter((x) =>
                [x.source, x.provider, x.cwd, x.model, name(x)]
                  .join(" ")
                  .toLowerCase()
                  .includes(query.toLowerCase())
              );
              if (!rows.length) return null;
              return (
                <details className="border-t border-border pt-3" key={k}>
                  <summary className="cursor-pointer break-all">
                    <b>
                      {s.provider} · {s.source}
                    </b>{" "}
                    · {timeAgo(s.last_activity || s.started_at)}
                    <p className="text-xs text-gray-400 mt-1">
                      {t("desk.sessions")} {ss.length} · {l("children")} {children} ·{" "}
                      {fmtCostFull(ss.reduce((n, x) => n + charges(x), 0))}
                    </p>
                    <p className="mt-1 text-xs text-accent">
                      {[
                        ss.some((x) => x.eventId) && l("events"),
                        ss.some((x) => tasks(x).length) && "Orca",
                        ss.some((x) => costs.has(x.id)) && "Magpie",
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </summary>
                  {rows.map(sessionRow)}
                </details>
              );
            }
          )}
        </>
      )}
      {tab === "ledger" && (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-xs">
            {summary("Magpie · USD", fmtCostFull(total, 4))}
            {summary(l("assigned"), fmtCostFull(total - sum(unassigned), 4))}
            {summary(l("unassigned"), fmtCostFull(sum(unassigned), 4))}
            {summary(l("zero"), fmt(data.costs.reduce((a, b) => a + b.zeroCost, 0)))}
          </div>
          <p className="text-xs text-gray-400 leading-5">{l("ledgerHint")}</p>
          {(stale || !data.gateways.length) && (
            <p className="text-amber-400 text-xs">{t("desk.lag")}</p>
          )}
          {data.gateways.map((g) => (
            <div className="text-xs text-gray-400" key={g.source + ":" + g.port}>
              {g.source} · {g.port} · {g.status} ·{" "}
              {g.last_sync_at ? timeAgo(new Date(g.last_sync_at).toISOString()) : t("desk.never")}
            </div>
          ))}
          {[
            ...deskGroups(data.costs, (c) =>
              JSON.stringify([c.source, c.provider, c.model, c.port])
            ),
          ]
            .sort((a, b) => sum(b[1]) - sum(a[1]))
            .map(([k, list]) => {
              const row = list[0]!;
              return (
                <details key={k} className="border-t border-border pt-3">
                  <summary className="cursor-pointer break-all">
                    {row.source} · {row.port} · {row.provider} · {row.model} ·{" "}
                    <b className="text-accent">{fmtCostFull(sum(list), 4)}</b>
                  </summary>
                  {list.map((c) => {
                    const s = byId.get(c.sessionId || "");
                    return (
                      <div key={c.sessionId || "none"} className="mt-2 text-xs break-all">
                        {s ? link(s) : l("unassigned")} · {fmtCostFull(c.cost, 4)} · {fmt(c.tokens)}{" "}
                        tokens · {t("desk.requests", { n: fmt(c.requests) })}
                        {s && (
                          <div className="mt-1 text-gray-400">
                            {s.root || l("unassigned")}{" "}
                            {tasks(s).map((t) => (
                              <p key={t.id}>
                                Orca · {t.id} · {t.title} · {l("noSplit")}
                              </p>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </details>
              );
            })}
          {!data.costs.length && empty}
        </>
      )}
      {tab === "review" && (
        <>
          <p className="text-xs leading-5 text-gray-400">{l("reviewHint")}</p>
          <label className="block text-xs">
            {t("desk.sessions")}
            <select
              className={deskField}
              value={selected.id}
              onChange={(e) => choose(e.target.value)}
            >
              <option value="">—</option>
              {data.sessions.map((s) => (
                <option value={s.id} key={s.id}>
                  {s.source} · {s.provider} · {name(s)} · {s.id.slice(0, 8)}
                </option>
              ))}
            </select>
          </label>
          {!reviewSession &&
            pending.map((i) => (
              <button className={deskBtn} key={i.id} onClick={() => choose(i.session.id, i.task)}>
                {l("pending")} · {name(i.session)} {i.task}
              </button>
            ))}
          {reviewSession && (
            <div className="space-y-3 break-words" key={JSON.stringify(selected)}>
              {link(reviewSession)}
              <label className="block text-xs">
                {t("desk.tasks")}
                <select
                  className={deskField}
                  value={selected.task}
                  onChange={(e) => choose(selected.id, e.target.value)}
                >
                  <option value="">{t("desk.sessions")}</option>
                  {[
                    ...new Set([
                      ...tasks(reviewSession).map((t) => t.id),
                      ...data.reviews
                        .filter((r) => r.session_id === selected.id && r.task)
                        .map((r) => r.task),
                    ]),
                  ].map((id) => (
                    <option key={id} value={id}>
                      {tasks(reviewSession).find((x) => x.id === id)?.title || id} · {id}
                    </option>
                  ))}
                </select>
              </label>
              {last?.decision !== "pending" && (
                <form
                  className="grid gap-3 text-xs"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void save(selected.id, "submit", {
                      task: selected.task,
                      version: last?.version || 0,
                      ...Object.fromEntries(new FormData(e.currentTarget)),
                    });
                  }}
                >
                  <label>
                    {l("result")}
                    <textarea className={deskField} name="summary" required maxLength={500} />
                  </label>
                  <label>
                    {l("evidence")}
                    <input className={deskField} required name="evidence" maxLength={300} />
                  </label>
                  <label>
                    {l("revision")}
                    <input
                      className={deskField}
                      name="revision"
                      placeholder="PR#123 / diff:result.patch"
                      required
                      maxLength={128}
                    />
                  </label>
                  <button disabled={busy} className={deskBtn}>
                    {l("submit")} · v{(last?.version || 0) + 1}
                  </button>
                </form>
              )}
              {versions.map((r) => (
                <article
                  key={r.version}
                  className="rounded-lg bg-surface-1 p-4 space-y-2 text-xs break-all"
                >
                  <b>
                    v{r.version} · {l(r.decision)} ·{" "}
                    {new Date(r.decided || r.submitted).toLocaleString()}
                  </b>
                  <p>{r.summary}</p>
                  <p>
                    {l("evidence")} · {r.evidence}
                  </p>
                  <p>
                    {l("revision")} · {r.revision}
                  </p>
                  {r.reason && <p className="text-amber-400">{r.reason}</p>}
                  {r.decision === "pending" && (
                    <>
                      {Date.now() - r.submitted <= 604800000 ? (
                        <form
                          className="flex flex-wrap items-center gap-2"
                          onSubmit={(e) => {
                            e.preventDefault();
                            void save(selected.id, "accept", {
                              task: r.task,
                              version: r.version,
                              confirm: true,
                            });
                          }}
                        >
                          <label>
                            <input type="checkbox" required /> {l("confirm")}
                          </label>
                          <button className={deskBtn} disabled={busy}>
                            {l("accept")}
                          </button>
                        </form>
                      ) : (
                        <p>{l("expired")}</p>
                      )}
                      <form
                        className="flex gap-2"
                        onSubmit={(e) => {
                          e.preventDefault();
                          void save(selected.id, "return", {
                            task: r.task,
                            version: r.version,
                            reason: new FormData(e.currentTarget).get("reason"),
                          });
                        }}
                      >
                        <input
                          className={deskField}
                          placeholder={l("reason")}
                          aria-label={l("reason")}
                          maxLength={300}
                          name="reason"
                          required
                        />
                        <button className={deskBtn + " shrink-0"} disabled={busy}>
                          {l("return")}
                        </button>
                      </form>
                    </>
                  )}
                </article>
              ))}
            </div>
          )}
        </>
      )}
      {tab === "report" && (
        <>
          <pre className="bg-surface-1 p-4 text-sm leading-7 whitespace-pre-wrap break-words rounded-lg">
            {report}
          </pre>
          <button
            className={deskBtn}
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(report);
                setCopied(true);
              } catch {
                setMessage("copyError");
              }
            }}
          >
            {l(copied ? "copied" : "copy")}
          </button>
        </>
      )}
    </section>
  );
}

function Workbench({
  sessions,
  loaded,
  incomplete,
  refresh,
}: {
  sessions: Map<string, Session>;
  loaded: boolean;
  incomplete: boolean;
  refresh: number;
}) {
  const { t } = useTranslation("dashboard");
  const [filter, setFilter] = useState<FocusState | "all">("all");
  const [query, setQuery] = useState("");
  const [orcaOnly, setOrcaOnly] = useState(false);
  const [orca, setOrca] = useState<OrcaSnapshot>();
  useEffect(() => {
    let disposed = false;
    let timer: ReturnType<typeof setTimeout>;
    async function update() {
      let busy = false;
      try {
        const result = await api.analytics.orca();
        if (disposed) return;
        setOrca(result);
        if (result.excluded) return;
        busy = !!result.loading;
      } catch {
        if (disposed) return;
        setOrca((old) => ({
          sessions: [],
          tasks: [],
          usage: [],
          ...old,
          stale: true,
          loading: false,
        }));
      }
      timer = setTimeout(update, busy ? 2500 : 60000);
    }
    void update();
    return () => {
      disposed = true;
      clearTimeout(timer);
    };
  }, [refresh]);
  const [tab, setTab] = useUrlTab<DeskTab>(
    ["overview", "inbox", "projects", "agents", "ledger", "review", "report"],
    "overview",
    { param: "view" }
  );
  const [period, setPeriod] = useState<Period>("month");
  const [offset, setOffset] = useState(0);
  const [version, setVersion] = useState(0);
  const [selected, setSelected] = useState({ id: "", task: "" });
  const [desk, setDesk] = useState<DeskSnapshot>();
  const [failed, setFailed] = useState(false);
  const [limit, setLimit] = useState(40);
  const choose = (id: string, task = "") => {
    setSelected({ id, task });
    setTab("review");
  };
  useEffect(() => {
    let disposed = false;
    let timer: ReturnType<typeof setTimeout>;
    async function update() {
      try {
        const value = await api.analytics.desk(...deskDates(period, offset), selected.id);
        if (!disposed) {
          setDesk(value);
          setFailed(false);
        }
      } catch {
        if (!disposed) setFailed(true);
      }
      if (!disposed) timer = setTimeout(update, 30000);
    }
    void update();
    return () => {
      disposed = true;
      clearTimeout(timer);
    };
  }, [refresh, version, period, offset, selected.id]);
  const active = desk
    ? desk.sessions
        .filter((s) => s.status === "active")
        .map((s) => ({ ...sessions.get(s.id), ...s }))
    : Array.from(sessions.values());
  const inbox = desk ? deskItems(desk, orca) : null;
  const count = inbox
    ? inbox.queue.filter((x) => !["handled", "later"].includes(x.state)).length +
      inbox.blocked.length +
      inbox.waiting.length
    : 0;
  useEffect(() => setLimit(40), [filter, query, orcaOnly]);
  const rows = active
    .filter((s) => s.status === "active" && !s.id.startsWith("codex-process:"))
    .map((s) => {
      const key = JSON.stringify([s.source || "local", s.provider || "claude", s.id]);
      const provider = {
        claude: "Claude Code",
        cursor: "Cursor",
        codex: "Codex",
        agy: "Antigravity",
        opencode: "OpenCode",
      }[s.provider || "claude"];
      return {
        s,
        key,
        provider,
        linked:
          (s.source || "local") === "local" &&
          orca?.usage.some((u) => u.id === s.id && u.provider === (s.provider || "claude")),
        state: focusState(s),
      };
    })
    .filter(
      ({ s, provider, linked }) =>
        (!orcaOnly || linked) &&
        [s.name, s.cwd, s.model, s.id, s.source, provider].some((v) =>
          v?.toLowerCase().includes(query.trim().toLowerCase())
        )
    )
    .sort(
      (a, b) =>
        focusStates.indexOf(a.state) - focusStates.indexOf(b.state) ||
        (a.s.awaiting_input_since || "").localeCompare(b.s.awaiting_input_since || "")
    );
  const shown = rows.filter((row) => filter === "all" || row.state === filter);
  return (
    <div className="min-w-0 space-y-4">
      <div className="flex gap-1 flex-wrap items-center rounded-xl bg-surface-2 border border-border p-2">
        {(["overview", "inbox", "projects", "agents", "ledger", "review", "report"] as const).map(
          (k) => (
            <button
              key={k}
              onClick={() => setTab(k)}
              aria-pressed={tab === k}
              className={
                "text-sm rounded-lg px-3 py-2 " +
                (tab === k
                  ? "bg-accent/15 text-accent font-medium"
                  : "text-gray-300 hover:bg-surface-4")
              }
            >
              {t("ops." + k)}
              {k === "inbox" && count > 0 && <b className="ml-2 text-xs text-amber-400">{count}</b>}
            </button>
          )
        )}
      </div>
      {failed && (
        <p role="status" className="text-xs text-amber-400">
          {t("ops.loadError")}
        </p>
      )}
      {tab !== "overview" && (
        <>
          <div className="flex items-center flex-wrap gap-2 text-xs text-gray-400">
            {(["day", "week", "month"] as const).map((p) => (
              <button
                className={deskBtn + (p === period ? " bg-accent/15 text-accent" : "")}
                key={p}
                aria-pressed={period === p}
                onClick={() => {
                  if (p !== period || offset) {
                    setDesk(undefined);
                    setPeriod(p);
                    setOffset(0);
                  }
                }}
              >
                {t("ops." + p)}
              </button>
            ))}
            <button
              className={deskBtn}
              aria-label={t("ops.prev")}
              onClick={() => {
                setDesk(undefined);
                setOffset((x) => x - 1);
              }}
            >
              ←
            </button>
            {desk && (
              <span>
                {new Date(desk.from).toLocaleDateString()} –{" "}
                {new Date(desk.to - 1).toLocaleDateString()}
              </span>
            )}
            <button
              disabled={!offset}
              className={deskBtn}
              aria-label={t("ops.next")}
              onClick={() => {
                setDesk(undefined);
                setOffset((x) => x + 1);
              }}
            >
              →
            </button>
          </div>
          {desk ? (
            <DeskBoard
              key={tab}
              data={desk}
              orca={orca}
              tab={tab}
              period={period}
              choose={choose}
              selected={selected}
              onChange={() => setVersion((n) => n + 1)}
            />
          ) : (
            !failed && <p>{t("common:loading")}</p>
          )}
        </>
      )}
      {tab === "overview" && (
        <div className="grid min-w-0 gap-5 xl:grid-cols-[minmax(0,1fr)_19rem] items-start">
          <div className="grid gap-5 min-w-0">
            <OrcaPanel data={orca} choose={choose} />
            <section className="card min-w-0">
              <div className="p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="font-semibold text-gray-100">{t("desk.open")}</h2>
                  <button
                    aria-pressed={orcaOnly}
                    onClick={() => {
                      setOrcaOnly(!orcaOnly);
                      setFilter("all");
                    }}
                    className={
                      `flex items-center gap-2 rounded-lg border px-3 py-2 text-xs ` +
                      (orcaOnly
                        ? "border-accent text-accent bg-accent/10"
                        : "border-border text-gray-300 hover:bg-surface-4")
                    }
                  >
                    <GitBranch className="w-3.5 h-3.5" />
                    {t("desk.only")}
                  </button>
                </div>
                <p className="text-xs leading-5 text-gray-400 mt-2">{t("desk.hint")}</p>
                <div className="relative mt-4">
                  <Search className="absolute left-3 top-3 h-4 w-4 text-gray-500" />
                  <input
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={t("desk.search")}
                    aria-label={t("desk.search")}
                    className="bg-surface-1 border border-border rounded-lg w-full pl-9 pr-3 py-2.5 text-sm text-gray-200"
                  />
                </div>
                {incomplete && !desk && (
                  <p role="status" className="text-amber-400 text-xs mt-3">
                    {t("desk.partial")}
                  </p>
                )}
              </div>
              {loaded || desk ? (
                <>
                  <div className="flex flex-wrap gap-1 px-4 pb-3">
                    {(["all", ...focusStates] as const).map((k) => (
                      <button
                        key={k}
                        aria-pressed={k === filter}
                        onClick={() => setFilter(k)}
                        className={
                          `rounded-md px-2 py-1.5 text-xs hover:bg-surface-4 ` +
                          (filter === k ? "bg-accent/15 text-gray-100" : "text-gray-400")
                        }
                      >
                        {k === "all" ? t("sessions:filterAll") : t("desk." + k)}{" "}
                        <b className={k === "all" ? "text-gray-300" : focusColors[k]}>
                          {k === "all" ? rows.length : rows.filter((r) => r.state === k).length}
                        </b>
                      </button>
                    ))}
                  </div>
                  {shown.length === 0 && (
                    <p className="border-t border-border text-sm text-gray-400 p-6">
                      {t("desk.empty")}
                    </p>
                  )}
                  {shown.slice(0, limit).map(({ s, key, linked, state, provider }) => (
                    <div
                      key={key}
                      className="flex items-center border-t border-border pr-3 hover:bg-surface-3 transition-colors"
                    >
                      <Link
                        to={`/sessions/` + encodeURIComponent(s.id)}
                        className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1 px-2 sm:px-4 py-4"
                      >
                        <div
                          className={`flex flex-col gap-1 text-xs shrink-0 ` + focusColors[state]}
                        >
                          <span className="flex items-center gap-1.5">
                            <span className="rounded-full bg-current h-1.5 w-1.5" />
                            {t("desk." + state)}
                          </span>
                          <span className="text-gray-400 pl-3">
                            {timeAgo(s.awaiting_input_since || s.last_activity || s.started_at)}
                          </span>
                        </div>
                        <div className="flex-1 min-w-0 border-l border-border pl-3">
                          <p
                            className="truncate text-sm font-medium text-gray-100"
                            title={s.name || s.id}
                          >
                            {s.name || s.id.slice(0, 12)}
                          </p>
                          <p
                            className="text-xs text-gray-400 mt-1 truncate"
                            title={s.cwd || undefined}
                          >
                            {[
                              provider,
                              formatModelName(s.model),
                              pathBasename(s.cwd?.replace(/\\/g, "/")),
                              s.source && s.source !== "local"
                                ? s.source
                                : t("sessions:localSourceBadge"),
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </p>
                        </div>
                        {s.todo_summary && s.todo_summary.total > 0 && (
                          <div className="hidden sm:block w-16 text-right text-xs text-gray-400 tabular-nums">
                            {s.todo_summary.completed} / {s.todo_summary.total}
                            <div className="h-1 mt-2 rounded bg-surface-4">
                              <div
                                className="h-full rounded bg-accent"
                                style={{
                                  width:
                                    Math.min(
                                      100,
                                      (100 * s.todo_summary.completed) / s.todo_summary.total
                                    ) + "%",
                                }}
                              />
                            </div>
                          </div>
                        )}
                        <ChevronRight className="w-4 h-4 text-gray-500 shrink-0" />
                      </Link>
                      {linked && (
                        <span className="text-xs px-2 py-1 bg-sky-400/10 text-sky-400 rounded-md">
                          Orca
                        </span>
                      )}
                    </div>
                  ))}
                  {shown.length > limit && (
                    <button className={deskBtn + " m-3"} onClick={() => setLimit((n) => n + 40)}>
                      {t("ops.more")} · {shown.length - limit}
                    </button>
                  )}
                </>
              ) : (
                <p className="p-5 text-sm text-gray-400">{t("common:loading")}</p>
              )}
              <div className="flex flex-wrap justify-between gap-3 p-4 text-xs text-accent border-t border-border">
                <Link to="/sessions">{t("nav:sessions")} →</Link>
                <Link to="/sessions?status=error">{t("desk.errors")} →</Link>
              </div>
            </section>
          </div>
          <UsagePanel refresh={refresh} />
        </div>
      )}
    </div>
  );
}

function UsagePanel({ refresh }: { refresh: number }) {
  const { t } = useTranslation("dashboard");
  const [analytics, setAnalytics] = useState<Analytics | null>();
  const [price, setPrice] = useState<CostResult | null>();
  useEffect(() => {
    let disposed = false;
    let busy = false;
    async function update() {
      if (busy) return;
      busy = true;
      const from = new Date();
      from.setHours(0, 0, 0, 0);
      const range = { from: from.toISOString() };
      await Promise.all([
        api.analytics
          .get({ ...range, granularity: "hour" })
          .then((value) => {
            if (!disposed) setAnalytics(value);
          })
          .catch(() => {
            if (!disposed) setAnalytics(null);
          }),
        api.pricing
          .totalCost(range)
          .then((value) => {
            if (!disposed) setPrice(value);
          })
          .catch(() => {
            if (!disposed) setPrice(null);
          }),
      ]);
      busy = false;
    }
    void update();
    const timer = setInterval(update, 60000);
    return () => {
      disposed = true;
      clearInterval(timer);
    };
  }, [refresh]);
  const gateway = analytics?.gateway_usage;
  const models = [...(analytics?.tokens_by_model ?? [])].sort((a, b) => b.tokens - a.tokens);
  const tokenTotal = models.reduce((sum, m) => sum + m.tokens, 0);
  return (
    <aside className="flex flex-col gap-5 min-w-0">
      <section className="card p-5">
        <h2 className="flex items-center gap-2 text-gray-100 font-semibold">
          <Plug className="w-4 h-4 text-accent" />
          Magpie
        </h2>
        {gateway?.applies ? (
          gateway.sources.map((s) => (
            <div key={s.source} className="mt-4">
              <div className="flex justify-between text-sm gap-2">
                <span className="text-gray-300 truncate">
                  {s.label || (s.source === "local" ? t("sessions:localSourceBadge") : s.source)}
                </span>
                <span className={s.stale ? "text-amber-400" : "text-emerald-400"}>
                  {t(s.stale ? "desk.stale" : "desk.fresh")}
                </span>
              </div>
              <p className="text-xs text-gray-400 mt-1">
                {s.last_sync_at
                  ? t("common:lastUpdated") + timeAgo(s.last_sync_at)
                  : t("desk.never")}
              </p>
            </div>
          ))
        ) : (
          <p className="text-sm text-gray-400 mt-3">
            {analytics === undefined
              ? t("common:loading")
              : analytics === null
                ? t("failedLoad")
                : t("desk.noGateway")}
          </p>
        )}
      </section>
      <section className="card p-5">
        <h2 className="text-sm font-medium text-gray-300">{t("desk.today")}</h2>
        <p className="mt-2 text-2xl tabular-nums font-semibold text-gray-100">
          {price ? fmtCostFull(price.total_cost) : "—"}
        </p>
        <p className="text-xs leading-5 mt-2 text-gray-400">{t("desk.scope")}</p>
        {gateway?.stale ||
        price?.unpriced_models?.length ||
        analytics === null ||
        price === null ? (
          <p className="mt-2 text-xs text-amber-400">{t("desk.lag")}</p>
        ) : null}
        {models.slice(0, 5).map((m) => (
          <div key={JSON.stringify([m.provider, m.model])} className="mt-4">
            <div className="flex justify-between gap-2 text-xs text-gray-300">
              <span className="truncate" title={m.provider}>
                {formatModelName(m.model) || m.provider}
              </span>
              <span>{fmt(m.tokens)}</span>
            </div>
            <div className="h-1.5 mt-2 rounded bg-surface-4">
              <div
                className="h-full rounded bg-accent"
                style={{ width: (tokenTotal ? (m.tokens / tokenTotal) * 100 : 0) + "%" }}
              />
            </div>
          </div>
        ))}
        <Link
          className="mt-5 flex items-center justify-between text-xs text-accent"
          to="/analytics"
        >
          {t("nav:analytics")}
          <ArrowRight className="w-4 h-4" />
        </Link>
      </section>
    </aside>
  );
}

/**
 * Response of `/api/settings/info` as used by the Health tab, which reads more of it than Settings
 * does: SQLite pragmas and load, process memory and CPU, and transcript-cache statistics.
 */
interface SystemInfo {
  /**
   * Database file path and size, row counts per table, the SQLite pragmas in effect (journal mode,
   * synchronous level, auto-vacuum, encoding, foreign keys, busy timeout), and the server's load
   * averages over 5 minutes, 15 minutes, and 1 hour.
   */
  db: {
    path: string;
    size: number;
    counts: Record<string, number>;
    pragmas: {
      journal_mode: string;
      synchronous: number;
      auto_vacuum: number;
      encoding: string;
      foreign_keys: number;
      busy_timeout: number;
    };
    load_stats: { m5: number; m15: number; h1: number };
  };
  /** Claude Code hook installation status. */
  hooks: { installed: boolean; path: string; hooks: Record<string, boolean> };
  /**
   * Server process and host details: uptime, Node.js version, platform and architecture, open
   * WebSocket connections, process memory, CPU load averages, total and free host memory, and CPU
   * count.
   */
  server: {
    uptime: number;
    node_version: string;
    platform: string;
    ws_connections: number;
    memory: { rss: number; heapTotal: number; heapUsed: number; external: number };
    cpu_load: number[];
    arch: string;
    total_mem: number;
    free_mem: number;
    cpus: number;
  };
  /**
   * Transcript parse cache: current and maximum entries, hit and miss counts, and the cached keys.
   */
  transcript_cache: {
    size: number;
    maxSize: number;
    hits: number;
    misses: number;
    keys: string[];
  };
}

/**
 * Human-readable size in B, KB, or MB.
 *
 * @param bytes - Size in bytes.
 * @returns The formatted size.
 */
function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Compact uptime, for example `3d 4h 12m`, `5h 2m`, or `17m`.
 *
 * @param seconds - Uptime in seconds.
 * @returns The formatted duration.
 */
function formatUptime(seconds: number): string {
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (d > 0) return `${d}d ${h}h ${m}m`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

/**
 * Health tab of the Dashboard: database, server, hook, and cache health, plus workflow-derived
 * figures, built from `/api/settings/info` and `/api/workflows`. Refreshed every 30 seconds and
 * when the data scope changes.
 */
function SystemHealthTab() {
  const [info, setInfo] = useState<SystemInfo | null>(null);
  const [workflow, setWorkflow] = useState<WorkflowData | null>(null);
  const [scope] = useDataScope();

  /**
   * Fetch system info and workflow data together for the Health tab. Errors are logged and leave
   * the previous figures on screen.
   */
  const loadData = useCallback(async () => {
    try {
      const [infoRes, workflowRes] = await Promise.all([api.settings.info(), api.workflows.get()]);
      setInfo(infoRes as any);
      setWorkflow(workflowRes);
    } catch (e) {
      console.error(e);
    }
  }, [scope]);

  useEffect(() => {
    loadData();
    const int = setInterval(loadData, 30000); // 30s is sufficient for health metrics
    return () => clearInterval(int);
  }, [loadData]);

  /**
   * Derived figures for the Health tab, such as the share of sessions, agents, and events among
   * stored rows. Null until both requests have loaded.
   */
  const stats = useMemo(() => {
    if (!info || !workflow) return null;

    const totalEntries =
      (info.db.counts?.sessions || 0) +
      (info.db.counts?.agents || 0) +
      (info.db.counts?.events || 0);
    const sessPct = totalEntries > 0 ? ((info.db.counts?.sessions || 0) / totalEntries) * 100 : 0;
    const agentPct = totalEntries > 0 ? ((info.db.counts?.agents || 0) / totalEntries) * 100 : 0;
    const eventPct = totalEntries > 0 ? ((info.db.counts?.events || 0) / totalEntries) * 100 : 0;

    const modelStats = (workflow.modelDelegation?.tokensByModel || [])
      .sort((a, b) => b.input_tokens + b.output_tokens - (a.input_tokens + a.output_tokens))
      .slice(0, 6);
    const totalTokens = modelStats.reduce((sum, m) => sum + m.input_tokens + m.output_tokens, 0);

    const memUsedPct =
      info.server.total_mem > 0 ? (1 - info.server.free_mem / info.server.total_mem) * 100 : 0;
    const heapUsedPct =
      info.server.memory.heapTotal > 0
        ? (info.server.memory.heapUsed / info.server.memory.heapTotal) * 100
        : 0;

    return {
      totalEntries,
      sessPct,
      agentPct,
      eventPct,
      modelStats,
      totalTokens,
      memUsedPct,
      heapUsedPct,
    };
  }, [info, workflow]);

  if (!info || !workflow || !stats) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {[1, 2, 3, 4, 5, 6].map((i) => (
          <div key={i} className="animate-pulse h-48 bg-surface-2 rounded-2xl" />
        ))}
      </div>
    );
  }

  const {
    totalEntries,
    sessPct,
    agentPct,
    eventPct,
    modelStats,
    totalTokens,
    memUsedPct,
    heapUsedPct,
  } = stats;
  const successRate = Math.max(0, Math.min(100, workflow.stats.successRate));
  const errorRate = Math.max(
    0,
    Math.min(100, workflow.errorPropagation?.errorRate ?? 100 - successRate)
  );
  const cacheHitRate = Math.max(
    0,
    Math.min(
      100,
      ((info.transcript_cache?.hits ?? 0) /
        ((info.transcript_cache?.hits ?? 0) + (info.transcript_cache?.misses ?? 0) || 1)) *
        100
    )
  );

  // Concurrency histogram data
  const lanes = workflow.concurrency?.aggregateLanes || [];
  const maxLaneCount = Math.max(...lanes.map((l) => l.count), 1);

  // Tool flow top tools
  const topTools = (workflow.toolFlow?.toolCounts || []).slice(0, 8);
  const maxToolCount = topTools.length > 0 ? (topTools[0]?.count ?? 1) : 1;

  // Subagent effectiveness
  const effectiveness = (workflow.effectiveness || []).slice(0, 6);

  // Composite health score - clamped to [0, 100] for display safety
  const healthScore = Math.max(
    0,
    Math.min(
      100,
      successRate * 0.4 +
        cacheHitRate * 0.25 +
        Math.max(0, 100 - errorRate) * 0.25 +
        Math.max(0, 100 - Math.min(100, heapUsedPct)) * 0.1
    )
  );

  return (
    <div className="space-y-6 animate-fade-in pb-10">
      {/* Row 1: Runtime + Storage + Health Score */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {/* Runtime Environment */}
        <div className="card p-5 flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Server className="w-4 h-4 text-emerald-400" />
              <span className="text-xs text-gray-500 uppercase tracking-wider">Runtime</span>
            </div>
            <span className="text-[10px] font-mono text-gray-500">
              {info.server.cpus} cores · {info.server.arch}
            </span>
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center gap-3">
              <span className="text-xs text-gray-400 w-28 flex-shrink-0">Uptime</span>
              <span className="text-xs text-gray-200 font-mono ml-auto">
                {formatUptime(info.server.uptime)}
              </span>
            </div>
            <div className="flex items-center gap-3">
              <span className="text-xs text-gray-400 w-28 flex-shrink-0">CPU (1/5/15m)</span>
              <div className="flex gap-1 ml-auto">
                {(info.server.cpu_load || []).slice(0, 3).map((load, i) => (
                  <span
                    key={i}
                    className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${i === 0 && load > info.server.cpus ? "bg-red-500/20 text-red-400" : "bg-surface-3 text-gray-300"}`}
                  >
                    {load.toFixed(2)}
                  </span>
                ))}
              </div>
            </div>
            <div className="flex items-center gap-3">
              <span className="text-xs text-gray-400 w-28 flex-shrink-0">Node RSS</span>
              <span className="text-xs text-gray-200 font-mono ml-auto">
                {formatBytes(info.server.memory.rss)}
              </span>
            </div>
          </div>

          <div className="border-t border-border/40 pt-3 space-y-3">
            <Tip
              block
              raw={`Host Memory: ${memUsedPct.toFixed(1)}% used\n${formatBytes(info.server.total_mem - info.server.free_mem)} / ${formatBytes(info.server.total_mem)}`}
            >
              <div className="space-y-1">
                <div className="flex justify-between text-[10px]">
                  <span className="text-gray-500">Host Memory</span>
                  <span className="text-gray-400 font-mono">{memUsedPct.toFixed(0)}%</span>
                </div>
                <div className="w-full bg-surface-3 rounded-full h-2">
                  <div
                    className={`h-2 rounded-full transition-all duration-700 ${memUsedPct > 90 ? "bg-red-500" : memUsedPct > 70 ? "bg-amber-500" : "bg-emerald-500"}`}
                    style={{ width: `${memUsedPct}%` }}
                  />
                </div>
              </div>
            </Tip>
            <Tip
              block
              raw={`V8 Heap: ${heapUsedPct.toFixed(1)}% used\n${formatBytes(info.server.memory.heapUsed)} / ${formatBytes(info.server.memory.heapTotal)}\nExternal: ${formatBytes(info.server.memory.external)}`}
            >
              <div className="space-y-1">
                <div className="flex justify-between text-[10px]">
                  <span className="text-gray-500">V8 Heap</span>
                  <span className="text-gray-400 font-mono">{heapUsedPct.toFixed(0)}%</span>
                </div>
                <div className="w-full bg-surface-3 rounded-full h-2">
                  <div
                    className={`h-2 rounded-full transition-all duration-700 ${heapUsedPct > 85 ? "bg-red-500" : heapUsedPct > 60 ? "bg-amber-500" : "bg-blue-500"}`}
                    style={{ width: `${heapUsedPct}%` }}
                  />
                </div>
              </div>
            </Tip>
          </div>
        </div>

        {/* Storage Engine */}
        <div className="card p-5 flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Database className="w-4 h-4 text-blue-400" />
              <span className="text-xs text-gray-500 uppercase tracking-wider">Storage</span>
            </div>
            <Tip
              raw={`Write velocity (events):\n5 min: ${info.db.load_stats?.m5 ?? 0}\n15 min: ${info.db.load_stats?.m15 ?? 0}\n1 hr: ${info.db.load_stats?.h1 ?? 0}`}
            >
              <span className="text-[10px] font-mono text-emerald-400 bg-emerald-500/5 px-2 py-0.5 rounded border border-emerald-500/10 cursor-default">
                ⚡ {info.db.load_stats?.m5 ?? 0}/{info.db.load_stats?.m15 ?? 0}/
                {info.db.load_stats?.h1 ?? 0}
              </span>
            </Tip>
          </div>

          <div className="flex items-center gap-3">
            <span className="text-xs text-gray-400 w-28 flex-shrink-0">Database</span>
            <span className="text-xs text-gray-200 font-mono ml-auto">
              {formatBytes(info.db.size)} · {info.db.pragmas?.journal_mode?.toUpperCase() || "WAL"}
            </span>
          </div>

          {/* Pie chart + legend using same pattern as Analytics DonutChart */}
          <div className="flex items-center justify-center gap-5 flex-1">
            <Tip
              raw={`Record Distribution\n\nSessions: ${(info.db.counts?.sessions ?? 0).toLocaleString()} (${sessPct.toFixed(1)}%)\nAgents: ${(info.db.counts?.agents ?? 0).toLocaleString()} (${agentPct.toFixed(1)}%)\nEvents: ${(info.db.counts?.events ?? 0).toLocaleString()} (${eventPct.toFixed(1)}%)\n\nTotal: ${totalEntries.toLocaleString()} records`}
            >
              <svg
                width={96}
                height={96}
                viewBox="0 0 96 96"
                className="flex-shrink-0 cursor-default"
              >
                <circle cx="48" cy="48" r="38" fill="none" stroke="#1e1e2e" strokeWidth="14" />
                {(() => {
                  const r = 38,
                    cx = 48,
                    cy = 48,
                    circumference = 2 * Math.PI * r;
                  const segments = [
                    { pct: sessPct, color: "#60a5fa" },
                    { pct: agentPct, color: "#8b5cf6" },
                    { pct: eventPct, color: "#34d399" },
                  ];
                  let offset = circumference / 4;
                  return segments.map((seg, i) => {
                    if (seg.pct <= 0) return null;
                    const dash = (seg.pct / 100) * circumference;
                    const gap = circumference - dash;
                    const currentOffset = offset;
                    offset -= dash;
                    return (
                      <circle
                        key={i}
                        cx={cx}
                        cy={cy}
                        r={r}
                        fill="none"
                        stroke={seg.color}
                        strokeWidth="14"
                        strokeDasharray={`${dash} ${gap}`}
                        strokeDashoffset={currentOffset}
                      />
                    );
                  });
                })()}
                <text
                  x="48"
                  y="46"
                  textAnchor="middle"
                  dominantBaseline="middle"
                  className="fill-gray-300"
                  fontSize="12"
                  fontWeight="700"
                  fontFamily="monospace"
                >
                  {totalEntries > 999 ? `${(totalEntries / 1000).toFixed(1)}K` : totalEntries}
                </text>
                <text
                  x="48"
                  y="60"
                  textAnchor="middle"
                  dominantBaseline="middle"
                  className="fill-gray-600"
                  fontSize="8"
                >
                  total
                </text>
              </svg>
            </Tip>
            <div className="space-y-2.5">
              {[
                {
                  label: "Sessions",
                  value: info.db.counts?.sessions ?? 0,
                  color: "#60a5fa",
                  pct: sessPct,
                },
                {
                  label: "Agents",
                  value: info.db.counts?.agents ?? 0,
                  color: "#8b5cf6",
                  pct: agentPct,
                },
                {
                  label: "Events",
                  value: info.db.counts?.events ?? 0,
                  color: "#34d399",
                  pct: eventPct,
                },
              ].map((item) => (
                <Tip
                  block
                  key={item.label}
                  raw={`${item.label}: ${item.value.toLocaleString()} (${item.pct.toFixed(1)}%)`}
                >
                  <div className="flex items-center gap-2 text-xs cursor-default">
                    <span
                      className="w-2.5 h-2.5 rounded-sm flex-shrink-0"
                      style={{ backgroundColor: item.color }}
                    />
                    <span className="text-gray-400">{item.label}</span>
                    <span className="text-gray-500 ml-auto pl-3 font-mono">
                      {Math.round(item.pct)}%
                    </span>
                  </div>
                </Tip>
              ))}
            </div>
          </div>
        </div>

        {/* Health Score */}
        <div className="card p-5 flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              <span className="text-xs text-gray-500 uppercase tracking-wider">Health Score</span>
            </div>
            <Tip
              raw={`Composite Index formula:\n0.4 × Success Rate (${successRate.toFixed(1)}%)\n+ 0.25 × Cache Hit (${cacheHitRate.toFixed(1)}%)\n+ 0.25 × (100 − Error Rate) (${(100 - errorRate).toFixed(1)}%)\n+ 0.10 × (100 − Heap%) (${(100 - heapUsedPct).toFixed(1)}%)\n= ${healthScore.toFixed(1)}`}
            >
              <span className="text-[10px] text-gray-500 cursor-help border-b border-dashed border-gray-700">
                ⓘ Formula
              </span>
            </Tip>
          </div>

          {/* Ring gauge - centered */}
          <div className="flex items-center justify-center flex-1">
            <Tip
              raw={`Score: ${healthScore.toFixed(1)} / 100\n\n• Success Rate (40%): ${successRate.toFixed(1)}%\n• Cache Hit (25%): ${cacheHitRate.toFixed(1)}%\n• Error Avoidance (25%): ${(100 - errorRate).toFixed(1)}%\n• Memory Health (10%): ${(100 - heapUsedPct).toFixed(1)}%`}
            >
              <svg width="120" height="120" viewBox="0 0 120 120" className="cursor-default">
                <circle cx="60" cy="60" r="48" fill="none" stroke="#1e1e2e" strokeWidth="10" />
                <circle
                  cx="60"
                  cy="60"
                  r="48"
                  fill="none"
                  stroke={healthScore >= 90 ? "#34d399" : healthScore >= 70 ? "#fbbf24" : "#f87171"}
                  strokeWidth="10"
                  strokeLinecap="round"
                  strokeDasharray={`${healthScore * 3.016} ${301.6 - healthScore * 3.016}`}
                  strokeDashoffset={301.6 / 4}
                  className="transition-all duration-1000"
                />
                <text
                  x="60"
                  y="57"
                  textAnchor="middle"
                  dominantBaseline="middle"
                  className="fill-gray-100"
                  fontSize="24"
                  fontWeight="800"
                  fontFamily="monospace"
                >
                  {healthScore.toFixed(0)}
                </text>
                <text
                  x="60"
                  y="76"
                  textAnchor="middle"
                  dominantBaseline="middle"
                  className="fill-gray-600"
                  fontSize="9"
                  fontWeight="500"
                >
                  / 100
                </text>
              </svg>
            </Tip>
          </div>

          {/* Sub-metrics row */}
          <div className="grid grid-cols-4 gap-2 border-t border-border/40 pt-3">
            <Tip
              block
              raw={`Cache Hit Rate: ${cacheHitRate.toFixed(1)}%\nHits: ${info.transcript_cache?.hits ?? 0}\nMisses: ${info.transcript_cache?.misses ?? 0}`}
            >
              <div className="text-center cursor-default">
                <p className="text-[9px] text-gray-600 uppercase">Cache</p>
                <p className="text-xs font-mono font-bold text-blue-400">
                  {cacheHitRate.toFixed(0)}%
                </p>
              </div>
            </Tip>
            <Tip
              block
              raw={`Error Rate: ${errorRate.toFixed(2)}%\n<5% = healthy, 5-15% = warning, >15% = critical`}
            >
              <div className="text-center cursor-default">
                <p className="text-[9px] text-gray-600 uppercase">Errors</p>
                <p
                  className={`text-xs font-mono font-bold ${errorRate < 5 ? "text-emerald-400" : errorRate < 15 ? "text-amber-400" : "text-red-400"}`}
                >
                  {errorRate.toFixed(1)}%
                </p>
              </div>
            </Tip>
            <Tip
              block
              raw={`Transcript compactions: ${workflow.compaction?.totalCompactions ?? 0}\nReduces context window by summarizing turns.`}
            >
              <div className="text-center cursor-default">
                <p className="text-[9px] text-gray-600 uppercase">Compact</p>
                <p className="text-xs font-mono font-bold text-violet-400">
                  {workflow.compaction?.totalCompactions ?? 0}
                </p>
              </div>
            </Tip>
            <Tip
              block
              raw={`Tokens recovered: ${(workflow.compaction?.tokensRecovered ?? 0).toLocaleString()}\nFreed by compaction.`}
            >
              <div className="text-center cursor-default">
                <p className="text-[9px] text-gray-600 uppercase">Saved</p>
                <p className="text-xs font-mono font-bold text-emerald-400">
                  {((workflow.compaction?.tokensRecovered ?? 0) / 1000).toFixed(1)}K
                </p>
              </div>
            </Tip>
          </div>
        </div>
      </div>

      {/* Row 2: Model Usage + Concurrency */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Model Token Distribution */}
        <div className="card p-5 flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Bot className="w-4 h-4 text-blue-400" />
              <span className="text-xs text-gray-500 uppercase tracking-wider">Token Usage</span>
            </div>
            <span className="text-[10px] font-mono text-gray-500">
              {(totalTokens / 1000).toFixed(1)}K total
            </span>
          </div>

          <div className="space-y-2.5">
            {modelStats.map((m, i) => {
              const pct =
                totalTokens > 0 ? ((m.input_tokens + m.output_tokens) / totalTokens) * 100 : 0;
              const colors = [
                "bg-blue-400",
                "bg-violet-400",
                "bg-emerald-400",
                "bg-amber-400",
                "bg-pink-400",
                "bg-cyan-400",
              ];
              return (
                <Tip
                  block
                  key={i}
                  raw={`${formatModelName(m.model) ?? m.model}\nInput: ${m.input_tokens.toLocaleString()}\nOutput: ${m.output_tokens.toLocaleString()}\nCache Read: ${m.cache_read_tokens.toLocaleString()}\nShare: ${pct.toFixed(1)}%`}
                >
                  <div className="flex items-center gap-3 cursor-default">
                    <span
                      className="text-xs text-gray-400 w-28 truncate flex-shrink-0"
                      title={formatModelName(m.model) ?? m.model}
                    >
                      {formatModelName(m.model) ?? m.model}
                    </span>
                    <div className="flex-1 bg-surface-3 rounded-full h-2">
                      <div
                        className={`${colors[i % colors.length]} h-2 rounded-full transition-all duration-700`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="text-xs text-gray-500 w-12 text-right flex-shrink-0 font-mono">
                      {pct.toFixed(1)}%
                    </span>
                  </div>
                </Tip>
              );
            })}
            {modelStats.length === 0 && (
              <p className="text-xs text-gray-600 text-center py-4">No model data</p>
            )}
          </div>
        </div>

        {/* Concurrency Timeline */}
        <div className="card p-5 flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <BarChart3 className="w-4 h-4 text-violet-400" />
              <span className="text-xs text-gray-500 uppercase tracking-wider">Concurrency</span>
            </div>
            <span className="text-[10px] font-mono text-gray-500">{lanes.length} intervals</span>
          </div>

          {/* Sparkline-style bar chart matching Analytics sparkline */}
          <Tip
            block
            raw={`Peak: ${maxLaneCount} parallel sessions\nActive intervals: ${lanes.filter((l) => l.count > 0).length}\nAvg: ${lanes.length > 0 ? (lanes.reduce((s, l) => s + l.count, 0) / lanes.length).toFixed(1) : "0"}`}
          >
            <div className="flex items-end gap-px h-20 cursor-default">
              {lanes.slice(-Math.min(lanes.length, 40)).map((lane, i) => {
                const barPct =
                  maxLaneCount > 0 ? Math.max(4, Math.round((lane.count / maxLaneCount) * 100)) : 4;
                const color =
                  lane.count > 5
                    ? "#f87171"
                    : lane.count > 2
                      ? "#fbbf24"
                      : lane.count > 0
                        ? "#34d399"
                        : "#1e1e2e";
                return (
                  <div
                    key={i}
                    className="flex-1 rounded-sm transition-all"
                    style={{
                      height: `${barPct}%`,
                      backgroundColor: color,
                      opacity: lane.count === 0 ? 0.2 : 0.85,
                    }}
                  />
                );
              })}
              {lanes.length === 0 && (
                <p className="text-xs text-gray-600 text-center w-full self-center">
                  No concurrency data
                </p>
              )}
            </div>
          </Tip>

          <div className="grid grid-cols-3 gap-3 border-t border-border/40 pt-3">
            <Tip block raw={`Peak: ${maxLaneCount} sessions running simultaneously.`}>
              <div className="text-center cursor-default">
                <p className="text-[9px] text-gray-600 uppercase">Peak</p>
                <p className="text-sm font-mono font-bold text-gray-200">{maxLaneCount}</p>
              </div>
            </Tip>
            <Tip
              block
              raw={`${lanes.filter((l) => l.count > 0).length} of ${lanes.length} intervals have active sessions.`}
            >
              <div className="text-center cursor-default">
                <p className="text-[9px] text-gray-600 uppercase">Active</p>
                <p className="text-sm font-mono font-bold text-emerald-400">
                  {lanes.filter((l) => l.count > 0).length}
                </p>
              </div>
            </Tip>
            <Tip block raw={`Average concurrency across all intervals.`}>
              <div className="text-center cursor-default">
                <p className="text-[9px] text-gray-600 uppercase">Avg</p>
                <p className="text-sm font-mono font-bold text-blue-400">
                  {lanes.length > 0
                    ? (lanes.reduce((s, l) => s + l.count, 0) / lanes.length).toFixed(1)
                    : "0"}
                </p>
              </div>
            </Tip>
          </div>
        </div>
      </div>

      {/* Row 3: Tool Usage + Subagent Effectiveness */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Tool Invocations */}
        <div className="card p-5 flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Zap className="w-4 h-4 text-amber-400" />
              <span className="text-xs text-gray-500 uppercase tracking-wider">Tool Usage</span>
            </div>
            <span className="text-[10px] font-mono text-gray-500">top {topTools.length}</span>
          </div>

          <div className="space-y-2">
            {topTools.map((tool, i) => {
              const pct = maxToolCount > 0 ? Math.round((tool.count / maxToolCount) * 100) : 0;
              const colors = [
                "bg-amber-400",
                "bg-blue-400",
                "bg-emerald-400",
                "bg-violet-400",
                "bg-pink-400",
                "bg-cyan-400",
                "bg-red-400",
                "bg-indigo-400",
              ];
              return (
                <Tip
                  block
                  key={i}
                  raw={`${tool.tool_name}: ${tool.count.toLocaleString()} invocations`}
                >
                  <div className="flex items-center gap-3 cursor-default">
                    <span
                      className="text-xs text-gray-400 w-28 truncate flex-shrink-0"
                      title={tool.tool_name}
                    >
                      {tool.tool_name}
                    </span>
                    <div className="flex-1 bg-surface-3 rounded-full h-2">
                      <div
                        className={`${colors[i % colors.length]} h-2 rounded-full transition-all duration-500`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="text-xs text-gray-500 w-10 text-right flex-shrink-0 font-mono">
                      {tool.count > 999 ? `${(tool.count / 1000).toFixed(1)}K` : tool.count}
                    </span>
                  </div>
                </Tip>
              );
            })}
            {topTools.length === 0 && (
              <p className="text-xs text-gray-600 text-center py-6">No tool data yet</p>
            )}
          </div>
        </div>

        {/* Subagent Effectiveness */}
        <div className="card p-5 flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <GitBranch className="w-4 h-4 text-violet-400" />
              <span className="text-xs text-gray-500 uppercase tracking-wider">
                Subagent Effectiveness
              </span>
            </div>
          </div>

          <div className="space-y-2">
            {effectiveness.map((item, i) => {
              const color =
                item.successRate >= 90
                  ? "bg-emerald-400"
                  : item.successRate >= 70
                    ? "bg-amber-400"
                    : "bg-red-400";
              return (
                <Tip
                  block
                  key={i}
                  raw={`${item.subagent_type || "default"}\nSuccess: ${item.successRate.toFixed(1)}%\nTotal: ${item.total} · OK: ${item.completed} · Errors: ${item.errors}`}
                >
                  <div className="flex items-center gap-3 cursor-default">
                    <span className="text-xs text-gray-400 w-28 truncate flex-shrink-0">
                      {item.subagent_type || "default"}
                    </span>
                    <div className="flex-1 bg-surface-3 rounded-full h-2">
                      <div
                        className={`${color} h-2 rounded-full transition-all duration-500`}
                        style={{ width: `${item.successRate}%` }}
                      />
                    </div>
                    <span
                      className={`text-xs w-12 text-right flex-shrink-0 font-mono ${item.successRate >= 90 ? "text-emerald-400" : item.successRate >= 70 ? "text-amber-400" : "text-red-400"}`}
                    >
                      {item.successRate.toFixed(0)}%
                    </span>
                  </div>
                </Tip>
              );
            })}
            {effectiveness.length === 0 && (
              <p className="text-xs text-gray-600 text-center py-6">No subagent data yet</p>
            )}
          </div>
        </div>
      </div>

      {/* Row 4: Integration Gateway + Platform Config */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Integration Gateway */}
        <div className="card p-5 flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Plug className="w-4 h-4 text-amber-400" />
              <span className="text-xs text-gray-500 uppercase tracking-wider">Integration</span>
            </div>
            <span
              className={`text-[10px] font-mono px-2 py-0.5 rounded ${info.hooks.installed ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20" : "bg-surface-3 text-gray-500 border border-border"}`}
            >
              {info.hooks.installed ? "Active" : "Offline"}
            </span>
          </div>

          {Object.entries(info.hooks.hooks || {}).length > 0 ? (
            <div className="space-y-2">
              {Object.entries(info.hooks.hooks).map(([cwd, active]) => (
                <Tip
                  block
                  key={cwd}
                  raw={`Path: ${cwd}\nStatus: ${active ? "Connected" : "Disconnected"}`}
                >
                  <div className="flex items-center gap-3 bg-surface-2/50 px-3 py-2 rounded-lg border border-border/30 cursor-default">
                    <div
                      className={`w-2 h-2 rounded-full flex-shrink-0 ${active ? "bg-emerald-400" : "bg-gray-600"}`}
                    />
                    <span className="text-xs text-gray-300 truncate font-mono">
                      {cwd.split("/").pop() || cwd}
                    </span>
                  </div>
                </Tip>
              ))}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center py-6 border border-dashed border-border/40 rounded-lg">
              <Search className="w-4 h-4 text-gray-600 mb-2" />
              <p className="text-xs text-gray-500">No project hooks registered</p>
            </div>
          )}

          <Tip
            block
            raw={`WebSocket connections: ${info.server.ws_connections}\nProtocol: RFC 6455`}
          >
            <div className="flex items-center gap-3 bg-emerald-500/5 px-3 py-2.5 rounded-lg border border-emerald-500/10 cursor-default">
              <Activity className="w-3.5 h-3.5 text-emerald-400 animate-pulse" />
              <div>
                <p className="text-[10px] text-emerald-400 font-medium">WebSocket Active</p>
                <p className="text-[10px] text-gray-500">
                  {info.server.ws_connections} connection
                  {info.server.ws_connections !== 1 ? "s" : ""}
                </p>
              </div>
            </div>
          </Tip>
        </div>

        {/* Platform Config */}
        <div className="card p-5 flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Cpu className="w-4 h-4 text-cyan-400" />
              <span className="text-xs text-gray-500 uppercase tracking-wider">Platform</span>
            </div>
            <span className="text-[10px] font-mono text-gray-500">{info.server.node_version}</span>
          </div>

          <div className="space-y-2">
            {[
              {
                label: "Journal Mode",
                value: info.db.pragmas?.journal_mode?.toUpperCase() || "WAL",
              },
              {
                label: "Synchronous",
                value:
                  info.db.pragmas?.synchronous === 2
                    ? "FULL"
                    : info.db.pragmas?.synchronous === 1
                      ? "NORMAL"
                      : "OFF",
              },
              { label: "Auto-Vacuum", value: info.db.pragmas?.auto_vacuum > 0 ? "FULL" : "OFF" },
              { label: "Foreign Keys", value: info.db.pragmas?.foreign_keys ? "ON" : "OFF" },
              { label: "Busy Timeout", value: `${info.db.pragmas?.busy_timeout || 5000}ms` },
              { label: "Platform", value: `${info.server.platform} / ${info.server.arch}` },
            ].map((row) => (
              <div key={row.label} className="flex items-center gap-3">
                <span className="text-xs text-gray-400 w-28 flex-shrink-0">{row.label}</span>
                <span className="text-xs text-gray-200 font-mono ml-auto">{row.value}</span>
              </div>
            ))}
          </div>

          <Tip block raw={info.db.path}>
            <div className="flex items-center gap-2 bg-surface-2/50 px-3 py-2 rounded-lg border border-border/30 cursor-default">
              <HardDrive className="w-3 h-3 text-gray-500 flex-shrink-0" />
              <span className="text-[10px] text-gray-400 font-mono truncate">{info.db.path}</span>
            </div>
          </Tip>
        </div>
      </div>
    </div>
  );
}

/**
 * Dashboard page (`/`). The Monitor tab shows overview stat cards, live agent cards with
 * collapsible subagent trees, and a recent activity feed whose item counts adapt to the available
 * height. The Health tab is {@link SystemHealthTab}. The tab is mirrored in the URL. Data follows
 * the global data scope, reloads on live WebSocket updates (throttled to at most one load every 2
 * seconds), and is polled every 10 seconds as a backstop.
 */
export function Dashboard() {
  const navigate = useNavigate();
  const { t } = useTranslation("dashboard");

  // Tab state lives in the URL so the command palette can address either view
  // directly; `dashboard_tab` still mirrors the last choice, so an unqualified
  // visit lands where the user left off.
  const [activeTab, setActiveTab] = useUrlTab(DASHBOARD_TABS, "overview", {
    storageKey: "dashboard_tab",
  });

  const [showCost, setShowCost] = useState(() => {
    try {
      return localStorage.getItem("dashboard_include_cost") === "true";
    } catch {
      return false;
    }
  });
  const [stats, setStats] = useState<Stats | null>(null);
  const [activeAgents, setActiveAgents] = useState<Agent[]>([]);
  const [recentEvents, setRecentEvents] = useState<DashboardEvent[]>([]);
  const [totalCost, setTotalCost] = useState<number | null>(null);
  const [unpriced, setUnpriced] = useState<import("../lib/types").UnpricedModel[]>([]);
  const loadGeneration = useRef(0);
  const loadRequest = useRef<{
    generation: number;
    promise: Promise<void>;
    refresh: boolean;
  } | null>(null);
  const costRequest = useRef<{
    generation: number;
    promise: Promise<void>;
    refresh: boolean;
  } | null>(null);
  const [allSubagents, setAllSubagents] = useState<Agent[]>([]);
  const [sessionsById, setSessionsById] = useState<Map<string, Session>>(new Map());
  const [deskRefresh, setDeskRefresh] = useState(0);
  const [partial, setPartial] = useState(false);
  const [expandedAgents, setExpandedAgents] = useState<Set<string>>(new Set());
  const [activityError, setActivityError] = useState<string | null>(null);
  const [costError, setCostError] = useState<string | null>(null);
  const error = activityError ?? (showCost ? costError : null);

  // Dynamic item counts based on available container height
  const agentsContainerRef = useRef<HTMLDivElement>(null);
  const activityContainerRef = useRef<HTMLDivElement>(null);
  const [visibleAgentCount, setVisibleAgentCount] = useState(5);
  const [visibleActivityCount, setVisibleActivityCount] = useState(8);

  useEffect(() => {
    const AGENT_ROW_H = 56; // ~px per agent card row
    const ACTIVITY_ROW_H = 44; // ~px per activity row
    const HEADER_H = 40; // section header height

    function recalc() {
      if (agentsContainerRef.current) {
        const h = agentsContainerRef.current.clientHeight;
        setVisibleAgentCount(Math.max(3, Math.floor((h - HEADER_H) / AGENT_ROW_H)));
      }
      if (activityContainerRef.current) {
        const h = activityContainerRef.current.clientHeight;
        setVisibleActivityCount(Math.max(3, Math.floor((h - HEADER_H) / ACTIVITY_ROW_H)));
      }
    }

    const ro = new ResizeObserver(recalc);
    if (agentsContainerRef.current) ro.observe(agentsContainerRef.current);
    if (activityContainerRef.current) ro.observe(activityContainerRef.current);
    recalc();

    return () => ro.disconnect();
  }, [activeTab]);

  // Global data scope; a change re-runs `load` (the API layer injects matching
  // source-machine and provider params into the calls below).
  const [scope] = useDataScope();

  const loadCost = useCallback(
    function requestCost(force = false): Promise<void> {
      const generation = loadGeneration.current;
      if (costRequest.current?.generation === generation) {
        if (force) costRequest.current.refresh = true;
        return costRequest.current.promise;
      }
      const promise = api.pricing
        .totalCost()
        .then((costRes) => {
          if (loadGeneration.current !== generation) return;
          setTotalCost(costRes.total_cost);
          setUnpriced(costRes.unpriced_models || []);
          setCostError(null);
        })
        .catch((err: unknown) => {
          if (loadGeneration.current === generation)
            setCostError(err instanceof Error ? err.message : t("failedLoad"));
        });
      const entry = { generation, promise, refresh: false };
      costRequest.current = entry;
      const finish = () => {
        if (costRequest.current?.promise !== promise) return;
        costRequest.current = null;
        if (entry.refresh && loadGeneration.current === generation) void requestCost();
      };
      void promise.then(finish, finish);
      return promise;
    },
    [t, scope]
  );

  /**
   * Load the Monitor tab's activity data independently from its exact cost aggregate. A slow cost
   * query must not delay activity errors, polling, or the agent/session/event cards.
   */
  const load = useCallback(
    (force = false) => {
      if (activeTab !== "monitor" && activeTab !== "desk") return Promise.resolve();
      if (activeTab === "monitor" && showCost) void loadCost(force);
      const generation = loadGeneration.current;
      if (loadRequest.current?.generation === generation) {
        if (force) loadRequest.current.refresh = true;
        return loadRequest.current.promise;
      }
      const promise = (async () => {
        try {
          const requests = [
            api.stats.get(),
            api.agents.list({ status: "working", limit: 20 }),
            api.agents.list({ status: "waiting", limit: 20, include_transient: true }),
            api.events.list({ limit: 30 }),
            api.sessions.list({
              status: "active",
              limit: 100,
              include_transient: true,
              include_task_progress: true,
            }),
          ] as const;
          const [statsRes, workingRes, waitingRes, eventsRes, sessionsRes] =
            await Promise.all(requests);
          if (loadGeneration.current !== generation) return;
          setStats(statsRes);
          // The two lanes are fetched in parallel, so an agent that flips status
          // between the responses lands in both. Merge to one card per agent id.
          const active = mergeFreshestById(workingRes.agents, waitingRes.agents);
          setActiveAgents(active);
          setRecentEvents(eventsRes.events);
          setSessionsById(new Map(sessionsRes.sessions.map((s) => [s.id, s])));
          setPartial(sessionsRes.total > 100);
          setActivityError(null);

          // Fetch all subagents for each active main agent's session
          const activeSessionIds = [
            ...new Set(active.filter((a) => a.type === "main").map((a) => a.session_id)),
          ];
          const subagentResults = await Promise.all(
            activeSessionIds.map((sid) => api.agents.list({ session_id: sid, limit: 100 }))
          );
          const subs = subagentResults
            .flatMap((r) => r.agents)
            .filter((a) => a.type === "subagent");
          if (loadGeneration.current === generation) setAllSubagents(subs);
        } catch (err) {
          if (loadGeneration.current === generation)
            setActivityError(err instanceof Error ? err.message : t("failedLoad"));
        }
      })();
      const entry = { generation, promise, refresh: false };
      loadRequest.current = entry;
      const finish = () => {
        if (loadRequest.current?.promise !== promise) return;
        loadRequest.current = null;
        if (entry.refresh && loadGeneration.current === generation) void load();
      };
      void promise.then(finish, finish);
      return promise;
    },
    [activeTab, loadCost, t, scope, showCost]
  );

  usePaletteAction("page.refresh", () => {
    void load(true);
    setDeskRefresh((n) => n + 1);
  });

  useEffect(() => {
    loadGeneration.current++;
    setStats(null);
    setTotalCost(null);
    setUnpriced([]);
    setActiveAgents([]);
    setRecentEvents([]);
    setAllSubagents([]);
    setSessionsById(new Map());
    setActivityError(null);
    setCostError(null);
    load();
    const interval = setInterval(load, 10000);
    return () => {
      loadGeneration.current++;
      clearInterval(interval);
    };
  }, [load]);

  // Auto-expand agents with active subagents (walk up the full parent chain)
  useEffect(() => {
    const parentsWithActive = new Set<string>();
    for (const a of allSubagents) {
      if (a.parent_agent_id && a.status === "working") {
        parentsWithActive.add(a.parent_agent_id);
      }
    }
    if (parentsWithActive.size === 0) return; // No-op: skip state update entirely

    const subMap = new Map(allSubagents.map((a) => [a.id, a]));
    const toExpand = new Set<string>();
    for (const pid of parentsWithActive) {
      let cur = pid;
      while (cur) {
        toExpand.add(cur);
        const parent = subMap.get(cur);
        cur = parent?.parent_agent_id ?? "";
      }
    }
    setExpandedAgents((prev) => {
      // Only update if there are genuinely new IDs to add
      const newIds = [...toExpand].filter((id) => !prev.has(id));
      if (newIds.length === 0) return prev; // Stable reference - no re-render
      return new Set([...prev, ...newIds]);
    });
  }, [allSubagents]);

  useEffect(() => {
    // Trailing throttle, NOT a debounce: with several chatty sessions a
    // session_updated arrives on nearly every hook event, and a debounce that
    // re-arms per message either fires once per hook (>300ms apart) or starves.
    // Each reload is expensive server-side (task-progress recomputation), so
    // collapse bursts to at most one load per window; the trailing call keeps
    // the view eventually consistent and the 10s poll remains the backstop.
    const THROTTLE_MS = 2_000;
    const throttleRef = {
      timer: null as ReturnType<typeof setTimeout> | null,
      lastRun: 0,
      force: false,
    };
    /**
     * Schedule a throttled reload: at most one load per 2-second window, with a trailing call so
     * the view still catches up after a burst of WebSocket messages.
     */
    const scheduleLoad = (force = false) => {
      throttleRef.force ||= force;
      if (throttleRef.timer) return; // trailing run already scheduled
      const wait = Math.max(0, THROTTLE_MS - (Date.now() - throttleRef.lastRun));
      throttleRef.timer = setTimeout(() => {
        throttleRef.timer = null;
        throttleRef.lastRun = Date.now();
        const refresh = throttleRef.force;
        throttleRef.force = false;
        load(refresh);
      }, wait);
    };
    const unsubscribe = eventBus.subscribe((msg: WSMessage) => {
      if (
        msg.type === "agent_created" ||
        msg.type === "agent_updated" ||
        msg.type === "session_created" ||
        msg.type === "session_updated" ||
        isRemoteDataRefreshMessage(msg)
      ) {
        scheduleLoad(isRemoteDataRefreshMessage(msg));
      }
      if (msg.type === "new_event") {
        const newEvent = msg.data as DashboardEvent;
        if (newEvent.tool_name === "update_plan") {
          scheduleLoad();
        }
        setRecentEvents((prev) => {
          // Deduplicate by event ID to prevent WS + polling race condition
          if (newEvent.id && prev.some((e) => e.id === newEvent.id)) return prev;
          return [newEvent, ...prev.slice(0, 14)];
        });
      }
    });
    return () => {
      unsubscribe();
      // Drop any pending trailing reload: after cleanup its closure is stale
      // (old filters/scope) and its response could overwrite newer state.
      if (throttleRef.timer) clearTimeout(throttleRef.timer);
    };
  }, [load]);

  const wsConnected = useSyncExternalStore(eventBus.onConnection, () => eventBus.connected);

  // Memoize agent tree structure to avoid recalculating on every render
  const agentTree = useMemo(() => {
    const childrenByParent = new Map<string, Agent[]>();
    for (const a of allSubagents) {
      if (a.parent_agent_id) {
        const list = childrenByParent.get(a.parent_agent_id) || [];
        list.push(a);
        childrenByParent.set(a.parent_agent_id, list);
      }
    }

    // Pre-compute descendant counts with memoization (avoids exponential recursion)
    const descendantCache = new Map<string, { total: number; active: number }>();
    function getDescendants(id: string): { total: number; active: number } {
      if (descendantCache.has(id)) return descendantCache.get(id)!;
      // Seed a zero sentinel before recursing so a cyclic parent_agent_id
      // (corrupt data) resolves to the cached value instead of looping forever.
      descendantCache.set(id, { total: 0, active: 0 });
      const kids = childrenByParent.get(id) || [];
      const result = kids.reduce(
        (acc, k) => {
          const child = getDescendants(k.id);
          return {
            total: acc.total + 1 + child.total,
            active: acc.active + (k.status === "working" ? 1 : 0) + child.active,
          };
        },
        { total: 0, active: 0 }
      );
      descendantCache.set(id, result);
      return result;
    }
    // Pre-warm cache for all nodes
    for (const a of allSubagents) getDescendants(a.id);

    return { childrenByParent, getDescendants };
  }, [allSubagents]);

  if (activeTab === "monitor" && error && totalCost === null && stats === null) {
    return (
      <div className="text-center py-20">
        <p className="text-red-400 mb-2">{t("failedConnect")}</p>
        <p className="text-sm text-gray-500">{error}</p>
        <button onClick={() => void load(true)} className="btn-primary mt-4">
          {t("common:retry")}
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-8 animate-fade-in min-h-[calc(100vh-4rem)]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-accent/15 flex items-center justify-center">
            <LayoutDashboard className="w-4.5 h-4.5 text-accent" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-semibold text-gray-100">{t("title")}</h1>
              {wsConnected ? (
                <span className="flex items-center gap-1.5 text-[11px] text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded-full">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse-dot" />
                  {t("common:live")}
                </span>
              ) : (
                <span className="flex items-center gap-1.5 text-[11px] text-gray-400 bg-gray-500/10 border border-gray-500/20 px-2 py-0.5 rounded-full">
                  <span className="w-1.5 h-1.5 rounded-full bg-gray-400" />
                  {t("common:offline")}
                </span>
              )}
            </div>
            <p className="text-xs text-gray-500">{t("subtitle")}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {/* Tabs */}
          <div className="flex flex-wrap bg-surface-2 rounded-lg p-0.5 border border-border">
            <button
              onClick={() => setActiveTab("overview")}
              className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-all ${activeTab === "overview" ? "bg-accent/15 text-accent shadow-sm" : "text-gray-500 hover:text-gray-300"}`}
            >
              {t("workMemory.overview")}
            </button>
            <button
              onClick={() => setActiveTab("monitor")}
              className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-all flex items-center gap-2 ${
                activeTab === "monitor"
                  ? "bg-accent/15 text-accent shadow-sm"
                  : "text-gray-500 hover:text-gray-300"
              }`}
            >
              <Activity className="w-3.5 h-3.5" /> {t("tabs.monitor")}
            </button>
            <button
              onClick={() => setActiveTab("desk")}
              className={
                `px-2.5 py-1.5 rounded-md text-xs font-medium transition-all flex items-center gap-2 ` +
                (activeTab === "desk"
                  ? "bg-accent/15 text-accent shadow-sm"
                  : "text-gray-500 hover:text-gray-300")
              }
            >
              <LayoutDashboard className="w-3.5 h-3.5" />
              {t("tabs.desk")}
            </button>
            <button
              onClick={() => setActiveTab("health")}
              className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-all flex items-center gap-2 ${
                activeTab === "health"
                  ? "bg-accent/15 text-accent shadow-sm"
                  : "text-gray-500 hover:text-gray-300"
              }`}
            >
              <Server className="w-3.5 h-3.5" /> {t("tabs.health")}
            </button>
          </div>
          <button
            onClick={() => {
              void load(true);
              setDeskRefresh((n) => n + 1);
            }}
            className="btn-ghost flex-shrink-0"
          >
            <RefreshCw className="w-4 h-4" /> {t("common:refresh")}
          </button>
        </div>
      </div>

      {activeTab === "desk" ? (
        <Workbench
          key={JSON.stringify(scope)}
          sessions={sessionsById}
          loaded={!!stats}
          incomplete={partial || !!activityError}
          refresh={deskRefresh}
        />
      ) : activeTab === "monitor" ? (
        <div className="flex-1 flex flex-col gap-8 min-h-0">
          <label className="self-end flex items-center gap-2 text-xs text-gray-400">
            <input
              type="checkbox"
              checked={showCost}
              onChange={(event) => {
                const value = event.target.checked;
                setShowCost(value);
                try {
                  localStorage.setItem("dashboard_include_cost", String(value));
                } catch {
                  // The preference still applies to the current page.
                }
              }}
            />
            {t("workMemory.showCosts")}
          </label>
          {/* Stats grid - 2 rows of 3 avoids the 6-column squeeze */}
          <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
            <StatCard
              label={t("totalSessions")}
              value={stats ? fmt(stats.total_sessions) : ""}
              raw={stats ? stats.total_sessions.toLocaleString() : undefined}
              icon={FolderOpen}
              trend={stats ? `${stats.active_sessions}${t("activeTrend")}` : undefined}
              loading={!stats}
            />
            <StatCard
              label={t("activeAgents")}
              value={stats?.active_agents ?? ""}
              icon={Bot}
              accentColor="text-emerald-400"
              loading={!stats}
            />
            <StatCard
              label={t("activeSubagents")}
              value={stats ? allSubagents.filter((a) => a.status === "working").length : ""}
              icon={GitBranch}
              accentColor="text-violet-400"
              trend={stats ? `${allSubagents.length}${t("totalTrend")}` : undefined}
              loading={!stats}
            />
            <StatCard
              label={t("eventsToday")}
              value={stats ? fmt(stats.events_today) : ""}
              raw={stats ? stats.events_today.toLocaleString() : undefined}
              icon={Zap}
              accentColor="text-yellow-400"
              loading={!stats}
            />
            <StatCard
              label={t("totalEvents")}
              value={stats ? fmt(stats.total_events) : ""}
              raw={stats ? stats.total_events.toLocaleString() : undefined}
              icon={Activity}
              accentColor="text-violet-400"
              loading={!stats}
            />
            {showCost && (
              <StatCard
                label={t("totalCost")}
                labelAccessory={<CostEstimateInfo scope={scope} unpriced={unpriced} />}
                value={totalCost !== null ? fmtCostFull(totalCost) : ""}
                icon={DollarSign}
                accentColor="text-emerald-400"
                loading={totalCost === null}
              />
            )}
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-red-500/20 bg-red-500/10 p-3 text-sm text-red-300"
            >
              <p>{error}</p>
              <button onClick={() => void load(true)} className="btn-primary mt-2">
                {t("common:retry")}
              </button>
            </div>
          )}
          <div className="grid grid-cols-1 lg:grid-cols-[1fr_auto_1fr] gap-0 min-w-0 flex-1 min-h-0">
            {/* Active agents */}
            <div ref={agentsContainerRef} className="min-w-0 overflow-y-auto pr-6">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-sm font-medium text-gray-300">{t("activeAgentsSection")}</h3>
                <button onClick={() => navigate("/kanban")} className="btn-ghost text-xs">
                  {t("viewBoard")} <ArrowRight className="w-3 h-3" />
                </button>
              </div>
              {activeAgents.length === 0 ? (
                <EmptyState icon={Bot} title={t("noAgents")} description={t("noAgentsDesc")} />
              ) : (
                <div className="space-y-2">
                  {(() => {
                    const { childrenByParent, getDescendants } = agentTree;

                    function renderAgentNode(
                      agent: Agent,
                      depth: number,
                      ancestors: Set<string> = new Set()
                    ): ReactNode {
                      // Guard against a cyclic parent_agent_id (corrupt data) so
                      // the recursive render can't stack-overflow the page.
                      if (ancestors.has(agent.id)) return null;
                      const childAncestors = new Set(ancestors).add(agent.id);
                      const children = childrenByParent.get(agent.id) || [];
                      const isExpanded = expandedAgents.has(agent.id);
                      const hasChildren = children.length > 0;
                      const isSubagent = depth > 0;
                      const { total: totalDesc, active: activeDesc } = hasChildren
                        ? getDescendants(agent.id)
                        : { total: 0, active: 0 };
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
                            {/* Reserve the chevron column even when this row
                                has no chevron - without this, peer top-level
                                mains would line up at different x positions
                                depending on whether they have subagents,
                                making chevron-having mains look indented
                                like a subagent of the chevron-less main
                                above them. A muted leaf-marker icon fills
                                the slot so the column reads as deliberately
                                empty rather than as a misalignment. */}
                            {!hasChildren && !isSubagent && (
                              <span
                                className="w-6 h-6 flex-shrink-0 flex items-center justify-center text-violet-400/70"
                                aria-hidden="true"
                                title={t("common:noSubagents", "No subagents")}
                              >
                                <CircleDot className="w-4 h-4" strokeWidth={2} />
                              </span>
                            )}
                            {isSubagent && (
                              <GitBranch className="w-3 h-3 text-violet-400 flex-shrink-0" />
                            )}
                            <div className="flex-1 min-w-0">
                              <AgentCard
                                agent={agent}
                                session={sessionsById.get(agent.session_id)}
                                // Card click always navigates (AgentCard's
                                // default → session details), whether or not it
                                // has children. Expand/collapse is handled solely
                                // by the chevron button, so clicking a parent
                                // (incl. the main agent) no longer toggles.
                                onClick={undefined}
                                showEditor
                              />
                            </div>
                          </div>

                          {hasChildren && isExpanded && (
                            <div className="ml-6 mt-1 space-y-1 border-l-2 border-violet-500/20 pl-3">
                              {children.map((child) =>
                                renderAgentNode(child, depth + 1, childAncestors)
                              )}
                            </div>
                          )}

                          {hasChildren && !isExpanded && (
                            <button
                              onClick={() =>
                                setExpandedAgents((prev) => new Set([...prev, agent.id]))
                              }
                              className="ml-7 mt-1 text-[11px] text-violet-400 hover:text-violet-300 transition-colors"
                            >
                              {t("common:subagent_label", { count: totalDesc })}
                              {activeDesc > 0 && (
                                <span className="text-emerald-400 ml-1">
                                  ({activeDesc} {t("common:active")})
                                </span>
                              )}
                            </button>
                          )}
                        </div>
                      );
                    }

                    // Build the set of agent ids that will be rendered as
                    // descendants under the visible main-agent trees, so the
                    // orphan-subagent block below doesn't render them a
                    // second time at the root. Previously the orphan filter
                    // was `a.type === "subagent"` with no parentage check,
                    // which surfaced every nested subagent twice: once
                    // indented under its main, and once flush at root level.
                    const visibleMains = activeAgents
                      .filter((a) => a.type === "main")
                      .slice(0, visibleAgentCount);
                    const renderedInTree = new Set<string>();
                    for (const m of visibleMains) {
                      const stack: string[] = [m.id];
                      while (stack.length) {
                        const id = stack.pop()!;
                        if (renderedInTree.has(id)) continue;
                        renderedInTree.add(id);
                        for (const child of childrenByParent.get(id) || []) {
                          stack.push(child.id);
                        }
                      }
                    }

                    return (
                      <>
                        {visibleMains.map((main) => renderAgentNode(main, 0))}
                        {/* Only true orphans: subagents whose ancestor chain
                            isn't already shown in a tree above. */}
                        {activeAgents
                          .filter((a) => a.type === "subagent" && !renderedInTree.has(a.id))
                          .map((agent) => (
                            <div key={agent.id}>
                              <AgentCard
                                agent={agent}
                                session={sessionsById.get(agent.session_id)}
                              />
                            </div>
                          ))}
                      </>
                    );
                  })()}
                </div>
              )}
            </div>

            {/* Vertical Divider */}
            <div className="hidden lg:block w-px bg-border self-stretch" />

            {/* Recent activity */}
            <div ref={activityContainerRef} className="min-w-0 overflow-y-auto pl-6">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-sm font-medium text-gray-300">{t("recentActivity")}</h3>
                <button onClick={() => navigate("/activity")} className="btn-ghost text-xs">
                  {t("viewAll")} <ArrowRight className="w-3 h-3" />
                </button>
              </div>
              {recentEvents.length === 0 ? (
                <EmptyState
                  icon={Activity}
                  title={t("noActivity")}
                  description={t("noActivityDesc")}
                />
              ) : (
                <div className="card divide-y divide-border">
                  {recentEvents.slice(0, visibleActivityCount).map((event, i) => (
                    <div
                      key={event.id ?? i}
                      className="px-4 py-3 flex items-center gap-3 hover:bg-surface-4 transition-colors cursor-pointer"
                      onClick={() => navigate(`/sessions/${event.session_id}`)}
                    >
                      {/* Shared with ActivityFeed/SessionDetail so one event
                          never shows two different badges (issue #310). */}
                      <AgentStatusBadge status={activityStatusFromEvent(event)} pulse={false} />
                      <span className="text-sm text-gray-300 truncate flex-1">
                        {event.summary || event.event_type}
                      </span>
                      {(() => {
                        // Session label: real name when one exists, else the
                        // short ID - keeps every activity row attributable.
                        const sname = sessionsById.get(event.session_id)?.name?.trim() || "";
                        const isAuto = /^Session [0-9a-f]{8}$/i.test(sname);
                        return (
                          <span
                            className="text-[11px] text-gray-500 truncate max-w-[9rem] flex-shrink-0"
                            title={event.session_id}
                          >
                            {sname && !isAuto ? (
                              sname
                            ) : (
                              <span className="font-mono">{event.session_id.slice(0, 8)}</span>
                            )}
                          </span>
                        );
                      })()}
                      {event.tool_name && (
                        <span className="text-[11px] text-gray-500 font-mono">
                          {event.tool_name}
                        </span>
                      )}
                      <span className="text-[11px] text-gray-600 flex-shrink-0">
                        {timeAgo(event.created_at)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      ) : activeTab === "overview" ? (
        <WorkOverview refresh={deskRefresh} />
      ) : (
        <SystemHealthTab />
      )}
    </div>
  );
}

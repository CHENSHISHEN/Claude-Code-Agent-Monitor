/**
 * @file Analytics.tsx
 * @description Provides a comprehensive analytics dashboard for monitoring Claude Code sessions, agents, token usage, and events in real-time. Features include an activity heatmap, token distribution charts, paginated chart legends, session outcome breakdowns, and more, all with interactive tooltips and live updates via WebSocket.
 * @author Son Nguyen <hoangson091104@gmail.com>
 */
/*
 * GENERATED_MAINTAINER_REFERENCE:BEGIN
 *
 * AUTO-GENERATED MAINTAINER REFERENCE — DO NOT EDIT THIS BLOCK BY HAND.
 * It is derived from the current TypeScript AST and repository-area contracts.
 * Regenerate after structural edits so imports, exports, landmarks, and checks stay current.
 *
 * **Module:** client/src/pages/Analytics.tsx
 * **Area:** client page
 * **Responsibility:**
 * Provides a comprehensive analytics dashboard for monitoring Claude Code sessions, agents, token
 * usage, and events in real-time. Features include an activity heatmap, token distribution charts,
 * paginated chart legends, session outcome breakdowns, and more, all with interactive tooltips and
 * live updates via WebSocket.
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
 * - `../components/CostCoverage` — repository-local contract consumed by this module; review its
 *   exports before changing assumptions here.
 * - `../components/PaginatedLegend` — repository-local contract consumed by this module; review its
 *   exports before changing assumptions here.
 * - `../components/PaletteActionProvider` — repository-local contract consumed by this module;
 *   review its exports before changing assumptions here.
 * - `../components/Skeleton` — repository-local contract consumed by this module; review its
 *   exports before changing assumptions here.
 * - `../components/Tip` — repository-local contract consumed by this module; review its exports
 *   before changing assumptions here.
 * - `../hooks/usePageShortcuts` — repository-local contract consumed by this module; review its
 *   exports before changing assumptions here.
 * - `../lib/api` — repository-local contract consumed by this module; review its exports before
 *   changing assumptions here.
 * - `../lib/dataScope` — repository-local contract consumed by this module; review its exports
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
 * - `d3` — external package boundary; keep usage within the installed version and the repository's
 *   existing adapter patterns.
 * - `lucide-react` — external package boundary; keep usage within the installed version and the
 *   repository's existing adapter patterns.
 * - `react` — external package boundary; keep usage within the installed version and the
 *   repository's existing adapter patterns.
 * - `react-i18next` — external package boundary; keep usage within the installed version and the
 *   repository's existing adapter patterns.
 *
 * ## Public surface
 * - `Analytics` (function) — exported contract; search downstream imports and tests before changing
 *   its name, shape, or timing.
 *
 * ## Top-level implementation landmarks
 * - `Analytics` (function) — top-level declaration that helps orient code review and focused test
 *   selection.
 * - `ANALYTICS_TAB_LABEL_KEYS` (variable) — top-level declaration that helps orient code review and
 *   focused test selection.
 * - `ANALYTICS_TABS` (variable) — top-level declaration that helps orient code review and focused
 *   test selection.
 * - `AnalyticsChartsSkeleton` (function) — top-level declaration that helps orient code review and
 *   focused test selection.
 * - `BarRow` (function) — top-level declaration that helps orient code review and focused test
 *   selection.
 * - `cellColor` (function) — top-level declaration that helps orient code review and focused test
 *   selection.
 * - `ChartCardSkeleton` (function) — top-level declaration that helps orient code review and
 *   focused test selection.
 * - `ChartTooltip` (function) — top-level declaration that helps orient code review and focused
 *   test selection.
 * - `CostBarRow` (function) — top-level declaration that helps orient code review and focused test
 *   selection.
 * - `CostTrendLine` (function) — top-level declaration that helps orient code review and focused
 *   test selection.
 * - `DonutChart` (function) — top-level declaration that helps orient code review and focused test
 *   selection.
 * - `GatewayUsageNote` (function) — top-level declaration that helps orient code review and focused
 *   test selection.
 * - `Heatmap` (function) — top-level declaration that helps orient code review and focused test
 *   selection.
 * - `RANGE_PRESETS` (variable) — top-level declaration that helps orient code review and focused
 *   test selection.
 * - `RangePreset` (type) — top-level declaration that helps orient code review and focused test
 *   selection.
 * - `Sparkline` (function) — top-level declaration that helps orient code review and focused test
 *   selection.
 * - `StatPill` (function) — top-level declaration that helps orient code review and focused test
 *   selection.
 * - `TOKEN_COLORS` (variable) — top-level declaration that helps orient code review and focused
 *   test selection.
 * - `TOKEN_METRICS` (variable) — top-level declaration that helps orient code review and focused
 *   test selection.
 * - `tokenColor` (variable) — top-level declaration that helps orient code review and focused test
 *   selection.
 * - `tokenKey` (variable) — top-level declaration that helps orient code review and focused test
 *   selection.
 * - `TokenMetric` (type) — top-level declaration that helps orient code review and focused test
 *   selection.
 * - `tokenValue` (variable) — top-level declaration that helps orient code review and focused test
 *   selection.
 * - `TokenWorkbench` (function) — top-level declaration that helps orient code review and focused
 *   test selection.
 * - `useChartWidth` (function) — top-level declaration that helps orient code review and focused
 *   test selection.
 * - `useTooltip` (function) — top-level declaration that helps orient code review and focused test
 *   selection.
 *
 * ## React and framework hooks
 * - `useCallback` — lifecycle/state dependency detected in this module; preserve dependency
 *   freshness and cleanup semantics.
 * - `useChartWidth` — lifecycle/state dependency detected in this module; preserve dependency
 *   freshness and cleanup semantics.
 * - `useDataScope` — lifecycle/state dependency detected in this module; preserve dependency
 *   freshness and cleanup semantics.
 * - `useEffect` — lifecycle/state dependency detected in this module; preserve dependency freshness
 *   and cleanup semantics.
 * - `useLayoutEffect` — lifecycle/state dependency detected in this module; preserve dependency
 *   freshness and cleanup semantics.
 * - `useMemo` — lifecycle/state dependency detected in this module; preserve dependency freshness
 *   and cleanup semantics.
 * - `usePaletteAction` — lifecycle/state dependency detected in this module; preserve dependency
 *   freshness and cleanup semantics.
 * - `useRef` — lifecycle/state dependency detected in this module; preserve dependency freshness
 *   and cleanup semantics.
 * - `useState` — lifecycle/state dependency detected in this module; preserve dependency freshness
 *   and cleanup semantics.
 * - `useSyncExternalStore` — lifecycle/state dependency detected in this module; preserve
 *   dependency freshness and cleanup semantics.
 * - `useTooltip` — lifecycle/state dependency detected in this module; preserve dependency
 *   freshness and cleanup semantics.
 * - `useTranslation` — lifecycle/state dependency detected in this module; preserve dependency
 *   freshness and cleanup semantics.
 * - `useUrlTab` — lifecycle/state dependency detected in this module; preserve dependency freshness
 *   and cleanup semantics.
 *
 * ## Translation namespaces
 * - `analytics` — visible copy resolves through this namespace; key and interpolation parity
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
 *   `node scripts/maintain-typescript-docs.ts --check client/src/pages/Analytics.tsx` .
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
 * **Path:** `/Users/davidnguyen/WebstormProjects/Claude-Code-Agent-Monitor/client/src/pages/Analytics.tsx`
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
 * - `../lib/format`
 * - `../components/Tip`
 * - `../components/Skeleton`
 * - `../lib/types`
 *
 * ## Public surface
 * - `Analytics` — exported API; see TSDoc on the symbol for behavior.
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
 * **Analytics**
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
  useSyncExternalStore,
  useLayoutEffect,
} from "react";
import { useTranslation } from "react-i18next";
import {
  RefreshCw,
  Download,
  Zap,
  Bot,
  FolderOpen,
  Cpu,
  DollarSign,
  Clock,
  BarChart3,
  ChartColumn,
  ChartLine,
} from "lucide-react";
import { hierarchy, treemap } from "d3";
import { api } from "../lib/api";
import { eventBus } from "../lib/eventBus";
import { isRemoteDataRefreshMessage } from "../lib/remoteDataEvents";
import {
  setProviderScope,
  useDataScope,
  type ProviderScope,
  type DataScope,
} from "../lib/dataScope";
import { fmt, fmtCost, fmtCostFull, formatModelName, formatTime } from "../lib/format";
import { Tip } from "../components/Tip";
import { CostEstimateInfo } from "../components/CostCoverage";
import { PaginatedLegend } from "../components/PaginatedLegend";
import { Skeleton, StatValueSkeleton, TextSkeleton } from "../components/Skeleton";
import { useUrlTab } from "../hooks/usePageShortcuts";
import { usePaletteAction } from "../components/PaletteActionProvider";
import type {
  Analytics as AnalyticsData,
  CostResult,
  TokenUsageSlice,
  TokenUsagePoint,
} from "../lib/types";

// ── Tooltip ───────────────────────────────────────────────────────────────────

/**
 * Fixed-position chart tooltip that follows the pointer and flips to the left near the right edge
 * of the window.
 */
function ChartTooltip({ x, y, children }: { x: number; y: number; children: React.ReactNode }) {
  const nearRight = x > window.innerWidth - 200;
  return (
    <div
      className="fixed z-50 px-2 py-1.5 text-xs bg-[#12121f] border border-[#2a2a4a] rounded shadow-xl text-gray-200 pointer-events-none whitespace-nowrap"
      style={{
        left: nearRight ? x - 14 : x + 14,
        top: y - 10,
        transform: nearRight ? "translateX(-100%)" : undefined,
      }}
    >
      {children}
    </div>
  );
}

/**
 * Small hook managing one chart tooltip: `show`, `move`, and `hide` handlers plus the tooltip
 * element to render.
 *
 * @returns The handlers and the tooltip node.
 */
function useTooltip() {
  const [tooltip, setTooltip] = useState<{
    x: number;
    y: number;
    content: React.ReactNode;
  } | null>(null);

  /** Show the tooltip with the given content at the pointer. */
  const show = (e: React.MouseEvent, content: React.ReactNode) => {
    setTooltip({ x: e.clientX, y: e.clientY, content });
  };
  /** Move an open tooltip with the pointer. */
  const move = (e: React.MouseEvent) => {
    setTooltip((t) => t && { ...t, x: e.clientX, y: e.clientY });
  };
  const hide = () => setTooltip(null);

  const node = tooltip ? (
    <ChartTooltip x={tooltip.x} y={tooltip.y}>
      {tooltip.content}
    </ChartTooltip>
  ) : null;

  return { show, move, hide, node };
}

// ── Heatmap ──────────────────────────────────────────────────────────────────

/**
 * Fill color for a heatmap cell. Uses a log scale, so a few very busy days do not wash out the
 * rest, interpolated across an indigo-to-lavender ramp; empty days get a fixed dark color.
 *
 * @param count - Events on the day.
 * @param max - Busiest day's count.
 * @returns A CSS color.
 */
function cellColor(count: number, max: number) {
  if (count === 0) return "#161625";
  // Log scale + RGB interpolation across a wide color ramp for maximum perceptual range
  const t = Math.log(count + 1) / Math.log(Math.max(max, 1) + 1);
  // Ramp: near-black indigo → deep indigo → bright indigo → lavender
  type RGB = [number, number, number];
  const stops: RGB[] = [
    [22, 20, 60], // near-black indigo
    [55, 48, 163], // deep indigo
    [99, 102, 241], // bright indigo
    [199, 210, 254], // lavender
  ];
  const scaled = t * (stops.length - 1);
  const lo = Math.min(Math.floor(scaled), stops.length - 2);
  const frac = scaled - lo;
  const [r1, g1, b1]: RGB = stops[lo] as RGB;
  const [r2, g2, b2]: RGB = stops[lo + 1] as RGB;
  const r = Math.round(r1 + (r2 - r1) * frac);
  const g = Math.round(g1 + (g2 - g1) * frac);
  const b = Math.round(b1 + (b2 - b1) * frac);
  return `rgb(${r},${g},${b})`;
}

/**
 * GitHub-style activity heatmap: one column per week and one row per weekday, with localized month
 * and weekday labels and a tooltip per day.
 */
function Heatmap({
  weeks,
  cellLabel,
}: {
  weeks: Array<Array<{ date: string; count: number }>>;
  /** Tooltip value renderer; defaults to the localized event-count label. */
  cellLabel?: (count: number) => React.ReactNode;
}) {
  const { show, move, hide, node } = useTooltip();
  const { t, i18n } = useTranslation(["analytics", "common"]);
  const locale = i18n.resolvedLanguage ?? i18n.language;

  /** Localized short month names for the heatmap's month labels. */
  const monthLabels = useMemo(
    () =>
      Array.from({ length: 12 }, (_, month) =>
        new Intl.DateTimeFormat(locale, { month: "short" }).format(new Date(2026, month, 1))
      ),
    [locale]
  );

  /** Localized short weekday names, Sunday first (January 4, 2026 is a Sunday). */
  const dayNames = useMemo(
    () =>
      Array.from({ length: 7 }, (_, day) =>
        new Intl.DateTimeFormat(locale, { weekday: "short" }).format(
          new Date(2026, 0, 4 + day) // Jan 4, 2026 is Sunday
        )
      ),
    [locale]
  );

  // Labels on the left: Sun (0), Tue (2), Thu (4)
  const dayLabels = [dayNames[0], "", dayNames[2], "", dayNames[4], "", ""];
  const maxCount = Math.max(...weeks.flatMap((w) => w.map((c) => c.count)), 1);

  // Compute month label positions accurately. A label is ~3 columns wide (each
  // column is 16px, a 3-letter month ≈ 22px). The very first month is often a
  // stub - the 52-week window starts mid-month, so e.g. "May" sits at col 0 and
  // "Jun" at col 1 and they overlap. Drop the *stub* (the earlier, partial one)
  // rather than the full month after it, so the next label isn't pushed away.
  const monthPositions = useMemo(() => {
    const MIN_LABEL_GAP = 3; // columns a label needs to itself
    const starts: Array<{ label: string; col: number }> = [];
    let prevMonth = -1;

    weeks.forEach((week, wi) => {
      const firstCell = week[0];
      if (!firstCell) return;
      const parts = firstCell.date.split("-").map(Number);
      const m = (parts[1] || 1) - 1; // 0-indexed month
      if (m !== prevMonth) {
        starts.push({ label: monthLabels[m] ?? "", col: wi });
        prevMonth = m;
      }
    });

    // Drop a label when the *next* month starts too soon after it (it would
    // collide). Suppressing the earlier label leaves the later, full month in
    // place - no gap is introduced.
    return starts.filter((s, i) => {
      const next = starts[i + 1];
      return !next || next.col - s.col >= MIN_LABEL_GAP;
    });
  }, [weeks, monthLabels]);

  return (
    <div className="relative">
      {node}
      {/* Month labels */}
      <div className="flex mb-2 ml-[32px] relative h-4">
        {monthPositions.map((mp, i) => (
          <div
            key={i}
            className="absolute text-[10px] text-gray-600 font-medium whitespace-nowrap"
            style={{ left: mp.col * 16 }}
          >
            {mp.label}
          </div>
        ))}
      </div>
      <div className="flex" style={{ gap: "3px" }}>
        {/* Day labels */}
        <div className="flex flex-col mr-1 w-7" style={{ gap: "3px" }}>
          {dayLabels.map((d, i) => (
            <div
              key={i}
              className="text-[9px] text-gray-700 flex items-center justify-end pr-1.5"
              style={{ height: 13 }}
            >
              {d}
            </div>
          ))}
        </div>
        {/* Cells */}
        {weeks.map((week, wi) => (
          <div key={wi} className="flex flex-col" style={{ gap: "3px" }}>
            {week.map((cell) => (
              <div
                key={cell.date}
                onMouseEnter={(e) => {
                  const parts = cell.date.split("-").map(Number);
                  const y = parts[0] || 0;
                  const m = (parts[1] || 1) - 1;
                  const d = parts[2] || 1;
                  const date = new Date(y, m, d, 12);
                  const dow = date.getDay();
                  show(
                    e,
                    <>
                      <span className="text-gray-400">
                        {dayNames[dow] ?? ""}, {cell.date}
                      </span>
                      <span className="ml-2 font-medium">
                        {cellLabel
                          ? cellLabel(cell.count)
                          : t("eventCountLabel", { count: cell.count })}
                      </span>
                    </>
                  );
                }}
                onMouseMove={move}
                onMouseLeave={hide}
                style={{
                  width: 13,
                  height: 13,
                  borderRadius: 2,
                  backgroundColor: cellColor(cell.count, maxCount),
                  border: "1px solid rgba(255,255,255,0.04)",
                  flexShrink: 0,
                  cursor: "default",
                }}
              />
            ))}
          </div>
        ))}
      </div>
      {/* Legend */}
      <div className="flex items-center gap-2 mt-3 text-[11px] text-gray-600">
        <span>{t("less")}</span>
        {[0, 0.25, 0.5, 0.75, 1].map((f) => {
          const v = Math.round(f * maxCount);
          return (
            <div
              key={f}
              style={{
                width: 13,
                height: 13,
                borderRadius: 2,
                backgroundColor: cellColor(v, maxCount),
                border: "1px solid rgba(255,255,255,0.06)",
              }}
            />
          );
        })}
        <span>{t("more")}</span>
      </div>
    </div>
  );
}

// ── Sparkline bar chart ───────────────────────────────────────────────────────

/** Small bar chart for the caller-selected time buckets. */
function Sparkline({
  data,
  color = "#6366f1",
  labelFor,
}: {
  /** Time buckets, oldest first. */
  data: Array<{ date: string; count: number }>;
  /** Line and fill color; defaults to the accent indigo. */
  color?: string;
  /** Tooltip value renderer; defaults to the localized event-count label. */
  labelFor?: (count: number) => React.ReactNode;
}) {
  const { t } = useTranslation("analytics");
  const { show, move, hide, node } = useTooltip();
  const max = Math.max(...data.map((d) => d.count), 1);
  return (
    <div className="relative flex items-end gap-px h-16">
      {node}
      {data.map(({ date, count }) => (
        <div
          key={date}
          className="flex-1 rounded-sm transition-all cursor-default"
          style={{
            height: `${Math.max(4, Math.round((count / max) * 100))}%`,
            backgroundColor: color,
            opacity: count === 0 ? 0.15 : 0.85,
          }}
          onMouseEnter={(e) =>
            show(
              e,
              <>
                <span className="text-gray-400">{date}</span>
                <span className="ml-2 font-medium">
                  {labelFor ? labelFor(count) : t("eventCountLabel", { count })}
                </span>
              </>
            )
          }
          onMouseMove={move}
          onMouseLeave={hide}
        />
      ))}
    </div>
  );
}

/** Line chart of daily cost, with a hover tooltip per day. */
function CostTrendLine({
  data,
  color = "#10b981",
}: {
  /** Daily cost in USD, oldest first. */
  data: Array<{ date: string; cost: number }>;
  /** Line color; defaults to emerald. */
  color?: string;
}) {
  const { show, move, hide, node } = useTooltip();
  if (data.length === 0) return null;

  const width = 320;
  const height = 88;
  const padX = 8;
  const padY = 8;
  const min = Math.min(...data.map((d) => d.cost), 0);
  const max = Math.max(...data.map((d) => d.cost), 0);
  const span = Math.max(max - min, 0.0001);
  const step = data.length > 1 ? (width - padX * 2) / (data.length - 1) : 0;

  const points = data.map(({ date, cost }, i) => {
    const x = padX + i * step;
    const y = height - padY - ((cost - min) / span) * (height - padY * 2);
    return { date, cost, x, y };
  });

  const linePoints = points.map((p) => `${p.x},${p.y}`).join(" ");
  const firstX = points[0]?.x ?? padX;
  const lastX = points[points.length - 1]?.x ?? padX;
  const areaPoints = `${firstX},${height - padY} ${linePoints} ${lastX},${height - padY}`;

  return (
    <div className="relative">
      {node}
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-[88px] overflow-visible">
        <defs>
          <linearGradient id="daily-cost-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={0.35} />
            <stop offset="100%" stopColor={color} stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <polyline points={areaPoints} fill="url(#daily-cost-fill)" stroke="none" />
        <polyline
          points={linePoints}
          fill="none"
          stroke={color}
          strokeWidth={2}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        {points.map((point) => (
          <g key={point.date}>
            <circle
              cx={point.x}
              cy={point.y}
              r={2.5}
              fill={color}
              style={{ pointerEvents: "none" }}
            />
            <circle
              cx={point.x}
              cy={point.y}
              r={8}
              fill="transparent"
              onMouseEnter={(e) =>
                show(
                  e,
                  <>
                    <span className="text-gray-400">{point.date}</span>
                    <span className="ml-2 font-medium">{fmtCostFull(point.cost)}</span>
                  </>
                )
              }
              onMouseMove={move}
              onMouseLeave={hide}
            />
          </g>
        ))}
      </svg>
    </div>
  );
}

// ── Bar row ───────────────────────────────────────────────────────────────────

/** Horizontal bar row: label, count, an optional percentage, and a bar scaled against `max`. */
function BarRow({
  label,
  count,
  max,
  color = "bg-accent",
  pct,
}: {
  /** Row label. */
  label: string;
  /** Value shown and used for the bar length. */
  count: number;
  /** Largest value among the rows, which fills the bar. */
  max: number;
  /** Tailwind class for the bar color. */
  color?: string;
  /** Optional percentage shown after the count. */
  pct?: number;
}) {
  const width = pct !== undefined ? pct : max > 0 ? Math.round((count / max) * 100) : 0;
  return (
    <div className="flex items-center gap-3">
      <span className="text-xs text-gray-400 w-28 truncate flex-shrink-0" title={label}>
        {label}
      </span>
      <div className="flex-1 bg-surface-3 rounded-full h-2">
        <div
          className={`${color} h-2 rounded-full transition-all`}
          style={{ width: `${width}%` }}
        />
      </div>
      <Tip raw={count.toLocaleString()}>
        <span className="text-xs text-gray-500 w-10 text-right flex-shrink-0">{fmt(count)}</span>
      </Tip>
    </div>
  );
}

/** Horizontal bar row for a cost value, scaled against `max`. */
function CostBarRow({
  label,
  cost,
  max,
  color = "bg-emerald-400",
}: {
  /** Row label. */
  label: string;
  /** Cost in USD. */
  cost: number;
  /** Largest cost among the rows, which fills the bar. */
  max: number;
  /** Tailwind class for the bar color. */
  color?: string;
}) {
  const width = max > 0 ? Math.max(2, Math.round((cost / max) * 100)) : 0;
  return (
    <div className="flex items-center gap-3">
      <span className="text-xs text-gray-400 w-24 truncate flex-shrink-0" title={label}>
        {label}
      </span>
      <div className="flex-1 bg-surface-3 rounded-full h-2">
        <div
          className={`${color} h-2 rounded-full transition-all`}
          style={{ width: `${width}%` }}
        />
      </div>
      <span className="text-xs text-emerald-400 font-mono w-16 text-right flex-shrink-0">
        <Tip raw={fmtCostFull(cost)}>{fmtCost(cost)}</Tip>
      </span>
    </div>
  );
}

// ── Donut segment via SVG ─────────────────────────────────────────────────────

/**
 * Donut chart of labelled segments with a legend and the total in the middle; `formatTotal`
 * controls how the total is printed.
 */
function DonutChart({
  segments,
  formatTotal,
}: {
  /** Slices with their labels, values, and colors. */
  segments: Array<{ label: string; value: number; color: string }>;
  /** Formats the total shown in the middle; defaults to the plain number. */
  formatTotal?: (total: number) => string;
}) {
  const { t } = useTranslation(["analytics", "common"]);
  const { show, move, hide, node } = useTooltip();
  const total = segments.reduce((s, g) => s + g.value, 0);
  if (total === 0) return <div className="text-xs text-gray-500">{t("common:noData")}</div>;

  const r = 52;
  const cx = 64;
  const cy = 64;
  const stroke = 18;
  const circumference = 2 * Math.PI * r;

  // offset starts at circumference/4 (top of circle) and decrements by each segment's arc.
  // strokeDashoffset = offset (not negated) is the correct formula for starting at 12 o'clock.
  let offset = circumference / 4;
  return (
    <div className="flex items-center justify-center gap-6 w-full">
      {node}
      <svg width={128} height={128} viewBox="0 0 128 128" className="flex-shrink-0">
        <circle cx={cx} cy={cy} r={r} fill="none" stroke="#1e1e2e" strokeWidth={stroke} />
        {segments.map(({ label, value, color }, i) => {
          const dash = (value / total) * circumference;
          const gap = circumference - dash;
          const pct = Math.round((value / total) * 100);
          const currentOffset = offset;
          offset -= dash;
          return (
            <circle
              key={i}
              cx={cx}
              cy={cy}
              r={r}
              fill="none"
              stroke={color}
              strokeWidth={stroke}
              strokeDasharray={`${dash} ${gap}`}
              strokeDashoffset={currentOffset}
              style={{ cursor: "default" }}
              onMouseEnter={(e) =>
                show(
                  e,
                  <>
                    <span style={{ color }}>{label}</span>
                    <span className="ml-2 font-medium">{pct}%</span>
                  </>
                )
              }
              onMouseMove={move}
              onMouseLeave={hide}
            />
          );
        })}
        <text x={cx} y={cy - 6} textAnchor="middle" className="fill-gray-300" fontSize={11}>
          {(formatTotal ?? fmt)(total)}
        </text>
        <text x={cx} y={cy + 10} textAnchor="middle" className="fill-gray-600" fontSize={9}>
          {t("common:total_lower")}
        </text>
      </svg>
      <PaginatedLegend
        items={segments}
        pageSize={6}
        getKey={({ label }, index) => `${label}-${index}`}
        className="min-w-0 flex-1"
        listClassName="space-y-2"
        renderItem={({ label, value, color }) => (
          <div className="flex min-w-0 items-center gap-2 text-xs">
            <span
              className="h-2.5 w-2.5 flex-shrink-0 rounded-sm"
              style={{ backgroundColor: color }}
            />
            <span className="truncate text-gray-400" title={label}>
              {label}
            </span>
            <span className="ml-auto flex-shrink-0 pl-4 text-gray-500">
              {Math.round((value / total) * 100)}%
            </span>
          </div>
        )}
      />
    </div>
  );
}

// ── StatPill ──────────────────────────────────────────────────────────────────

/**
 * Headline stat with icon, label, value, an optional secondary line, and an optional raw value
 * shown on hover.
 */
function StatPill({
  label,
  labelAccessory,
  value,
  raw,
  sub,
  icon: Icon,
  color = "text-accent",
  loading = false,
}: {
  /** Stat name. */
  label: string;
  /** Optional control rendered immediately after the label. */
  labelAccessory?: React.ReactNode;
  /** Formatted value. */
  value: string | number;
  /** Exact value shown in a tooltip when the displayed value is rounded. */
  raw?: string;
  /** Optional secondary line. */
  sub?: string;
  /** Icon component. */
  icon: React.ElementType;
  /** Tailwind text class for the icon and value. */
  color?: string;
  /** Show a skeleton instead of the value. */
  loading?: boolean;
}) {
  return (
    <div className="card p-5 flex flex-col gap-2">
      <div className="flex items-center justify-between">
        {labelAccessory ? (
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="truncate text-xs text-gray-500 uppercase tracking-wider">{label}</span>
            {labelAccessory}
          </div>
        ) : (
          <span className="text-xs text-gray-500 uppercase tracking-wider">{label}</span>
        )}
        <Icon className={`w-4 h-4 ${color}`} />
      </div>
      {loading ? (
        <StatValueSkeleton />
      ) : (
        <p className={`text-2xl font-bold ${color}`}>
          {raw ? <Tip raw={raw}>{value}</Tip> : value}
        </p>
      )}
      {loading ? (
        <TextSkeleton width="w-20" />
      ) : (
        sub && <p className="text-[11px] text-gray-500">{sub}</p>
      )}
    </div>
  );
}

// ── Loading skeleton ───────────────────────────────────────────────────────────

/** A single chart-card placeholder: title bar, chart body, two footer lines.
 *  Uses the shared pulsing <Skeleton> so the whole grid shimmers while data
 *  loads (mirrors the chart-card layout so nothing jumps when data arrives). */
function ChartCardSkeleton({
  className = "",
  bodyH = "h-32",
}: {
  /** Extra classes for the card. */
  className?: string;
  /** Tailwind height class for the chart body placeholder. */
  bodyH?: string;
}) {
  return (
    <div className={`card p-5 space-y-4 ${className}`} aria-busy="true" aria-label="Loading">
      <Skeleton className="h-4 w-1/3" />
      <Skeleton className={`block w-full ${bodyH}`} rounded="lg" />
      <div className="space-y-2 pt-1">
        <Skeleton className="block h-3 w-2/3" />
        <Skeleton className="block h-3 w-1/2" />
      </div>
    </div>
  );
}

/** Pulsing placeholder for the Analytics chart region (heatmap + sparkline row,
 *  tab bar, and the three-up chart grid) shown while the analytics payload is
 *  still being fetched. */
function AnalyticsChartsSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading analytics charts">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <ChartCardSkeleton className="lg:col-span-2" bodyH="h-32" />
        <ChartCardSkeleton bodyH="h-32" />
      </div>
      <Skeleton className="block h-9 w-80" rounded="lg" />
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        <ChartCardSkeleton bodyH="h-44" />
        <ChartCardSkeleton bodyH="h-44" />
        <ChartCardSkeleton bodyH="h-44" />
      </div>
    </div>
  );
}

/** Tab keys in render order — also the order `1`…`4` and `[`/`]` address them. */
const ANALYTICS_TABS = ["tokens", "cost", "productivity", "workflow"] as const;

/** Label key per tab, kept beside the order so the two cannot drift. */
const ANALYTICS_TAB_LABEL_KEYS: Record<(typeof ANALYTICS_TABS)[number], string> = {
  cost: "tabs.costAnalytics",
  tokens: "tabs.tokenAnalytics",
  productivity: "tabs.productivityAnalytics",
  workflow: "tabs.workflowIntelligence",
};

/** Selectable time windows for the range bar; "today" is the default view. */
type RangePreset = "today" | "24h" | "7d" | "30d" | "all" | "custom";

/** Preset buttons in display order, labels resolved through the analytics ns. */
const RANGE_PRESETS: { value: RangePreset; labelKey: string }[] = [
  { value: "today", labelKey: "rangeToday" },
  { value: "24h", labelKey: "range24h" },
  { value: "7d", labelKey: "range7d" },
  { value: "30d", labelKey: "range30d" },
  { value: "all", labelKey: "rangeAll" },
  { value: "custom", labelKey: "rangeCustom" },
];

/** Measure SVG coordinates in CSS pixels so widening a card does not enlarge its typography. */
function useChartWidth(initialWidth: number) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(initialWidth);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const style = getComputedStyle(element);
    const padding = (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0);
    if (element.clientWidth > padding) setWidth(Math.floor(element.clientWidth - padding));
    const observer = new ResizeObserver((entries) => {
      const measured = entries[0]?.contentRect.width;
      if (measured && measured > 0) setWidth(Math.floor(measured));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return { ref, width };
}

const TOKEN_COLORS = [
  "#a99af7",
  "#65cae8",
  "#68d6b0",
  "#eec56c",
  "#ee94a4",
  "#bd9fea",
  "#7ea8ee",
  "#c2d77b",
];
const TOKEN_METRICS = [
  "tokens",
  "input_tokens",
  "output_tokens",
  "cache_read_tokens",
  "cache_write_tokens",
] as const;
type TokenMetric = (typeof TOKEN_METRICS)[number];
const tokenColor = (key: string) =>
  TOKEN_COLORS[
    [...key].reduce((hash, letter) => (hash * 31 + letter.charCodeAt(0)) >>> 0, 0) %
      TOKEN_COLORS.length
  ]!;
const tokenKey = (row: TokenUsageSlice) => JSON.stringify([row.provider, row.model]);
const tokenValue = (row: TokenUsageSlice, metric: TokenMetric) => row[metric] ?? 0;

/** Token-only exploration with shared model selection across every visualization. */
function TokenWorkbench({
  data,
  calendarData,
  granularity,
  range,
  preset,
}: {
  data: AnalyticsData;
  calendarData?: AnalyticsData;
  granularity: "hour" | "day" | "week" | "month";
  range: { from?: string; to?: string };
  preset: RangePreset;
}) {
  const { t, i18n } = useTranslation("analytics");
  const trendSize = useChartWidth(1000);
  const treeSize = useChartWidth(720);
  const calendarSize = useChartWidth(1100);
  const [metric, setMetric] = useState<TokenMetric>("tokens");
  const [dimension, setDimension] = useState<"model" | "agent" | "mix">("model");
  const [chart, setChart] = useState<"bar" | "line">("bar");
  const [model, setModel] = useState("all");
  const [query, setQuery] = useState("");
  const [selectedDay, setSelectedDay] = useState<string>();
  const { show, move, hide, node: tooltip } = useTooltip();
  const locale = i18n.resolvedLanguage || i18n.language;
  const modelRows = data.tokens_by_model ?? [];
  const availableModels = [
    ...new Map(
      [...(calendarData?.tokens_by_model ?? []), ...modelRows].map((row) => [tokenKey(row), row])
    ).values(),
  ];
  const selectedModel = availableModels.some((row) => tokenKey(row) === model) ? model : "all";
  const filteredModels = modelRows.filter(
    (row) => selectedModel === "all" || tokenKey(row) === selectedModel
  );
  const metricLabel = (key: TokenMetric) => t(`explorer.metrics.${key}`);
  const labelFor = (key: string) => {
    if (dimension === "mix") return metricLabel(key as TokenMetric);
    if (dimension === "agent") return key;
    const row = availableModels.find((row) => tokenKey(row) === key);
    return row ? formatModelName(row.model) || row.model : t("explorer.unassigned");
  };
  const groupValue = (rows: TokenUsageSlice[]) => {
    const groups = new Map<string, number>();
    for (const row of rows) {
      if (selectedModel !== "all" && tokenKey(row) !== selectedModel) continue;
      if (dimension === "mix") {
        for (const field of TOKEN_METRICS.slice(1)) {
          if (metric !== "tokens" && metric !== field) continue;
          groups.set(field, (groups.get(field) || 0) + tokenValue(row, field));
        }
      } else {
        const key = dimension === "model" ? tokenKey(row) : row.provider;
        groups.set(key, (groups.get(key) || 0) + tokenValue(row, metric));
      }
    }
    return groups;
  };
  const totals = {
    tokens: filteredModels.reduce((sum, row) => sum + row.tokens, 0),
    input_tokens: filteredModels.reduce((sum, row) => sum + (row.input_tokens ?? 0), 0),
    output_tokens: filteredModels.reduce((sum, row) => sum + (row.output_tokens ?? 0), 0),
    cache_read_tokens: filteredModels.reduce((sum, row) => sum + (row.cache_read_tokens ?? 0), 0),
    cache_write_tokens: filteredModels.reduce((sum, row) => sum + (row.cache_write_tokens ?? 0), 0),
  };
  if (selectedModel === "all") {
    totals.input_tokens = data.tokens.total_input;
    totals.output_tokens = data.tokens.total_output;
    totals.cache_read_tokens = data.tokens.total_cache_read;
    totals.cache_write_tokens = data.tokens.total_cache_write;
    totals.tokens =
      totals.input_tokens +
      totals.output_tokens +
      totals.cache_read_tokens +
      totals.cache_write_tokens;
  }
  const cacheRate =
    totals.input_tokens + totals.cache_read_tokens > 0
      ? (totals.cache_read_tokens / (totals.input_tokens + totals.cache_read_tokens)) * 100
      : 0;
  const summaries = groupValue(filteredModels);
  const keys = [...summaries]
    .filter(([, value]) => value > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([key]) => key);
  const points = useMemo(() => {
    const rows = data.series?.tokens ?? data.daily_tokens;
    const byDate = new Map(rows.map((row) => [row.date, row]));
    const now = new Date();
    let start = range.from
      ? new Date(range.from)
      : rows[0]
        ? new Date(
            rows[0].date.length === 7
              ? `${rows[0].date}-01T12:00:00`
              : rows[0].date.length === 10
                ? `${rows[0].date}T12:00:00`
                : rows[0].date
          )
        : new Date(now);
    let end = range.to ? new Date(range.to) : new Date(now);
    if (preset === "today") {
      start = new Date(now);
      start.setHours(0, 0, 0, 0);
      end = new Date(start);
      end.setDate(end.getDate() + 1);
    }
    if (granularity === "month") {
      start.setDate(1);
      start.setHours(0, 0, 0, 0);
    }
    if (granularity === "week") {
      start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
      start.setHours(0, 0, 0, 0);
    }
    if (granularity === "day") start.setHours(0, 0, 0, 0);
    if (granularity === "hour") start.setMinutes(0, 0, 0);
    const label = (date: Date) => {
      const day = [
        date.getFullYear(),
        String(date.getMonth() + 1).padStart(2, "0"),
        String(date.getDate()).padStart(2, "0"),
      ].join("-");
      return granularity === "hour"
        ? `${day}T${String(date.getHours()).padStart(2, "0")}:00`
        : granularity === "month"
          ? day.slice(0, 7)
          : day;
    };
    const result: TokenUsagePoint[] = [];
    for (const cursor = new Date(start); cursor < end; ) {
      const date = label(cursor);
      result.push(byDate.get(date) ?? { date, tokens: 0, breakdown: [] });
      if (granularity === "hour") cursor.setHours(cursor.getHours() + 1);
      else if (granularity === "month") cursor.setMonth(cursor.getMonth() + 1);
      else cursor.setDate(cursor.getDate() + (granularity === "week" ? 7 : 1));
    }
    // Retain a final partial current bucket and older callers' daily series.
    for (const row of rows) if (!result.some((point) => point.date === row.date)) result.push(row);
    return result.sort((a, b) => a.date.localeCompare(b.date));
  }, [data.series, data.daily_tokens, range.from, range.to, granularity, preset]);
  const plotted = points.map((point) => {
    const fallback =
      filteredModels.length === 1
        ? { ...filteredModels[0]!, tokens: point.tokens }
        : { provider: "unknown", model: "unassigned", tokens: point.tokens };
    const groups = groupValue(point.breakdown ?? [fallback]);
    return { ...point, groups, total: [...groups.values()].reduce((sum, value) => sum + value, 0) };
  });
  const chartKeys = keys.length
    ? keys
    : [...new Set(plotted.flatMap((point) => [...point.groups.keys()]))];
  const maxValue = Math.max(
    1,
    ...plotted.map((point) =>
      chart === "bar" ? point.total : Math.max(0, ...point.groups.values())
    )
  );
  const chartHeight = 300;
  const left = 62;
  const top = 14;
  const barWidth = 28;
  const step = Math.max(
    36,
    (Math.max(560, trendSize.width) - left - 20) / Math.max(1, plotted.length)
  );
  const plotWidth = step * Math.max(1, plotted.length);
  const chartWidth = left + plotWidth + 20;
  const plotHeight = chartHeight - top - 30;
  const tickEvery = Math.max(1, Math.ceil(90 / step));
  const xFor = (index: number) => left + (index + 0.5) * step;
  const yFor = (value: number) => top + plotHeight - (value / maxValue) * plotHeight;
  const shortDate = (date: string) =>
    granularity === "hour" ? date.slice(11, 16) : granularity === "month" ? date : date.slice(5);
  const showPoint = (event: React.MouseEvent, point: (typeof plotted)[number]) =>
    show(
      event,
      <div className="min-w-52 space-y-2">
        <p className="text-sm font-medium text-gray-100">{point.date.replace("T", " ")}</p>
        {[...point.groups]
          .filter(([, value]) => value > 0)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 10)
          .map(([key, value]) => (
            <div key={key} className="flex items-center justify-between gap-6">
              <span className="flex items-center gap-2">
                <i className="size-2 rounded-sm" style={{ background: tokenColor(key) }} />
                {labelFor(key)}
              </span>
              <span className="font-mono text-gray-100">{value.toLocaleString()}</span>
            </div>
          ))}
        <div className="flex justify-between border-t border-white/10 pt-2 text-gray-300">
          <span>{t("common:total")}</span>
          <span>{point.total.toLocaleString()} tokens</span>
        </div>
      </div>
    );
  type Tile = { name: string; value?: number; row?: TokenUsageSlice; children?: Tile[] };
  const providers = [...new Set(filteredModels.map((row) => row.provider))];
  const tree = hierarchy<Tile>({
    name: "tokens",
    children: providers.map((provider) => ({
      name: provider,
      children: filteredModels
        .filter((row) => row.provider === provider && tokenValue(row, metric) > 0)
        .map((row) => ({
          name: formatModelName(row.model) || row.model,
          value: tokenValue(row, metric),
          row,
        })),
    })),
  })
    .sum((row) => row.value || 0)
    .sort((a, b) => (b.value || 0) - (a.value || 0));
  const tiles = treemap<Tile>()
    .size([Math.max(320, treeSize.width), 200])
    .paddingOuter(4)
    .paddingInner(5)
    .paddingTop((node) => (node.depth === 1 ? 24 : 4))
    .round(true)(tree);
  const calendar = calendarData ?? data;
  const daily = new Map<string, number>();
  if (calendar.daily_token_breakdown)
    for (const row of calendar.daily_token_breakdown) {
      if (selectedModel !== "all" && tokenKey(row) !== selectedModel) continue;
      daily.set(row.date, (daily.get(row.date) || 0) + tokenValue(row, metric));
    }
  else if (selectedModel === "all" && metric === "tokens")
    for (const row of calendar.daily_tokens) daily.set(row.date, row.tokens);
  const today = new Date();
  today.setHours(12, 0, 0, 0);
  const calendarStart = new Date(today);
  calendarStart.setDate(today.getDate() - 364);
  calendarStart.setDate(calendarStart.getDate() - ((calendarStart.getDay() + 6) % 7));
  const calendarDays = Array.from({ length: 371 }, (_, index) => {
    const date = new Date(calendarStart);
    date.setDate(date.getDate() + index);
    const key = [
      date.getFullYear(),
      String(date.getMonth() + 1).padStart(2, "0"),
      String(date.getDate()).padStart(2, "0"),
    ].join("-");
    return { date, key, value: daily.get(key) || 0 };
  });
  const calendarColors = ["#252533", "#494763", "#686494", "#8881be", "#a8a0e8", "#c9c2ff"];
  const calendarWidth = Math.min(1240, Math.max(940, calendarSize.width));
  const historyDays = calendarDays.filter((day) => day.date <= today);
  const activeDays = historyDays.filter((day) => day.value > 0);
  const rankedValues = activeDays.map((day) => day.value).sort((a, b) => a - b);
  const thresholds = [0.2, 0.4, 0.6, 0.8].map(
    (quantile) => rankedValues[Math.ceil(rankedValues.length * quantile) - 1] ?? 0
  );
  const colorLevel = (value: number) => {
    if (value <= 0) return 0;
    if (rankedValues[0] === rankedValues[rankedValues.length - 1]) return 3;
    const band = thresholds.findIndex((threshold) => value <= threshold);
    return band < 0 ? 5 : band + 1;
  };
  const historyTotal = historyDays.reduce((sum, day) => sum + day.value, 0);
  const peakDay = activeDays.reduce((peak, day) => (day.value > peak.value ? day : peak), {
    key: "—",
    value: 0,
  });

  const weekDays = Array.from({ length: 7 }, (_, index) =>
    new Intl.DateTimeFormat(locale, { weekday: "short" }).format(new Date(2026, 0, 5 + index))
  );
  const selectedDayRows = selectedDay
    ? calendar.daily_token_breakdown?.filter(
        (row) =>
          row.date === selectedDay && (selectedModel === "all" || tokenKey(row) === selectedModel)
      )
    : undefined;
  const chartHeader = (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h3 className="text-sm font-medium text-gray-100">{t("explorer.trend")}</h3>
      <div className="flex flex-wrap items-center gap-3">
        <div
          role="group"
          aria-label={t("explorer.chartType")}
          className="flex rounded-lg bg-black/20 p-1"
        >
          {(["bar", "line"] as const).map((view) => (
            <button
              key={view}
              type="button"
              aria-pressed={chart === view}
              onClick={() => setChart(view)}
              className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs ${chart === view ? "bg-surface-4 text-gray-100" : "text-gray-500"}`}
            >
              {view === "bar" ? <ChartColumn size={14} /> : <ChartLine size={14} />}
              {t(`explorer.${view}`)}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-2 text-xs text-gray-400">
          {t("explorer.split")}
          <select
            className="rounded-lg border border-border bg-surface-2 px-2 py-1.5 text-gray-200"
            value={dimension}
            onChange={(event) => setDimension(event.target.value as typeof dimension)}
          >
            {(["model", "agent", "mix"] as const).map((value) => (
              <option key={value} value={value}>
                {t(`explorer.${value}`)}
              </option>
            ))}
          </select>
        </label>
      </div>
    </div>
  );
  return (
    <section className="space-y-3" aria-label={t("explorer.title")}>
      {tooltip}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        <div className="card p-3">
          <p className="text-[11px] text-gray-500">{t("totalTokens")}</p>
          <p className="mt-1 text-2xl font-semibold leading-tight text-gray-100 tabular-nums">
            <Tip raw={totals.tokens.toLocaleString()}>{fmt(totals.tokens)}</Tip>
          </p>
        </div>
        {TOKEN_METRICS.slice(1).map((field) => (
          <div key={field} className="card p-3">
            <p className="text-[11px] text-gray-500">{metricLabel(field)}</p>
            <p className="mt-1 text-xl font-medium leading-tight text-gray-200 tabular-nums">
              <Tip raw={totals[field].toLocaleString()}>{fmt(totals[field])}</Tip>
            </p>
          </div>
        ))}
        <div className="card p-3">
          <p className="text-[11px] text-gray-500">{t("cacheEfficiency")}</p>
          <p className="mt-1 text-xl font-medium leading-tight text-emerald-300 tabular-nums">
            {cacheRate.toFixed(2)}%
          </p>
          <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-white/5">
            <div
              className="h-full rounded-full bg-emerald-300/70"
              style={{ width: `${cacheRate}%` }}
            />
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          className="flex flex-wrap gap-1 rounded-xl border border-border bg-surface-2 p-1"
          role="group"
          aria-label={t("explorer.metric")}
        >
          {TOKEN_METRICS.map((value) => (
            <button
              type="button"
              key={value}
              aria-pressed={metric === value}
              onClick={() => setMetric(value)}
              className={`rounded-md px-2.5 py-1.5 text-xs ${metric === value ? "bg-violet-400/15 text-violet-200" : "text-gray-500 hover:text-gray-200"}`}
            >
              {metricLabel(value)}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-2 text-xs text-gray-400">
          {t("explorer.modelFilter")}
          <select
            value={selectedModel}
            onChange={(event) => setModel(event.target.value)}
            className="max-w-64 rounded-lg border border-border bg-surface-2 px-2.5 py-1.5 text-gray-200"
          >
            <option value="all">{t("explorer.allModels")}</option>
            {availableModels.map((row) => (
              <option key={tokenKey(row)} value={tokenKey(row)}>
                {formatModelName(row.model)} · {row.provider}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="card min-w-0 p-4">
        {chartHeader}
        <div className="mt-3 grid gap-4 xl:grid-cols-[minmax(0,1fr)_210px]">
          <div
            ref={trendSize.ref}
            className="min-w-0 overflow-x-auto"
            role="region"
            aria-label={t("explorer.trend")}
          >
            <svg
              viewBox={`0 0 ${chartWidth} ${chartHeight}`}
              width={chartWidth}
              height={chartHeight}
              className="block"
              role="img"
              aria-label={`${metricLabel(metric)} · ${t(`grain.${granularity}`)}`}
            >
              {[0, 1, 2, 3, 4].map((tick) => {
                const value = (maxValue * tick) / 4;
                const y = yFor(value);
                return (
                  <g key={tick}>
                    <line
                      x1={left}
                      x2={left + plotWidth}
                      y1={y}
                      y2={y}
                      stroke="#ffffff"
                      strokeOpacity="0.07"
                      strokeDasharray="3 5"
                    />
                    <text x={left - 10} y={y + 4} textAnchor="end" fill="#737486" fontSize="11">
                      {fmt(value)}
                    </text>
                  </g>
                );
              })}
              {chart === "bar" &&
                plotted.map((point, index) => {
                  let sum = 0;
                  return (
                    <g key={point.date} data-period={point.date}>
                      {chartKeys.map((key) => {
                        const value = point.groups.get(key) || 0;
                        const y = yFor(sum + value);
                        sum += value;
                        return (
                          <rect
                            key={key}
                            x={xFor(index) - barWidth / 2}
                            y={y}
                            width={barWidth}
                            height={(value / maxValue) * plotHeight}
                            rx="2"
                            fill={tokenColor(key)}
                          />
                        );
                      })}
                    </g>
                  );
                })}
              {chart === "line" &&
                chartKeys.map((key) => (
                  <polyline
                    key={key}
                    data-line={key}
                    fill="none"
                    stroke={tokenColor(key)}
                    strokeWidth="2.2"
                    strokeLinejoin="round"
                    points={plotted
                      .map((point, index) => `${xFor(index)},${yFor(point.groups.get(key) || 0)}`)
                      .join(" ")}
                  />
                ))}
              {plotted.map((point, index) => (
                <g key={point.date}>
                  <rect
                    data-token-period={point.date}
                    x={left + index * step}
                    y={top}
                    width={Math.max(1, step)}
                    height={plotHeight}
                    fill="transparent"
                    onMouseEnter={(event) => showPoint(event, point)}
                    onMouseMove={move}
                    onMouseLeave={hide}
                  />
                  {(index === 0 || index === plotted.length - 1 || index % tickEvery === 0) && (
                    <text
                      x={xFor(index)}
                      y={top + plotHeight + 25}
                      textAnchor="middle"
                      fill="#89899b"
                      fontSize="11"
                    >
                      {shortDate(point.date)}
                    </text>
                  )}
                </g>
              ))}
            </svg>
          </div>
          <div className="grid max-h-[300px] grid-cols-2 gap-x-4 overflow-y-auto border-t border-border pt-3 xl:block xl:border-t-0 xl:border-l xl:pl-4 xl:pt-0">
            <p className="col-span-full mb-2 text-[11px] text-gray-500">
              {t(`explorer.${dimension}`)}
            </p>
            {keys.length ? (
              keys.map((key) => {
                const value = summaries.get(key) || 0;
                const total = [...summaries.values()].reduce((sum, n) => sum + n, 0);
                return (
                  <button
                    type="button"
                    key={key}
                    onClick={() => {
                      if (dimension === "model") setModel(key);
                    }}
                    className="mb-2.5 block w-full text-left"
                  >
                    <span className="flex items-start justify-between gap-2 text-xs">
                      <span className="flex min-w-0 items-start gap-2 text-gray-300">
                        <i
                          className="mt-1 size-2 shrink-0 rounded-sm"
                          style={{ background: tokenColor(key) }}
                        />
                        <span className="break-words">{labelFor(key)}</span>
                      </span>
                      <span className="font-mono text-gray-200">{fmt(value)}</span>
                    </span>
                    <span className="mt-2 block h-1 rounded-full bg-white/5">
                      <span
                        className="block h-full rounded-full"
                        style={{
                          width: `${total ? (value / total) * 100 : 0}%`,
                          background: tokenColor(key),
                        }}
                      />
                    </span>
                    <span className="mt-1 block text-right text-[10px] text-gray-500">
                      {total ? ((value / total) * 100).toFixed(1) : 0}%
                    </span>
                  </button>
                );
              })
            ) : (
              <p className="text-sm text-gray-500">{t("common:noData")}</p>
            )}
          </div>
        </div>
      </div>
      <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1.6fr)_minmax(240px,1fr)]">
        <div ref={treeSize.ref} className="card min-w-0 p-4">
          <div className="mb-2 flex items-center justify-between gap-3">
            <h3 className="text-sm font-medium text-gray-100">{t("explorer.tree")}</h3>
            {selectedModel !== "all" && (
              <button
                type="button"
                className="text-xs text-violet-300"
                onClick={() => setModel("all")}
              >
                {t("explorer.reset")}
              </button>
            )}
          </div>
          <p className="mb-2 text-[11px] text-gray-500">{t("explorer.hierarchy")}</p>
          {tiles.value ? (
            <svg
              viewBox={`0 0 ${Math.max(320, treeSize.width)} 200`}
              width={Math.max(320, treeSize.width)}
              height={200}
              className="block max-w-full"
              role="img"
              aria-label={t("explorer.tree")}
            >
              {tiles
                .descendants()
                .filter((tile) => tile.depth === 1)
                .map((tile) => (
                  <g key={tile.data.name}>
                    <rect
                      x={tile.x0}
                      y={tile.y0}
                      width={tile.x1 - tile.x0}
                      height={tile.y1 - tile.y0}
                      rx="9"
                      fill="none"
                      stroke="#ffffff"
                      strokeOpacity=".08"
                    />
                    <text x={tile.x0 + 9} y={tile.y0 + 16} fontSize="12" fill="#9696aa">
                      {tile.data.name}
                    </text>
                  </g>
                ))}
              {tiles
                .leaves()
                .filter((tile) => tile.data.row)
                .map((tile) => {
                  const row = tile.data.row!;
                  const width = tile.x1 - tile.x0;
                  const height = tile.y1 - tile.y0;
                  return (
                    <g
                      key={tokenKey(row)}
                      role="button"
                      tabIndex={0}
                      aria-label={`${tile.data.name}: ${row.tokens.toLocaleString()} tokens`}
                      onClick={() => setModel(tokenKey(row))}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          setModel(tokenKey(row));
                        }
                      }}
                      onMouseEnter={(event) =>
                        show(
                          event,
                          <div className="space-y-1">
                            <p className="text-gray-100">{tile.data.name}</p>
                            <p>
                              {metricLabel(metric)} · {tokenValue(row, metric).toLocaleString()}
                            </p>
                            <p>{(((tile.value || 0) / (tiles.value || 1)) * 100).toFixed(2)}%</p>
                          </div>
                        )
                      }
                      onMouseMove={move}
                      onMouseLeave={hide}
                      className="cursor-pointer outline-none focus:opacity-70 hover:opacity-80"
                    >
                      <rect
                        data-token-tile={tokenKey(row)}
                        x={tile.x0}
                        y={tile.y0}
                        width={Math.max(0, width)}
                        height={Math.max(0, height)}
                        rx="5"
                        fill={tokenColor(tokenKey(row))}
                        fillOpacity=".82"
                      />
                      {width > 70 && height > 35 && (
                        <text
                          x={tile.x0 + 12}
                          y={tile.y0 + 22}
                          fill="#17151f"
                          fontSize="12"
                          fontWeight="600"
                        >
                          {tile.data.name.slice(0, Math.floor(width / 8) - 2)}
                        </text>
                      )}
                      {width > 80 && height > 60 && (
                        <text x={tile.x0 + 12} y={tile.y0 + 44} fill="#201d2e" fontSize="11">
                          {fmt(tile.value || 0)} ·{" "}
                          {(((tile.value || 0) / (tiles.value || 1)) * 100).toFixed(1)}%
                        </text>
                      )}
                    </g>
                  );
                })}
            </svg>
          ) : (
            <p className="py-10 text-sm text-gray-500">{t("common:noData")}</p>
          )}
        </div>
        <div className="card min-w-0 p-4">
          <h3 className="text-sm font-medium text-gray-100">{t("tokensByModel")}</h3>
          <input
            type="search"
            aria-label={t("explorer.searchModels")}
            placeholder={t("explorer.searchModels")}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className="mt-3 mb-2 w-full rounded-lg border border-border bg-black/10 px-3 py-2 text-xs text-gray-200 outline-none focus:border-violet-400/50"
          />
          <div className="max-h-[200px] overflow-auto">
            {filteredModels
              .filter((row) =>
                `${row.model} ${row.provider}`.toLowerCase().includes(query.toLowerCase())
              )
              .map((row) => (
                <button
                  type="button"
                  key={tokenKey(row)}
                  onClick={() => setModel(tokenKey(row))}
                  className="flex w-full items-start justify-between gap-3 border-b border-white/5 py-2 text-left last:border-0"
                >
                  <span className="flex min-w-0 items-start gap-2">
                    <i
                      className="mt-1 size-2 shrink-0 rounded-sm"
                      style={{ background: tokenColor(tokenKey(row)) }}
                    />
                    <span>
                      <span className="block text-xs text-gray-200">
                        {formatModelName(row.model)}
                      </span>
                      <span className="mt-1 block text-[10px] text-gray-500">{row.provider}</span>
                    </span>
                  </span>
                  <span className="font-mono text-xs text-gray-200">
                    {fmt(tokenValue(row, metric))}
                  </span>
                </button>
              ))}
          </div>
        </div>
      </div>
      <div className="card min-w-0 p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-medium text-gray-100">{t("explorer.heatmap")}</h3>
          <p className="text-xs text-gray-500">{t("explorer.calendarScope")}</p>
        </div>
        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_220px]">
          <div ref={calendarSize.ref} className="min-w-0 overflow-x-auto">
            <svg
              viewBox="0 0 1050 180"
              width={calendarWidth}
              height={Math.round((calendarWidth * 180) / 1050)}
              className="mr-auto block max-w-none"
              role="img"
              aria-label={t("explorer.heatmap")}
            >
              {weekDays.map(
                (day, index) =>
                  index % 2 === 0 && (
                    <text key={day} x="0" y={37 + index * 19} fontSize="10" fill="#75758a">
                      {day}
                    </text>
                  )
              )}
              {calendarDays
                .filter(
                  (day, index) =>
                    index % 7 === 0 &&
                    (index === 0 ||
                      day.date.getMonth() !== calendarDays[index - 7]!.date.getMonth())
                )
                .map((day) => (
                  <text
                    key={day.key}
                    x={38 + Math.floor(calendarDays.indexOf(day) / 7) * 19}
                    y="15"
                    fontSize="10"
                    fill="#89899b"
                  >
                    {new Intl.DateTimeFormat(locale, { month: "short" }).format(day.date)}
                  </text>
                ))}
              {calendarDays.map(
                (day, index) =>
                  day.date <= today && (
                    <rect
                      key={day.key}
                      data-token-date={day.key}
                      data-usage-level={colorLevel(day.value)}
                      x={38 + Math.floor(index / 7) * 19}
                      y={24 + (index % 7) * 19}
                      width="17"
                      height="17"
                      rx="3"
                      fill={calendarColors[colorLevel(day.value)]}
                      stroke={selectedDay === day.key ? "#f3edff" : "none"}
                      strokeWidth="2"
                      className="cursor-pointer"
                      role="button"
                      tabIndex={0}
                      aria-label={`${day.key}: ${day.value.toLocaleString()} tokens`}
                      onClick={() => setSelectedDay(day.key)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          setSelectedDay(day.key);
                        }
                      }}
                      onMouseEnter={(event) =>
                        show(
                          event,
                          <div className="space-y-1">
                            <p className="text-gray-100">{day.key}</p>
                            <p>
                              {metricLabel(metric)} · {day.value.toLocaleString()}
                            </p>
                          </div>
                        )
                      }
                      onMouseMove={move}
                      onMouseLeave={hide}
                    />
                  )
              )}
            </svg>
            <div
              className="flex items-center justify-end gap-1.5 text-[11px] text-gray-400"
              style={{ width: calendarWidth }}
            >
              <span>{t("less")}</span>
              {calendarColors.map((color) => (
                <span
                  key={color}
                  aria-hidden="true"
                  className="h-3 w-3 rounded-sm"
                  style={{ backgroundColor: color }}
                />
              ))}
              <span>{t("more")}</span>
            </div>
          </div>
          <dl className="grid grid-cols-2 gap-x-5 gap-y-3 border-t border-border pt-3 xl:grid-cols-1 xl:border-t-0 xl:border-l xl:pl-5 xl:pt-0">
            <div>
              <dt className="text-[11px] text-gray-500">{t("explorer.historyTotal")}</dt>
              <dd className="mt-1 font-mono text-sm text-gray-200">
                {historyTotal.toLocaleString()}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-gray-500">{t("explorer.activeDays")}</dt>
              <dd className="mt-1 font-mono text-sm text-gray-200">{activeDays.length}</dd>
            </div>
            <div>
              <dt className="text-[11px] text-gray-500">{t("explorer.peakDate")}</dt>
              <dd className="mt-1 flex justify-between gap-2 text-xs text-gray-300">
                <span>{peakDay.key}</span>
                <span className="font-mono">{fmt(peakDay.value)}</span>
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-gray-500">{t("explorer.activeAverage")}</dt>
              <dd className="mt-1 font-mono text-sm text-gray-200">
                {Math.round(historyTotal / Math.max(1, activeDays.length)).toLocaleString()}
              </dd>
            </div>
          </dl>
        </div>
        {selectedDay && (
          <div className="mt-2 border-t border-border pt-4">
            <div className="flex justify-between text-xs text-gray-300">
              <span>
                {selectedDay} · {(daily.get(selectedDay) || 0).toLocaleString()} tokens
              </span>
              <button onClick={() => setSelectedDay(undefined)} className="text-gray-500">
                {t("explorer.closeDay")}
              </button>
            </div>
            <div className="mt-3 flex flex-wrap gap-3">
              {selectedDayRows?.map((row) => (
                <button
                  key={tokenKey(row)}
                  onClick={() => setModel(tokenKey(row))}
                  className="rounded-lg bg-white/5 px-3 py-2 text-xs text-gray-400"
                >
                  {formatModelName(row.model)} · {fmt(tokenValue(row, metric))}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
      <details className="card p-3">
        <summary className="cursor-pointer text-sm text-gray-400">
          {t("explorer.periodDetails")}
        </summary>
        <div className="mt-4 max-h-64 overflow-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs text-gray-500">
                <th className="py-2 text-left">{t("usageDate")}</th>
                <th className="text-right">{metricLabel(metric)}</th>
                <th className="text-right">{t("estimatedDateTokens")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {[...plotted].reverse().map((point) => (
                <tr key={point.date}>
                  <th scope="row" className="py-2 text-left font-normal text-gray-400">
                    {point.date.replace("T", " ")}
                  </th>
                  <td className="text-right font-mono text-gray-200">
                    {point.total.toLocaleString()}
                  </td>
                  <td className="text-right font-mono text-gray-500">
                    {(
                      point.breakdown
                        ?.filter(
                          (row) => selectedModel === "all" || tokenKey(row) === selectedModel
                        )
                        .reduce((sum, row) => sum + (row.estimated_tokens || 0), 0) ??
                      point.estimated_tokens ??
                      0
                    ).toLocaleString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}

// ── Gateway usage note ────────────────────────────────────────────────────────

/**
 * One line under the stat pills: which sources' token usage is read from their
 * magpie gateways rather than from transcripts, and when they were last read.
 * A source whose read failed or is overdue is named in red, with the reason: the
 * page then shows its last copy, which may lag.
 */
function GatewayUsageNote({ usage }: { usage: NonNullable<AnalyticsData["gateway_usage"]> }) {
  const { t } = useTranslation("analytics");
  // Only this machine is unnamed; a remote source without a name is its id.
  const name = (source: NonNullable<AnalyticsData["gateway_usage"]>["sources"][number]) =>
    source.label || (source.source === "local" ? t("gatewayUsageThisMachine") : source.source);
  const when = (iso: string) => formatTime(iso);
  // How a language separates the items of a list is the language's to say.
  const listSeparator = t("gatewayUsageListSeparator");
  const detailSeparator = t("gatewayUsageDetailSeparator");
  const lagging = usage.sources.filter((source) => source.stale);
  if (!lagging.length) {
    // The last read is the newest one across the sources in scope.
    const reads = usage.sources.flatMap((source) =>
      source.last_sync_at ? [source.last_sync_at] : []
    );
    const latest = reads.sort()[reads.length - 1];
    return (
      <p className="text-sm text-gray-400">
        {t("gatewayUsage", {
          sources: usage.sources.map(name).join(listSeparator),
          when: latest ? when(latest) : "",
        })}
      </p>
    );
  }
  return (
    <p className="text-sm text-red-300">
      {t("gatewayUsageStale", {
        detail: lagging
          .map((source) =>
            source.error
              ? t("gatewayUsageFailed", { source: name(source), error: source.error })
              : source.last_sync_at
                ? t("gatewayUsageLate", {
                    source: name(source),
                    when: when(source.last_sync_at),
                  })
                : t("gatewayUsageNeverRead", { source: name(source) })
          )
          .join(detailSeparator),
      })}
    </p>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────

/**
 * Analytics page (`/analytics`). Four tabs, mirrored in the URL: cost (spend by model and over
 * time), tokens, productivity (activity heatmap and tool usage), and workflow. Follows the global
 * data scope and refreshes every 15 seconds and on live WebSocket updates.
 */
export function Analytics() {
  const { t, i18n } = useTranslation(["analytics", "nav"]);
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [calendarData, setCalendarData] = useState<{ scope: DataScope; data: AnalyticsData }>();
  const [costData, setCostData] = useState<CostResult | null>(null);
  const [lastUpdate, setLastUpdate] = useState<Date>(new Date());
  const [loading, setLoading] = useState(true);
  // URL-backed so the palette can jump straight to a specific analytics view.
  const [activeTab, setActiveTab] = useUrlTab(ANALYTICS_TABS, "tokens");
  // Activity-chart dimension: event counts per day, or token consumption per
  // day (the user's primary interest) — same heatmap geometry either way.
  const [heatMode, setHeatMode] = useState<"events" | "tokens">("tokens");
  const wsConnected = useSyncExternalStore(eventBus.onConnection, () => eventBus.connected);
  // Global data scope; a change re-runs `load` (api injects the `sources` param).
  const [scope] = useDataScope();
  const [costScope, setCostScope] = useState(scope);
  const loadSequence = useRef(0);
  const highestAppliedSequence = useRef(0);
  const scopeRef = useRef(scope);

  // Time-range selector state: preset buttons plus the custom date pair.
  // "today" (local midnight → now) is the default analytics view.
  const [rangePreset, setRangePreset] = useState<RangePreset>("today");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [grainChoice, setGrainChoice] = useState<"auto" | "hour" | "day" | "week" | "month">(
    "auto"
  );
  const spanDays = customFrom
    ? (Date.parse(customTo || localDateStr(new Date())) - Date.parse(customFrom)) / 86400000 + 1
    : Infinity;
  let automaticGrain: "hour" | "day" | "week" | "month" = "day";
  if (
    rangePreset === "today" ||
    rangePreset === "24h" ||
    (rangePreset === "custom" && spanDays <= 2)
  ) {
    automaticGrain = "hour";
  } else if (rangePreset === "all" || (rangePreset === "custom" && spanDays > 90)) {
    automaticGrain = "month";
  } else if (rangePreset === "custom" && spanDays > 31) {
    automaticGrain = "week";
  }
  const granularity = grainChoice === "auto" ? automaticGrain : grainChoice;

  /** The window sent to the API: local-boundary UTC ISO instants. */
  const getRange = useCallback(() => {
    const now = new Date();
    switch (rangePreset) {
      case "today": {
        const start = new Date(now);
        start.setHours(0, 0, 0, 0);
        return { from: start.toISOString() };
      }
      case "24h":
        return { from: new Date(now.getTime() - 86_400_000).toISOString() };
      case "7d":
        return { from: new Date(now.getTime() - 7 * 86_400_000).toISOString() };
      case "30d":
        return { from: new Date(now.getTime() - 30 * 86_400_000).toISOString() };
      case "all":
        return {};
      case "custom": {
        const params: { from?: string; to?: string } = {};
        if (customFrom) {
          const start = new Date(`${customFrom}T00:00:00`);
          if (!Number.isNaN(start.getTime())) params.from = start.toISOString();
        }
        if (customTo) {
          const end = new Date(`${customTo}T00:00:00`);
          if (!Number.isNaN(end.getTime())) {
            end.setDate(end.getDate() + 1);
            params.to = end.toISOString();
          }
        }
        return params;
      }
    }
  }, [rangePreset, customFrom, customTo, granularity]);

  const rangeRef = useRef(getRange);

  useLayoutEffect(() => {
    rangeRef.current = getRange;
  }, [getRange]);

  useLayoutEffect(() => {
    scopeRef.current = scope;
  }, [scope]);

  /**
   * Load analytics and total cost in parallel. A failed cost request leaves cost empty instead of
   * failing the whole page.
   */
  const load = useCallback(async () => {
    const sequence = ++loadSequence.current;
    const requestedScope = scope;
    const requestedRange = getRange();
    try {
      const [result, cost] = await Promise.all([
        api.analytics.get({ ...requestedRange, granularity }),
        api.pricing.totalCost(requestedRange).catch(() => null),
      ]);
      if (
        scopeRef.current !== requestedScope ||
        rangeRef.current !== getRange ||
        sequence <= highestAppliedSequence.current
      )
        return;
      highestAppliedSequence.current = sequence;
      setData(result);
      setCostData(cost);
      setCostScope(requestedScope);
      setLastUpdate(new Date());
      setLoading(false);
    } finally {
      if (sequence === loadSequence.current && scopeRef.current === requestedScope) {
        setLoading(false);
      }
    }
  }, [scope, getRange, granularity]);

  usePaletteAction("page.refresh", () => {
    void load();
  });

  useEffect(() => {
    if (activeTab !== "tokens" || !data) return;
    let disposed = false;
    const refresh = async () => {
      try {
        const result = await api.analytics.get({ granularity: "day" });
        if (!disposed) setCalendarData({ scope, data: result });
      } catch {
        /* The range-specific chart remains available during a calendar refresh failure. */
      }
    };
    void refresh();
    const timer = setInterval(refresh, 60000);
    return () => {
      disposed = true;
      clearInterval(timer);
    };
  }, [scope, activeTab, !!data]);

  useEffect(() => {
    load();
    const interval = setInterval(load, 15000);
    return () => clearInterval(interval);
  }, [load]);

  useEffect(() => {
    let refresh: ReturnType<typeof setTimeout> | undefined;
    let changedDuringRefresh = false;
    const unsubscribe = eventBus.subscribe((msg) => {
      if (
        msg.type === "session_created" ||
        msg.type === "session_updated" ||
        msg.type === "new_event" ||
        msg.type === "agent_created" ||
        isRemoteDataRefreshMessage(msg)
      ) {
        if (refresh !== undefined) {
          changedDuringRefresh = true;
          return;
        }
        void load();
        refresh = setTimeout(() => {
          refresh = undefined;
          if (changedDuringRefresh) {
            changedDuringRefresh = false;
            void load();
          }
        }, 500);
      }
    });
    return () => {
      unsubscribe();
      clearTimeout(refresh);
    };
  }, [load]);

  function handleExport() {
    if (!data) return;
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `analytics-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  // Format a local Date object as a YYYY-MM-DD string for heatmap lookups
  function localDateStr(d: Date): string {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  // Server now returns dates grouped by the user's local timezone (via tz_offset),
  // so we can use them directly without conversion.
  const eventMap: Record<string, number> = {};
  for (const d of data?.daily_events ?? []) {
    eventMap[d.date] = (eventMap[d.date] ?? 0) + d.count;
  }
  const tokenMap: Record<string, number> = {};
  for (const d of data?.daily_tokens ?? []) {
    tokenMap[d.date] = (tokenMap[d.date] ?? 0) + d.tokens;
  }
  const dailyMap: Record<string, number> = heatMode === "tokens" ? tokenMap : eventMap;

  // Build heatmap: 52 weeks × 7 days
  // Align start to Sunday (day 0) so row indices match day-of-week labels correctly.
  const today = new Date();
  today.setHours(12, 0, 0, 0); // Normalize to noon

  const startDate = new Date(today);
  startDate.setDate(today.getDate() - 364); // Exactly 52 weeks ago
  // Roll back to the previous Sunday
  const startDow = startDate.getDay();
  startDate.setDate(startDate.getDate() - startDow);

  const weeks: Array<Array<{ date: string; count: number }>> = [];
  for (let w = 0; w < 53; w++) {
    const week: Array<{ date: string; count: number }> = [];
    for (let d = 0; d < 7; d++) {
      const cell = new Date(startDate);
      cell.setDate(startDate.getDate() + w * 7 + d);
      if (cell > today) break;
      const dateStr = localDateStr(cell);
      week.push({ date: dateStr, count: dailyMap[dateStr] ?? 0 });
    }
    if (week.length > 0) weeks.push(week);
  }

  // Sparkline uses the selected time range and grain.
  const last30 =
    heatMode === "tokens"
      ? (data?.series?.tokens ?? data?.daily_tokens ?? []).map((point) => ({
          date: point.date,
          count: point.tokens,
        }))
      : (data?.series?.events ?? data?.daily_events ?? []);

  // Convert daily_sessions - server already returns local dates
  const dailySessionsLocal: Array<{ date: string; count: number }> = [];
  const sessMap: Record<string, number> = {};
  for (const d of data?.daily_sessions ?? []) {
    sessMap[d.date] = (sessMap[d.date] ?? 0) + d.count;
  }
  for (const [date, count] of Object.entries(sessMap)) {
    dailySessionsLocal.push({ date, count });
  }
  dailySessionsLocal.sort((a, b) => a.date.localeCompare(b.date));

  // Convert daily_costs - server already returns local dates
  const dailyCostsLocal: Array<{ date: string; cost: number }> = [];
  const costMap: Record<string, number> = {};
  for (const d of costData?.daily_costs ?? []) {
    costMap[d.date] = (costMap[d.date] ?? 0) + d.cost;
  }
  for (const [date, cost] of Object.entries(costMap)) {
    dailyCostsLocal.push({ date, cost });
  }
  dailyCostsLocal.sort((a, b) => a.date.localeCompare(b.date));

  const dailyCostLast30 =
    data?.series?.tokens?.map((point) => ({ date: point.date, cost: point.cost ?? 0 })) ??
    dailyCostsLocal;

  const peakCostDay = dailyCostLast30.reduce(
    (max, curr) => (curr.cost > max.cost ? curr : max),
    dailyCostLast30[0] ?? { date: "", cost: 0 }
  );
  const totalCost30d = dailyCostLast30.reduce((sum, day) => sum + day.cost, 0);
  const costBreakdown = [...(costData?.breakdown ?? [])]
    .filter((b) => b.cost > 0)
    .sort((a, b) => b.cost - a.cost);
  const locale = i18n.resolvedLanguage ?? i18n.language;
  const weekdayOrder = [1, 2, 3, 4, 5, 6, 0];
  const weekdayCosts = weekdayOrder.map((dow) => {
    const label = new Intl.DateTimeFormat(locale, { weekday: "short" }).format(
      new Date(Date.UTC(2026, 0, 4 + dow))
    );
    const cost = dailyCostsLocal
      .filter((day) => new Date(day.date + "T12:00:00").getDay() === dow)
      .reduce((sum, day) => sum + day.cost, 0);
    return { label, cost };
  });
  const maxWeekdayCost = Math.max(...weekdayCosts.map((d) => d.cost), 1);

  const totalTokens =
    (data?.tokens.total_input ?? 0) +
    (data?.tokens.total_output ?? 0) +
    (data?.tokens.total_cache_read ?? 0) +
    (data?.tokens.total_cache_write ?? 0);
  const tokenPeriods = data?.series?.tokens ?? data?.daily_tokens ?? [];
  const eventPeriods = data?.series?.events ?? data?.daily_events ?? [];
  const activitySeries =
    heatMode === "tokens"
      ? tokenPeriods.map((point) => ({ date: point.date, count: point.tokens }))
      : eventPeriods;

  const maxToolCount = data?.tool_usage[0]?.count ?? 1;
  const maxAgentTypeCount = data?.agent_types[0]?.count ?? 1;
  const maxEventTypeCount = data?.event_types[0]?.count ?? 1;

  const cacheHitPct =
    totalTokens > 0 ? Math.round(((data?.tokens.total_cache_read ?? 0) / totalTokens) * 100) : 0;

  const sessionOutcomeSegments = [
    {
      label: t("common:status.completed"),
      value: data?.sessions_by_status?.completed ?? 0,
      color: "#8b5cf6",
    },
    {
      label: t("common:status.active"),
      value: data?.sessions_by_status?.active ?? 0,
      color: "#10b981",
    },
    {
      label: t("common:status.error"),
      value: data?.sessions_by_status?.error ?? 0,
      color: "#ef4444",
    },
    {
      label: t("common:status.abandoned"),
      value: data?.sessions_by_status?.abandoned ?? 0,
      color: "#f59e0b",
    },
  ].filter((s) => s.value > 0);

  const agentStatusSegments = [
    {
      label: t("common:status.completed"),
      value: data?.agents_by_status?.completed ?? 0,
      color: "#8b5cf6",
    },
    {
      label: t("common:status.working"),
      value: data?.agents_by_status?.working ?? 0,
      color: "#10b981",
    },
    {
      label: t("common:status.waiting"),
      value: data?.agents_by_status?.waiting ?? 0,
      color: "#eab308",
    },
    {
      label: t("common:status.error"),
      value: data?.agents_by_status?.error ?? 0,
      color: "#ef4444",
    },
  ].filter((s) => s.value > 0);

  const EVENT_TYPE_COLORS: Record<string, string> = {
    PreToolUse: "bg-emerald-400",
    PostToolUse: "bg-blue-400",
    Stop: "bg-violet-400",
    SubagentStop: "bg-yellow-400",
    Notification: "bg-orange-400",
  };

  return (
    <div className="animate-fade-in space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-3 mb-1">
            <div className="w-9 h-9 rounded-xl bg-accent/15 flex items-center justify-center flex-shrink-0">
              <BarChart3 className="w-4.5 h-4.5 text-accent" />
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
              <p className="text-xs text-gray-500 flex items-center gap-2">
                {t("subtitle")}
                <span className="inline-flex items-center gap-1.5 text-[11px] text-gray-500 bg-surface-2 border border-border px-2 py-0.5 rounded-md font-mono ml-2">
                  <Clock className="w-3 h-3" />
                  {lastUpdate.toLocaleTimeString()}
                </span>
              </p>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          <button onClick={load} className="btn-ghost" disabled={loading}>
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            {t("common:refresh")}
          </button>
          <button onClick={handleExport} className="btn-ghost" disabled={!data}>
            <Download className="w-4 h-4" />
            {t("export")}
          </button>
        </div>
      </div>

      {/* Product scope and time range apply to every metric on this page. */}
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2 text-xs text-gray-400">
          {t("providerLabel")}
          <select
            className="rounded-md border border-border bg-surface-2 px-2 py-1.5 text-gray-200"
            value={scope.provider ?? "claude"}
            onChange={(event) => setProviderScope(event.target.value as ProviderScope)}
          >
            {(["both", "claude", "codex", "agy"] as const).map((provider) => (
              <option key={provider} value={provider}>
                {t(`nav:palette.provider.${provider}`)}
              </option>
            ))}
          </select>
        </label>
        <div
          role="group"
          aria-label={t("rangeLabel")}
          className="flex gap-1 rounded-lg border border-border bg-surface-2 p-1"
        >
          {RANGE_PRESETS.map(({ value, labelKey }) => (
            <button
              key={value}
              type="button"
              onClick={() => setRangePreset(value)}
              aria-pressed={rangePreset === value}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                rangePreset === value
                  ? "bg-surface-4 text-gray-200"
                  : "text-gray-500 hover:text-gray-300"
              }`}
            >
              {t(labelKey)}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-2 text-xs text-gray-400">
          {t("granularity")}
          <select
            className="rounded-md border border-border bg-surface-2 px-2 py-1.5 text-gray-200"
            value={grainChoice}
            onChange={(event) => setGrainChoice(event.target.value as typeof grainChoice)}
          >
            {(["auto", "hour", "day", "week", "month"] as const).map((grain) => (
              <option key={grain} value={grain}>
                {t(`grain.${grain}`)}
              </option>
            ))}
          </select>
        </label>
        {rangePreset === "custom" && (
          <div className="flex items-center gap-2">
            <input
              type="date"
              value={customFrom}
              onChange={(e) => setCustomFrom(e.target.value)}
              aria-label={t("rangeFrom")}
              className="input h-9 w-36 text-xs"
            />
            <span className="text-xs text-gray-500" aria-hidden>
              →
            </span>
            <input
              type="date"
              value={customTo}
              onChange={(e) => setCustomTo(e.target.value)}
              aria-label={t("rangeTo")}
              className="input h-9 w-36 text-xs"
            />
          </div>
        )}
      </div>

      <div
        className="flex w-fit max-w-full gap-1 overflow-x-auto rounded-lg bg-surface-2 p-1"
        role="tablist"
        aria-label={t("title")}
      >
        {ANALYTICS_TABS.map((key) => (
          <button
            key={key}
            role="tab"
            aria-selected={activeTab === key}
            onClick={() => setActiveTab(key)}
            className={`px-4 py-1.5 text-xs font-medium rounded-md transition-colors ${
              activeTab === key ? "bg-surface-4 text-gray-200" : "text-gray-500 hover:text-gray-300"
            }`}
          >
            {t(ANALYTICS_TAB_LABEL_KEYS[key])}
          </button>
        ))}
      </div>

      {/* Key stats */}
      {activeTab !== "tokens" && (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
          <StatPill
            label={t("totalSessions")}
            value={data ? fmt(data.overview.total_sessions) : ""}
            raw={data ? data.overview.total_sessions.toLocaleString() : undefined}
            sub={data ? `${data.overview.active_sessions} ${t("common:active")}` : undefined}
            icon={FolderOpen}
            color="text-blue-400"
            loading={!data}
          />
          <StatPill
            label={t("totalAgents")}
            value={data ? fmt(data.overview.total_agents) : ""}
            raw={data ? data.overview.total_agents.toLocaleString() : undefined}
            sub={data ? `${data.overview.active_agents} ${t("common:active")}` : undefined}
            icon={Bot}
            color="text-emerald-400"
            loading={!data}
          />
          <StatPill
            label={t("totalTokens")}
            value={data ? fmt(totalTokens) : ""}
            raw={data ? totalTokens.toLocaleString() : undefined}
            sub={data ? `${cacheHitPct}${t("cacheHitRate")}` : undefined}
            icon={Cpu}
            color="text-violet-400"
            loading={!data}
          />
          <StatPill
            label={t("totalCost")}
            labelAccessory={
              <CostEstimateInfo scope={costScope} unpriced={costData?.unpriced_models || []} />
            }
            value={costData ? fmtCost(costData.total_cost) : ""}
            raw={costData ? fmtCostFull(costData.total_cost) : undefined}
            sub={
              costData
                ? `${costData.breakdown.length} ${t("common:cost.model", { count: costData.breakdown.length })}`
                : undefined
            }
            icon={DollarSign}
            color="text-emerald-400"
            loading={!costData}
          />
          <StatPill
            label={t("totalEvents")}
            value={data ? fmt(data.overview.total_events) : ""}
            raw={data ? data.overview.total_events.toLocaleString() : undefined}
            sub={data ? `~${data.avg_events_per_session}${t("perSession")}` : undefined}
            icon={Zap}
            color="text-yellow-400"
            loading={!data}
          />
        </div>
      )}

      {!data ? (
        <AnalyticsChartsSkeleton />
      ) : (
        <>
          {!!data.estimated_tokens && (
            <p className="text-sm text-amber-200/85">
              {t("estimatedTokenDates", { tokens: data.estimated_tokens.toLocaleString() })}
            </p>
          )}
          {data.gateway_usage?.applies && <GatewayUsageNote usage={data.gateway_usage} />}
          {/* Range-aware activity charts and the optional annual calendar. */}
          {activeTab !== "tokens" && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="card p-5 lg:col-span-2">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                  <h3 className="text-sm font-medium text-gray-300">
                    {`${t(heatMode === "tokens" ? "tokenSeries" : "eventSeries")} · ${t(`grain.${granularity}`)}`}
                  </h3>
                  {/* Dimension toggle: event counts vs token consumption */}
                  <div
                    className="flex gap-1 rounded-lg border border-border bg-surface-2 p-0.5"
                    role="group"
                    aria-label={t("heatModeAria")}
                  >
                    {(["tokens", "events"] as const).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => setHeatMode(mode)}
                        aria-pressed={heatMode === mode}
                        className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                          heatMode === mode
                            ? "bg-surface-4 text-gray-200"
                            : "text-gray-500 hover:text-gray-300"
                        }`}
                      >
                        {mode === "tokens" ? t("heatModeTokens") : t("heatModeEvents")}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="overflow-x-auto" aria-label={t("periodChart")}>
                  <Sparkline
                    data={activitySeries}
                    color={heatMode === "tokens" ? "#a78bfa" : "#6366f1"}
                    labelFor={
                      heatMode === "tokens" ? (count) => t("tokenCountLabel", { count }) : undefined
                    }
                  />
                  <div className="flex justify-between text-xs text-gray-500 mt-2">
                    <span>{activitySeries[0]?.date}</span>
                    <span>{activitySeries[activitySeries.length - 1]?.date}</span>
                  </div>
                </div>
                <details className="mt-4 border-t border-border pt-3">
                  <summary className="cursor-pointer text-xs text-gray-400">
                    {t("calendarOverview")}
                  </summary>
                  <div className="overflow-x-auto mt-4">
                    <div className="w-fit min-w-max mx-auto">
                      <Heatmap
                        weeks={weeks}
                        cellLabel={
                          heatMode === "tokens"
                            ? (count) => t("tokenCountLabel", { count })
                            : undefined
                        }
                      />
                    </div>
                  </div>
                </details>
              </div>
              <div className="card p-5">
                <h3 className="text-sm font-medium text-gray-300 mb-1">{t("selectedPeriod")}</h3>
                <p className="text-[11px] text-gray-600 mb-4">
                  {heatMode === "tokens" ? t("tokenSeries") : t("eventSeries")}
                </p>
                <Sparkline
                  data={last30}
                  color={heatMode === "tokens" ? "#a78bfa" : "#6366f1"}
                  labelFor={
                    heatMode === "tokens" ? (count) => t("tokenCountLabel", { count }) : undefined
                  }
                />
                <div className="flex justify-between text-[11px] text-gray-600 mt-2">
                  <span>{last30[0]?.date?.slice(5)}</span>
                  <span>{last30[last30.length - 1]?.date?.slice(5)}</span>
                </div>
                <div className="mt-4 pt-4 border-t border-border space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-gray-500">{t("peakPeriod")}</span>
                    <span className="text-gray-300 font-mono">
                      <Tip raw={Math.max(0, ...last30.map((d) => d.count)).toLocaleString()}>
                        {fmt(Math.max(0, ...last30.map((d) => d.count)))}
                      </Tip>{" "}
                      {heatMode === "tokens" ? t("tokenUnit") : t("common:events")}
                    </span>
                  </div>
                  <div className="flex justify-between text-xs">
                    <span className="text-gray-500">{t("totalRange")}</span>
                    <span className="text-gray-300 font-mono">
                      <Tip raw={last30.reduce((s, d) => s + d.count, 0).toLocaleString()}>
                        {fmt(last30.reduce((s, d) => s + d.count, 0))}
                      </Tip>{" "}
                      {heatMode === "tokens" ? t("tokenUnit") : t("common:events")}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}

          <div>
            {activeTab === "tokens" && (
              <TokenWorkbench
                data={data}
                calendarData={calendarData?.scope === scope ? calendarData.data : undefined}
                granularity={granularity}
                range={getRange()}
                preset={rangePreset}
              />
            )}

            {activeTab === "cost" && (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {/* Daily cost trends */}
                <div className="card p-5">
                  <h3 className="text-sm font-medium text-gray-300 mb-1">{`${t("dailyCostTrends")} · ${t(`grain.${granularity}`)}`}</h3>
                  {dailyCostsLocal.length === 0 ? (
                    <p className="text-sm text-gray-500">{t("noDailyCostData")}</p>
                  ) : (
                    <>
                      <p className="text-[11px] text-gray-600 mb-4">{t("costPerDay")}</p>
                      <CostTrendLine data={dailyCostLast30} />
                      <div className="flex justify-between text-[11px] text-gray-600 mt-2">
                        <span>{dailyCostLast30[0]?.date?.slice(5)}</span>
                        <span>{dailyCostLast30[dailyCostLast30.length - 1]?.date?.slice(5)}</span>
                      </div>
                      <div className="mt-4 pt-4 border-t border-border space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="text-gray-500">{t("peakCostDay")}</span>
                          <span className="text-emerald-400 font-mono">
                            <Tip raw={`${peakCostDay.date} • ${fmtCostFull(peakCostDay.cost)}`}>
                              {fmtCost(peakCostDay.cost)}
                            </Tip>
                          </span>
                        </div>
                        <div className="flex justify-between text-xs">
                          <span className="text-gray-500">{t("totalCost30d")}</span>
                          <span className="text-emerald-400 font-mono">
                            <Tip raw={fmtCostFull(totalCost30d)}>{fmtCost(totalCost30d)}</Tip>
                          </span>
                        </div>
                      </div>
                    </>
                  )}
                </div>

                {/* Cost by model */}
                <div className="card p-5">
                  <h3 className="text-sm font-medium text-gray-300 mb-5">{t("costByModel")}</h3>
                  {costBreakdown.length > 0 ? (
                    <>
                      <DonutChart
                        segments={costBreakdown.map((b, i) => ({
                          label: formatModelName(b.model) ?? b.model,
                          value: Math.round(b.cost * 100),
                          color:
                            ["#8b5cf6", "#3b82f6", "#10b981", "#f59e0b", "#ef4444", "#ec4899"][
                              i % 6
                            ] ?? "#6b7280",
                        }))}
                        formatTotal={(cents) => fmtCost(cents / 100)}
                      />
                      <div className="mt-4 pt-4 border-t border-border space-y-2">
                        {costBreakdown.map((b) => (
                          <div key={b.model} className="flex justify-between text-xs">
                            <span className="text-gray-400 font-mono truncate">
                              {formatModelName(b.model)}
                            </span>
                            <span className="text-emerald-400 font-mono font-medium ml-2">
                              <Tip raw={fmtCostFull(b.cost)}>{fmtCost(b.cost)}</Tip>
                            </span>
                          </div>
                        ))}
                        <div className="flex justify-between text-xs pt-2 border-t border-border">
                          <span className="text-gray-300 font-medium">{t("common:total")}</span>
                          <span className="text-emerald-400 font-mono font-semibold">
                            <Tip raw={fmtCostFull(costData?.total_cost ?? 0)}>
                              {fmtCost(costData?.total_cost ?? 0)}
                            </Tip>
                          </span>
                        </div>
                      </div>
                    </>
                  ) : (
                    <p className="text-sm text-gray-500">{t("noCostData")}</p>
                  )}
                </div>

                {/* Cost by weekday */}
                <div className="card p-5">
                  <h3 className="text-sm font-medium text-gray-300 mb-1">{t("costByWeekday")}</h3>
                  {dailyCostsLocal.length === 0 ? (
                    <p className="text-sm text-gray-500">{t("noDailyCostData")}</p>
                  ) : (
                    <>
                      <p className="text-[11px] text-gray-600 mb-4">{t("selectedPeriod")}</p>
                      <div className="space-y-3">
                        {weekdayCosts.map(({ label, cost }) => (
                          <CostBarRow
                            key={label}
                            label={label}
                            cost={cost}
                            max={maxWeekdayCost}
                            color="bg-cyan-400"
                          />
                        ))}
                      </div>
                      <div className="mt-4 pt-4 border-t border-border text-xs flex justify-between">
                        <span className="text-gray-500">{t("common:total")}</span>
                        <span className="text-cyan-400 font-mono">
                          <Tip raw={fmtCostFull(totalCost30d)}>{fmtCost(totalCost30d)}</Tip>
                        </span>
                      </div>
                    </>
                  )}
                </div>
              </div>
            )}

            {activeTab === "workflow" && (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {/* Agent type distribution */}
                <div className="card p-5">
                  <h3 className="text-sm font-medium text-gray-300 mb-5">{t("subagentTypes")}</h3>
                  {(data?.agent_types ?? []).length === 0 ? (
                    <p className="text-sm text-gray-500">{t("noSubagentData")}</p>
                  ) : (
                    <div className="space-y-3">
                      {(data?.agent_types ?? []).slice(0, 10).map(({ subagent_type, count }) => (
                        <BarRow
                          key={subagent_type}
                          label={subagent_type}
                          count={count}
                          max={maxAgentTypeCount}
                          color="bg-violet-400"
                        />
                      ))}
                    </div>
                  )}
                </div>

                {/* Agent status donut */}
                <div className="card p-5">
                  <h3 className="text-sm font-medium text-gray-300 mb-5">{t("agentStatus")}</h3>
                  <DonutChart segments={agentStatusSegments} />
                  <div className="mt-4 pt-4 border-t border-border space-y-1.5">
                    <div className="flex justify-between text-xs text-gray-500">
                      <span>{t("totalAgentsLabel")}</span>
                      <Tip raw={(data?.overview.total_agents ?? 0).toLocaleString()}>
                        <span className="text-gray-300 font-mono">
                          {fmt(data?.overview.total_agents ?? 0)}
                        </span>
                      </Tip>
                    </div>
                    {agentStatusSegments.map((s) => (
                      <div
                        key={s.label}
                        className="flex items-center justify-between text-xs text-gray-500"
                      >
                        <span className="flex items-center gap-1.5">
                          <span
                            className="w-2 h-2 rounded-full flex-shrink-0"
                            style={{ backgroundColor: s.color }}
                          />
                          {s.label}
                        </span>
                        <Tip raw={s.value.toLocaleString()}>
                          <span className="text-gray-400 font-mono">{fmt(s.value)}</span>
                        </Tip>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Event type breakdown */}
                <div className="card p-5">
                  <h3 className="text-sm font-medium text-gray-300 mb-5">{t("eventTypes")}</h3>
                  {(data?.event_types ?? []).length === 0 ? (
                    <p className="text-sm text-gray-500">{t("noEventData")}</p>
                  ) : (
                    <div className="space-y-3">
                      {(data?.event_types ?? []).map(({ event_type, count }) => (
                        <BarRow
                          key={event_type}
                          label={event_type}
                          count={count}
                          max={maxEventTypeCount}
                          color={EVENT_TYPE_COLORS[event_type] ?? "bg-gray-400"}
                        />
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {activeTab === "productivity" && (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {/* Top tools */}
                <div className="card p-5">
                  <h3 className="text-sm font-medium text-gray-300 mb-5">{t("toolUsage")}</h3>
                  {(data?.tool_usage ?? []).length === 0 ? (
                    <p className="text-sm text-gray-500">{t("noToolData")}</p>
                  ) : (
                    <div className="space-y-3">
                      {(data?.tool_usage ?? []).slice(0, 12).map(({ tool_name, count }) => (
                        <BarRow
                          key={tool_name}
                          label={tool_name}
                          count={count}
                          max={maxToolCount}
                          color="bg-yellow-400"
                        />
                      ))}
                    </div>
                  )}
                </div>

                {/* Session outcomes donut */}
                <div className="card p-5">
                  <h3 className="text-sm font-medium text-gray-300 mb-5">{t("sessionOutcomes")}</h3>
                  <DonutChart segments={sessionOutcomeSegments} />
                  <div className="mt-4 pt-4 border-t border-border space-y-1.5">
                    <div className="flex justify-between text-xs text-gray-500">
                      <span>{t("totalSessionsLabel")}</span>
                      <Tip raw={(data?.overview.total_sessions ?? 0).toLocaleString()}>
                        <span className="text-gray-300 font-mono">
                          {fmt(data?.overview.total_sessions ?? 0)}
                        </span>
                      </Tip>
                    </div>
                    {sessionOutcomeSegments.map((s) => (
                      <div
                        key={s.label}
                        className="flex items-center justify-between text-xs text-gray-500"
                      >
                        <span className="flex items-center gap-1.5">
                          <span
                            className="w-2 h-2 rounded-full flex-shrink-0"
                            style={{ backgroundColor: s.color }}
                          />
                          {s.label}
                        </span>
                        <Tip raw={s.value.toLocaleString()}>
                          <span className="text-gray-400 font-mono">{fmt(s.value)}</span>
                        </Tip>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Daily session trends */}
                <div className="card p-5">
                  <h3 className="text-sm font-medium text-gray-300 mb-5">
                    {t("dailySessionTrends")}
                  </h3>
                  {dailySessionsLocal.length === 0 ? (
                    <p className="text-sm text-gray-500">{t("noSessionTrendData")}</p>
                  ) : (
                    <>
                      <Sparkline data={dailySessionsLocal.slice(-30)} color="#6366f1" />
                      <div className="mt-4 space-y-2">
                        {dailySessionsLocal
                          .slice(-7)
                          .reverse()
                          .map(({ date, count }) => {
                            const maxD = Math.max(
                              ...(dailySessionsLocal.length > 0
                                ? dailySessionsLocal
                                : [{ count: 1 }]
                              ).map((d) => d.count)
                            );
                            return (
                              <div key={date} className="flex items-center gap-3">
                                <span className="text-[11px] text-gray-500 font-mono w-20 flex-shrink-0">
                                  {date.slice(5)}
                                </span>
                                <div className="flex-1 bg-surface-3 rounded-full h-1.5">
                                  <div
                                    className="bg-accent h-1.5 rounded-full"
                                    style={{
                                      width: `${Math.round((count / Math.max(maxD, 1)) * 100)}%`,
                                    }}
                                  />
                                </div>
                                <span className="text-[11px] text-gray-500 w-4 text-right">
                                  {count}
                                </span>
                              </div>
                            );
                          })}
                      </div>
                      <p className="text-[11px] text-gray-600 mt-3">{t("last7Days")}</p>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

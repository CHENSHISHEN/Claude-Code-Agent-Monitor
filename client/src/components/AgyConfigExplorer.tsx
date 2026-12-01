/**
 * @file Antigravity (agy) configuration explorer: a read-only view of the local
 * agy data home — the settings.json summary and raw viewer, the MCP server
 * folders, and the CLI's built-in skills. Loaded from GET /api/agy-config/overview.
 * @author Son Nguyen <hoangson091104@gmail.com>
 */
/*
 * GENERATED_MAINTAINER_REFERENCE:BEGIN
 *
 * AUTO-GENERATED MAINTAINER REFERENCE — DO NOT EDIT THIS BLOCK BY HAND.
 * It is derived from the current TypeScript AST and repository-area contracts.
 * Regenerate after structural edits so imports, exports, landmarks, and checks stay current.
 *
 * **Module:** client/src/components/AgyConfigExplorer.tsx
 * **Area:** client component
 * **Responsibility:**
 * Antigravity (agy) configuration explorer: a read-only view of the local agy data home — the
 * settings.json summary and raw viewer, the MCP server folders, and the CLI's built-in skills.
 * Loaded from GET /api/agy-config/overview.
 *
 * ## Architectural boundary
 * - This component should express one reusable UI responsibility through typed props and observable
 *   callbacks.
 * - Network orchestration belongs in pages, hooks, or the typed API client unless this component
 *   explicitly owns the workflow.
 * - Visual state must remain a projection of props and local interaction state rather than a second
 *   server truth.
 *
 * ## Local dependency edges
 * - `../lib/api` — repository-local contract consumed by this module; review its exports before
 *   changing assumptions here.
 *
 * ## Package dependency edges
 * - `lucide-react` — external package boundary; keep usage within the installed version and the
 *   repository's existing adapter patterns.
 * - `react` — external package boundary; keep usage within the installed version and the
 *   repository's existing adapter patterns.
 * - `react-i18next` — external package boundary; keep usage within the installed version and the
 *   repository's existing adapter patterns.
 *
 * ## Public surface
 * - `AgyConfigExplorer` (function) — exported contract; search downstream imports and tests before
 *   changing its name, shape, or timing.
 *
 * ## Top-level implementation landmarks
 * - `AgyConfigExplorer` (function) — top-level declaration that helps orient code review and
 *   focused test selection.
 * - `AgyStat` (function) — top-level declaration that helps orient code review and focused test
 *   selection.
 * - `AgyTab` (type) — top-level declaration that helps orient code review and focused test
 *   selection.
 *
 * ## React and framework hooks
 * - `useCallback` — lifecycle/state dependency detected in this module; preserve dependency
 *   freshness and cleanup semantics.
 * - `useEffect` — lifecycle/state dependency detected in this module; preserve dependency freshness
 *   and cleanup semantics.
 * - `useState` — lifecycle/state dependency detected in this module; preserve dependency freshness
 *   and cleanup semantics.
 * - `useTranslation` — lifecycle/state dependency detected in this module; preserve dependency
 *   freshness and cleanup semantics.
 *
 * ## Translation namespaces
 * - `ccConfig` — visible copy resolves through this namespace; key and interpolation parity applies
 *   to every supported locale.
 *
 * ## Area invariants
 * - Keep prop meaning and callback timing stable; parent components often rely on both even when
 *   types still compile.
 * - Render valid semantic controls with accessible names, focus behavior, disabled states, and
 *   keyboard operation.
 * - Keep visible strings in the appropriate i18n namespace rather than embedding English-only
 *   literals.
 * - Use shared design tokens and existing primitives so light/dark styling and compact layouts
 *   remain coherent.
 * - Avoid mutating arrays or objects received through props; derived display data should be
 *   computed immutably.
 * - Make empty and unavailable values explicit instead of rendering misleading zeroes or
 *   placeholder punctuation.
 * - Keep event handlers narrow and prevent accidental bubbling only when the enclosing interaction
 *   requires it.
 * - Do not duplicate server validation or destructive gates as if client-side checks were
 *   authoritative.
 * - Preserve responsive behavior at narrow widths and avoid fixed dimensions that clip translated
 *   copy.
 * - Prefer stable keys derived from entity identity over array indexes for live, filtered, or
 *   reordered collections.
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
 *   `node scripts/maintain-typescript-docs.ts --check client/src/components/AgyConfigExplorer.tsx`
 *   .
 * - Prove existing-file edits are comments/trivia only with
 *   `node scripts/verify-typescript-comment-only.ts origin/master` .
 * - Review the regenerated diff: generated structure is evidence, not a substitute for
 *   understanding runtime behavior.
 *
 * GENERATED_MAINTAINER_REFERENCE:END
 */

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Boxes, ExternalLink, FileJson, RefreshCw, Server, Sparkles } from "lucide-react";
import { api } from "../lib/api";
import type { AgyConfigOverview } from "../lib/api";

/** Small labeled stat card mirroring the Codex explorer's overview chips. */
function AgyStat({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof Server;
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-lg border border-border bg-surface-2 p-3">
      <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-gray-500">
        <Icon className="h-3.5 w-3.5" aria-hidden />
        {label}
      </div>
      <p className="mt-1 truncate font-mono text-sm text-gray-200" title={value}>
        {value}
      </p>
    </div>
  );
}

/**
 * Read-only Antigravity configuration workspace for the Agent Config page's
 * agy tab: overview stats, MCP servers, built-in skills, and the raw
 * settings.json viewer.
 */
type AgyTab = "overview" | "skills" | "agents" | "commands" | "mcp" | "settings";

export function AgyConfigExplorer({
  renderToolbar,
  renderCommands,
  onViewSettings,
}: {
  renderCommands: () => ReactNode;
  renderToolbar: (
    tab: AgyTab,
    select: (tab: AgyTab) => void,
    counts: Partial<Record<AgyTab, number>>
  ) => ReactNode;
  onViewSettings: (file: AgyConfigOverview["settings"]) => void;
}) {
  const { t } = useTranslation("ccConfig");
  const [tab, setTab] = useState<AgyTab>("overview");
  const [data, setData] = useState<AgyConfigOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    api.agyConfig
      .overview()
      .then((result) => {
        setData(result);
        setError(null);
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "unknown error"))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const summary = data?.settings?.summary ?? null;
  const sectionLabel = {
    overview: data?.home ?? "—",
    agents: t("tabs.agents"),
    commands: t("tabs.commands"),
    skills: t("agy.builtinSkillsTitle"),
    mcp: t("agy.mcpTitle"),
    settings: t("agy.settingsFile"),
  }[tab];

  return (
    <div className="space-y-5">
      {renderToolbar(
        tab,
        setTab,
        data
          ? {
              skills: data.counts.builtinSkills,
              agents: data.counts.agents ?? 0,
              mcp: data.counts.mcp,
              settings: Number(data.settings.exists),
            }
          : {}
      )}
      <section className="config-panel">
        <div className="config-panel-header justify-between">
          <h2
            className={`min-w-0 truncate text-sm text-gray-300 ${tab === "overview" ? "font-mono" : ""}`}
            title={sectionLabel}
          >
            {sectionLabel}
          </h2>
          <button
            type="button"
            onClick={load}
            disabled={loading}
            className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md border border-border bg-surface-2 px-2.5 text-[11px] font-medium text-gray-200 hover:bg-surface-3 disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} aria-hidden />
            {loading ? t("refreshing") : t("refresh")}
          </button>
        </div>
        <div className="config-panel-body">
          {error && (
            <div
              role="alert"
              className="rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200"
            >
              {t("agy.loadError", { message: error })}
            </div>
          )}
          {tab === "commands" && renderCommands()}
          {tab !== "commands" && !data && loading && (
            <p className="text-sm text-gray-500">{t("loading")}</p>
          )}

          {tab === "overview" && data && (
            <div className="grid grid-cols-2 gap-2 md:grid-cols-3 lg:grid-cols-5">
              <AgyStat icon={Sparkles} label={t("agy.model")} value={summary?.model ?? "—"} />
              <AgyStat icon={Boxes} label={t("agy.agentMode")} value={summary?.agentMode ?? "—"} />
              <AgyStat icon={Server} label={t("agy.mcp")} value={String(data.counts.mcp)} />
              <AgyStat
                icon={FileJson}
                label={t("agy.builtinSkills")}
                value={String(data.counts.builtinSkills)}
              />
            </div>
          )}

          {(tab === "overview" || tab === "settings") && summary && (
            <div className="grid grid-cols-2 gap-2 text-xs md:grid-cols-3 lg:grid-cols-5">
              <div className="rounded-lg border border-border bg-surface-2 p-3">
                <p className="text-gray-500">{t("agy.allowedCommands")}</p>
                <p className="mt-1 font-mono text-sm text-gray-200">{summary.allowedCommands}</p>
              </div>
              <div className="rounded-lg border border-border bg-surface-2 p-3">
                <p className="text-gray-500">{t("agy.trustedWorkspaces")}</p>
                <p className="mt-1 font-mono text-sm text-gray-200">{summary.trustedWorkspaces}</p>
              </div>
              <div className="rounded-lg border border-border bg-surface-2 p-3">
                <p className="text-gray-500">{t("agy.verbosity")}</p>
                <p className="mt-1 font-mono text-sm text-gray-200">{summary.verbosity ?? "—"}</p>
              </div>
              <div className="rounded-lg border border-border bg-surface-2 p-3">
                <p className="text-gray-500">{t("agy.nonWorkspaceAccess")}</p>
                <p className="mt-1 font-mono text-sm text-gray-200">
                  {summary.allowNonWorkspaceAccess === null
                    ? "—"
                    : summary.allowNonWorkspaceAccess
                      ? t("agy.enabled")
                      : t("agy.disabled")}
                </p>
              </div>
            </div>
          )}

          {tab === "agents" && !!data?.agents?.length && (
            <ul className="config-item-list">
              {data.agents.map((definition) => (
                <li key={definition.file} className="config-item-row config-detail-row">
                  <p className="config-item-title">{definition.name}</p>
                  {definition.description && (
                    <p className="config-item-description">{definition.description}</p>
                  )}
                  <p className="config-item-path" title={definition.file}>
                    {definition.file}
                  </p>
                </li>
              ))}
            </ul>
          )}

          {tab === "mcp" && !!data?.mcp.length && (
            <ul className="config-item-list">
              {data.mcp.map((server) => (
                <li key={server.name} className="config-item-row config-detail-row">
                  <div className="flex items-start justify-between gap-3">
                    <p className="config-item-title">{server.name}</p>
                    <span className="shrink-0 text-[11px] text-gray-500">
                      {t("agy.mcpTools", { count: server.tools })}
                    </span>
                  </div>
                  <p className="config-item-path" title={server.dir}>
                    {server.dir}
                  </p>
                </li>
              ))}
            </ul>
          )}

          {tab === "skills" && !!data?.builtinSkills.length && (
            <ul className="config-item-list">
              {data.builtinSkills.map((skill) => (
                <li key={skill.name} className="config-item-row">
                  <p className="config-item-title">{skill.name}</p>
                  {skill.preview && <p className="config-item-description">{skill.preview}</p>}
                </li>
              ))}
            </ul>
          )}

          {tab === "settings" && data?.settings.exists && (
            <div className="config-item-row flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="config-item-title">settings.json</p>
                <p className="config-item-description whitespace-pre-wrap font-mono">
                  {data.settings.text.slice(0, 700)}
                </p>
                <p className="config-item-path" title={data.settings.file}>
                  {data.settings.file}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onViewSettings(data.settings)}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-border bg-surface-1 px-2 py-1 text-[11px] font-medium text-gray-300 hover:bg-surface-3 hover:text-gray-100"
              >
                <ExternalLink className="h-3 w-3" />
                {t("common.viewSource")}
              </button>
            </div>
          )}

          {data &&
            ((tab === "agents" && !data.agents?.length) ||
              (tab === "skills" && !data.builtinSkills.length) ||
              (tab === "mcp" && !data.mcp.length) ||
              (tab === "settings" && !data.settings.exists)) && (
              <p className="rounded-xl border border-dashed border-border px-4 py-8 text-center text-sm text-gray-500">
                {t("agy.empty")}
              </p>
            )}
        </div>
      </section>
    </div>
  );
}

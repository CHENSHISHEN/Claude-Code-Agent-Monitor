/**
 * @file Antigravity (agy) configuration explorer: a read-only view of the local
 * agy data home — the settings.json summary and raw viewer, the MCP server
 * folders, and the CLI's built-in skills. Loaded from GET /api/agy-config/overview.
 * @author Son Nguyen <hoangson091104@gmail.com>
 */

import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Boxes, FileJson, RefreshCw, Server, Sparkles } from "lucide-react";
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
export function AgyConfigExplorer() {
  const { t } = useTranslation("ccConfig");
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

  if (error) {
    return (
      <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200">
        {t("agy.loadError", { message: error })}
      </div>
    );
  }

  const summary = data?.settings?.summary ?? null;

  return (
    <div className="space-y-4">
      {/* Header row: home path + refresh */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="min-w-0 truncate font-mono text-xs text-gray-500" title={data?.home}>
          {data?.home ?? "—"}
        </p>
        <button
          type="button"
          onClick={load}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-lg border border-border bg-surface-2 px-3 py-1.5 text-xs font-medium text-gray-200 transition-colors hover:bg-surface-3 disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} aria-hidden />
          {loading ? t("refreshing") : t("refresh")}
        </button>
      </div>

      {/* Overview stats */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <AgyStat icon={Sparkles} label={t("agy.model")} value={summary?.model ?? "—"} />
        <AgyStat icon={Boxes} label={t("agy.agentMode")} value={summary?.agentMode ?? "—"} />
        <AgyStat icon={Server} label={t("agy.mcp")} value={String(data?.counts.mcp ?? 0)} />
        <AgyStat
          icon={FileJson}
          label={t("agy.builtinSkills")}
          value={String(data?.counts.builtinSkills ?? 0)}
        />
      </div>

      {/* Settings detail */}
      {summary && (
        <div className="grid grid-cols-2 gap-3 text-xs lg:grid-cols-4">
          <div className="rounded-lg border border-border bg-surface-1 p-3">
            <p className="text-gray-500">{t("agy.allowedCommands")}</p>
            <p className="mt-1 font-mono text-sm text-gray-200">{summary.allowedCommands}</p>
          </div>
          <div className="rounded-lg border border-border bg-surface-1 p-3">
            <p className="text-gray-500">{t("agy.trustedWorkspaces")}</p>
            <p className="mt-1 font-mono text-sm text-gray-200">{summary.trustedWorkspaces}</p>
          </div>
          <div className="rounded-lg border border-border bg-surface-1 p-3">
            <p className="text-gray-500">{t("agy.verbosity")}</p>
            <p className="mt-1 font-mono text-sm text-gray-200">{summary.verbosity ?? "—"}</p>
          </div>
          <div className="rounded-lg border border-border bg-surface-1 p-3">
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

      {/* MCP servers */}
      <section className="rounded-xl border border-border bg-surface-1">
        <h4 className="border-b border-border px-4 py-2.5 text-xs font-semibold text-gray-300">
          {t("agy.mcpTitle")} ({data?.mcp.length ?? 0})
        </h4>
        <ul className="divide-y divide-border">
          {(data?.mcp ?? []).map((server) => (
            <li key={server.name} className="flex items-center justify-between gap-3 px-4 py-2.5">
              <span className="min-w-0 truncate font-mono text-xs text-gray-200" title={server.dir}>
                {server.name}
              </span>
              <span className="shrink-0 text-[11px] text-gray-500">
                {t("agy.mcpTools", { count: server.tools })}
              </span>
            </li>
          ))}
          {data && data.mcp.length === 0 && (
            <li className="px-4 py-5 text-center text-xs text-gray-500">{t("agy.empty")}</li>
          )}
        </ul>
      </section>

      {/* Built-in skills */}
      <section className="rounded-xl border border-border bg-surface-1">
        <h4 className="border-b border-border px-4 py-2.5 text-xs font-semibold text-gray-300">
          {t("agy.builtinSkillsTitle")} ({data?.builtinSkills.length ?? 0})
        </h4>
        <ul className="divide-y divide-border">
          {(data?.builtinSkills ?? []).map((skill) => (
            <li key={skill.name} className="px-4 py-2.5">
              <p className="font-mono text-xs text-gray-200">{skill.name}</p>
              {skill.preview && (
                <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-gray-500">
                  {skill.preview}
                </p>
              )}
            </li>
          ))}
          {data && data.builtinSkills.length === 0 && (
            <li className="px-4 py-5 text-center text-xs text-gray-500">{t("agy.empty")}</li>
          )}
        </ul>
      </section>

      {/* Raw settings.json viewer */}
      {data?.settings?.exists && (
        <section className="rounded-xl border border-border bg-surface-1">
          <h4 className="border-b border-border px-4 py-2.5 text-xs font-semibold text-gray-300">
            {t("agy.settingsFile")}
          </h4>
          <pre className="max-h-96 overflow-auto p-4 font-mono text-[11px] leading-relaxed text-gray-300">
            {data.settings.text}
          </pre>
        </section>
      )}
    </div>
  );
}

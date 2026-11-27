/**
 * @file Global data-scope bar rendered full-width at the top of every page:
 * picks which machines' data (this Mac, one remote SSH source, or everything)
 * all scoped views show. Writes the shared `dataScope` store, so every page
 * that already depends on it refetches immediately — the same pattern as the
 * product (provider) scope. Multi-source selections made in Settings are
 * preserved and shown as a "{{n}} selected" entry.
 * @author Son Nguyen <hoangson091104@gmail.com>
 */
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Layers } from "lucide-react";
import { api } from "../lib/api";
import type { RemoteSource } from "../lib/api";
import { eventBus } from "../lib/eventBus";
import { isRemoteDataRefreshMessage } from "../lib/remoteDataEvents";
import { useDataScope } from "../lib/dataScope";
import { Select } from "./Select";

/** Selectable value: the scope modes, one concrete source id, or the multi placeholder. */
type ScopeValue = string;

/**
 * The global machine filter bar. Sits above the routed page content so it
 * reads as a live filter, not a settings entry; the command palette and the
 * Settings card remain alternative entry points.
 */
export function DataScopeSelect() {
  const { t } = useTranslation("nav");
  const [scope, setScope] = useDataScope();
  const [sources, setSources] = useState<RemoteSource[]>([]);
  const [facetSources, setFacetSources] = useState<string[]>([]);

  /** Load configured sources plus the origins that actually have data. */
  const load = useCallback(() => {
    Promise.all([api.remoteSources.list(), api.sessions.facets()])
      .then(([srcRes, facetRes]) => {
        setSources(srcRes.sources);
        setFacetSources(facetRes.sources || []);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Refresh the option labels when a sync finishes or remote rows change.
  useEffect(() => {
    return eventBus.subscribe((msg) => {
      if (msg.type === "remote_source.status" || isRemoteDataRefreshMessage(msg)) load();
    });
  }, [load]);

  /** Display label for a machine id: source label, or "This machine" for local. */
  const labelFor = (id: string) =>
    id === "local" ? t("scopeLocal") : sources.find((s) => s.id === id)?.label || id;

  // Union of configured ids, ids with data, and the current selection (so a
  // deleted source stays visible instead of silently resetting the scope).
  const ids = [...new Set([...sources.map((s) => s.id), ...facetSources, ...scope.selected])]
    .filter((id) => id && id !== "local")
    .sort((a, b) => labelFor(a).localeCompare(labelFor(b)));

  const value: ScopeValue =
    scope.mode === "all"
      ? "all"
      : scope.mode === "local"
        ? "local"
        : scope.selected.length === 1
          ? (scope.selected[0] as ScopeValue)
          : "__multi__";

  const options: { value: ScopeValue; label: string }[] = [
    { value: "all", label: t("scopeAll") },
    { value: "local", label: t("scopeLocal") },
    ...ids.map((id) => ({ value: id as ScopeValue, label: labelFor(id) })),
  ];
  if (value === "__multi__") {
    options.push({ value: "__multi__", label: t("scopeCustom", { n: scope.selected.length }) });
  }

  const onChange = (v: ScopeValue) => {
    if (v === "__multi__") return; // placeholder entry — edit via Settings
    if (v === "all" || v === "local") {
      setScope({ mode: v, selected: scope.selected });
    } else {
      setScope({ mode: "selected", selected: [v] });
    }
  };

  return (
    <div className="flex items-center gap-3 border-b border-border bg-surface-1/70 px-4 py-2 lg:px-6">
      <span className="inline-flex shrink-0 items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-accent">
        <Layers className="h-3.5 w-3.5" aria-hidden />
        {t("dataScope")}
      </span>
      <div className="min-w-40 max-w-xs flex-1">
        <Select<ScopeValue> value={value} onChange={onChange} options={options} />
      </div>
    </div>
  );
}

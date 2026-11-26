/**
 * @file Sidebar-mounted global data-scope selector: picks which machines'
 * data (this Mac, one remote SSH source, or everything) every scoped page
 * shows. Writes the shared `dataScope` store, so all pages that already
 * depend on it refetch immediately — the same pattern as the product
 * (provider) scope. Multi-source selections made in Settings are preserved
 * and shown as a "{{n}} selected" entry.
 * @author Son Nguyen <hoangson091104@gmail.com>
 */
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../lib/api";
import type { RemoteSource } from "../lib/api";
import { eventBus } from "../lib/eventBus";
import { isRemoteDataRefreshMessage } from "../lib/remoteDataEvents";
import { useDataScope } from "../lib/dataScope";
import { Select } from "./Select";

/** Selectable value: the scope modes, one concrete source id, or the multi placeholder. */
type ScopeValue = string;

/**
 * The machine selector card rendered in the expanded sidebar. Collapsed-mode
 * users switch scope via the command palette or Settings.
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
    <div className="rounded-lg border border-border bg-surface-2 p-2">
      <p className="px-1 text-[10px] font-semibold uppercase tracking-wider text-gray-500">
        {t("dataScope")}
      </p>
      <div className="mt-2">
        <Select<ScopeValue> value={value} onChange={onChange} options={options} />
      </div>
    </div>
  );
}

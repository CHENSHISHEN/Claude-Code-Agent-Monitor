/**
 * @file Read-only work overview with current queues, scoped trends and synthetic examples.
 * @author Son Nguyen <hoangson091104@gmail.com>
 */

import { useEffect, useId, useMemo, useState } from "react";
import { Activity, ArrowUpRight, Bot, Clock3, FolderKanban, Layers3 } from "lucide-react";
import { Link, useSearchParams } from "react-router";
import { useTranslation } from "react-i18next";
import { api } from "../../lib/api";
import { useDataScope } from "../../lib/dataScope";
import type { WorkTrend } from "../../lib/workMemoryTypes";
import { originalUrl } from "./WorkItems";
import {
  itemStates,
  overviewSeries,
  projectActivity,
  rangeStart,
  syntheticOverview,
  utcDay,
  type ActivityDay,
  type EvidenceContext,
  type OverviewCount,
  type OverviewItem,
  type OverviewRange,
  type OverviewSeries,
} from "./overview-model";

type PageData = {
  trend?: WorkTrend;
  counts: Partial<Record<(typeof itemStates)[number], OverviewCount>>;
  items?: { items: OverviewItem[]; cursor: string | null };
  currentFailed?: boolean;
  activityFailed?: boolean;
};

const seriesLabel = {
  human: "humanInputs",
  recorded: "recordedRuns",
  agent: "overviewUI.agentRuns",
  bot: "overviewUI.botRuns",
};
const colors = {
  human: "bg-indigo-400",
  recorded: "bg-slate-400",
  agent: "bg-cyan-400",
  bot: "bg-amber-400",
};
const statusDots = {
  open: "bg-slate-400",
  active: "bg-cyan-400",
  waiting: "bg-amber-400",
  review: "bg-indigo-400",
  closed: "bg-emerald-400",
  archived: "bg-slate-500",
};

export function WorkOverview({ refresh }: { refresh?: number }) {
  const [scope] = useDataScope();
  return <Overview refresh={refresh} key={JSON.stringify(scope)} />;
}

function Overview({ refresh }: { refresh?: number }) {
  const { t, i18n } = useTranslation("dashboard");
  const label = (key: string) => t("workMemory.overviewUI." + key);
  const [params, setParams] = useSearchParams();
  const sample = params.get("overview-data") === "sample";
  const [range, setRange] = useState<OverviewRange>(14);
  const [today, setToday] = useState(() => utcDay(Date.now()));
  const [data, setData] = useState<PageData>();
  const [loadingCurrent, setLoadingCurrent] = useState(true);
  const [loadingActivity, setLoadingActivity] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const [project, setProject] = useState("");
  const [selection, setSelection] = useState<OverviewItem>();
  const [context, setContext] = useState<EvidenceContext>();
  const [contextFailed, setContextFailed] = useState(false);
  const [day, setDay] = useState<string>();
  const [table, setTable] = useState(false);
  const [series, setSeries] = useState<OverviewSeries>("human");
  const chartId = useId();
  const contextId = useId();
  const start = rangeStart(range, today);
  const date = useMemo(
    () =>
      new Intl.DateTimeFormat(i18n.resolvedLanguage, {
        month: "short",
        day: "numeric",
        timeZone: "UTC",
      }),
    [i18n.resolvedLanguage]
  );
  const formatDay = (value: string) => date.format(new Date(value + "T00:00:00Z"));
  const number = new Intl.NumberFormat(i18n.resolvedLanguage);

  useEffect(() => {
    const timer = window.setInterval(() => setToday(utcDay(Date.now())), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (sample) return;
    const controller = new AbortController();
    let fetching = false;
    async function load() {
      if (fetching) return;
      fetching = true;
      try {
        const states = await Promise.allSettled(
          itemStates.map((status) => api.workMemory.items.list({ status }, controller.signal))
        );
        if (controller.signal.aborted) return;
        const counts: PageData["counts"] = {};
        states.forEach((result, index) => {
          if (result.status === "fulfilled")
            counts[itemStates[index]!] = {
              count: result.value.items.length,
              more: Boolean(result.value.cursor),
            };
        });
        setData((old) => ({
          ...old,
          counts,
          currentFailed: states.some((result) => result.status === "rejected"),
        }));
        setLoadingCurrent(false);
      } finally {
        fetching = false;
      }
    }
    void load();
    const timer = window.setInterval(load, 30_000);
    return () => {
      window.clearInterval(timer);
      controller.abort();
    };
  }, [sample, attempt, refresh]);

  useEffect(() => {
    if (sample) return;
    const controller = new AbortController();
    let fetching = false;
    setLoadingActivity(true);
    setData((old) => (old ? { ...old, items: undefined } : old));
    async function load() {
      if (fetching) return;
      fetching = true;
      try {
        const [trend, recent] = await Promise.allSettled([
          api.workMemory.overview(controller.signal),
          api.workMemory.items.list({ recent: start + "T00:00:00Z" }, controller.signal),
        ]);
        if (controller.signal.aborted) return;
        setData((old) => ({
          counts: {},
          ...old,
          trend: trend.status === "fulfilled" ? trend.value : undefined,
          items: recent.status === "fulfilled" ? recent.value : undefined,
          activityFailed: trend.status === "rejected" || recent.status === "rejected",
        }));
        setLoadingActivity(false);
      } finally {
        fetching = false;
      }
    }
    void load();
    const timer = window.setInterval(load, 30_000);
    return () => {
      window.clearInterval(timer);
      controller.abort();
    };
  }, [sample, start, attempt, refresh]);

  useEffect(() => {
    setContext(undefined);
    setContextFailed(false);
    if (!selection || sample) return;
    const controller = new AbortController();
    void api.workMemory.items
      .detail(selection.id, 0, controller.signal)
      .then((detail) => {
        if (controller.signal.aborted) return;
        const entries = detail.timeline.filter((entry) => entry.decision === "linked");
        const originals = entries.flatMap((entry) =>
          entry.status === "ok" && entry.location ? [entry.location] : []
        );
        const unique = Array.from(
          new Map(originals.map((item) => [item.session_id, item])).values()
        );
        setContext({
          sessions: unique.length,
          unavailable: entries.length - originals.length,
          more: detail.next !== null,
          originals: unique.slice(0, 4),
        });
      })
      .catch(() => {
        if (!controller.signal.aborted) setContextFailed(true);
      });
    return () => controller.abort();
  }, [selection, sample]);

  const fixture = sample ? syntheticOverview(today, label) : null;
  const disabled = Boolean(
    !sample &&
    data?.trend &&
    data.trend.coverage.groups.length > 0 &&
    data.trend.coverage.groups.every(
      (group) => group.paused === null && group.indexed === 0 && group.partial === 0
    )
  );
  const days: ActivityDay[] = (
    fixture?.days ??
    data?.trend?.series.map((value) => ({
      date: value.date,
      human: value.human_inputs,
      recorded: value.recorded_runs,
      agent: null,
      bot: null,
    })) ??
    []
  ).filter((value) => value.date >= start && value.date <= today);
  const items = (fixture?.items ?? data?.items?.items ?? []).filter(
    (item) => item.updated_at.slice(0, 10) >= start
  );
  const projects = projectActivity(items);
  const visible = items.filter((item) => !project || item.projects.includes(project)).slice(0, 6);
  const counts = fixture?.counts ?? data?.counts;
  const activeDay = days.find((row) => row.date === day) ?? days[days.length - 1];
  const values = days.map((row) => row[series]);
  const max = Math.max(1, ...values.map((value) => value ?? 0));
  const covered = values.some((value) => value !== null);
  const runs = fixture?.runs.filter((run) => run.at.slice(0, 10) >= start) ?? [];
  const panel = "min-w-0 rounded-xl border border-border bg-surface-1 p-4 sm:p-5";
  const mutateSample = (next: boolean) => {
    setParams(
      (previous) => {
        const updated = new URLSearchParams(previous);
        updated.set("tab", "overview");
        if (next) updated.set("overview-data", "sample");
        else updated.delete("overview-data");
        return updated;
      },
      { replace: true }
    );
    setProject("");
    setSelection(undefined);
    setDay(undefined);
    setSeries("human");
  };
  const changeRange = (next: OverviewRange) => {
    setRange(next);
    setProject("");
    setSelection(undefined);
    setDay(undefined);
  };
  const countText = (entry?: OverviewCount) =>
    entry ? number.format(entry.count) + (entry.more ? "+" : "") : "—";

  return (
    <div className="mx-auto w-full max-w-[1440px] space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-gray-100">
            {t("workMemory.overview")}
          </h2>
          <p className="mt-1 text-sm text-gray-400">
            {label(sample ? "sampleNotice" : "scopeNotice")}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link className="btn-ghost" to="/work-memory?view=items">
            {t("workMemory.items")}
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
          </Link>
          <Link className="btn-ghost" to="/analytics">
            {label("analytics")}
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
          </Link>
          <button type="button" className="btn-ghost" onClick={() => mutateSample(!sample)}>
            {label(sample ? "showWorkspace" : "showSample")}
          </button>
        </div>
      </header>
      {!sample && (data?.currentFailed || data?.activityFailed) && (
        <p
          role="alert"
          className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-2 text-sm text-amber-100"
        >
          {label("partialError")}
          <button type="button" className="btn-ghost" onClick={() => setAttempt((x) => x + 1)}>
            {t("common:refresh")}
          </button>
        </p>
      )}
      <section aria-label={label("current")} className={panel}>
        <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="font-semibold text-gray-100">{label("current")}</h3>
            <p className="text-xs text-gray-400">{label("currentScope")}</p>
          </div>
          {!sample && loadingCurrent && (
            <p role="status" className="text-sm text-gray-400">
              {t("workMemory.loading")}
            </p>
          )}
        </div>
        <dl className="grid grid-cols-2 divide-border gap-3 sm:grid-cols-5">
          {itemStates.map((state) => (
            <div className="min-w-0 rounded-lg bg-surface-2/55 px-3 py-2.5" key={state}>
              <dt className="flex items-center gap-2 text-xs text-gray-300">
                <span
                  aria-hidden
                  className={"h-2 w-2 shrink-0 rounded-full " + statusDots[state]}
                />
                {t("workMemory.itemStates." + state)}
              </dt>
              <dd className="mt-1 text-2xl font-semibold tabular-nums text-gray-100">
                {countText(counts?.[state])}
              </dd>
            </div>
          ))}
        </dl>
        {Object.values(counts ?? {}).some((entry) => entry.more) && (
          <p className="mt-2 text-xs text-gray-400">{label("atLeast")}</p>
        )}
      </section>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <section className={panel} aria-labelledby={chartId}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 id={chartId} className="flex items-center gap-2 font-semibold text-gray-100">
                <Activity aria-hidden className="h-4 w-4 text-indigo-300" />
                {label("activity")}
              </h3>
              <p className="mt-1 text-xs text-gray-400">
                {formatDay(start)} – {formatDay(today)} · UTC
              </p>
            </div>
            <div
              className="flex gap-1 rounded-lg border border-border p-1"
              role="group"
              aria-label={label("period")}
            >
              {([7, 14] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={range === option}
                  className={
                    "rounded-md px-3 py-1 text-xs " +
                    (range === option
                      ? "bg-surface-3 text-gray-100"
                      : "text-gray-400 hover:text-gray-200")
                  }
                  onClick={() => changeRange(option)}
                >
                  {t("workMemory.overviewUI.days", { count: option })}
                </button>
              ))}
            </div>
          </div>
          {disabled && (
            <p className="mt-3 rounded bg-surface-2 p-2 text-sm text-gray-300">
              {t("workMemory.disabled")} ·{" "}
              <Link to="/work-memory" className="text-accent">
                {t("workMemory.title")}
              </Link>
            </p>
          )}
          {!sample && !disabled && data?.trend && !data.trend.complete && (
            <p className="mt-3 text-xs text-amber-200">{t("workMemory.incomplete")}</p>
          )}
          {!sample && !!data?.trend?.coverage.unknown_dates && (
            <p className="mt-2 text-xs text-gray-400">
              {t("workMemory.unknownDates", { count: data.trend.coverage.unknown_dates })}
            </p>
          )}
          <div role="group" aria-label={label("activity")} className="mt-4 flex flex-wrap gap-2">
            {overviewSeries.map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={series === key}
                onClick={() => setSeries(key)}
                className={
                  "inline-flex items-center gap-2 rounded-md border px-2.5 py-1 text-xs " +
                  (series === key
                    ? "border-indigo-400/55 bg-indigo-400/10 text-gray-100"
                    : "border-border text-gray-400")
                }
              >
                <span aria-hidden className={"h-2 w-2 rounded-full " + colors[key]} />
                {t("workMemory." + seriesLabel[key])}
              </button>
            ))}
          </div>
          {!days.length ? (
            <p className="my-6 text-sm text-gray-400">
              {sample || !loadingActivity ? label("unavailable") : t("workMemory.loading")}
            </p>
          ) : (
            <>
              {!covered && <p className="mt-3 text-sm text-gray-400">{label("unavailable")}</p>}
              <div className="relative mt-3 rounded-lg bg-surface-2/50 px-2 pb-2 pt-4">
                <div
                  className="absolute inset-x-2 top-4 h-36 border-b border-t border-border"
                  aria-hidden
                >
                  <div className="absolute inset-x-0 top-1/2 border-t border-dashed border-border" />
                </div>
                <div
                  className="relative grid gap-1"
                  style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0,1fr))` }}
                >
                  {days.map((row, index) => {
                    const value = row[series];
                    const selected = activeDay?.date === row.date;
                    return (
                      <button
                        type="button"
                        key={row.date}
                        aria-pressed={selected}
                        aria-label={`${formatDay(row.date)} · ${value === null ? t("workMemory.unknown") : number.format(value)}`}
                        className={
                          "min-w-0 rounded px-0.5 text-xs focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-300 " +
                          (selected ? "bg-indigo-400/10" : "hover:bg-white/5")
                        }
                        onClick={() => setDay(row.date)}
                      >
                        <span className="flex h-36 items-end justify-center" aria-hidden>
                          {value === null ? (
                            <span className="mb-1 h-1 w-2 rounded bg-slate-600" />
                          ) : (
                            <span
                              className={`w-4/5 max-w-8 rounded-t ${colors[series]} ${selected ? "opacity-100" : "opacity-65"}`}
                              style={{ height: value === 0 ? 2 : `${(value / max) * 100}%` }}
                            />
                          )}
                        </span>
                        <span className="block truncate py-1 text-[10px] text-gray-400" aria-hidden>
                          {index === 0 || index === days.length - 1 || selected
                            ? Number(row.date.slice(-2))
                            : "·"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm">
                <span className="text-gray-300" aria-live="polite">
                  {activeDay &&
                    `${formatDay(activeDay.date)} · ${activeDay[series] === null ? t("workMemory.unknown") : number.format(activeDay[series]!)}`}
                </span>
                {!sample && activeDay && activeDay.human !== null && (
                  <Link
                    className="text-accent hover:underline"
                    to={`/work-memory?day=${activeDay.date}`}
                  >
                    {label("openPrompts")}
                  </Link>
                )}
                <button
                  type="button"
                  className="btn-ghost"
                  aria-expanded={table}
                  onClick={() => setTable(!table)}
                >
                  {label(table ? "hideTable" : "showTable")}
                </button>
              </div>
              {table && (
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full min-w-80 text-left text-xs">
                    <caption className="sr-only">{label("activity")} UTC</caption>
                    <thead>
                      <tr>
                        <th scope="col" className="p-2">
                          {t("workMemory.day")}
                        </th>
                        {overviewSeries.map((key) => (
                          <th className="p-2" scope="col" key={key}>
                            {t("workMemory." + seriesLabel[key])}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {days.map((row) => (
                        <tr className="border-t border-border" key={row.date}>
                          <th scope="row" className="p-2 font-normal">
                            {formatDay(row.date)}
                          </th>
                          {overviewSeries.map((key) => (
                            <td className="p-2 tabular-nums" key={key}>
                              {row[key] === null
                                ? t("workMemory.unknown")
                                : number.format(row[key]!)}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </section>

        <section className={panel} aria-label={label("recent")}>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <h3 className="flex items-center gap-2 font-semibold text-gray-100">
              <Clock3 aria-hidden className="h-4 w-4 text-cyan-300" />
              {label("recent")}
            </h3>
            {project && (
              <button type="button" className="btn-ghost" onClick={() => setProject("")}>
                {label("allProjects")}
              </button>
            )}
          </div>
          {!visible.length && (
            <p className="mt-4 text-sm text-gray-400">
              {!sample && loadingActivity
                ? t("workMemory.loading")
                : label(data?.items || sample ? "emptyItems" : "unavailable")}
            </p>
          )}
          <ul className="mt-2 divide-y divide-border">
            {visible.map((item) => (
              <li key={item.id} className="flex items-start justify-between gap-3 py-3">
                <div className="min-w-0">
                  {sample ? (
                    <span className="block truncate font-medium text-gray-100">{item.title}</span>
                  ) : (
                    <Link
                      className="block truncate font-medium text-gray-100 hover:text-accent"
                      to={"/work-memory?view=items&item=" + encodeURIComponent(item.id)}
                    >
                      {item.title}
                    </Link>
                  )}
                  <span className="mt-1 block truncate text-xs text-gray-400">
                    {item.projects.join(" · ") || t("workMemory.itemStates." + item.status)}
                  </span>
                </div>
                <div className="shrink-0 text-right text-xs">
                  <div className="flex items-center justify-end gap-1 text-gray-300">
                    <span
                      aria-hidden
                      className={"h-1.5 w-1.5 rounded-full " + statusDots[item.status]}
                    />
                    {t("workMemory.itemStates." + item.status)}
                  </div>
                  <button
                    type="button"
                    className="mt-1 text-accent hover:underline"
                    aria-controls={contextId}
                    aria-label={t("workMemory.overviewUI.inspectItem", { title: item.title })}
                    onClick={() => setSelection(item)}
                  >
                    {label("context")}
                  </button>
                </div>
              </li>
            ))}
          </ul>
          {data?.items?.cursor && !sample && (
            <Link
              className="mt-2 block text-sm text-accent hover:underline"
              to="/work-memory?view=items"
            >
              {t("workMemory.items")} →
            </Link>
          )}
        </section>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <section className={panel} aria-label={label("projects")}>
          <h3 className="flex items-center gap-2 font-semibold text-gray-100">
            <FolderKanban className="h-4 w-4 text-violet-300" aria-hidden />
            {label("projects")}
          </h3>
          <p className="mt-1 text-xs text-gray-400">{label("projectScope")}</p>
          {!projects.length && (
            <p className="mt-3 text-sm text-gray-400">
              {label(data?.items || sample ? "emptyItems" : "unavailable")}
            </p>
          )}
          <ul className="mt-3 space-y-3">
            {projects.map(([name, size]) => (
              <li key={name}>
                <button
                  type="button"
                  aria-pressed={name === project}
                  className="w-full rounded text-left text-sm hover:text-accent"
                  onClick={() => setProject(name === project ? "" : name)}
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="truncate">{name}</span>
                    <span className="text-xs tabular-nums text-gray-400">
                      {number.format(size)}
                    </span>
                  </span>
                  <span aria-hidden className="mt-1 block h-1 rounded bg-surface-3">
                    <span
                      className="block h-full rounded bg-violet-400/75"
                      style={{ width: `${(size / (projects[0]?.[1] ?? 1)) * 100}%` }}
                    />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
        <section id={contextId} className={panel} aria-label={label("dispersion")}>
          <h3 className="flex items-center gap-2 font-semibold text-gray-100">
            <Layers3 className="h-4 w-4 text-cyan-300" aria-hidden />
            {label("dispersion")}
          </h3>
          {!selection && <p className="mt-3 text-sm text-gray-400">{label("chooseItem")}</p>}
          {selection && <p className="mt-2 truncate text-sm text-gray-300">{selection.title}</p>}
          {selection && !sample && !context && (
            <p role={contextFailed ? "alert" : "status"} className="mt-3 text-sm text-gray-400">
              {contextFailed ? label("unavailable") : t("workMemory.loading")}
            </p>
          )}
          {selection && sample && (
            <p className="mt-3 text-sm text-gray-300">
              {t("workMemory.overviewUI.sampleContext", { count: (Number(selection.id) % 3) + 1 })}
            </p>
          )}
          {context && (
            <div className="mt-3 space-y-2 text-sm">
              <p>
                {t("workMemory.overviewUI.contextCount", { count: context.sessions })}
                {context.more ? " +" : ""}
              </p>
              {!!context.unavailable && (
                <p className="text-xs text-gray-400">
                  {t("workMemory.overviewUI.missingAnchors", { count: context.unavailable })}
                </p>
              )}
              {context.originals.map((location, index) => (
                <Link
                  className="block text-accent hover:underline"
                  key={location.session_id}
                  to={originalUrl(location)}
                >
                  {t("workMemory.overviewUI.original", { count: index + 1 })}
                </Link>
              ))}
            </div>
          )}
        </section>
        <section className={panel} aria-label={label("botHealth")}>
          <h3 className="flex items-center gap-2 font-semibold text-gray-100">
            <Bot className="h-4 w-4 text-amber-300" aria-hidden />
            {label("botHealth")}
          </h3>
          {!sample && (
            <p className="mt-3 text-sm text-gray-400">
              {label("botUnavailable")}{" "}
              <Link className="text-accent hover:underline" to="/?tab=desk">
                {t("tabs.desk")}
              </Link>
            </p>
          )}
          {sample && (
            <p className="mt-2 text-sm text-gray-400">
              {t("workMemory.overviewUI.botResult", {
                ok: runs.filter((run) => run.status === "completed").length,
                total: runs.length,
              })}
            </p>
          )}
          <ol className="mt-3 divide-y divide-border">
            {runs.map((run) => (
              <li
                key={run.id}
                className="flex flex-wrap items-center justify-between gap-1 py-2 text-sm"
              >
                <span className="text-gray-200">{run.name}</span>
                <span
                  className={
                    "text-xs " + (run.status === "failed" ? "text-rose-300" : "text-gray-400")
                  }
                >
                  <time dateTime={run.at}>{formatDay(run.at.slice(0, 10))}</time> ·{" "}
                  {label(run.status)}
                </span>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </div>
  );
}

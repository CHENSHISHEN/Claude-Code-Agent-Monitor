/**
 * @file Local prompt search and opt-in indexing with the current dashboard data scope.
 * @author Son Nguyen <hoangson091104@gmail.com>
 */

import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router";
import { useTranslation } from "react-i18next";
import { api } from "../../lib/api";
import { WorkItems } from "./WorkItems";
import { WorkAnalysis } from "./WorkAnalysis";
import { useDataScope } from "../../lib/dataScope";
import type { IndexCoverage, PromptHits, WorkMemoryAuthorization } from "../../lib/workMemoryTypes";

export function MarkedText({ text, range }: { text: string; range: [number, number] | null }) {
  if (!range) return <>{text}</>;
  const [start, end] = range;
  return (
    <>
      {text.slice(0, start)}
      <mark className="rounded-sm bg-amber-300 px-0.5 text-gray-950">{text.slice(start, end)}</mark>
      {text.slice(end)}
    </>
  );
}

export function WorkMemory() {
  const [scope] = useDataScope();
  const [params] = useSearchParams();
  if (params.get("view") === "analysis") return <WorkAnalysis key={JSON.stringify(scope)} />;
  return params.get("view") === "items" ? (
    <WorkItems key={JSON.stringify(scope)} />
  ) : (
    <ScopedMemory key={JSON.stringify(scope)} />
  );
}

function ScopedMemory() {
  const { t } = useTranslation("dashboard");
  const location = useLocation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const day = params.get("day") || undefined;
  const query = typeof location.state?.query === "string" ? location.state.query : "";
  const [draft, setDraft] = useState(query);
  const [coverage, setCoverage] = useState<IndexCoverage>();
  const [result, setResult] = useState<PromptHits>();
  const [error, setError] = useState(false);
  const [indexError, setIndexError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [authorization, setAuthorization] = useState<{
    action: "backfill" | "reauthorize";
    plan: WorkMemoryAuthorization;
  }>();
  const [submission, setSubmission] = useState(0);
  const searchRequest = useRef<AbortController>(null);
  const viewKey = JSON.stringify([day, query]);
  const [resultsKey, setResultsKey] = useState("");
  const current = resultsKey === viewKey ? result : undefined;

  useEffect(() => {
    const controller = new AbortController();
    function load() {
      void api.workMemory
        .status(controller.signal)
        .then((data) => {
          setCoverage(data);
          setIndexError(false);
        })
        .catch(() => {
          if (!controller.signal.aborted) setIndexError(true);
        });
    }
    load();
    const interval = window.setInterval(load, 2500);
    return () => {
      controller.abort();
      window.clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    setDraft(query);
  }, [query]);

  useEffect(() => {
    setError(false);
    if (!query && !day) return;
    const controller = new AbortController();
    searchRequest.current = controller;
    void api.workMemory
      .search(query, day, null, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        setResultsKey(viewKey);
        setResult(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, [day, query, submission, viewKey]);

  async function previewAuthorization(action: "backfill" | "reauthorize") {
    setBusy(true);
    setIndexError(false);
    try {
      setAuthorization({ action, plan: await api.workMemory.authorization(action) });
    } catch {
      setIndexError(true);
    } finally {
      setBusy(false);
    }
  }

  async function control(
    action: "backfill" | "reauthorize" | "pause" | "resume" | "clear",
    receipt?: string
  ) {
    setBusy(true);
    try {
      setCoverage(await api.workMemory.control(action, receipt));
      setAuthorization(undefined);
      if (action === "clear") {
        searchRequest.current?.abort();
        setClearing(false);
        setResult(undefined);
      }
      setIndexError(false);
    } catch {
      setIndexError(true);
    } finally {
      setBusy(false);
    }
  }

  async function more() {
    if (!current?.cursor) return;
    try {
      const page = await api.workMemory.search(query, day, current.cursor);
      setError(false);
      setResult((previous) =>
        previous === current
          ? { hits: [...previous.hits, ...page.hits], cursor: page.cursor }
          : previous
      );
    } catch {
      setError(true);
    }
  }

  const [directoryDraft, setDirectoryDraft] = useState<string>();
  const [directorySaved, setDirectorySaved] = useState(false);
  const [directoryError, setDirectoryError] = useState(false);
  async function loadExclusions() {
    if (directoryDraft !== undefined) return;
    try {
      setDirectoryDraft((await api.workMemory.exclusions()).directories.join("\n"));
      setDirectoryError(false);
    } catch {
      setDirectoryError(true);
    }
  }
  async function saveExclusions() {
    if (directoryDraft === undefined) return;
    setBusy(true);
    setDirectorySaved(false);
    try {
      const { directories } = await api.workMemory.setExclusions(
        directoryDraft
          .split("\n")
          .map((line) => line.trim())
          .filter(Boolean)
      );
      searchRequest.current?.abort();
      setResult(undefined);
      setDirectoryDraft(directories.join("\n"));
      setDirectorySaved(true);
      setDirectoryError(false);
      setCoverage(await api.workMemory.status());
    } catch {
      setDirectoryError(true);
    } finally {
      setBusy(false);
    }
  }

  const groups = coverage?.groups || [];
  const active = groups.some((group) => group.paused === 0);
  const paused = groups.some((group) => group.paused === 1);
  const unenrolled = groups.some((group) => group.paused === null);
  const needsApproval = groups.some((group) => group.paused === 0 && group.blocked > 0);

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <div>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-xl font-semibold text-gray-100">{t("workMemory.title")}</h1>
          <Link className="btn-ghost" to="/work-memory?view=items">
            {t("workMemory.items")}
          </Link>
          <Link className="btn-ghost" to="/work-memory?view=analysis">
            {t("workMemory.analysis.title")}
          </Link>
        </div>
        <p className="mt-1 text-sm text-gray-400">{t("workMemory.localOnly")}</p>
      </div>

      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          setSubmission((previous) => previous + 1);
          navigate(location.pathname + location.search, {
            replace: true,
            state: { query: draft.trim() },
          });
        }}
      >
        <label className="min-w-40 flex-1 text-sm text-gray-300">
          {t("workMemory.searchLabel")}
          <input
            className="input mt-1 w-full"
            value={draft}
            maxLength={256}
            onChange={(event) => setDraft(event.target.value)}
          />
        </label>
        <button className="btn-primary" disabled={!draft.trim() && !day}>
          {t("workMemory.search")}
        </button>
        {day && (
          <Link to="/work-memory" className="btn-ghost">
            {day} ×
          </Link>
        )}
      </form>

      {error && (
        <p role="alert" className="text-red-300">
          {t("workMemory.failed")}
        </p>
      )}
      {current && (query || day) && (
        <section aria-label={t("workMemory.results")} className="flex flex-col gap-2">
          {current.hits.length === 0 && (
            <p className="text-sm text-gray-400">{t("workMemory.noResults")}</p>
          )}
          {current.hits.map((hit) => {
            const target = new URLSearchParams({
              tab: "conversation",
              message_id: hit.message_id,
              agent_id: hit.agent_id,
              revision: hit.revision,
              source_identity: hit.source_identity,
            });
            if (hit.run_id) target.set("run_id", hit.run_id);
            if (hit.range) {
              target.set("start", String(hit.range[0]));
              target.set("end", String(hit.range[1]));
            }
            return (
              <div key={hit.message_id} className="grid gap-1">
                <Link
                  className="rounded-lg border border-border bg-surface-1 p-3 hover:border-accent"
                  to={`/sessions/${encodeURIComponent(hit.session_id)}?${target}`}
                  state={{ workMemoryReturn: { query, day } }}
                >
                  <span className="block whitespace-pre-wrap break-words text-sm text-gray-100">
                    <MarkedText text={hit.excerpt} range={hit.excerpt_range} />
                  </span>
                  <span className="mt-2 block text-xs text-gray-400">
                    {[
                      hit.session_name || hit.session_id,
                      hit.provider,
                      hit.source,
                      hit.timestamp?.slice(0, 10),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </Link>
                <Link
                  className="btn-ghost justify-self-start"
                  to="/work-memory?view=items"
                  state={{
                    anchor: {
                      session_id: hit.session_id,
                      message_id: hit.message_id,
                      revision: hit.revision,
                      source_identity: hit.source_identity,
                      agent_id: hit.agent_id,
                      run_id: hit.run_id,
                      span: hit.range,
                    },
                  }}
                >
                  {t("workMemory.itemAttach")}
                </Link>
              </div>
            );
          })}
          {current.cursor && (
            <button type="button" className="btn-ghost self-start" onClick={() => void more()}>
              {t("workMemory.more")}
            </button>
          )}
        </section>
      )}

      <section className="flex flex-col gap-3 rounded-lg border border-border bg-surface-1 p-4">
        <h2 className="text-sm font-medium text-gray-100">{t("workMemory.coverage")}</h2>
        {indexError && (
          <p role="alert" className="text-sm text-red-300">
            {t("workMemory.failed")}
          </p>
        )}
        {!coverage && !indexError && (
          <p role="status" className="text-sm text-gray-400">
            {t("workMemory.loading")}
          </p>
        )}
        {coverage && !groups.length && (
          <p className="text-sm text-gray-400">{t("workMemory.noSources")}</p>
        )}
        <ul className="flex flex-col gap-2 text-sm text-gray-300">
          {groups.map((group) => (
            <li
              key={JSON.stringify([group.source, group.provider])}
              className="flex flex-wrap items-center justify-between gap-2"
            >
              <span>
                {group.source} · {group.provider}
              </span>
              <span>
                {group.paused === null
                  ? t("workMemory.disabled")
                  : t("workMemory.progress", {
                      indexed: group.indexed,
                      known: group.known,
                      partial: group.partial,
                      gaps: group.gaps,
                    })}
                {!!group.checking && ` · ${t("workMemory.checking", { count: group.checking })}`}
                {!!group.excluded && ` · ${t("workMemory.excluded", { count: group.excluded })}`}
                {group.paused === 1 && ` · ${t("workMemory.paused")}`}
                {group.indexed_at && ` · ${new Date(group.indexed_at).toLocaleString()}`}
              </span>
            </li>
          ))}
        </ul>
        {!!coverage?.extra_gaps && (
          <p className="text-sm text-gray-400">
            {t("workMemory.contextGaps", { count: coverage.extra_gaps })}
          </p>
        )}
        {!!coverage?.unknown_dates && (
          <p className="text-sm text-gray-400">
            {t("workMemory.unknownDates", { count: coverage.unknown_dates })}
          </p>
        )}
        {authorization && (
          <div
            aria-label={t("workMemory.authorizationReview")}
            className="rounded-lg border border-border p-3"
          >
            <p className="text-sm text-gray-200">
              {t("workMemory.authorizationCount", { count: authorization.plan.sessions })}
            </p>
            <ul className="mt-2 text-sm text-gray-400">
              {authorization.plan.groups.map((group) => (
                <li key={JSON.stringify([group.source, group.provider])}>
                  {group.source} · {group.provider} · {group.sessions}
                </li>
              ))}
            </ul>
            <button
              type="button"
              className="btn-primary mt-2"
              disabled={busy || !authorization.plan.groups.length}
              onClick={() => void control(authorization.action, authorization.plan.receipt)}
            >
              {t("workMemory.authorizationConfirm")}
            </button>
            <button
              type="button"
              className="btn-ghost mt-2"
              disabled={busy}
              onClick={() => setAuthorization(undefined)}
            >
              {t("common:cancel")}
            </button>
          </div>
        )}
        {clearing && <p className="text-sm text-gray-300">{t("workMemory.clearDescription")}</p>}
        <div className="flex flex-wrap gap-2">
          {unenrolled && (
            <button
              className="btn-primary"
              disabled={busy}
              onClick={() => void previewAuthorization("backfill")}
            >
              {t("workMemory.enable")}
            </button>
          )}
          {needsApproval && (
            <button
              className="btn-ghost"
              disabled={busy}
              onClick={() => void previewAuthorization("reauthorize")}
            >
              {t("workMemory.reauthorize")}
            </button>
          )}
          {active && (
            <button className="btn-ghost" disabled={busy} onClick={() => void control("pause")}>
              {t("workMemory.pause")}
            </button>
          )}
          {paused && (
            <button className="btn-ghost" disabled={busy} onClick={() => void control("resume")}>
              {t("workMemory.resume")}
            </button>
          )}
          {(active || paused) && (
            <button
              className="btn-ghost"
              disabled={busy}
              onClick={() => {
                if (clearing) void control("clear");
                else setClearing(true);
              }}
            >
              {t(clearing ? "workMemory.clearConfirm" : "workMemory.clear")}
            </button>
          )}
          {clearing && (
            <button className="btn-ghost" disabled={busy} onClick={() => setClearing(false)}>
              {t("common:cancel")}
            </button>
          )}
        </div>
        <details
          onToggle={(event) => {
            if (event.currentTarget.open) void loadExclusions();
          }}
        >
          <summary className="cursor-pointer text-sm text-gray-300">
            {t("workMemory.exclusions")}
          </summary>
          {directoryError && (
            <p role="alert" className="mt-2 text-sm text-red-300">
              {t("workMemory.failed")}
            </p>
          )}
          {directoryDraft !== undefined && (
            <form
              className="mt-2 flex flex-col gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                void saveExclusions();
              }}
            >
              <label className="text-sm text-gray-300">
                {t("workMemory.exclusionsHelp")}
                <textarea
                  rows={3}
                  className="input mt-1 w-full"
                  value={directoryDraft}
                  onChange={(event) => {
                    setDirectoryDraft(event.target.value);
                    setDirectorySaved(false);
                  }}
                />
              </label>
              <button className="btn-ghost self-start" disabled={busy}>
                {t("workMemory.saveExclusions")}
              </button>
              {directorySaved && (
                <p role="status" className="text-sm text-gray-300">
                  {t("workMemory.exclusionsSaved")}
                </p>
              )}
            </form>
          )}
        </details>
      </section>
    </div>
  );
}

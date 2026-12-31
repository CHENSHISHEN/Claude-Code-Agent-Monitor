/**
 * @file Work-item navigation, manual evidence decisions, timeline and handoff export.
 * @author Son Nguyen <hoangson091104@gmail.com>
 */

import { useEffect, useState, type FormEvent } from "react";
import { Link, useLocation, useSearchParams } from "react-router";
import { useTranslation } from "react-i18next";
import { api } from "../../lib/api";
import type {
  WorkAnchor,
  WorkExportSummary,
  WorkTimelineEntry,
  WorkItem,
  WorkItemDetail,
  WorkItemFields,
  WorkItemStatus,
  WorkLocation,
} from "../../lib/workMemoryTypes";

const STATES: WorkItemStatus[] = ["open", "active", "waiting", "review", "closed", "archived"];
const EMPTY: WorkItemFields = { title: "", objective: "", status: "open", tags: [], projects: [] };

export function originalUrl(location: WorkLocation) {
  const params = new URLSearchParams({
    tab: "conversation",
    message_id: location.message_id,
    agent_id: location.agent_id,
    revision: location.revision,
    source_identity: location.source_identity,
  });
  if (location.run_id) params.set("run_id", location.run_id);
  if (location.start !== null && location.end !== null) {
    params.set("start", String(location.start));
    params.set("end", String(location.end));
  }
  return `/sessions/${encodeURIComponent(location.session_id)}?${params}`;
}

export function WorkItems() {
  const { t } = useTranslation("dashboard");
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const shown = params.get("item") || "";
  const pendingAnchor = location.state?.anchor as WorkAnchor | undefined;
  const [selectedOnly, setSelectedOnly] = useState(Boolean(pendingAnchor?.span));
  const [query, setQuery] = useState("");
  const [project, setProject] = useState("");
  const [tag, setTag] = useState("");
  const [status, setStatus] = useState<WorkItemStatus | "">("");
  const [recent, setRecent] = useState("");
  const [results, setResults] = useState<WorkItem[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [detail, setDetail] = useState<WorkItemDetail>();
  const [draft, setDraft] = useState<WorkItemFields>(EMPTY);
  const [writing, setWriting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [revision, setRevision] = useState(0);
  const [target, setTarget] = useState("");
  const [chosen, setChosen] = useState<string[]>([]);
  const [splitTitle, setSplitTitle] = useState("");
  const [confirmation, setConfirmation] = useState<"merge" | "split" | "move">();
  const [format, setFormat] = useState<"md" | "json">("md");
  const [mode, setMode] = useState<"all" | "inputs" | "handoff">("all");
  const [exportPreview, setExportPreview] = useState<WorkExportSummary>();
  const [includeOriginal, setIncludeOriginal] = useState(false);
  const current = detail?.item.id === shown ? detail : undefined;

  function fail(error: unknown) {
    const code = error instanceof Error ? error.message : "";
    const keys: Record<string, string> = {
      ITEM_VERSION_CONFLICT: "conflict",
      ITEM_NOT_FOUND: "missing",
      ITEM_SCOPE_CONFLICT: "itemScopeConflict",
      EVIDENCE_CHANGED: "anchor.verifying",
      EVIDENCE_TOO_LARGE: "itemExportTooLarge",
      incomplete: "anchor.incomplete",
      EVIDENCE_NOT_FOUND: "missing",
      EXPLICIT_RESTORE_REQUIRED: "restoreRequired",
      verifying: "anchor.verifying",
      changed: "anchor.changed",
      ambiguous: "anchor.ambiguous",
      stale: "anchor.stale",
      unavailable: "anchor.unavailable",
    };
    setMessage(t("workMemory." + (keys[code] || "failed")));
  }

  useEffect(() => {
    const abort = new AbortController();
    setResults([]);
    setCursor(null);
    void api.workMemory.items
      .list({ q: query, project, tag, status: status || undefined, recent }, abort.signal)
      .then((page) => {
        if (!abort.signal.aborted) {
          setResults(page.items);
          setCursor(page.cursor);
        }
      })
      .catch(() => {
        if (!abort.signal.aborted) setMessage(t("workMemory.failed"));
      });
    return () => abort.abort();
  }, [query, project, tag, status, recent, revision, t]);

  useEffect(() => {
    const abort = new AbortController();
    setDetail(undefined);
    setChosen([]);
    setTarget("");
    setConfirmation(undefined);
    setExportPreview(undefined);
    setIncludeOriginal(false);
    if (shown) {
      void api.workMemory.items
        .detail(shown, 0, abort.signal)
        .then((data) => {
          if (!abort.signal.aborted) setDetail(data);
        })
        .catch(() => {
          if (!abort.signal.aborted) setMessage(t("workMemory.missing"));
        });
    }
    return () => abort.abort();
  }, [shown, revision, t]);

  function visit(id?: string) {
    setMessage("");
    setWriting(false);
    setParams({ view: "items", ...(id ? { item: id } : {}) }, { state: location.state });
  }

  async function act(action: () => Promise<void>) {
    setBusy(true);
    setMessage("");
    try {
      await action();
    } catch (error) {
      fail(error);
    } finally {
      setBusy(false);
    }
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    await act(async () => {
      const row =
        current && writing
          ? await api.workMemory.items.update(current.item.id, current.item.version, draft)
          : await api.workMemory.items.create(draft);
      visit(row.id);
      setRevision((old) => old + 1);
    });
  }

  async function correct(
    action: "decision" | "split" | "merge" | "move" | "undo",
    body: Record<string, unknown>
  ) {
    if (!current) return;
    await act(async () => {
      await api.workMemory.items.correct(current.item.id, current.item.version, action, body);
      setRevision((old) => old + 1);
    });
  }

  function startNew() {
    visit();
    setDraft(EMPTY);
    setWriting(true);
  }

  async function attach() {
    if (!current || !pendingAnchor) return;
    await act(async () => {
      await api.workMemory.items.link(current.item.id, current.item.version, {
        ...pendingAnchor,
        span: selectedOnly ? pendingAnchor.span : null,
      });
      setRevision((old) => old + 1);
      setMessage(t("workMemory.itemLinked"));
    });
  }

  async function exportItem(copy: boolean) {
    if (!current) return;
    await act(async () => {
      const file = await api.workMemory.items.export(
        current.item.id,
        copy ? "md" : format,
        copy ? "handoff" : mode,
        !copy && includeOriginal
      );
      setExportPreview(file.summary);
      setIncludeOriginal(false);
      if (copy) {
        await navigator.clipboard.writeText(file.content);
        setMessage(t("workMemory.itemCopied"));
        return;
      }
      const url = URL.createObjectURL(new Blob([file.content], { type: file.mime }));
      const link = document.createElement("a");
      link.href = url;
      link.download = file.filename;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
  }

  async function moreItems() {
    if (!cursor) return;
    await act(async () => {
      const page = await api.workMemory.items.list({
        q: query,
        project,
        tag,
        status: status || undefined,
        recent,
        cursor,
      });
      setResults((old) => [
        ...old,
        ...page.items.filter((item) => !old.some((entry) => entry.id === item.id)),
      ]);
      setCursor(page.cursor);
    });
  }

  async function moreEvidence() {
    if (!current || current.next === null) return;
    await act(async () => {
      const page = await api.workMemory.items.detail(current.item.id, current.next!);
      setDetail(
        page.item.version === current.item.version
          ? { ...page, timeline: [...current.timeline, ...page.timeline] }
          : page
      );
    });
  }

  async function moreMessages(entry: WorkTimelineEntry) {
    if (!current || entry.next_ref == null) return;
    await act(async () => {
      const page = await api.workMemory.items.evidence(current.item.id, entry.id, entry.next_ref!);
      const fresh = page.timeline[0];
      if (!fresh) return;
      setDetail((old) =>
        old?.item.id === page.item.id && old.item.version === page.item.version
          ? {
              ...old,
              timeline: old.timeline.map((stored) => {
                if (stored.id !== entry.id) return stored;
                if (fresh.status !== "ok") return fresh;
                return {
                  ...fresh,
                  location: stored.location,
                  messages: [...(stored.messages || []), ...(fresh.messages || [])],
                };
              }),
            }
          : old
      );
    });
  }

  const destination = results.find((item) => item.id === target);
  const controls = Boolean(current && !current.item.merged_into);
  const listText = (values: string[]) => values.join(", ");
  const parseList = (input: string) =>
    input
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean);

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold text-gray-100">{t("workMemory.items")}</h1>
        <Link className="btn-ghost" to="/work-memory">
          {t("workMemory.search")}
        </Link>
        <button className="btn-primary" type="button" onClick={startNew}>
          {t("workMemory.itemNew")}
        </button>
      </div>
      {message && (
        <p role="status" className="text-sm text-gray-300">
          {message}
        </p>
      )}
      <div className="grid gap-4 md:grid-cols-[minmax(14rem,21rem)_minmax(0,1fr)]">
        <aside className="space-y-3 rounded-lg border border-border bg-surface-1 p-4">
          <div className="grid gap-2">
            <input
              className="input"
              aria-label={t("workMemory.itemFilter")}
              placeholder={t("workMemory.itemFilter")}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <select
              className="input"
              aria-label={t("workMemory.itemStatus")}
              value={status}
              onChange={(e) => setStatus(e.target.value as WorkItemStatus | "")}
            >
              <option value="">{t("workMemory.itemAnyStatus")}</option>
              {STATES.map((state) => (
                <option key={state} value={state}>
                  {t("workMemory.itemStates." + state)}
                </option>
              ))}
            </select>
            <input
              className="input"
              aria-label={t("workMemory.itemProjects")}
              placeholder={t("workMemory.itemProjects")}
              value={project}
              onChange={(e) => setProject(e.target.value)}
            />
            <input
              className="input"
              aria-label={t("workMemory.itemTags")}
              placeholder={t("workMemory.itemTags")}
              value={tag}
              onChange={(e) => setTag(e.target.value)}
            />
            <label className="text-sm text-gray-400">
              {t("workMemory.itemRecent")}
              <input
                type="date"
                className="input mt-1 w-full"
                value={recent}
                onChange={(e) => setRecent(e.target.value)}
              />
            </label>
          </div>
          {!results.length && <p className="text-sm text-gray-400">{t("workMemory.itemEmpty")}</p>}
          <ul className="space-y-1">
            {results.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  aria-current={shown === item.id}
                  onClick={() => visit(item.id)}
                  className={`w-full rounded px-2 py-2 text-left text-sm ${shown === item.id ? "bg-accent/15 text-accent" : "text-gray-200 hover:bg-surface-2"}`}
                >
                  <span className="block break-words">{item.title}</span>
                  <span className="text-xs text-gray-400">
                    {t("workMemory.itemStates." + item.status)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {cursor && (
            <button
              type="button"
              className="btn-ghost"
              disabled={busy}
              onClick={() => void moreItems()}
            >
              {t("workMemory.more")}
            </button>
          )}
        </aside>

        <section className="min-w-0 space-y-4 rounded-lg border border-border bg-surface-1 p-4">
          {writing && (
            <form className="space-y-3" onSubmit={(e) => void save(e)}>
              <label className="block text-sm">
                {t("workMemory.itemTitle")}
                <input
                  className="input mt-1 w-full"
                  required
                  maxLength={240}
                  value={draft.title}
                  onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                />
              </label>
              <label className="block text-sm">
                {t("workMemory.itemObjective")}
                <textarea
                  className="input mt-1 w-full"
                  maxLength={12000}
                  rows={3}
                  value={draft.objective}
                  onChange={(e) => setDraft({ ...draft, objective: e.target.value })}
                />
              </label>
              <label className="block text-sm">
                {t("workMemory.itemStatus")}
                <select
                  className="input mt-1 w-full"
                  value={draft.status}
                  onChange={(e) => setDraft({ ...draft, status: e.target.value as WorkItemStatus })}
                >
                  {STATES.map((state) => (
                    <option key={state} value={state}>
                      {t("workMemory.itemStates." + state)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-sm">
                {t("workMemory.itemTags")}
                <input
                  className="input mt-1 w-full"
                  defaultValue={listText(draft.tags)}
                  onChange={(e) => setDraft({ ...draft, tags: parseList(e.target.value) })}
                />
              </label>
              <label className="block text-sm">
                {t("workMemory.itemProjects")}
                <input
                  className="input mt-1 w-full"
                  defaultValue={listText(draft.projects)}
                  onChange={(e) => setDraft({ ...draft, projects: parseList(e.target.value) })}
                />
              </label>
              <button className="btn-primary" disabled={busy}>
                {t("common:save")}
              </button>
              <button className="btn-ghost" type="button" onClick={() => setWriting(false)}>
                {t("common:cancel")}
              </button>
            </form>
          )}
          {!current && !writing && (
            <p className="text-sm text-gray-400">
              {t(pendingAnchor ? "workMemory.itemChooseLink" : "workMemory.itemChoose")}
            </p>
          )}
          {current && !writing && (
            <>
              <header>
                <h2 className="break-words text-lg font-semibold text-gray-100">
                  {current.item.title}
                </h2>
                <p className="whitespace-pre-wrap break-words text-sm text-gray-300">
                  {current.item.objective}
                </p>
                <p className="mt-2 text-sm text-gray-400">
                  {[
                    t("workMemory.itemStates." + current.item.status),
                    ...current.item.projects,
                    ...current.item.tags,
                  ].join(" · ")}
                </p>
                {controls && (
                  <button
                    type="button"
                    className="btn-ghost mt-2"
                    onClick={() => {
                      setDraft(current.item);
                      setWriting(true);
                    }}
                  >
                    {t("workMemory.itemEdit")}
                  </button>
                )}
                {current.item.merged_into && (
                  <button
                    className="btn-ghost mt-2"
                    type="button"
                    onClick={() => visit(current.item.merged_into!)}
                  >
                    {t("workMemory.itemMerged")}
                  </button>
                )}
              </header>

              {pendingAnchor && controls && (
                <div className="rounded border border-border p-3">
                  {pendingAnchor.span && (
                    <label className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={selectedOnly}
                        onChange={(e) => setSelectedOnly(e.target.checked)}
                      />
                      {t("workMemory.itemSelection")}
                    </label>
                  )}
                  <button
                    type="button"
                    className="btn-primary mt-2"
                    disabled={busy}
                    onClick={() => void attach()}
                  >
                    {t("workMemory.itemAttach")}
                  </button>
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                <select
                  className="input"
                  aria-label={t("workMemory.itemExport")}
                  value={format}
                  onChange={(e) => setFormat(e.target.value as "md" | "json")}
                >
                  <option value="md">Markdown</option>
                  <option value="json">JSON</option>
                </select>
                <select
                  className="input"
                  aria-label={t("workMemory.itemContent")}
                  value={mode}
                  onChange={(e) => {
                    setMode(e.target.value as "all" | "inputs" | "handoff");
                    setExportPreview(undefined);
                    setIncludeOriginal(false);
                  }}
                >
                  <option value="all">{t("workMemory.itemAll")}</option>
                  <option value="inputs">{t("workMemory.itemInputs")}</option>
                  <option value="handoff">{t("workMemory.itemHandoff")}</option>
                </select>
                <button
                  type="button"
                  className="btn-ghost"
                  disabled={busy}
                  onClick={() =>
                    void act(async () =>
                      setExportPreview(
                        await api.workMemory.items.previewExport(current.item.id, mode)
                      )
                    )
                  }
                >
                  {t("workMemory.itemPreviewExport")}
                </button>
                <button
                  type="button"
                  className="btn-ghost"
                  disabled={busy}
                  onClick={() => void exportItem(false)}
                >
                  {t("workMemory.itemExport")}
                </button>
                <button
                  type="button"
                  className="btn-ghost"
                  disabled={busy}
                  onClick={() => void exportItem(true)}
                >
                  {t("workMemory.itemCopy")}
                </button>
              </div>

              {exportPreview && (
                <div className="space-y-2 rounded border border-border p-3">
                  <p className="text-sm">
                    {t("workMemory.itemExportScope", {
                      sources: exportPreview.sources?.join(", ") || t("workMemory.itemAnyScope"),
                      providers:
                        exportPreview.providers?.join(", ") || t("workMemory.itemAnyScope"),
                    })}
                  </p>
                  <p className="text-sm">
                    {t("workMemory.itemExportSummary", { ...exportPreview })}
                  </p>
                  <p className="text-sm">{t("workMemory.itemSensitiveNotice")}</p>
                  {exportPreview.mode === mode && (
                    <label className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={includeOriginal}
                        onChange={(event) => setIncludeOriginal(event.target.checked)}
                      />
                      {t("workMemory.itemOriginalExport")}
                    </label>
                  )}
                </div>
              )}
              <h3 className="font-medium text-gray-100">{t("workMemory.itemTimeline")}</h3>
              {!current.timeline.length && (
                <p className="text-sm text-gray-400">{t("workMemory.itemNoEvidence")}</p>
              )}
              {current.timeline.map((entry) => (
                <article key={entry.id} className="space-y-2 rounded border border-border p-3">
                  <div className="flex flex-wrap items-center gap-2 text-sm text-gray-400">
                    {controls && entry.decision === "linked" && (
                      <input
                        type="checkbox"
                        aria-label={t("workMemory.itemPick")}
                        checked={chosen.includes(entry.id)}
                        onChange={(e) =>
                          setChosen(
                            e.target.checked
                              ? [...chosen, entry.id]
                              : chosen.filter((id) => id !== entry.id)
                          )
                        }
                      />
                    )}
                    <span>{t("workMemory.itemDecisions." + entry.decision)}</span>
                    {(entry.status !== "ok" || entry.incomplete) && entry.decision === "linked" && (
                      <span>
                        {t("workMemory.anchor." + (entry.incomplete ? "incomplete" : entry.status))}
                      </span>
                    )}
                    {entry.occurred_at && (
                      <time dateTime={entry.occurred_at}>
                        {new Date(entry.occurred_at).toLocaleString()}
                      </time>
                    )}
                    {entry.location && (
                      <Link
                        className="text-accent"
                        to={originalUrl(entry.location)}
                        state={{ workItemReturn: current.item.id }}
                      >
                        {t("workMemory.itemOriginal")}
                      </Link>
                    )}
                  </div>
                  {entry.provenance && (
                    <p className="whitespace-pre-wrap break-words text-xs text-gray-400">
                      {[
                        entry.source,
                        entry.provider,
                        t("workMemory.origin." + entry.provenance.origin),
                        entry.provenance.agent_id,
                        entry.provenance.parent_agent_id,
                        entry.provenance.run_id,
                        entry.provenance.orca_task_id,
                        entry.provenance.orca_dispatch_id,
                        entry.provenance.bot_template_id,
                        entry.provenance.bot_run_id,
                        ...(entry.provenance.orca_attempts || []).map((attempt) =>
                          [attempt.run_id, attempt.task_id, attempt.dispatch_id].join(" / ")
                        ),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  )}
                  {entry.messages?.map((message) => (
                    <div
                      key={message.message_id}
                      className="whitespace-pre-wrap break-words rounded bg-surface-2 p-2 text-sm"
                    >
                      <Link
                        className="block text-xs text-accent"
                        to={originalUrl(message)}
                        state={{ workItemReturn: current.item.id }}
                      >
                        {t("workMemory.origin." + message.origin)}
                      </Link>
                      {message.text}
                    </div>
                  ))}
                  {entry.next_ref != null && (
                    <button
                      type="button"
                      className="btn-ghost"
                      disabled={busy}
                      onClick={() => void moreMessages(entry)}
                    >
                      {t("workMemory.itemMoreMessages")}
                    </button>
                  )}
                  {controls && (
                    <div className="flex flex-wrap gap-2">
                      {(entry.decision === "linked" ? ["unlinked", "rejected"] : ["linked"]).map(
                        (decision) => (
                          <button
                            key={decision}
                            className="btn-ghost"
                            type="button"
                            disabled={busy}
                            onClick={() => void correct("decision", { ids: [entry.id], decision })}
                          >
                            {t("workMemory.itemActions." + decision)}
                          </button>
                        )
                      )}
                    </div>
                  )}
                </article>
              ))}
              {current.next !== null && (
                <button
                  className="btn-ghost"
                  type="button"
                  disabled={busy}
                  onClick={() => void moreEvidence()}
                >
                  {t("workMemory.more")}
                </button>
              )}

              {controls && (
                <div className="space-y-2 border-t border-border pt-3">
                  <label className="block text-sm">
                    {t("workMemory.itemDestination")}
                    <select
                      className="input mt-1 w-full"
                      value={target}
                      onChange={(e) => {
                        setTarget(e.target.value);
                        setConfirmation(undefined);
                      }}
                    >
                      <option value="">{t("workMemory.itemChoose")}</option>
                      {results
                        .filter((item) => item.id !== current.item.id && item.status !== "archived")
                        .map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.title}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label className="block text-sm">
                    {t("workMemory.itemSplitTitle")}
                    <input
                      className="input mt-1 w-full"
                      value={splitTitle}
                      onChange={(e) => {
                        setSplitTitle(e.target.value);
                        setConfirmation(undefined);
                      }}
                    />
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {(["move", "split", "merge"] as const).map((action) => (
                      <button
                        className="btn-ghost"
                        type="button"
                        key={action}
                        disabled={
                          busy ||
                          (action !== "split" && !destination) ||
                          (action !== "merge" && !chosen.length) ||
                          (action === "split" && !splitTitle.trim())
                        }
                        onClick={() => {
                          if (confirmation !== action) {
                            setConfirmation(action);
                            return;
                          }
                          void correct(
                            action,
                            action === "split"
                              ? { ids: chosen, title: splitTitle }
                              : {
                                  ids: chosen,
                                  target_id: destination?.id,
                                  target_version: destination?.version,
                                }
                          );
                        }}
                      >
                        {t("workMemory.itemActions." + action)}
                        {confirmation === action && ` · ${t("workMemory.authorizationConfirm")}`}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <details>
                <summary className="cursor-pointer text-sm">{t("workMemory.itemAudit")}</summary>
                {current.history.map((entry, index) => (
                  <div key={entry.id} className="flex items-center gap-2 text-sm text-gray-400">
                    <span>
                      {t("workMemory.itemActions." + entry.action)} ·{" "}
                      {new Date(entry.created_at).toLocaleString()}
                    </span>
                    {index === 0 && !entry.reversed_by && entry.action !== "undo" && (
                      <button
                        type="button"
                        className="btn-ghost"
                        disabled={busy}
                        onClick={() => void correct("undo", { change_id: entry.id })}
                      >
                        {t("workMemory.itemActions.undo")}
                      </button>
                    )}
                  </div>
                ))}
              </details>
            </>
          )}
        </section>
      </div>
    </div>
  );
}

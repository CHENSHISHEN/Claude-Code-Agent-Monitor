/**
 * @file Analysis authorization, progress and evidence review in Work Memory.
 * @author Son Nguyen <hoangson091104@gmail.com>
 */

import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { useTranslation } from "react-i18next";
import { api } from "../../lib/api";
import type {
  WorkAnalysisPreview,
  WorkAnalysisReview,
  WorkAnalysisStatus,
} from "../../lib/workMemoryTypes";
import { originalUrl } from "./WorkItems";

export function WorkAnalysis() {
  const { t } = useTranslation("dashboard");
  const label = (key: string) => t("workMemory.analysis." + key);
  const [status, setStatus] = useState<WorkAnalysisStatus>();
  const [preview, setPreview] = useState<WorkAnalysisPreview>();
  const [reviews, setReviews] = useState<WorkAnalysisReview[]>([]);
  const [selected, setSelected] = useState<Record<string, string>>({});
  const [fallback, setFallback] = useState<Record<string, { id: string; title: string }[]>>({});
  const [titles, setTitles] = useState<Record<string, string>>({});
  const paged = useRef(false);
  const [next, setNext] = useState<number | null>(null);
  const [model, setModel] = useState("local-rules-v1");
  const [daily, setDaily] = useState(100);
  const [batch, setBatch] = useState(12);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const stop = new AbortController();
    async function refresh() {
      try {
        const [progress, page] = await Promise.all([
          api.workMemory.analysis.status(stop.signal),
          paged.current ? Promise.resolve(null) : api.workMemory.analysis.reviews(0, stop.signal),
        ]);
        if (!stop.signal.aborted) {
          setStatus(progress);
          if (page && !paged.current) {
            setReviews(page.reviews);
            setNext(page.next);
          }
        }
      } catch {
        if (!stop.signal.aborted) setError(true);
      }
    }
    void refresh();
    const timer = window.setInterval(() => void refresh(), 2000);
    return () => {
      stop.abort();
      window.clearInterval(timer);
    };
  }, []);

  async function act(action: () => Promise<void>) {
    setBusy(true);
    setError(false);
    try {
      await action();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  async function review(entry: WorkAnalysisReview, action: "accept" | "reject") {
    await act(async () => {
      await api.workMemory.analysis.review(entry.id, {
        action,
        version: entry.version,
        item_id: action === "accept" ? selected[entry.id] || entry.item_id || undefined : undefined,
      });
      setReviews((old) =>
        old.map((row) =>
          row.id === entry.id
            ? { ...row, state: action === "accept" ? "accepted" : "rejected" }
            : row
        )
      );
    });
  }

  async function createItem(entry: WorkAnalysisReview) {
    await act(async () => {
      const result = await api.workMemory.analysis.review(entry.id, {
        action: "create",
        version: entry.version,
        title: titles[entry.id],
      });
      setReviews((old) =>
        old.map((row) =>
          row.id === entry.id
            ? { ...row, state: "accepted", item_id: result.item_id ?? row.item_id }
            : row
        )
      );
    });
  }

  const actions =
    status?.state === "running"
      ? status.counts.failed
        ? (["pause", "cancel", "retry"] as const)
        : (["pause", "cancel"] as const)
      : status?.state === "paused"
        ? (["resume", "cancel", "retry"] as const)
        : status?.state === "cancelled"
          ? (["resume", "retry"] as const)
          : [];
  return (
    <main className="mx-auto max-w-5xl space-y-5 p-4">
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold">{label("title")}</h1>
        <Link className="btn-ghost" to="/work-memory">
          {t("workMemory.title")}
        </Link>
        <Link className="btn-ghost" to="/work-memory?view=items">
          {t("workMemory.items")}
        </Link>
      </header>
      <p className="text-sm text-gray-400">{label("privacy")}</p>
      {error && <p role="alert">{label("error")}</p>}
      {status && (
        <section className="space-y-3 rounded border border-border p-4">
          <div role="status" className="flex flex-wrap gap-4 text-sm">
            <span>{label(status.state)}</span>
            <span>{label(status.mode)}</span>
            <span>
              {label("calls")} {status.used ?? "—"} / {status.daily_limit}
            </span>
            <span>
              {label("pending")} {status.pending}
            </span>
            {Object.entries(status.counts).map(([state, count]) => (
              <span key={state}>
                {label(state)} {count}
              </span>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            {actions.map((action) => (
              <button
                type="button"
                className="btn-ghost"
                key={action}
                disabled={busy}
                onClick={() =>
                  void act(async () => setStatus(await api.workMemory.analysis.control(action)))
                }
              >
                {label(action)}
              </button>
            ))}
            {status.state !== "running" && (
              <button
                type="button"
                className="btn-ghost"
                disabled={busy}
                onClick={() =>
                  void act(async () => {
                    setModel(status.model);
                    setDaily(status.daily_limit);
                    setBatch(status.batch_limit);
                    setPreview(await api.workMemory.analysis.preview());
                  })
                }
              >
                {label("preview")}
              </button>
            )}
          </div>
        </section>
      )}
      {preview && (
        <form
          className="space-y-3 rounded border border-border p-4"
          onSubmit={(e) => {
            e.preventDefault();
            void act(async () => {
              setStatus(
                await api.workMemory.analysis.configure({
                  receipt: preview.receipt,
                  model,
                  daily_limit: daily,
                  batch_limit: batch,
                })
              );
              setPreview(undefined);
            });
          }}
        >
          <h2 className="font-semibold">
            {label("preview")} · {preview.sessions}
          </h2>
          <ul className="space-y-1 text-sm">
            {preview.groups.map((group) => (
              <li key={group.source + group.provider}>
                {group.source} · {group.provider} · {group.sessions} {label("sessions")}
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-3">
            <label>
              {label("model")}{" "}
              <select className="input" value={model} onChange={(e) => setModel(e.target.value)}>
                {status?.models.map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
            </label>
            <label>
              {label("daily")}{" "}
              <input
                className="input w-24"
                required
                type="number"
                min="1"
                max="5000"
                value={daily}
                onChange={(e) => setDaily(Number(e.target.value))}
              />
            </label>
            <label>
              {label("batch")}{" "}
              <input
                className="input w-24"
                required
                type="number"
                min="1"
                max="100"
                value={batch}
                onChange={(e) => setBatch(Number(e.target.value))}
              />
            </label>
          </div>
          <button type="submit" className="btn-primary" disabled={busy || !preview.sessions}>
            {label("confirm")}
          </button>
        </form>
      )}
      <section className="space-y-2">
        <h2 className="font-semibold">{label("reviews")}</h2>
        {!reviews.length && <p className="text-sm text-gray-400">{label("empty")}</p>}
        {reviews.map((entry) => (
          <article key={entry.id} className="space-y-2 rounded border border-border p-3 text-sm">
            <p>
              {label(entry.state)} · {label(entry.reason)}
              {entry.reason === "ambiguous" ? null : ` · ${Math.round(entry.confidence * 100)}%`}
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <Link
                className="text-accent"
                to={originalUrl({
                  ...entry.evidence,
                  start: entry.evidence.span?.[0] ?? null,
                  end: entry.evidence.span?.[1] ?? null,
                })}
              >
                {t("workMemory.itemOriginal")}
              </Link>
              {entry.item_id && (
                <Link
                  className="text-accent"
                  to={"/work-memory?view=items&item=" + encodeURIComponent(entry.item_id)}
                >
                  {t("workMemory.items")}
                </Link>
              )}
            </div>
            {entry.state === "pending" && (
              <div className="flex flex-wrap gap-2">
                {entry.reason === "new_intent" && (
                  <label>
                    {t("workMemory.itemTitle")}
                    <input
                      className="input"
                      value={titles[entry.id] || ""}
                      maxLength={240}
                      onChange={(event) =>
                        setTitles((old) => ({ ...old, [entry.id]: event.target.value }))
                      }
                    />
                  </label>
                )}
                {entry.reason === "new_intent" && (
                  <button
                    type="button"
                    className="btn-ghost"
                    disabled={busy || !titles[entry.id]?.trim()}
                    onClick={() => void createItem(entry)}
                  >
                    {t("workMemory.itemNew")}
                  </button>
                )}
                {!entry.candidates.length && !fallback[entry.id] && (
                  <button
                    type="button"
                    className="btn-ghost"
                    disabled={busy}
                    onClick={() =>
                      void act(async () => {
                        const page = await api.workMemory.items.list({});
                        setFallback((old) => ({ ...old, [entry.id]: page.items }));
                      })
                    }
                  >
                    {label("candidate")}
                  </button>
                )}
                {(entry.candidates.length > 0 || fallback[entry.id]) && (
                  <select
                    aria-label={label("candidate")}
                    className="input"
                    value={selected[entry.id] || entry.item_id || ""}
                    onChange={(e) => setSelected((old) => ({ ...old, [entry.id]: e.target.value }))}
                  >
                    <option value="">{label("candidate")}</option>
                    {(entry.candidates.length ? entry.candidates : (fallback[entry.id] ?? [])).map(
                      (item) => (
                        <option key={item.id} value={item.id}>
                          {item.title}
                        </option>
                      )
                    )}
                  </select>
                )}
                <button
                  type="button"
                  className="btn-ghost"
                  disabled={busy || !(selected[entry.id] || entry.item_id)}
                  onClick={() => void review(entry, "accept")}
                >
                  {label("accept")}
                </button>
                <button
                  type="button"
                  className="btn-ghost"
                  disabled={busy}
                  onClick={() => void review(entry, "reject")}
                >
                  {label("reject")}
                </button>
              </div>
            )}
          </article>
        ))}
        {next !== null && (
          <button
            type="button"
            className="btn-ghost"
            disabled={busy}
            onClick={() =>
              void act(async () => {
                const alreadyPaged = paged.current;
                paged.current = true;
                try {
                  const page = await api.workMemory.analysis.reviews(next);
                  setReviews((old) => {
                    const combined = new Map(old.map((row) => [row.id, row]));
                    for (const row of page.reviews) combined.set(row.id, row);
                    return [...combined.values()];
                  });
                  setNext(page.next);
                } catch (error) {
                  paged.current = alreadyPaged;
                  throw error;
                }
              })
            }
          >
            {t("workMemory.more")}
          </button>
        )}
      </section>
    </main>
  );
}

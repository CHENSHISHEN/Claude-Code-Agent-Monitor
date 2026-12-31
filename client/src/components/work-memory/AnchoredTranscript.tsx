/**
 * @file Bounded original transcript evidence with exact message and text-range highlighting.
 * @author Son Nguyen <hoangson091104@gmail.com>
 */

import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router";
import { useTranslation } from "react-i18next";
import { api } from "../../lib/api";
import { useDataScope } from "../../lib/dataScope";
import type { OriginalContext } from "../../lib/workMemoryTypes";
import { MarkedText } from "./WorkMemory";

export function AnchoredTranscript({ sessionId }: { sessionId: string }) {
  const [scope] = useDataScope();
  const [params] = useSearchParams();
  return (
    <ScopedTranscript
      key={JSON.stringify([sessionId, scope, params.toString()])}
      sessionId={sessionId}
    />
  );
}

function ScopedTranscript({ sessionId }: { sessionId: string }) {
  const { t } = useTranslation("dashboard");
  const location = useLocation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const messageId = params.get("message_id") || "";
  const [page, setPage] = useState<OriginalContext>();
  const [failed, setFailed] = useState(false);
  const [paging, setPaging] = useState(false);
  const anchor = useRef<HTMLElement>(null);
  const request = useRef<AbortController>(null);
  const returned = location.state?.workMemoryReturn;
  const workItemReturn =
    typeof location.state?.workItemReturn === "string" ? location.state.workItemReturn : null;
  const back = returned?.day
    ? "/work-memory?day=" + encodeURIComponent(returned.day)
    : "/work-memory";

  useEffect(() => {
    const controller = new AbortController();
    const search = new URLSearchParams();
    for (const key of ["agent_id", "run_id", "revision", "source_identity", "start", "end"]) {
      if (params.has(key)) search.set(key, params.get(key)!);
    }
    search.set("around_message_id", messageId);
    void api.workMemory
      .context(sessionId, search, controller.signal)
      .then((data) => setPage(data))
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => {
      controller.abort();
      request.current?.abort();
    };
  }, [messageId, params, sessionId]);

  const status = page?.status;
  useEffect(() => {
    if (status === "ok") anchor.current?.scrollIntoView?.({ block: "center" });
  }, [status]);

  async function paginate(direction: "before" | "after") {
    if (page?.status !== "ok" || !page[direction]) return;
    const controller = new AbortController();
    request.current?.abort();
    request.current = controller;
    const search = new URLSearchParams({
      around_message_id: messageId,
      context_cursor: page[direction],
      direction,
      revision: page.revision,
      source_identity: page.source_identity,
    });
    for (const key of ["agent_id", "run_id"]) {
      if (params.has(key)) search.set(key, params.get(key)!);
    }
    setPaging(true);
    setFailed(false);
    try {
      const fresh = await api.workMemory.context(sessionId, search, controller.signal);
      if (fresh.status !== "ok") {
        setPage(fresh);
        return;
      }
      const merged =
        direction === "before"
          ? [...fresh.messages, ...page.messages]
          : [...page.messages, ...fresh.messages];
      setPage({
        ...page,
        messages: [...new Map(merged.map((message) => [message.message_id, message])).values()],
        [direction]: fresh[direction],
      });
    } catch {
      if (!controller.signal.aborted) setFailed(true);
    } finally {
      if (!controller.signal.aborted) setPaging(false);
    }
  }

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        {workItemReturn ? (
          <Link
            className="btn-ghost"
            to={"/work-memory?view=items&item=" + encodeURIComponent(workItemReturn)}
          >
            {t("workMemory.items")}
          </Link>
        ) : (
          <Link className="btn-ghost" to={back} state={{ query: returned?.query }}>
            {t("workMemory.back")}
          </Link>
        )}
        <Link className="btn-ghost" to="?tab=conversation">
          {t("workMemory.fullConversation")}
        </Link>
      </div>
      {failed && (
        <p role="alert" className="text-red-300">
          {t("workMemory.failed")}
        </p>
      )}
      {!page && !failed && <p role="status">{t("workMemory.loading")}</p>}
      {page && page.status !== "ok" && (
        <p role="status" className="text-gray-300">
          {t(`workMemory.anchor.${page.status}`)}
        </p>
      )}
      {page?.status === "ok" && (
        <>
          {page.before && (
            <button
              className="btn-ghost self-start"
              disabled={paging}
              onClick={() => void paginate("before")}
            >
              {t("workMemory.earlier")}
            </button>
          )}
          {page.messages.map((message) => (
            <article
              key={message.message_id}
              ref={message.message_id === messageId ? anchor : undefined}
              aria-current={message.message_id === messageId ? "true" : undefined}
              className={`rounded-lg border bg-surface-1 p-3 ${message.message_id === messageId ? "border-amber-300/70" : "border-border"}`}
            >
              <div className="mb-1 text-xs text-gray-400">
                {t(`workMemory.origin.${message.origin}`)}
                {message.timestamp && ` · ${new Date(message.timestamp).toLocaleString()}`}
              </div>
              <div
                data-original-text
                className="whitespace-pre-wrap break-words text-sm text-gray-100"
              >
                <MarkedText
                  text={message.text}
                  range={message.message_id === messageId ? page.range : null}
                />
              </div>
              <button
                type="button"
                className="btn-ghost mt-2"
                onMouseDown={(event) => event.preventDefault()}
                onClick={(event) => {
                  const field =
                    event.currentTarget.parentElement?.querySelector("[data-original-text]");
                  const selection = window.getSelection();
                  let span = message.message_id === messageId ? page.range : null;
                  if (field && selection?.rangeCount && !selection.isCollapsed) {
                    const picked = selection.getRangeAt(0);
                    if (
                      field.contains(picked.startContainer) &&
                      field.contains(picked.endContainer)
                    ) {
                      const prefix = document.createRange();
                      prefix.selectNodeContents(field);
                      prefix.setEnd(picked.startContainer, picked.startOffset);
                      const start = prefix.toString().length;
                      span = [start, start + picked.toString().length];
                    }
                  }
                  navigate("/work-memory?view=items", {
                    state: {
                      anchor: {
                        session_id: sessionId,
                        message_id: message.message_id,
                        revision: message.revision,
                        source_identity: page.source_identity,
                        agent_id: params.get("agent_id") || "main",
                        run_id: params.get("run_id"),
                        span,
                      },
                    },
                  });
                }}
              >
                {t("workMemory.itemAttach")}
              </button>
            </article>
          ))}
          {page.after && (
            <button
              className="btn-ghost self-start"
              disabled={paging}
              onClick={() => void paginate("after")}
            >
              {t("workMemory.later")}
            </button>
          )}
        </>
      )}
    </section>
  );
}

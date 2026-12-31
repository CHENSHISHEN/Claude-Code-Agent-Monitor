/**
 * @file Scoped evidence picker for ordinary session conversations.
 * @author Son Nguyen <hoangson091104@gmail.com>
 */

import { useState } from "react";
import { Link } from "react-router";
import { useTranslation } from "react-i18next";
import { api } from "../../lib/api";
import type { WorkEvidenceCandidate } from "../../lib/workMemoryTypes";
import { originalUrl } from "./WorkItems";

export function EvidenceCandidates({ sessionId }: { sessionId: string }) {
  const { t } = useTranslation("dashboard");
  const [hits, setHits] = useState<WorkEvidenceCandidate[]>();
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  async function load(next?: string) {
    setLoading(true);
    setFailed(false);
    try {
      const page = await api.workMemory.candidates(sessionId, next);
      setHits((current) => (next ? [...(current || []), ...page.hits] : page.hits));
      setCursor(page.cursor);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mb-3 space-y-2">
      <button
        type="button"
        className="btn-ghost"
        aria-expanded={Boolean(hits)}
        disabled={loading}
        onClick={() => (hits ? setHits(undefined) : void load())}
      >
        {t("workMemory.itemBrowseSession")}
      </button>
      {failed && <p role="alert">{t("workMemory.failed")}</p>}
      {hits && (
        <div className="space-y-2 rounded border border-border p-3">
          {!hits.length && <p>{t("workMemory.itemNoCandidates")}</p>}
          <ul className="space-y-1">
            {hits.map((hit) => (
              <li key={hit.position}>
                <Link className="text-accent" to={originalUrl({ ...hit, start: null, end: null })}>
                  {[
                    t("workMemory.origin." + hit.origin),
                    hit.agent_id,
                    hit.run_id,
                    hit.timestamp && new Date(hit.timestamp).toLocaleString(),
                    "#" + hit.position,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </Link>
              </li>
            ))}
          </ul>
          {cursor && (
            <button
              type="button"
              className="btn-ghost"
              disabled={loading}
              onClick={() => void load(cursor)}
            >
              {t("workMemory.more")}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

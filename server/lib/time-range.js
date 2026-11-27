/**
 * @file Shared parser for the optional `from`/`to` analytics time-window query
 * params. Accepts either full UTC ISO instants (used by the dashboard client,
 * which resolves the viewer's local day boundaries itself) or bare YYYY-MM-DD
 * dates (interpreted as server-local midnights, kept for API/CLI callers).
 * Returns `{ from, to }` UTC ISO strings (`to` exclusive), `null` when no
 * bound was supplied, or `undefined` when a value is malformed.
 * @author Son Nguyen <hoangson091104@gmail.com>
 */

"use strict";

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/;

/** Local-midnight Date for a YYYY-MM-DD day (null when unparseable). */
function localMidnight(day) {
  const d = new Date(`${day}T00:00:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** UTC ISO instant for one bound, or null when the value is unusable. */
function boundInstant(value, endOfDay) {
  if (ISO_RE.test(value)) {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  if (!DAY_RE.test(value)) return null;
  const d = localMidnight(value);
  if (!d) return null;
  return endOfDay ? new Date(d.getTime() + 86400000).toISOString() : d.toISOString();
}

/**
 * Parse `query.from`/`query.to` into UTC instants.
 * @returns {{from?: string, to?: string}|null|undefined} See file overview.
 */
function parseTimeRange(query) {
  const raw = (value) => (typeof value === "string" ? value.trim() : "");
  const fromDay = raw(query?.from);
  const toDay = raw(query?.to);
  if (!fromDay && !toDay) return null;
  const from = fromDay ? boundInstant(fromDay, false) : undefined;
  const to = toDay ? boundInstant(toDay, true) : undefined;
  if ((fromDay && !from) || (toDay && !to)) return undefined;
  const range = {};
  if (from) range.from = from;
  if (to) range.to = to;
  return range;
}

module.exports = { parseTimeRange };

/**
 * @file Recognizes common credential formats in Work Memory exports and selections.
 * @author Son Nguyen <hoangson091104@gmail.com>
 */

const SENSITIVE = [
  /-----BEGIN [^\n-]*PRIVATE KEY-----[\s\S]*?-----END [^\n-]*PRIVATE KEY-----/gi,
  /\b(Bearer|Basic)[ \t]+[A-Za-z0-9._~+\/=-]+/gi,
  /\b(?:(?:sk|pk)-(?:live-|test-)?|gh[pousr]_|github_pat_|xox[baprs]-)[A-Za-z0-9_-]{8,}\b/g,
  /(?:"|')?(?:api[_ -]?key|access[_ -]?token|client[_ -]?secret|password|credential)(?:"|')?[ \t]*[:=][ \t]*(?:"[^"\r\n]*"|'[^'\r\n]*'|[^\s,;<>]+)/gi,
  /[a-z][a-z0-9+.-]*:\/\/[^\s:@/]+:[^\s@/]+@/gi,
];

function redactText(text, stats, span = null) {
  const [start, end] = span || [0, text.length];
  const matches = SENSITIVE.flatMap((pattern) =>
    Array.from(text.matchAll(pattern), (match) => [match.index, match.index + match[0].length])
  ).filter(([left, right]) => left < end && right > start);
  matches.sort(([left], [right]) => left - right);
  let output = "";
  let position = start;
  for (const [left, right] of matches) {
    if (right <= position) continue;
    if (left >= position || position === start) {
      output += text.slice(position, Math.max(left, start)) + "[REDACTED]";
      stats.redactions++;
    }
    position = Math.min(end, right);
  }
  return output + text.slice(position, end);
}

function redact(value, stats) {
  if (typeof value === "string") return redactText(value, stats);
  if (Array.isArray(value)) return value.map((item) => redact(item, stats));
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, redact(item, stats)])
    );
  return value;
}

module.exports = { redact, redactText };

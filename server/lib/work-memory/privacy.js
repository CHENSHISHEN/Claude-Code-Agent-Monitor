/**
 * @file Work Memory project directory exclusions and enrollment checks.
 * @author Son Nguyen <hoangson091104@gmail.com>
 */

const path = require("node:path");

const SENSITIVE =
  /(?:^|\/)(?:\.ssh|\.gnupg|\.aws|\.kube|\.password-store|keychains|secrets|credentials)(?:\/|$)/i;

function canonicalDirectory(value) {
  if (typeof value !== "string" || !value.trim() || value.includes("\0")) return null;
  const slash = value.trim().replace(/\\/g, "/");
  if (/^[a-z]:\//i.test(slash)) {
    return path.win32.normalize(value.trim()).replace(/\\/g, "/").replace(/\/$/, "").toLowerCase();
  }
  if (slash.startsWith("/")) return path.posix.normalize(slash).replace(/\/$/, "") || "/";
  return null;
}

function canReadDirectory(cwd, exclusions) {
  const directory = canonicalDirectory(cwd);
  if (!directory) return exclusions.length === 0;
  if (SENSITIVE.test(directory)) return false;
  // Match case-insensitively on case-insensitive filesystems and conservatively
  // on case-sensitive ones, where case aliases must not bypass an exclusion.
  const key = directory.toLowerCase();
  return !exclusions.some((raw) => {
    const excluded = raw.toLowerCase();
    return excluded === "/" || key === excluded || key.startsWith(excluded + "/");
  });
}

function currentExclusions(db) {
  return db
    .prepare("SELECT directory FROM wm_excluded_directories ORDER BY directory")
    .pluck()
    .all();
}

module.exports = { canonicalDirectory, canReadDirectory, currentExclusions };

/**
 * @file Deployment policy for implicit transcript discovery and history reads.
 * @author Son Nguyen <hoangson091104@gmail.com>
 */

function automaticHistoryScansEnabled() {
  return process.env.DASHBOARD_AUTO_HISTORY_SCAN !== "0";
}

module.exports = { automaticHistoryScansEnabled };

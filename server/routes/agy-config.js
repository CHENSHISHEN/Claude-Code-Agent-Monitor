/**
 * @file Express router for the Antigravity (agy) config explorer: a read-only
 * overview of the local agy data home (settings.json, MCP servers, built-in
 * skills) backing the Agent Config page's agy tab.
 * @author Son Nguyen <hoangson091104@gmail.com>
 */

"use strict";

const { Router } = require("express");
const { readOverview } = require("../lib/agy-config-discovery");

const router = Router();

router.get("/overview", (_req, res) => {
  res.json(readOverview());
});

module.exports = router;

/**
 * @file Regression coverage for scoped dashboard overview and synthetic preview.
 * @author Son Nguyen <hoangson091104@gmail.com>
 */

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, expect, test, vi } from "vitest";
import { api } from "../../lib/api";
import type { WorkItem, WorkTrend, WorkLocation } from "../../lib/workMemoryTypes";
import { WorkOverview } from "./WorkOverview";
import { utcDay } from "./overview-model";

const today = utcDay(Date.now());
const item: WorkItem = {
  id: "overview-fixture",
  title: "Indexed release task",
  objective: "",
  tags: [],
  projects: ["UI reliability"],
  status: "waiting",
  updated_at: today + "T00:00:01Z",
  version: 1,
  merged_into: null,
};
const trend: WorkTrend = {
  series: [{ date: today, human_inputs: null, recorded_runs: 0 }],
  coverage: {
    groups: [
      {
        source: "local",
        provider: "claude",
        known: 1,
        paused: null,
        partial: 0,
        indexed: 0,
        gaps: 0,
        checking: 0,
        blocked: 0,
        excluded: 0,
        indexed_at: null,
      },
    ],
    extra_gaps: 0,
    unknown_dates: 0,
  },
  complete: false,
};
const location: WorkLocation = {
  session_id: "synthetic-overview",
  message_id: "wm1_00000000-0000-0000-0000-000000000001",
  revision: "a".repeat(64),
  source_identity: "b".repeat(64),
  agent_id: "main",
  run_id: null,
  start: 0,
  end: 8,
};

afterEach(() => vi.restoreAllMocks());

test("workspace dates do not refetch current queues or present unobserved activity as zero", async () => {
  vi.spyOn(api.workMemory, "overview").mockResolvedValue(trend);
  const list = vi.spyOn(api.workMemory.items, "list").mockImplementation(async (filters) => ({
    items: filters.status === "waiting" || filters.recent ? [item] : [],
    cursor: null,
  }));
  render(
    <MemoryRouter>
      <WorkOverview />
    </MemoryRouter>
  );
  const work = screen.getByRole("region", { name: "Current work" });
  await waitFor(() => expect(within(work).getByText("1")).toBeInTheDocument());
  expect(await screen.findByText(/Index disabled/)).toBeInTheDocument();
  expect(screen.getByText("Data is unavailable for this view.")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "7 days" }));
  expect(screen.getByRole("button", { name: "7 days" })).toHaveAttribute("aria-pressed", "true");
  expect(within(work).getByText("1")).toBeInTheDocument();
  await waitFor(() => expect(list.mock.calls.filter(([result]) => result.recent)).toHaveLength(2));
  expect(list.mock.calls.filter(([result]) => result.status)).toHaveLength(5);
  fireEvent.click(screen.getByRole("button", { name: "Agent runs" }));
  expect(screen.getByText("Data is unavailable for this view.")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Show example" }));
  expect(screen.queryByText(/Index disabled/)).not.toBeInTheDocument();
});

test("workspace context is read on demand and links only verified deduplicated originals", async () => {
  vi.spyOn(api.workMemory, "overview").mockResolvedValue(trend);
  vi.spyOn(api.workMemory.items, "list").mockResolvedValue({ items: [item], cursor: null });
  const detail = vi.spyOn(api.workMemory.items, "detail").mockResolvedValue({
    item,
    history: [],
    next: 15,
    timeline: [
      { id: "one", decision: "linked", status: "ok", location },
      { id: "same-session", decision: "linked", status: "ok", location },
      { id: "old", decision: "linked", status: "unavailable" },
      { id: "reject", decision: "rejected", status: "rejected" },
    ],
  });
  render(
    <MemoryRouter>
      <WorkOverview />
    </MemoryRouter>
  );
  const button = await screen.findByRole("button", {
    name: "Show context for Indexed release task",
  });
  expect(detail).not.toHaveBeenCalled();
  fireEvent.click(button);
  const original = await screen.findByRole("link", { name: "Open original 1" });
  expect(original.getAttribute("href")).toContain("source_identity=" + location.source_identity);
  expect(original.getAttribute("href")).toContain("start=0&end=8");
  expect(screen.queryByRole("link", { name: "Open original 2" })).toBeNull();
  expect(screen.getByText("1 evidence entries unavailable")).toBeInTheDocument();
});

test("explicit synthetic mode renders separate activity and Bot history without workspace requests", async () => {
  const overview = vi.spyOn(api.workMemory, "overview").mockResolvedValue(trend);
  const list = vi
    .spyOn(api.workMemory.items, "list")
    .mockResolvedValue({ items: [], cursor: null });
  render(
    <MemoryRouter initialEntries={["/?tab=overview&overview-data=sample"]}>
      <WorkOverview />
    </MemoryRouter>
  );
  expect(screen.getByText("Synthetic example · No workspace data")).toBeInTheDocument();
  expect(overview).not.toHaveBeenCalled();
  expect(list).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Bot runs" }));
  expect(screen.getByRole("button", { name: "Bot runs" })).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(screen.getByRole("button", { name: "View data table" }));
  const table = screen.getByRole("table", { name: "Work activity UTC" });
  expect(within(table).getAllByRole("row")).toHaveLength(15);
  fireEvent.click(screen.getByRole("button", { name: "7 days" }));
  expect(within(table).getAllByRole("row")).toHaveLength(8);
  expect(screen.getByText("Gateway audit")).toBeInTheDocument();
  expect(screen.queryByRole("link", { name: "Open prompts for this day" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Show workspace" }));
  await waitFor(() => expect(list).toHaveBeenCalled());
});

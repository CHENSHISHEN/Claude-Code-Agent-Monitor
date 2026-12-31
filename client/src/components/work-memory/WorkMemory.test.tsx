/**
 * @file Browser component regression for Work Memory search, exact anchoring and return navigation.
 * @author Son Nguyen <hoangson091104@gmail.com>
 */

import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { MemoryRouter, Route, Routes, useParams } from "react-router";
import { api } from "../../lib/api";
import { WorkMemory } from "./WorkMemory";
import { EvidenceCandidates } from "./EvidenceCandidates";
import { AnchoredTranscript } from "./AnchoredTranscript";
import type { OriginalContext, PromptHits } from "../../lib/workMemoryTypes";

const first = "wm1_00000000-0000-0000-0000-000000000001";
const second = "wm1_00000000-0000-0000-0000-000000000002";
const revision = "a".repeat(64);
const sourceIdentity = "b".repeat(64);
const coverage = { groups: [], extra_gaps: 0, unknown_dates: 0 };
const hits: PromptHits = {
  hits: [first, second].map((id, index) => ({
    message_id: id,
    session_id: "synthetic",
    session_name: index === 0 ? "First fixture" : "Second fixture",
    provider: "claude",
    source: "local",
    agent_id: "main",
    run_id: null,
    revision,
    source_identity: sourceIdentity,
    timestamp: null,
    excerpt: "继续 🎯",
    excerpt_range: [3, 5],
    range: [3, 5],
  })),
  cursor: null,
};

function RoutedConversation() {
  const { id } = useParams();
  return <AnchoredTranscript sessionId={id!} />;
}

afterEach(() => vi.restoreAllMocks());

test("a repeated prompt opens the selected original, pages its context and returns to search", async () => {
  vi.spyOn(api.workMemory, "status").mockResolvedValue(coverage);
  vi.spyOn(api.workMemory, "search").mockResolvedValue(hits);
  const page: OriginalContext = {
    status: "ok",
    message_id: second,
    revision,
    source_identity: sourceIdentity,
    range: [3, 5],
    before: first,
    after: null,
    messages: [
      {
        message_id: second,
        revision,
        role: "user",
        origin: "human",
        timestamp: null,
        text: "继续 🎯",
      },
    ],
  };
  const context = vi
    .spyOn(api.workMemory, "context")
    .mockResolvedValueOnce(page)
    .mockResolvedValueOnce({
      ...page,
      before: null,
      messages: [
        {
          message_id: first,
          revision,
          role: "user",
          origin: "human",
          timestamp: null,
          text: "Earlier evidence",
        },
      ],
    });

  render(
    <MemoryRouter initialEntries={["/work-memory"]}>
      <Routes>
        <Route path="/work-memory" element={<WorkMemory />} />
        <Route path="/sessions/:id" element={<RoutedConversation />} />
      </Routes>
    </MemoryRouter>
  );
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "🎯" } });
  fireEvent.click(screen.getByRole("button", { name: "Search" }));
  fireEvent.click(await screen.findByRole("link", { name: /Second fixture/ }));

  const original = await screen.findByRole("article");
  expect(original).toHaveAttribute("aria-current", "true");
  expect(within(original).getByText("🎯").tagName).toBe("MARK");
  expect(context.mock.calls[0]?.[0]).toBe("synthetic");
  const params = context.mock.calls[0]?.[1];
  expect(params?.get("around_message_id")).toBe(second);
  expect(params?.get("revision")).toBe(revision);
  expect(params?.get("start")).toBe("3");

  fireEvent.click(screen.getByRole("button", { name: "Earlier messages" }));
  await screen.findByText("Earlier evidence");
  expect(context.mock.calls[1]?.[1].get("context_cursor")).toBe(first);

  fireEvent.click(screen.getByRole("link", { name: "Back to Prompt search" }));
  expect(await screen.findByRole("link", { name: /Second fixture/ })).toBeInTheDocument();
  expect(screen.getByRole("textbox")).toHaveValue("🎯");
});

test("an ambiguous original is explicit and never jumps to another message", async () => {
  vi.spyOn(api.workMemory, "context").mockResolvedValue({ status: "ambiguous" });
  render(
    <MemoryRouter initialEntries={["/sessions/synthetic?tab=conversation&message_id=" + first]}>
      <Routes>
        <Route path="/sessions/:id" element={<RoutedConversation />} />
      </Routes>
    </MemoryRouter>
  );
  expect(await screen.findByText("This anchor is ambiguous.")).toBeInTheDocument();
  expect(screen.queryByRole("article")).toBeNull();
});

test("the item handoff copies only the server's scoped handoff export", async () => {
  const item = {
    id: "fixture-item",
    title: "Synthetic handoff",
    objective: "Fixture",
    status: "open" as const,
    tags: [],
    projects: [],
    version: 1,
    updated_at: "2026-02-01T09:00:00.000Z",
    merged_into: null,
  };
  vi.spyOn(api.workMemory.items, "list").mockResolvedValue({ items: [item], cursor: null });
  vi.spyOn(api.workMemory.items, "detail").mockResolvedValue({
    item,
    timeline: [],
    history: [],
    next: null,
  });
  const exported = vi.spyOn(api.workMemory.items, "export").mockResolvedValue({
    filename: "fixture.md",
    mime: "text/markdown",
    content: "# Scoped synthetic handoff\n",
    summary: {
      mode: "handoff",
      sources: null,
      providers: null,
      included: 1,
      missing: 0,
      incomplete: 0,
      redactions: 0,
    },
  });
  const writeText = vi.fn(async () => {});
  const previous = Object.getOwnPropertyDescriptor(navigator, "clipboard");
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
  try {
    render(
      <MemoryRouter initialEntries={["/work-memory?view=items&item=fixture-item"]}>
        <WorkMemory />
      </MemoryRouter>
    );
    fireEvent.click(await screen.findByRole("button", { name: "Copy handoff context" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Handoff context copied.");
    expect(exported).toHaveBeenCalledWith(item.id, "md", "handoff", false);
    expect(writeText).toHaveBeenCalledWith("# Scoped synthetic handoff\n");
  } finally {
    if (previous) Object.defineProperty(navigator, "clipboard", previous);
    else Reflect.deleteProperty(navigator, "clipboard");
  }
});

test("Conversation can browse Bot evidence and opens a source-stamped original", async () => {
  const candidates = vi.spyOn(api.workMemory, "candidates").mockResolvedValue({
    hits: [
      {
        session_id: "bot-session",
        message_id: first,
        revision,
        source_identity: sourceIdentity,
        agent_id: "synthetic-child",
        run_id: "synthetic-run",
        role: "user",
        origin: "bot",
        timestamp: null,
        position: 7,
      },
    ],
    cursor: null,
  });
  render(
    <MemoryRouter>
      <EvidenceCandidates sessionId="bot-session" />
    </MemoryRouter>
  );
  fireEvent.click(screen.getByRole("button", { name: "Browse evidence in this conversation" }));
  const link = await screen.findByRole("link", { name: /synthetic-child/ });
  expect(link).toHaveAttribute(
    "href",
    expect.stringContaining("source_identity=" + sourceIdentity)
  );
  expect(candidates).toHaveBeenCalledWith("bot-session", undefined);
});

test("the timeline restores a rejected snapshot through the explicit decision control", async () => {
  const item = {
    id: "recovery-fixture",
    title: "Synthetic Codex capture",
    objective: "",
    status: "open" as const,
    tags: [],
    projects: [],
    version: 7,
    updated_at: "2026-02-01T09:00:00Z",
    merged_into: null,
  };
  vi.spyOn(api.workMemory.items, "list").mockResolvedValue({ items: [item], cursor: null });
  const detail = vi.spyOn(api.workMemory.items, "detail");
  detail
    .mockResolvedValueOnce({
      item,
      history: [],
      next: null,
      timeline: [
        { id: "rejected-snapshot", status: "rejected", decision: "rejected" },
        { id: "muted-snapshot", status: "unavailable", decision: "unlinked" },
        { id: "old-capture", status: "incomplete", decision: "linked" },
      ],
    })
    .mockResolvedValue({
      item: { ...item, version: 8 },
      history: [],
      next: null,
      timeline: [
        { id: "rejected-snapshot", status: "ok", decision: "linked" },
        { id: "muted-snapshot", status: "unavailable", decision: "unlinked" },
      ],
    });
  const correct = vi.spyOn(api.workMemory.items, "correct").mockResolvedValue({});
  render(
    <MemoryRouter initialEntries={["/work-memory?view=items&item=recovery-fixture"]}>
      <WorkMemory />
    </MemoryRouter>
  );
  const rejected = (await screen.findByText("Rejected")).closest("article")!;
  expect(within(rejected).queryByRole("link")).toBeNull();
  expect(screen.getByText(/This turn is incomplete/)).toBeInTheDocument();
  fireEvent.click(within(rejected).getByRole("button", { name: "Restore" }));
  expect(correct).toHaveBeenCalledWith(item.id, 7, "decision", {
    ids: ["rejected-snapshot"],
    decision: "linked",
  });
  await waitFor(() => {
    expect(screen.queryByText(/This turn is incomplete/)).not.toBeInTheDocument();
    expect(screen.queryByText("Rejected")).not.toBeInTheDocument();
    expect(screen.getByText("Unlinked")).toBeInTheDocument();
    expect(screen.getByText("Linked")).toBeInTheDocument();
  });
});

test("analysis requests an explicit scope preview before enabling the local model", async () => {
  const initial = {
    state: "off" as const,
    mode: "initial" as const,
    model: "local-rules-v1",
    models: ["local-rules-v1"],
    daily_limit: 50,
    batch_limit: 5,
    used: 0,
    counts: {},
    pending: 0,
    external: false as const,
    scope: { sources: ["local"], providers: ["claude"] },
  };
  vi.spyOn(api.workMemory.analysis, "status").mockResolvedValue(initial);
  vi.spyOn(api.workMemory.analysis, "reviews").mockResolvedValue({ reviews: [], next: null });
  const preview = vi.spyOn(api.workMemory.analysis, "preview").mockResolvedValue({
    sessions: 2,
    groups: [{ source: "local", provider: "claude", sessions: 2, indexed: 2 }],
    receipt: "fixture-scope-receipt",
    external: false,
  });
  const configure = vi
    .spyOn(api.workMemory.analysis, "configure")
    .mockResolvedValue({ ...initial, state: "running" });
  render(
    <MemoryRouter initialEntries={["/work-memory?view=analysis"]}>
      <WorkMemory />
    </MemoryRouter>
  );
  fireEvent.click(await screen.findByRole("button", { name: "Review scope" }));
  expect(preview).toHaveBeenCalled();
  expect(configure).not.toHaveBeenCalled();
  expect(await screen.findByText("local · claude · 2 sessions")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Authorize and start" }));
  await waitFor(() =>
    expect(configure).toHaveBeenCalledWith({
      receipt: "fixture-scope-receipt",
      model: "local-rules-v1",
      daily_limit: 50,
      batch_limit: 5,
    })
  );
  expect(await screen.findByRole("button", { name: "Pause" })).toBeInTheDocument();
});

test("analysis polling preserves loaded review pages", async () => {
  const progress = {
    state: "running" as const,
    mode: "initial" as const,
    model: "local-rules-v1",
    models: ["local-rules-v1"],
    daily_limit: 100,
    batch_limit: 12,
    used: 1,
    counts: {},
    pending: 2,
    external: false as const,
    scope: { sources: null, providers: null },
  };
  const refreshStatus = vi.spyOn(api.workMemory.analysis, "status").mockResolvedValue(progress);
  const entry = (id: string, confirmed = false) => ({
    id,
    state: confirmed ? ("automatic" as const) : ("pending" as const),
    version: 1,
    reason: confirmed ? "explicit_reference" : "ambiguous",
    confidence: 0.98,
    item_id: null,
    candidates: [],
    evidence: {
      session_id: id,
      message_id: first,
      revision,
      source_identity: sourceIdentity,
      agent_id: "main",
      run_id: null,
    },
  });
  const pages = vi
    .spyOn(api.workMemory.analysis, "reviews")
    .mockImplementation(async (offset) =>
      offset
        ? { reviews: [entry("page-two-fixture", true)], next: null }
        : { reviews: [entry("page-one-fixture")], next: 50 }
    );
  const realInterval = window.setInterval;
  let refresh: (() => void) | undefined;
  vi.spyOn(window, "setInterval").mockImplementation((fn, ms, ...rest) => {
    if (ms === 2000 && typeof fn === "function") {
      refresh = () => fn(...rest);
      return realInterval(() => {}, 50000);
    }
    return realInterval(fn, ms, ...rest);
  });
  render(
    <MemoryRouter initialEntries={["/work-memory?view=analysis"]}>
      <WorkMemory />
    </MemoryRouter>
  );
  fireEvent.click(await screen.findByRole("button", { name: "More results" }));
  await waitFor(() =>
    expect(screen.getAllByRole("link", { name: "Open original message" })).toHaveLength(2)
  );
  await act(async () => {
    refresh?.();
  });
  expect(screen.getAllByRole("link", { name: "Open original message" })).toHaveLength(2);
  expect(pages).toHaveBeenCalledTimes(2);
  expect(screen.getByText("Pending review · Ambiguous")).toBeInTheDocument();
  expect(screen.getByText("Automatically linked · Explicit reference · 98%")).toBeInTheDocument();
  expect(screen.queryByText(/Ambiguous · (0|98)%/)).not.toBeInTheDocument();
  expect(refreshStatus).toHaveBeenCalledTimes(2);
  expect(pages).toHaveBeenCalledWith(50);
});

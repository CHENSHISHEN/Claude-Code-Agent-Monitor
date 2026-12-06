/**
 * @file SessionDetail.hookOnly.test.tsx
 * @description Tests the notice SessionDetail shows for a Codex session that
 * never persisted a rollout (`codex exec --ephemeral`). The server marks those
 * sessions `hook_only` in metadata; the page must explain the missing
 * transcript instead of showing the generic "transcript not found" warning.
 * @author Son Nguyen <hoangson091104@gmail.com>
 */
/*
 * GENERATED_MAINTAINER_REFERENCE:BEGIN
 *
 * AUTO-GENERATED MAINTAINER REFERENCE — DO NOT EDIT THIS BLOCK BY HAND.
 * It is derived from the current TypeScript AST and repository-area contracts.
 * Regenerate after structural edits so imports, exports, landmarks, and checks stay current.
 *
 * **Module:** client/src/pages/__tests__/SessionDetail.hookOnly.test.tsx
 * **Area:** client test
 * **Responsibility:**
 * Tests the notice SessionDetail shows for a Codex session that never persisted a rollout (`codex
 * exec --ephemeral`). The server marks those sessions `hook_only` in metadata; the page must
 * explain the missing transcript instead of showing the generic "transcript not found" warning.
 *
 * ## Architectural boundary
 * - Protects an observable client contract using Vitest and, for UI, Testing Library semantics.
 * - The test should fail for a meaningful production regression, not for harmless implementation
 *   rearrangement.
 * - Mocks isolate unavailable boundaries; they should not replace the behavior that the test claims
 *   to prove.
 *
 * ## Local dependency edges
 * - `../../components/conversation/toolStyle` — repository-local contract consumed by this module;
 *   review its exports before changing assumptions here.
 * - `../../lib/eventBus` — repository-local contract consumed by this module; review its exports
 *   before changing assumptions here.
 * - `../../lib/types` — repository-local contract consumed by this module; review its exports
 *   before changing assumptions here.
 * - `../SessionDetail` — repository-local contract consumed by this module; review its exports
 *   before changing assumptions here.
 *
 * ## Package dependency edges
 * - `@testing-library/react` — external package boundary; keep usage within the installed version
 *   and the repository's existing adapter patterns.
 * - `react-router` — external package boundary; keep usage within the installed version and the
 *   repository's existing adapter patterns.
 * - `vitest` — external package boundary; keep usage within the installed version and the
 *   repository's existing adapter patterns.
 *
 * ## Top-level implementation landmarks
 * - `agent` (variable) — top-level declaration that helps orient code review and focused test
 *   selection.
 * - `harnessBoundaryEvents` (variable) — top-level declaration that helps orient code review and
 *   focused test selection.
 * - `harnessEvents` (variable) — top-level declaration that helps orient code review and focused
 *   test selection.
 * - `harnessMessages` (variable) — top-level declaration that helps orient code review and focused
 *   test selection.
 * - `makeSession` (function) — top-level declaration that helps orient code review and focused test
 *   selection.
 * - `mockSession` (variable) — top-level declaration that helps orient code review and focused test
 *   selection.
 * - `NOTICE` (variable) — top-level declaration that helps orient code review and focused test
 *   selection.
 * - `recordedEvent` (function) — top-level declaration that helps orient code review and focused
 *   test selection.
 * - `renderPage` (function) — top-level declaration that helps orient code review and focused test
 *   selection.
 * - `sessionAgents` (variable) — top-level declaration that helps orient code review and focused
 *   test selection.
 *
 * ## Named test contracts
 * - `adds live Hook evidence to an existing call without creating another invocation` — executable
 *   behavior named by this suite; preserve the observable contract or update the test with
 *   rationale.
 * - `attaches hooks and approval by callId without duplicating calls or breaking ReAct` —
 *   executable behavior named by this suite; preserve the observable contract or update the test
 *   with rationale.
 * - `branches simultaneous tools, joins observations, and links nested subagents without cycles` —
 *   executable behavior named by this suite; preserve the observable contract or update the test
 *   with rationale.
 * - `classifies tools by purpose across provider namespaces` — executable behavior named by this
 *   suite; preserve the observable contract or update the test with rationale.
 * - `collapses parallel command records into a counted DAG node and reveals them in Tools` —
 *   executable behavior named by this suite; preserve the observable contract or update the test
 *   with rationale.
 * - `compacts tool results without losing dependencies or mutating the source graph` — executable
 *   behavior named by this suite; preserve the observable contract or update the test with
 *   rationale.
 * - `explains the missing transcript when the session is hook-only` — executable behavior named by
 *   this suite; preserve the observable contract or update the test with rationale.
 * - `extends the live DAG after a session event while retaining its prior nodes` — executable
 *   behavior named by this suite; preserve the observable contract or update the test with
 *   rationale.
 * - `filters the DAG by action purpose and failure while preserving its topology` — executable
 *   behavior named by this suite; preserve the observable contract or update the test with
 *   rationale.
 * - `keeps reply turns in one DAG and opens commands within their turn` — executable behavior named
 *   by this suite; preserve the observable contract or update the test with rationale.
 * - `keeps uncorrelated events explicit, deduplicates hook-only results and recovers Codex raw MCP names`
 *   — executable behavior named by this suite; preserve the observable contract or update the test
 *   with rationale.
 * - `preserves overlapping events without callIds as unknown annotations instead of double counting`
 *   — executable behavior named by this suite; preserve the observable contract or update the test
 *   with rationale.
 * - `recovers the actual turn input and reply from hooks when transcript records are missing` —
 *   executable behavior named by this suite; preserve the observable contract or update the test
 *   with rationale.
 * - `renders a directed sequence with one model node per streamed response` — executable behavior
 *   named by this suite; preserve the observable contract or update the test with rationale.
 * - `retains subagent hook evidence and distinguishes synthetic harness events from Hooks` —
 *   executable behavior named by this suite; preserve the observable contract or update the test
 *   with rationale.
 * - `SessionDetail - hook-only Codex sessions` — executable behavior named by this suite; preserve
 *   the observable contract or update the test with rationale.
 * - `shows only allowlisted request/context evidence and never treats it as sandbox execution` —
 *   executable behavior named by this suite; preserve the observable contract or update the test
 *   with rationale.
 * - `shows rollout policy declarations on their model and tool nodes without claiming isolation` —
 *   executable behavior named by this suite; preserve the observable contract or update the test
 *   with rationale.
 * - `shows skill names and MCP provenance independently of file-reading purpose` — executable
 *   behavior named by this suite; preserve the observable contract or update the test with
 *   rationale.
 * - `stays quiet for an ordinary session backed by a rollout` — executable behavior named by this
 *   suite; preserve the observable contract or update the test with rationale.
 * - `tolerates metadata that is absent or unparseable` — executable behavior named by this suite;
 *   preserve the observable contract or update the test with rationale.
 *
 * ## Area invariants
 * - Name the user-visible or contract-level behavior in each test title so failures explain the
 *   regression.
 * - Query rendered UI by role, accessible name, or meaningful text before reaching for
 *   implementation selectors.
 * - Reset mocks, timers, globals, storage, and DOM state so execution order cannot change outcomes.
 * - Await asynchronous rendering and user interactions instead of relying on arbitrary sleeps.
 * - Keep fixtures minimal but structurally realistic, including provider and source fields used by
 *   production branches.
 * - Assert important negative behavior when duplicate events, stale responses, or absent data are
 *   the known risk.
 * - Avoid snapshots for volatile values unless serializers normalize them and review remains
 *   readable.
 * - Exercise keyboard and accessibility behavior for controls whose semantics matter beyond visual
 *   output.
 * - Do not assert internal hook state when the same contract can be observed through rendered
 *   output or callbacks.
 * - When fixing a regression, prove the test fails on the broken implementation before accepting
 *   the fix.
 *
 * ## Change-review checklist
 * - Read the file header and this generated index before changing code; both describe the intended
 *   ownership boundary.
 * - Trace every local import listed here to distinguish data contracts from presentation helpers
 *   and avoid circular dependencies.
 * - Search every exported symbol before changing its signature; callers may live in tests, route
 *   components, desktop code, or MCP wiring.
 * - Keep observable behavior stable unless the task explicitly requests a behavior change and
 *   includes regression coverage.
 * - Prefer the repository's existing helpers and types over parallel abstractions that encode the
 *   same contract twice.
 * - Keep failure behavior explicit: recoverable local failures should degrade visibly without
 *   hiding actionable diagnostics.
 * - Preserve deterministic ordering for lists, maps, serialized values, snapshots, and generated
 *   output where this module participates.
 * - Treat identifiers, API paths, event names, translation keys, and persisted field names as
 *   compatibility surfaces.
 * - Update the truthful file overview when the module's responsibility changes; never let the
 *   header become historical fiction.
 * - Run the narrowest relevant test first, then the area gate, then the full repository
 *   verification before merging.
 *
 * ## Focused validation
 * - Run `npm run test:client` and resolve failures before widening the verification scope.
 * - Run `npm run typecheck:client` and resolve failures before widening the verification scope.
 * - Run `npm run verify` and resolve failures before widening the verification scope.
 *
 * ## Reference maintenance
 * - Regenerate all tracked references with `node scripts/maintain-typescript-docs.ts --write` .
 * - Check this module without writing via
 *   `node scripts/maintain-typescript-docs.ts --check client/src/pages/__tests__/SessionDetail.hookOnly.test.tsx`
 *   .
 * - Prove existing-file edits are comments/trivia only with
 *   `node scripts/verify-typescript-comment-only.ts origin/master` .
 * - Review the regenerated diff: generated structure is evidence, not a substitute for
 *   understanding runtime behavior.
 *
 * GENERATED_MAINTAINER_REFERENCE:END
 */

/* =============================================================================
 * TEST_CONTRACT_GUIDE — executable-specification map (documentation only)
 * =============================================================================
 * Path: `client/src/pages/__tests__/SessionDetail.hookOnly.test.tsx`
 *
 * Scope
 * Tests the notice SessionDetail shows for a Codex session that never persisted a rollout (`codex
 * exec --ephemeral`). The server marks those sessions `hook_only` in metadata; the page must explain
 * the missing transcript instead of showing the generic "transcript not found" warning.
 *
 * Subjects and collaborators
 * - `../SessionDetail` — local module imported by this suite.
 * - `../../lib/types` — local module imported by this suite.
 *
 * Harness and isolation
 * - Vitest supplies suite lifecycle, spies, mocks, and assertions; every case must be
 *   order-independent.
 * - React Testing Library drives the rendered UI through accessible roles, labels, and user-visible
 *   text.
 * - `MemoryRouter` provides deterministic navigation without coupling the suite to browser history.
 * - Realtime inputs are simulated locally so connection timing and event ordering stay reproducible.
 * - Mock boundary: `../../lib/api`.
 * - Mock boundary: `../../lib/eventBus`.
 *
 * Suite groups
 * - `SessionDetail - hook-only Codex sessions`
 *
 * Protected behavior
 * - explains the missing transcript when the session is hook-only
 * - stays quiet for an ordinary session backed by a rollout
 * - tolerates metadata that is absent or unparseable
 *
 * Maintenance rules
 * - Keep assertions at observable boundaries: rendered output, public return values, emitted events, or
 *   wire payloads.
 * - When behavior changes intentionally, update the matching case title and this map in the same
 *   review.
 * - Prefer one reason for failure per case; shared setup may remove noise but must not hide the state
 *   under test.
 * - Reset spies, fake timers, storage, and singleton subscriptions so reruns and shuffled execution
 *   remain stable.
 * - Add regression coverage beside the narrowest existing group that expresses the affected user or API
 *   contract.
 * - Query the UI by role or accessible name first; test IDs are reserved for structure with no semantic
 *   selector.
 * - Keep client fixtures aligned with `lib/types.ts` and server response shapes so mocks do not mask
 *   contract drift.
 *
 * Verification
 * - Run `npm run test:client` and `npm run typecheck:client` after changing this area.
 * - The repository-wide `npm run verify` gate also checks headers, formatting, server tests, and client
 *   tests.
 * ============================================================================= */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import {
  SessionDetail,
  buildHarnessGraph,
  compactHarnessGraph,
  overviewHarnessGraph,
  buildHarnessSteps,
} from "../SessionDetail";
import { eventBus } from "../../lib/eventBus";
import { mcpForTool, purposeForTool } from "../../components/conversation/toolStyle";
import type { Agent, DashboardEvent, Session, TranscriptMessage } from "../../lib/types";

let mockSession: Session;
let harnessMessages: TranscriptMessage[] = [];
let harnessEvents: DashboardEvent[] = [];
let harnessBoundaryEvents: DashboardEvent[] | undefined;

const agent: Agent = {
  id: "codex:sess-ephemeral",
  session_id: "sess-ephemeral",
  name: "Codex",
  type: "main",
  subagent_type: null,
  status: "completed",
  task: null,
  current_tool: null,
  started_at: "2026-08-26T10:00:00.000Z",
  ended_at: "2026-08-26T10:00:09.000Z",
  updated_at: "2026-08-26T10:00:09.000Z",
  parent_agent_id: null,
  metadata: null,
};
let sessionAgents = [agent];

vi.mock("../../lib/api", () => ({
  api: {
    sessions: {
      get: vi.fn(() =>
        Promise.resolve({
          session: mockSession,
          agents: sessionAgents,
          events: [] as DashboardEvent[],
        })
      ),
      transcripts: vi.fn(() => Promise.resolve({ transcripts: [] })),
      transcript: vi.fn(() => Promise.resolve({ messages: harnessMessages, has_more: false })),
      stats: vi.fn(() =>
        Promise.resolve({
          session_id: "sess-ephemeral",
          total_events: 0,
          events_by_type: [],
          tools_used: [],
          error_count: 0,
          first_event_at: null,
          last_event_at: null,
          agents: { total: 1, main: 1, subagent: 0, compaction: 0, by_status: {} },
          subagent_types: [],
          tokens: {
            input_tokens: 0,
            output_tokens: 0,
            cache_read_tokens: 0,
            cache_write_tokens: 0,
          },
        })
      ),
    },
    pricing: { sessionCost: vi.fn(() => Promise.resolve({ total_cost: 0, breakdown: [] })) },
    events: {
      list: vi.fn((query?: { event_type?: string[] }) => {
        const events =
          harnessBoundaryEvents && !query?.event_type?.includes("PreToolUse")
            ? harnessBoundaryEvents
            : harnessEvents;
        return Promise.resolve({
          events,
          limit: 50,
          offset: 0,
          total: events.length,
        });
      }),
      facets: vi.fn(() => Promise.resolve({ event_types: [], tool_names: [] })),
    },
  },
}));

vi.mock("../../lib/eventBus", () => ({ eventBus: { subscribe: vi.fn(() => () => {}) } }));

function makeSession(metadata: string | null): Session {
  return {
    id: "sess-ephemeral",
    name: "Reply only PASS",
    status: "completed",
    cwd: "/private/tmp",
    model: "gpt-5.6-sol",
    provider: "codex",
    started_at: "2026-08-26T10:00:00.000Z",
    ended_at: "2026-08-26T10:00:09.000Z",
    metadata,
  } as Session;
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={["/sessions/sess-ephemeral"]}>
      <Routes>
        <Route path="/sessions/:id" element={<SessionDetail />} />
      </Routes>
    </MemoryRouter>
  );
}

const NOTICE = /reconstructed from lifecycle hooks/i;

describe("SessionDetail - hook-only Codex sessions", () => {
  beforeEach(() => {
    mockSession = makeSession(null);
    sessionAgents = [agent];
    harnessMessages = [];
    harnessEvents = [];
    harnessBoundaryEvents = undefined;
  });

  it("explains the missing transcript when the session is hook-only", async () => {
    mockSession = makeSession(JSON.stringify({ provider: "codex", hook_only: true }));
    renderPage();
    await waitFor(() => expect(screen.getByText(NOTICE)).toBeInTheDocument());
    expect(screen.getByText(/codex exec --ephemeral/i)).toBeInTheDocument();
  });

  it("stays quiet for an ordinary session backed by a rollout", async () => {
    mockSession = makeSession(JSON.stringify({ provider: "codex" }));
    renderPage();
    await screen.findByTestId("agent-tree");
    expect(screen.queryByText(NOTICE)).not.toBeInTheDocument();
  });

  it("tolerates metadata that is absent or unparseable", async () => {
    mockSession = makeSession("{not json");
    renderPage();
    await screen.findByTestId("agent-tree");
    expect(screen.queryByText(NOTICE)).not.toBeInTheDocument();
  });

  it("renders a directed sequence with one model node per streamed response", async () => {
    const at = (second: number) => `2026-08-26T10:00:0${second}.000Z`;
    harnessMessages = [
      {
        type: "user",
        sender: "user",
        timestamp: at(1),
        content: [{ type: "text", text: "Read the file" }],
      },
      {
        type: "assistant",
        timestamp: at(2),
        model_call_id: "model-1",
        content: [{ type: "thinking" }],
      },
      {
        type: "assistant",
        timestamp: at(3),
        model_call_id: "model-1",
        content: [{ type: "tool_use", id: "tool-1", name: "Read" }],
      },
      {
        type: "user",
        sender: "tool",
        timestamp: at(4),
        content: [{ type: "tool_result", id: "tool-1", is_error: true }],
      },
      {
        type: "assistant",
        timestamp: at(5),
        model_call_id: "model-2",
        content: [{ type: "text", text: "Done" }],
      },
    ];
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Harness flow" }));
    fireEvent.click(await screen.findByRole("tab", { name: "ReAct / loops" }));
    const react = screen.getByRole("tabpanel", { name: "ReAct / loops" });
    expect(react.querySelectorAll('[data-detail-kind="model"]')).toHaveLength(2);
    expect(react.querySelector('[data-batch-number="1"]')).toHaveTextContent("1 total calls");
    expect(react).toHaveTextContent("ReAct ↻ 1");
    fireEvent.click(screen.getByRole("tab", { name: "Failures" }));
    const failures = screen.getByRole("tabpanel", { name: "Failures" });
    expect(failures.querySelectorAll('[data-detail-kind="toolCall"]')).toHaveLength(1);
    expect(failures.querySelector('[data-tool-failures="1"]')).toHaveTextContent("1 failed");
  });

  it("filters the DAG by action purpose and failure while preserving its topology", async () => {
    const call = (id: string, name: string, second: number): TranscriptMessage[] => {
      const timestamp = (s: number) => `2026-08-26T10:00:${String(s).padStart(2, "0")}.000Z`;
      return [
        {
          type: "assistant",
          timestamp: timestamp(second),
          model_call_id: id,
          content: [{ type: "tool_use", id, name, input: { command: `command ${id}` } }],
        },
        {
          type: "user",
          sender: "tool",
          timestamp: timestamp(second + 1),
          content: [{ type: "tool_result", id, is_error: id === "two" }],
        },
      ];
    };
    harnessMessages = [
      ...call("one", "Bash", 1),
      ...call("two", "functions.exec_command", 3),
      ...call("read", "Read", 5),
      ...call("three", "Bash", 7),
      ...call("patch", "functions.apply_patch", 9),
      ...call("edit", "Edit", 11),
    ];
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Harness flow" }));
    const graph = await screen.findByRole("region", { name: "Execution DAG" });
    fireEvent.click(screen.getByRole("tab", { name: "Sandbox / permissions" }));
    const permissions = screen.getByRole("tabpanel", { name: "Sandbox / permissions" });
    expect(permissions.querySelectorAll('[data-detail-kind="toolCall"]')).toHaveLength(6);
    const categories = screen.getByRole("group", { name: "Action categories" });
    fireEvent.click(within(categories).getByRole("button", { name: "Command execution" }));
    expect(permissions.querySelectorAll('[data-detail-kind="toolCall"]')).toHaveLength(3);
    expect(permissions).not.toHaveTextContent("Read");
    fireEvent.click(within(categories).getByRole("button", { name: "All actions" }));
    fireEvent.click(screen.getByRole("tab", { name: "Failures" }));
    expect(
      screen.getByRole("tabpanel", { name: "Failures" }).querySelector('[data-tool-failures="1"]')
    ).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Execution DAG" })).toBe(graph);
  });

  it("branches simultaneous tools, joins observations, and links nested subagents without cycles", () => {
    const step = (
      key: string,
      kind: "model" | "toolCall" | "toolResult",
      callId?: string,
      modelId?: string
    ) => ({ key, kind, timestamp: null, callId, modelId });
    const child = { ...agent, id: "child", type: "subagent" as const, parent_agent_id: agent.id };
    const grandchild = { ...child, id: "grandchild", parent_agent_id: "child" };
    const graph = buildHarnessGraph(
      [
        step("reason", "model", undefined, "m1"),
        step("a", "toolCall", "a", "m1"),
        step("b", "toolCall", "b", "m1"),
        step("ob", "toolResult", "b"),
        step("oa", "toolResult", "a"),
        step("next", "model", undefined, "m2"),
      ],
      [agent, grandchild, child],
      "main"
    );
    expect(graph.edges.filter((edge) => edge.from === "reason").map((edge) => edge.to)).toEqual([
      "a",
      "b",
    ]);
    expect(
      graph.edges
        .filter((edge) => edge.to === "next")
        .map((edge) => edge.from)
        .sort()
    ).toEqual(["oa", "ob"]);
    expect(graph.edges).toContainEqual(expect.objectContaining({ from: "b", to: "ob" }));
    expect(graph.edges).toContainEqual(
      expect.objectContaining({ from: "agent:child", to: "agent:grandchild", kind: "delegate" })
    );
    const columns = new Map(graph.nodes.map((node) => [node.key, node.column]));
    for (const edge of graph.edges)
      expect(columns.get(edge.from)!).toBeLessThan(columns.get(edge.to)!);
    expect(graph.nodes.find((node) => node.key === "next")?.iteration).toBe(1);
  });

  it("extends the live DAG after a session event while retaining its prior nodes", async () => {
    vi.mocked(eventBus.subscribe).mockClear();
    harnessMessages = [
      {
        line: 1,
        type: "assistant",
        timestamp: "2026-08-26T10:00:00Z",
        model_call_id: "live-model-1",
        content: [{ type: "tool_use", id: "live-first", name: "Read" }],
      },
    ];
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Harness flow" }));
    const graph = await screen.findByRole("region", { name: "Execution DAG" });
    fireEvent.click(screen.getByRole("tab", { name: "Sandbox / permissions" }));
    const permissions = screen.getByRole("tabpanel", { name: "Sandbox / permissions" });
    expect(permissions.querySelectorAll('[data-detail-kind="toolCall"]')).toHaveLength(1);
    harnessMessages = [
      ...harnessMessages,
      {
        line: 2,
        type: "user",
        sender: "tool",
        timestamp: "2026-08-26T10:00:01Z",
        content: [{ type: "tool_result", id: "live-first" }],
      },
      {
        line: 3,
        type: "assistant",
        timestamp: "2026-08-26T10:00:02Z",
        model_call_id: "live-model-2",
        content: [{ type: "tool_use", id: "live-next", name: "Edit" }],
      },
    ];
    act(() => {
      for (const [handler] of vi.mocked(eventBus.subscribe).mock.calls)
        handler({ type: "new_event", data: { session_id: "sess-ephemeral" } } as Parameters<
          typeof handler
        >[0]);
    });
    await waitFor(
      () => expect(permissions.querySelectorAll('[data-detail-kind="toolCall"]')).toHaveLength(2),
      { timeout: 2000 }
    );
    expect(permissions.querySelector('[data-detail-id="group:message-1-0"]')).toBeInTheDocument();
    expect(within(graph).getByRole("region", { name: "Other tools 2" })).toHaveTextContent(
      "Batch 2"
    );
  });

  it("collapses parallel command records into a counted DAG node and reveals them in Tools", async () => {
    harnessMessages = [
      {
        type: "assistant",
        timestamp: "2026-08-26T10:00:00Z",
        model_call_id: "batch",
        content: Array.from({ length: 12 }, (_, index) => ({
          type: "tool_use" as const,
          id: `cmd-${index}`,
          name: index % 2 ? "functions.exec_command" : "Bash",
          input: { command: `echo ${index}` },
        })),
      },
      {
        type: "user",
        sender: "tool",
        timestamp: "2026-08-26T10:00:01Z",
        content: Array.from({ length: 12 }, (_, index) => ({
          type: "tool_result" as const,
          id: `cmd-${index}`,
          is_error: index === 2,
        })),
      },
    ];
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Harness flow" }));
    const graph = await screen.findByRole("region", { name: "Execution DAG" });
    expect(graph.querySelectorAll('[data-node-kind="toolCall"]')).toHaveLength(0);
    expect(within(graph).getByRole("region", { name: "Bash / commands 12" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Tools" }));
    expect(screen.getByRole("region", { name: "Execution DAG" })).toBe(graph);
    const panel = screen.getByRole("tabpanel", { name: "Tools" });
    expect(panel).toHaveTextContent("12 command calls");
    expect(panel).toHaveTextContent("1 failed");
    const summary = within(panel).getByText("Command execution");
    fireEvent.click(summary);
    expect(within(panel).getAllByRole("button")).toHaveLength(12);
    fireEvent.click(screen.getByRole("tab", { name: "All actions" }));
    expect(await screen.findByRole("region", { name: "Execution DAG" })).toBeInTheDocument();
  });

  it("keeps reply turns in one DAG and opens commands within their turn", async () => {
    const at = (second: number) => `2026-08-26T10:00:0${second}Z`;
    sessionAgents = [
      agent,
      {
        ...agent,
        id: "first-child",
        type: "subagent",
        parent_agent_id: agent.id,
        started_at: at(3),
      },
      {
        ...agent,
        id: "next-child",
        type: "subagent",
        parent_agent_id: agent.id,
        started_at: at(5),
      },
    ];
    const prompt = (second: number, text: string): TranscriptMessage => ({
      type: "user",
      timestamp: at(second),
      content: [{ type: "text", text }],
    });
    const command = `printf '${"x".repeat(200)} done'`;
    harnessMessages = [
      prompt(0, "First request"),
      {
        type: "assistant",
        timestamp: at(1),
        model_call_id: "batch-one",
        content: [
          { type: "tool_use", id: "file-one", name: "Read", input: { file_path: "notes.md" } },
          { type: "tool_use", id: "search-one", name: "Grep", input: { pattern: "fixture" } },
          { type: "tool_use", id: "cmd-one", name: "Bash", input: { command: "echo first" } },
        ],
      },
      {
        type: "user",
        timestamp: at(2),
        content: [{ type: "tool_result", id: "file-one" }],
      },
      {
        type: "assistant",
        timestamp: at(3),
        model_call_id: "batch-two",
        content: [
          { type: "text", text: "First answer only" },
          { type: "tool_use", id: "cmd-two", name: "functions.exec_command", input: { command } },
        ],
      },
      prompt(4, "Second request"),
      {
        type: "assistant",
        timestamp: at(5),
        model_call_id: "last-model",
        content: [{ type: "text", text: "Final answer" }],
      },
      {
        type: "user",
        sender: "tool",
        timestamp: at(6),
        content: [{ type: "tool_result", id: "cmd-two", is_error: true }],
      },
    ];
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Harness flow" }));
    const rail = await screen.findByRole("slider", { name: "Reply turns" });
    const graph = screen.getByRole("region", { name: "Execution DAG" });
    const first = within(graph).getByRole("region", { name: "Turn 1 / 2" });
    const second = within(graph).getByRole("region", { name: "Turn 2 / 2" });
    expect(rail).toHaveAttribute("aria-valuenow", "2");
    expect(second).toHaveAttribute("aria-current", "true");
    const firstRoot = first.querySelector("[data-turn-conversation]")!;
    const secondRoot = second.querySelector("[data-turn-conversation]")!;
    expect(firstRoot).toHaveTextContent("First request");
    expect(firstRoot).toHaveTextContent("First answer only");
    expect(secondRoot).toHaveTextContent("Second request");
    expect(secondRoot).toHaveTextContent("Final answer");
    expect(secondRoot).not.toHaveTextContent("First answer only");
    fireEvent.click(firstRoot);
    expect(screen.getByRole("region", { name: "Execution evidence" })).toHaveTextContent(
      "First answer only"
    );
    fireEvent.click(screen.getByRole("tab", { name: "Tools" }));
    expect(second).toHaveAttribute("aria-current", "true");
    expect(first.querySelector('[data-batch-pane="commands"] button')).toHaveAttribute(
      "data-harness-highlight",
      "match"
    );
    expect(secondRoot).toHaveAttribute("data-harness-highlight", "muted");
    expect(second).toHaveTextContent("Second request");
    expect(second.querySelector('[data-node-id="agent:next-child"]')).toBeInTheDocument();
    expect(second.querySelector('[data-node-id="agent:first-child"]')).not.toBeInTheDocument();
    expect(within(second).getByRole("region", { name: "Model response" })).toHaveTextContent(
      "Model steps 1"
    );
    expect(first).toHaveTextContent("First request");
    expect(first.querySelector('[data-node-id="agent:first-child"]')).toBeInTheDocument();
    expect(first.querySelector('[data-node-id="agent:next-child"]')).not.toBeInTheDocument();
    expect(graph.querySelectorAll('[data-edge-kind="turn-order"]')).toHaveLength(1);
    fireEvent.keyDown(rail, { key: "Home" });
    expect(rail).toHaveAttribute("aria-valuenow", "1");
    expect(first).toHaveAttribute("aria-current", "true");
    const response = within(first).getByRole("region", { name: "Model response" });
    expect(response).toHaveTextContent("Model steps 2");
    expect(response).toHaveTextContent("1 failed");
    const tools = within(response).getByRole("region", { name: "Other tools 2" });
    const commands = within(response).getByRole("region", { name: "Bash / commands 2" });
    expect(tools).toHaveTextContent("notes.md");
    expect(commands).not.toHaveTextContent("notes.md");
    expect(commands).toHaveTextContent("echo first");
    expect(within(response).queryByRole("combobox")).not.toBeInTheDocument();
    expect(tools.querySelector('[data-batch-number="1"]')).toHaveTextContent("3 total calls");
    expect(commands.querySelector('[data-batch-number="1"]')).toHaveTextContent("3 total calls");
    const edges = [...graph.querySelectorAll("[data-edge-kind]")];
    const nodes = [...graph.querySelectorAll("[data-node-id]")];
    fireEvent.click(within(commands).getByRole("button", { name: /exec_command/ }));
    expect(screen.getByRole("region", { name: "Execution evidence" })).toHaveTextContent(command);
    fireEvent.click(screen.getByRole("tab", { name: "ReAct / loops" }));
    const react = screen.getByRole("tabpanel", { name: "ReAct / loops" });
    expect(react.querySelector('[data-batch-number="1"]')).toHaveTextContent("3 total calls");
    expect(react.querySelector('[data-batch-number="2"]')).toHaveTextContent("ReAct");
    for (const name of [
      "Tools",
      "Subagents",
      "Hooks",
      "Skills",
      "MCP",
      "Sandbox / permissions",
      "Approvals",
      "Harness events",
      "Failures",
      "All actions",
    ]) {
      fireEvent.click(screen.getByRole("tab", { name }));
      expect(screen.getByRole("region", { name: "Execution DAG" })).toBe(graph);
      expect([...graph.querySelectorAll("[data-node-id]")]).toEqual(nodes);
      expect([...graph.querySelectorAll("[data-edge-kind]")]).toEqual(edges);
    }
    fireEvent.keyDown(rail, { key: "End" });
    expect(rail).toHaveAttribute("aria-valuenow", "2");
    expect(second).toHaveAttribute("aria-current", "true");
    expect(graph).toContainElement(first);
    fireEvent.click(screen.getByRole("tab", { name: "ReAct / loops" }));
    expect(screen.getByRole("tabpanel", { name: "ReAct / loops" })).toHaveTextContent(
      "0 total calls"
    );
    expect(screen.queryByRole("region", { name: "Execution evidence" })).not.toBeInTheDocument();
    fireEvent.scroll(graph, { target: { scrollTop: 0 } });
    expect(rail).toHaveAttribute("aria-valuenow", "1");
    expect(screen.getByRole("tabpanel", { name: "ReAct / loops" })).toHaveTextContent(
      "3 total calls"
    );
  });

  it("recovers the actual turn input and reply from hooks when transcript records are missing", async () => {
    harnessMessages = [
      {
        type: "assistant",
        timestamp: "2026-08-26T10:00:01Z",
        content: [],
      },
    ];
    harnessBoundaryEvents = [
      recordedEvent(4, "Stop", {
        prompt_id: "recovered-input",
        last_assistant_message: "Recorded reply",
      }),
      recordedEvent(3, "UserPromptSubmit", { prompt: "A later turn", prompt_id: "later-input" }),
      {
        ...recordedEvent(2, "UserPromptSubmit", {
          prompt: "Recovered input",
          prompt_id: "recovered-input",
        }),
        summary: "User prompt submitted",
      },
    ];
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Harness flow" }));
    const graph = await screen.findByRole("region", { name: "Execution DAG" });
    const roots = graph.querySelectorAll("[data-turn-conversation]");
    expect(roots).toHaveLength(3);
    expect(roots[0]).toHaveTextContent("Input not loaded");
    expect(roots[1]).toHaveTextContent("Recovered input");
    expect(roots[1]).toHaveTextContent("Recorded reply");
    expect(roots[1]).not.toHaveTextContent("User prompt submitted");
    expect(roots[2]).toHaveTextContent("A later turn");
    expect(roots[2]).not.toHaveTextContent("Recorded reply");
  });

  it("compacts tool results without losing dependencies or mutating the source graph", () => {
    const step = (
      key: string,
      kind: "model" | "toolCall" | "toolResult",
      callId?: string,
      modelId?: string
    ) => ({
      key,
      kind,
      timestamp: null,
      callId,
      modelId,
      tool: kind === "model" ? undefined : "Bash",
    });
    const full = buildHarnessGraph(
      [
        step("model1", "model", undefined, "m1"),
        step("c1", "toolCall", "c1", "m1"),
        step("c2", "toolCall", "c2", "m1"),
        step("r1", "toolResult", "c1"),
        step("r2", "toolResult", "c2"),
        step("model2", "model", undefined, "m2"),
      ],
      [agent],
      "main"
    );
    const before = JSON.stringify(full);
    const compact = compactHarnessGraph(full);
    const beforeOverview = JSON.stringify(compact);
    const overview = overviewHarnessGraph(compact);
    expect(JSON.stringify(compact)).toBe(beforeOverview);
    expect(overview.nodes.some((node) => node.kind === "toolCall")).toBe(false);
    expect(overview.edges).toContainEqual(
      expect.objectContaining({ from: "model1", to: "model2", kind: "react" })
    );

    expect(JSON.stringify(full)).toBe(before);
    const group = compact.nodes.find((node) => node.callCount === 2)!;
    expect(group.members).toHaveLength(4);
    expect(compact.edges).toContainEqual(
      expect.objectContaining({ from: "model1", to: group.key })
    );
    expect(compact.edges).toContainEqual(
      expect.objectContaining({ from: group.key, to: "model2", kind: "react" })
    );
    const levels = new Map(compact.nodes.map((node) => [node.key, node.column]));
    for (const edge of compact.edges)
      expect(levels.get(edge.from)!).toBeLessThan(levels.get(edge.to)!);
  });

  it("classifies tools by purpose across provider namespaces", () => {
    expect(
      [
        "mcp__filesystem__read_file",
        "Grep",
        "WebFetch",
        "mcp__playwright__browser_navigate",
        "tools.update_plan",
        "spawn_agent",
        "functions.multi_tool_use.parallel",
        "load_skill",
        "AskUserQuestion",
        "ScheduleWakeup",
        "mcp__custom__unknown",
        "custom_tool",
      ].map(purposeForTool)
    ).toEqual([
      "read",
      "search",
      "web",
      "browser",
      "plan",
      "agent",
      "parallel",
      "skill",
      "interaction",
      "schedule",
      "mcp",
      "other",
    ]);
    expect(mcpForTool("mcp__filesystem__read_file")).toEqual({
      server: "filesystem",
      method: "read_file",
    });
    expect(mcpForTool("functions.mcp__playwright__browser_navigate")).toEqual({
      server: "playwright",
      method: "browser_navigate",
    });
    expect(mcpForTool("functions.exec_command")).toBeUndefined();
  });

  it("shows skill names and MCP provenance independently of file-reading purpose", async () => {
    harnessMessages = [
      {
        type: "assistant",
        timestamp: "2026-08-26T10:00:01Z",
        model_call_id: "m1",
        content: [
          { type: "tool_use", id: "skill", name: "Skill", input: { skill: "review-changes" } },
          {
            type: "tool_use",
            id: "mcp",
            name: "mcp__filesystem__read_file",
            input: { path: "/tmp/example" },
          },
        ],
      },
    ];
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Harness flow" }));
    const graph = await screen.findByRole("region", { name: "Execution DAG" });
    fireEvent.click(screen.getByRole("tab", { name: "Sandbox / permissions" }));
    const calls = screen
      .getByRole("tabpanel", { name: "Sandbox / permissions" })
      .querySelectorAll('[data-detail-kind="toolCall"]');
    expect(calls).toHaveLength(2);
    expect(calls[0]).toHaveTextContent("review-changes");
    expect(calls[1]).toHaveTextContent("filesystem / read_file");
    fireEvent.click(screen.getByRole("tab", { name: "MCP" }));
    const mcpTab = screen.getByRole("tab", { name: "MCP" });
    expect(mcpTab).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("status")).toHaveTextContent("Matches 1");
    expect(screen.getByRole("button", { name: "Locate matches" })).toBeEnabled();
    const model = within(graph).getByRole("region", { name: "Model response" });
    expect(model).toHaveAttribute("data-harness-highlight", "match");
    const skill = within(model).getByRole("button", { name: /review-changes/ });
    const mcp = within(model).getByRole("button", { name: /mcp__filesystem/ });
    expect(skill).toHaveAttribute("data-harness-highlight", "muted");
    expect(mcp).toHaveAttribute("data-harness-highlight", "match");
    expect(screen.getByRole("tabpanel", { name: "MCP" })).not.toHaveTextContent("review-changes");
    fireEvent.click(
      screen.getByRole("tabpanel", { name: "MCP" }).querySelector('[data-detail-kind="toolCall"]')!
    );
    const details = screen.getByRole("region", { name: "Execution evidence" });
    expect(within(details).getByText("filesystem")).toBeInTheDocument();
    expect(within(details).getByText("read_file")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Skills" }));
    expect(skill).toHaveAttribute("data-harness-highlight", "match");
    expect(mcp).toHaveAttribute("data-harness-highlight", "muted");
    fireEvent.click(
      screen
        .getByRole("tabpanel", { name: "Skills" })
        .querySelector('[data-detail-kind="toolCall"]')!
    );
    expect(screen.getByRole("region", { name: "Execution evidence" })).toHaveTextContent(
      "Skill requested; activation unknown"
    );
    expect(screen.getByRole("region", { name: "Execution evidence" })).toHaveTextContent(
      "No Hook event recorded for this node."
    );
    fireEvent.click(screen.getByRole("tab", { name: "Approvals" }));
    expect(screen.getByRole("status")).toHaveTextContent("No matching records in this turn.");
    expect(model).toHaveAttribute("data-harness-highlight", "muted");
    expect(screen.queryByRole("button", { name: "Locate matches" })).not.toBeInTheDocument();
  });

  it("attaches hooks and approval by callId without duplicating calls or breaking ReAct", async () => {
    harnessMessages = [
      {
        type: "assistant",
        timestamp: "2026-08-26T10:00:01Z",
        model_call_id: "m1",
        content: [{ type: "tool_use", id: "one", name: "Bash" }],
      },
      {
        type: "user",
        sender: "tool",
        timestamp: "2026-08-26T10:00:04Z",
        content: [{ type: "tool_result", id: "one" }],
      },
      {
        type: "assistant",
        timestamp: "2026-08-26T10:00:05Z",
        model_call_id: "m2",
        content: [{ type: "text", text: "Done" }],
      },
    ];
    harnessEvents = [
      recordedEvent(4, "PostToolUseFailure", { tool_use_id: "one" }),
      recordedEvent(3, "PostToolUse", { tool_use_id: "one" }),
      recordedEvent(2, "PermissionRequest", { tool_use_id: "one" }),
      recordedEvent(1, "PreToolUse", { tool_use_id: "one" }),
    ];
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Harness flow" }));
    await screen.findByRole("region", { name: "Execution DAG" });
    fireEvent.click(screen.getByRole("tab", { name: "Sandbox / permissions" }));
    const permissions = screen.getByRole("tabpanel", { name: "Sandbox / permissions" });
    expect(permissions.querySelectorAll('[data-detail-kind="toolCall"]')).toHaveLength(1);
    expect(permissions.querySelectorAll('[data-tool-failures="1"]')).toHaveLength(1);
    expect(permissions.querySelectorAll('[data-detail-kind="toolResult"]')).toHaveLength(0);
    fireEvent.click(screen.getByRole("tab", { name: "ReAct / loops" }));
    expect(screen.getByRole("tabpanel", { name: "ReAct / loops" })).toHaveTextContent("ReAct ↻ 1");
    fireEvent.click(screen.getByRole("tab", { name: "Hooks" }));
    const call = screen
      .getByRole("tabpanel", { name: "Hooks" })
      .querySelector('[data-detail-kind="toolCall"]')!;
    fireEvent.click(call);
    const details = screen.getByRole("region", { name: "Execution evidence" });
    expect(details).toHaveTextContent("#1 · PreToolUse · Hook");
    expect(details).toHaveTextContent("#2 · PermissionRequest · Hook");
    expect(details).toHaveTextContent("custom Hook command execution and outcome are unknown");
    expect(details).toHaveTextContent("#3 · PostToolUse · Hook");
    expect(details).toHaveTextContent("#4 · PostToolUseFailure · Hook");
    fireEvent.click(screen.getByRole("tab", { name: "Approvals" }));
    fireEvent.click(
      screen
        .getByRole("tabpanel", { name: "Approvals" })
        .querySelector('[data-detail-kind="approval"]')!
    );
    expect(screen.getByRole("region", { name: "Execution evidence" })).toHaveTextContent(
      "Approval requested; the decision is not recorded."
    );
    const built = buildHarnessGraph(
      buildHarnessSteps(harnessMessages, harnessEvents),
      [agent],
      "main"
    );
    const approval = built.nodes.find((node) => node.kind === "approval")!;
    expect(built.edges).toContainEqual(
      expect.objectContaining({ from: "message-0-0", to: approval.key })
    );
    for (const edge of built.edges) {
      expect(built.nodes.find((node) => node.key === edge.from)!.column).toBeLessThan(
        built.nodes.find((node) => node.key === edge.to)!.column
      );
    }
  });

  it("shows only allowlisted request/context evidence and never treats it as sandbox execution", async () => {
    harnessMessages = [
      {
        type: "assistant",
        timestamp: "2026-08-26T10:00:01Z",
        content: [
          {
            type: "tool_use",
            id: "one",
            name: "functions.exec_command",
            input: {
              sandbox_permissions: "require_escalated",
              sandbox_mode: "workspace-write",
              dangerouslyDisableSandbox: false,
              env: { API_KEY: "private-fixture" },
            },
          },
        ],
      },
    ];
    harnessEvents = [
      recordedEvent(1, "PreToolUse", {
        tool_use_id: "one",
        permission_mode: "acceptEdits",
        sandbox_policy: { type: "workspace-write", secret: "private-fixture" },
        tool_input: {
          sandbox_permissions: "require_escalated",
          network_access: "private-fixture",
          token: "private-fixture",
        },
        env: { TOKEN: "private-fixture" },
      }),
    ];
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Harness flow" }));
    await screen.findByRole("region", { name: "Execution DAG" });
    fireEvent.click(screen.getByRole("tab", { name: "Sandbox / permissions" }));
    fireEvent.click(screen.getByRole("tab", { name: "Sandbox / permissions" }));
    fireEvent.click(
      screen
        .getByRole("tabpanel", { name: "Sandbox / permissions" })
        .querySelector('[data-detail-kind="toolCall"]')!
    );
    const details = screen.getByRole("region", { name: "Execution evidence" });
    expect(details).toHaveTextContent("Requested parameters (not proof of execution)");
    expect(details).toHaveTextContent("sandbox_permissions: require_escalated");
    expect(details).toHaveTextContent("sandbox_mode: workspace-write");
    expect(details).toHaveTextContent("dangerouslyDisableSandbox: false");
    expect(details).toHaveTextContent("permission_mode: acceptEdits");
    expect(details).toHaveTextContent(
      "Sandbox execution not recorded; effective isolation is unknown."
    );
    expect(details).toHaveTextContent("network_access: Unknown");
    expect(document.body).not.toHaveTextContent("private-fixture");
  });

  it("keeps uncorrelated events explicit, deduplicates hook-only results and recovers Codex raw MCP names", () => {
    const steps = buildHarnessSteps(
      [],
      [
        recordedEvent(6, "codex_tool_call", {
          call_id: "mcp",
          raw_tool_name: "mcp__filesystem__read_file",
        }),
        recordedEvent(5, "PostToolUse", { tool_use_id: "one" }),
        recordedEvent(4, "PostToolUse", { tool_use_id: "one" }),
        { ...recordedEvent(3, "PreToolUse", {}), data: "{bad json" },
        recordedEvent(2, "PreToolUse", { tool_use_id: { invalid: true } }),
        recordedEvent(1, "PreToolUse", { tool_use_id: "one" }),
      ]
    );
    expect(steps.filter((step) => step.kind === "toolResult")).toHaveLength(1);
    expect(steps.find((step) => step.kind === "toolResult")?.evidence).toHaveLength(2);
    expect(steps.filter((step) => step.kind === "toolCall" && !step.callId)).toHaveLength(2);
    const mcp = steps.find((step) => step.callId === "mcp")!;
    expect(mcp.mcp).toEqual({ server: "filesystem", method: "read_file" });
    expect(mcp.evidence?.[0]?.hook).toBe(false);
    expect(
      buildHarnessSteps(
        [],
        [recordedEvent(1, "codex_tool_call", { source: "hook", call_id: "one" })]
      )[0]?.evidence?.[0]?.hook
    ).toBe(true);
  });

  it("adds live Hook evidence to an existing call without creating another invocation", async () => {
    vi.mocked(eventBus.subscribe).mockClear();
    harnessMessages = [
      {
        type: "assistant",
        timestamp: "2026-08-26T10:00:01Z",
        content: [{ type: "tool_use", id: "one", name: "Bash" }],
      },
    ];
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Harness flow" }));
    await screen.findByRole("region", { name: "Execution DAG" });
    fireEvent.click(screen.getByRole("tab", { name: "Sandbox / permissions" }));
    const permissions = screen.getByRole("tabpanel", { name: "Sandbox / permissions" });
    const call = permissions.querySelector('[data-detail-kind="toolCall"]')!;
    expect(call).not.toHaveTextContent("PreToolUse");
    harnessEvents = [recordedEvent(1, "PreToolUse", { tool_use_id: "one" })];
    act(() => {
      for (const [handler] of vi.mocked(eventBus.subscribe).mock.calls)
        handler({ type: "new_event", data: { session_id: "sess-ephemeral" } } as Parameters<
          typeof handler
        >[0]);
    });
    await waitFor(() => expect(call).toHaveTextContent("PreToolUse"), { timeout: 2000 });
    expect(permissions.querySelectorAll('[data-detail-kind="toolCall"]')).toHaveLength(1);
  });

  it("preserves overlapping events without callIds as unknown annotations instead of double counting", async () => {
    harnessMessages = [
      {
        type: "user",
        timestamp: "2026-08-26T10:00:00Z",
        content: [{ type: "text", text: "Read" }],
      },
      {
        type: "assistant",
        timestamp: "2026-08-26T10:00:01Z",
        model_call_id: "m1",
        content: [{ type: "tool_use", id: "one", name: "Read" }],
      },
      {
        type: "user",
        sender: "tool",
        timestamp: "2026-08-26T10:00:05Z",
        content: [{ type: "tool_result", id: "one" }],
      },
    ];
    harnessEvents = [
      recordedEvent(4, "PostToolUse", {}),
      recordedEvent(3, "PreToolUse", {}),
      recordedEvent(2, "UserPromptSubmit", {}),
    ];
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Harness flow" }));
    const graph = await screen.findByRole("region", { name: "Execution DAG" });
    fireEvent.click(screen.getByRole("tab", { name: "Sandbox / permissions" }));
    const permissions = screen.getByRole("tabpanel", { name: "Sandbox / permissions" });
    expect(permissions.querySelectorAll('[data-detail-kind="toolCall"]')).toHaveLength(1);
    expect(permissions.querySelectorAll('[data-detail-kind="toolResult"]')).toHaveLength(0);
    expect(permissions.querySelectorAll('[data-tool-group="1"]')).toHaveLength(1);
    expect(graph.querySelectorAll('[data-node-kind="prompt"]')).toHaveLength(1);
    fireEvent.click(screen.getByRole("tab", { name: "Hooks" }));
    const hooks = screen.getByRole("tabpanel", { name: "Hooks" });
    expect(hooks.querySelectorAll('[data-detail-kind="notice"]')).toHaveLength(2);
    expect(hooks.querySelector('[data-detail-kind="prompt"]')).toHaveTextContent(
      "UserPromptSubmit"
    );
    fireEvent.click(hooks.querySelector('[data-detail-id="event-3"]')!);
    expect(screen.getByRole("region", { name: "Execution evidence" })).toHaveTextContent(
      "No callId recorded; correlation unknown."
    );
    fireEvent.click(screen.getByRole("tab", { name: "Sandbox / permissions" }));
    fireEvent.click(
      screen
        .getByRole("tabpanel", { name: "Sandbox / permissions" })
        .querySelector('[data-detail-kind="toolCall"]')!
    );
    expect(screen.getByRole("region", { name: "Execution evidence" })).toHaveTextContent(
      "No Hook event recorded for this node."
    );
  });

  it("retains subagent hook evidence and distinguishes synthetic harness events from Hooks", () => {
    const child = { ...agent, id: "child", type: "subagent" as const, parent_agent_id: agent.id };
    const graph = buildHarnessGraph(
      buildHarnessSteps(
        [],
        [
          { ...recordedEvent(3, "SubagentStop", {}), agent_id: child.id },
          { ...recordedEvent(2, "SubagentStart", {}), agent_id: child.id },
          recordedEvent(1, "APIError", {}),
        ]
      ),
      [agent, child],
      "main"
    );
    expect(
      graph.nodes.find((node) => node.agentId === child.id)?.evidence?.map((item) => item.type)
    ).toEqual(["SubagentStart", "SubagentStop"]);
    expect(graph.nodes.find((node) => node.kind === "error")?.evidence?.[0]?.hook).toBe(false);
    expect(graph.edges).toContainEqual(
      expect.objectContaining({ from: `agent:${agent.id}`, to: "agent:child", kind: "delegate" })
    );
  });

  it("shows rollout policy declarations on their model and tool nodes without claiming isolation", async () => {
    const first = { sandbox_policy: "workspace-write", approval_policy: "on-request" } as const;
    const second = { sandbox_policy: "read-only", approval_policy: "never" } as const;
    harnessMessages = [
      {
        type: "assistant",
        timestamp: "2026-08-26T10:00:01Z",
        model_call_id: "m1",
        harness_context: first,
        content: [{ type: "text", text: "Inspecting" }],
      },
      {
        type: "assistant",
        timestamp: "2026-08-26T10:00:02Z",
        model_call_id: "m1",
        harness_context: first,
        content: [{ type: "tool_use", id: "one", name: "Read" }],
      },
      {
        type: "user",
        sender: "tool",
        timestamp: "2026-08-26T10:00:03Z",
        harness_context: first,
        content: [{ type: "tool_result", id: "one" }],
      },
      {
        type: "assistant",
        timestamp: "2026-08-26T10:00:04Z",
        model_call_id: "m2",
        harness_context: second,
        content: [{ type: "tool_use", id: "two", name: "Read" }],
      },
      {
        type: "assistant",
        timestamp: "2026-08-26T10:00:05Z",
        model_call_id: "m3",
        content: [{ type: "tool_use", id: "three", name: "Read" }],
      },
    ];
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Harness flow" }));
    await screen.findByRole("region", { name: "Execution DAG" });
    fireEvent.click(screen.getByRole("tab", { name: "Sandbox / permissions" }));
    fireEvent.click(screen.getByRole("tab", { name: "Sandbox / permissions" }));
    const permissions = screen.getByRole("tabpanel", { name: "Sandbox / permissions" });
    const model = permissions.querySelector('[data-detail-kind="model"]')!;
    fireEvent.click(model);
    const details = screen.getByRole("region", { name: "Execution evidence" });
    expect(details).toHaveTextContent("turn_context");
    expect(details).toHaveTextContent("sandbox_policy: workspace-write");
    expect(details).toHaveTextContent("approval_policy: on-request");
    expect(details).toHaveTextContent(
      "Sandbox execution not recorded; effective isolation is unknown."
    );
    const calls = permissions.querySelectorAll('[data-detail-kind="toolCall"]');
    fireEvent.click(calls[1]!);
    expect(details).toHaveTextContent("sandbox_policy: read-only");
    expect(details).toHaveTextContent("approval_policy: never");
    expect(details).not.toHaveTextContent("workspace-write");
    fireEvent.click(calls[2]!);
    expect(details).not.toHaveTextContent("sandbox_policy:");
    expect(details).not.toHaveTextContent("turn_context");
    expect(details).toHaveTextContent(
      "Sandbox execution not recorded; effective isolation is unknown."
    );
    fireEvent.click(screen.getByRole("tab", { name: "ReAct / loops" }));
    expect(screen.getByRole("tabpanel", { name: "ReAct / loops" })).toHaveTextContent("ReAct ↻ 1");
  });
});

function recordedEvent(
  id: number,
  event_type: string,
  data: Record<string, unknown>
): DashboardEvent {
  return {
    id,
    event_type,
    data: JSON.stringify(data),
    session_id: "sess-ephemeral",
    agent_id: agent.id,
    tool_name: "Bash",
    summary: null,
    created_at: `2026-08-26T10:00:0${id}Z`,
  };
}

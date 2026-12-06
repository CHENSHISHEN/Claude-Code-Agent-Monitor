/**
 * @file Verifies a remote source's second Codex home in the UI: the Codex chip
 * names both homes, a failed second transfer exposes its reason on hover, and the
 * edit form round-trips the field — trimmed on save, null once cleared.
 * @author Son Nguyen <hoangson091104@gmail.com>
 */

import { beforeEach, it, expect, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { RemoteSources } from "../RemoteSources";
import type { RemoteSourceInput } from "../../lib/api";

const mocks = vi.hoisted(() => ({ list: vi.fn(), facets: vi.fn(), update: vi.fn() }));
vi.mock("../../lib/api", () => ({
  api: {
    remoteSources: { list: mocks.list, update: mocks.update },
    sessions: { facets: mocks.facets },
  },
}));

const ALT_ERROR = "second Codex home (/home/other/.codex): rsync failed (exit 23)";
const source = {
  id: "src_alt",
  label: "Box",
  host: "test.invalid",
  enabled: true,
  status: "ok",
  claude_status: "ok",
  codex_status: "error",
  remote_codex_home: null,
  remote_codex_home_alt: "/home/other/.codex",
  session_count: 3,
  last_sync_counts: {
    imported: 0,
    sessions_tagged: 3,
    providers: {
      claude: { status: "ok", sessions_tagged: 0 },
      codex: { status: "error", sessions_tagged: 3, error: ALT_ERROR },
    },
  },
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.list.mockResolvedValue({ sources: [source] });
  mocks.facets.mockResolvedValue({ sources: ["local", source.id] });
  mocks.update.mockResolvedValue({ source });
});

it("names both Codex homes and exposes a failed second transfer's reason", async () => {
  render(<RemoteSources />);
  const chip = await screen.findByTitle("Codex: ~/.codex + /home/other/.codex");
  expect(chip).toHaveTextContent("~/.codex + /home/other/.codex");
  expect(screen.getByTitle(ALT_ERROR)).toHaveTextContent(/^Codex:/);
});

/** Opens the edit form and returns the second Codex home input. */
async function openSecondHomeInput() {
  render(<RemoteSources />);
  fireEvent.click(await screen.findByTitle("Edit"));
  const input = screen.getByLabelText("Second Codex home (optional)");
  expect(input).toHaveValue("/home/other/.codex");
  return input;
}

/** Types `value` into the second home input, saves, and returns what was sent. */
async function saveSecondHome(input: HTMLElement, value: string) {
  fireEvent.change(input, { target: { value } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(mocks.update).toHaveBeenCalledTimes(1));
  return mocks.update.mock.calls[0]?.[1] as RemoteSourceInput;
}

it("sends the second Codex home trimmed when edited", async () => {
  const payload = await saveSecondHome(await openSecondHomeInput(), "  /home/second/.codex  ");
  expect(payload.remote_codex_home_alt).toBe("/home/second/.codex");
});

it("sends null for the second Codex home once cleared", async () => {
  const payload = await saveSecondHome(await openSecondHomeInput(), "   ");
  expect(payload.remote_codex_home_alt).toBeNull();
});

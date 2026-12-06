/**
 * @file Verifies a remote source's optional collectors in the UI: the OpenCode
 * chip and its last-sync line appear only for a source that collects OpenCode,
 * a failed collector shows its reason, the magpie line reports the sessions it
 * stamped, the gateway line reports each gateway of a source that names any,
 * and the edit form round-trips the collector fields — trimmed on save, null
 * once cleared.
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

const OPENCODE_ERROR = "OpenCode snapshot failed (exit 1): OpenCode store has no session table";
const MAGPIE_ERROR = "magpie failed (exit 2): gateway unreachable";
const GATEWAY_ERROR = "<urlopen error [Errno 111] Connection refused>";
const providerResults = {
  claude: { status: "ok", sessions_tagged: 0 },
  codex: { status: "unavailable" },
  agy: { status: "ok", sessions_tagged: 3 },
  opencode: { status: "ok", sessions_tagged: 2 },
};
const collecting = {
  id: "src_collectors",
  label: "Box",
  host: "test.invalid",
  enabled: true,
  status: "ok",
  claude_status: "ok",
  codex_status: "unavailable",
  agy_status: "ok",
  opencode_status: "ok",
  remote_opencode_home: "~/.local/share/opencode",
  remote_magpie_bin: "~/.local/bin/magpie",
  session_count: 5,
  last_sync_counts: {
    imported: 2,
    sessions_tagged: 5,
    providers: providerResults,
    magpie: { status: "ok", sessions_updated: 2 },
  },
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.list.mockResolvedValue({ sources: [collecting] });
  mocks.facets.mockResolvedValue({ sources: ["local", collecting.id] });
  mocks.update.mockResolvedValue({ source: collecting });
});

it("shows the OpenCode chip and the magpie line for a source that collects them", async () => {
  render(<RemoteSources />);
  const chip = await screen.findByTitle("OpenCode: ~/.local/share/opencode");
  expect(chip).toHaveTextContent("~/.local/share/opencode");
  expect(screen.getByText(/^OpenCode: 2 sessions$/)).toBeInTheDocument();
  expect(screen.getByText(/^Antigravity usage:/)).toHaveTextContent(
    "Antigravity usage: 2 sessions"
  );
});

it("shows nothing about OpenCode for a source that does not collect it", async () => {
  // The last sync still lists OpenCode and magpie, but both collectors were
  // switched off since.
  mocks.list.mockResolvedValue({
    sources: [
      {
        ...collecting,
        id: "src_plain",
        remote_opencode_home: null,
        remote_magpie_bin: null,
        opencode_status: "unavailable",
      },
    ],
  });
  render(<RemoteSources />);
  await screen.findByTitle("Codex: ~/.codex");
  expect(screen.queryByTitle(/^OpenCode:/)).toBeNull();
  expect(screen.queryByText(/^OpenCode:/)).toBeNull();
  expect(screen.queryByText(/^Antigravity usage:/)).toBeNull();
});

it("shows why a collector failed", async () => {
  mocks.list.mockResolvedValue({
    sources: [
      {
        ...collecting,
        opencode_status: "error",
        last_sync_counts: {
          imported: 0,
          sessions_tagged: 3,
          providers: { ...providerResults, opencode: { status: "error", error: OPENCODE_ERROR } },
          magpie: { status: "error", error: MAGPIE_ERROR },
        },
      },
    ],
  });
  render(<RemoteSources />);
  expect(await screen.findByTitle(OPENCODE_ERROR)).toHaveTextContent(/^OpenCode:/);
  expect(await screen.findByText(/^Antigravity usage:/)).toHaveTextContent(
    `Antigravity usage: ${MAGPIE_ERROR}`
  );
});

/** Opens the edit form and returns the three collector inputs. */
async function openCollectorInputs() {
  render(<RemoteSources />);
  fireEvent.click(await screen.findByTitle("Edit"));
  return {
    opencode: screen.getByLabelText("OpenCode data directory (optional)"),
    magpie: screen.getByLabelText("magpie binary (optional)"),
    gateways: screen.getByLabelText("magpie gateways (optional)"),
  };
}

/** Saves the form and returns what was sent. */
async function saveForm() {
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(mocks.update).toHaveBeenCalledTimes(1));
  return mocks.update.mock.calls[0]?.[1] as RemoteSourceInput;
}

it("sends both collectors trimmed when edited", async () => {
  const { opencode, magpie } = await openCollectorInputs();
  expect(opencode).toHaveValue("~/.local/share/opencode");
  expect(magpie).toHaveValue("~/.local/bin/magpie");
  fireEvent.change(opencode, { target: { value: "  /data/opencode  " } });
  fireEvent.change(magpie, { target: { value: " /opt/bin/magpie " } });
  const payload = await saveForm();
  expect(payload.remote_opencode_home).toBe("/data/opencode");
  expect(payload.remote_magpie_bin).toBe("/opt/bin/magpie");
  expect(payload.remote_magpie_gateways).toBeNull();
});

it("sends null for both collectors once cleared", async () => {
  const { opencode, magpie } = await openCollectorInputs();
  fireEvent.change(opencode, { target: { value: "   " } });
  fireEvent.change(magpie, { target: { value: "" } });
  const payload = await saveForm();
  expect(payload.remote_opencode_home).toBeNull();
  expect(payload.remote_magpie_bin).toBeNull();
});

const gateways = (result: unknown) => ({
  ...collecting,
  remote_opencode_home: null,
  remote_magpie_bin: null,
  remote_magpie_gateways: "3425,3426",
  last_sync_counts: {
    imported: 0,
    sessions_tagged: 3,
    providers: providerResults,
    magpie_gateways: result,
  },
});

it("names each gateway of a source that reads them", async () => {
  mocks.list.mockResolvedValue({
    sources: [
      gateways({
        status: "ok",
        gateways: [
          { port: 3425, status: "ok", period: "today", rows: 0 },
          { port: 3426, status: "ok", period: "today", rows: 12 },
        ],
      }),
    ],
  });
  render(<RemoteSources />);
  const line = await screen.findByText(/^Gateway usage:/);
  expect(line).toHaveTextContent("Gateway usage: 3425: ok \u00b7 3426: ok");
});

it("shows why a gateway could not be read, and the error of a read that reached none", async () => {
  mocks.list.mockResolvedValue({
    sources: [
      gateways({
        status: "error",
        gateways: [{ port: 3425, status: "error", error: GATEWAY_ERROR }],
      }),
    ],
  });
  const { unmount } = render(<RemoteSources />);
  const line = await screen.findByText(/^Gateway usage:/);
  expect(line).toHaveTextContent(`Gateway usage: 3425: ${GATEWAY_ERROR}`);
  expect(line).toHaveAttribute("class", expect.stringContaining("text-red-300"));
  unmount();

  mocks.list.mockResolvedValue({
    sources: [
      gateways({
        status: "error",
        error: "python3 is not installed on the remote machine",
      }),
    ],
  });
  render(<RemoteSources />);
  expect(await screen.findByText(/^Gateway usage:/)).toHaveTextContent(
    "Gateway usage: python3 is not installed on the remote machine"
  );
});

it("says nothing about gateways for a source that names none", async () => {
  // The last sync still reports them, but they were removed from the source since.
  mocks.list.mockResolvedValue({
    sources: [
      {
        ...collecting,
        last_sync_counts: {
          ...collecting.last_sync_counts,
          magpie_gateways: { status: "ok", gateways: [] },
        },
      },
    ],
  });
  render(<RemoteSources />);
  await screen.findByTitle("Edit");
  expect(screen.queryByText(/^Gateway usage:/)).toBeNull();
});

it("sends the gateways trimmed when edited", async () => {
  mocks.list.mockResolvedValue({ sources: [gateways({ status: "ok", gateways: [] })] });
  const { gateways: input } = await openCollectorInputs();
  expect(input).toHaveValue("3425,3426");
  fireEvent.change(input, { target: { value: "  3425, 3426 " } });
  const payload = await saveForm();
  expect(payload.remote_magpie_gateways).toBe("3425, 3426");
});

it("sends null for the gateways once cleared", async () => {
  mocks.list.mockResolvedValue({ sources: [gateways({ status: "ok", gateways: [] })] });
  const { gateways: input } = await openCollectorInputs();
  fireEvent.change(input, { target: { value: "   " } });
  const payload = await saveForm();
  expect(payload.remote_magpie_gateways).toBeNull();
});

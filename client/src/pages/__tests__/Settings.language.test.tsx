/**
 * @file Settings.language.test.tsx
 * @description Guards the Settings-page language switcher: it offers all five
 * supported languages, switches the UI language on selection, and is the only
 * language control since the sidebar footer dropped its picker.
 * @author Son Nguyen <hoangson091104@gmail.com>
 */

import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { Settings } from "../Settings";
import i18n from "../../i18n";

const { info } = vi.hoisted(() => ({ info: vi.fn() }));
vi.mock("../../lib/api", () => ({
  api: {
    pricing: {
      list: vi.fn(async () => ({ pricing: [] })),
      listCursor: vi.fn(async () => ({ pricing: [] })),
      listGpt: vi.fn(async () => ({ pricing: [] })),
      totalCost: vi.fn(async () => ({ total_cost: 0 })),
    },
    settings: {
      info,
      claudeHome: { get: vi.fn(async () => ({ claude_home: "/test/claude" })) },
      codexHome: { get: vi.fn(async () => ({ codex_home: "/test/codex" })) },
      agyHome: { get: vi.fn(async () => ({ agy_home: "/test/antigravity-cli" })) },
      exportData: vi.fn(() => "/api/settings/export"),
    },
  },
}));
vi.mock("../../components/RemoteSources", () => ({ RemoteSources: () => null }));
vi.mock("../../components/ImportHistory", () => ({ ImportHistory: () => null }));
vi.mock("../../components/AlertsNotifications", () => ({ AlertsNotifications: () => null }));
vi.mock("../../components/SnapshotStorage", () => ({
  formatStorageBytes: (bytes: number) => `${bytes} B`,
  SnapshotStorage: () => null,
}));

async function mount() {
  render(
    <MemoryRouter>
      <Settings />
    </MemoryRouter>
  );
  // Flush the passive effects (scroll-spy observer, data loads) inside act so
  // they settle while the observer stubs are still installed.
  await act(async () => {});
  await waitFor(() => expect(info).toHaveBeenCalled());
}

beforeEach(async () => {
  await i18n.changeLanguage("en");
  info.mockReset().mockResolvedValue({
    db: { path: "/test/current.db", size: 0, counts: {} },
    hooks: { installed: false, path: "/test/settings.json", hooks: {} },
    server: {
      version: "test",
      uptime: 0,
      node_version: "test",
      platform: "test",
      ws_connections: 0,
    },
  });
  const Observer = class {
    observe() {}
    unobserve() {}
    disconnect() {}
    takeRecords() {
      return [];
    }
  };
  vi.stubGlobal("ResizeObserver", Observer);
  vi.stubGlobal("IntersectionObserver", Observer);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Settings language section", () => {
  it("lists the language section in the table of contents", async () => {
    await mount();
    // Both the TOC entry and the section heading carry the label.
    expect(screen.getAllByText("Language").length).toBeGreaterThanOrEqual(2);
  });

  it("offers all five languages through the dropdown", async () => {
    const user = userEvent.setup();
    await mount();

    await user.click(screen.getByRole("button", { name: "English" }));
    expect(screen.getByRole("option", { name: "Chinese 中文" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Vietnamese VI" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Korean 한국어" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Spanish ES" })).toBeInTheDocument();
  });

  it("switches the UI language when an option is picked", async () => {
    const user = userEvent.setup();
    await mount();

    await user.click(screen.getByRole("button", { name: "English" }));
    await user.click(screen.getByRole("option", { name: "Vietnamese VI" }));

    await waitFor(() => {
      expect(screen.getAllByText("Ngôn ngữ").length).toBeGreaterThanOrEqual(2);
    });
    await i18n.changeLanguage("en");
  });
});

/**
 * @file Read-only dashboard overview and explicitly selected synthetic data.
 * @author Son Nguyen <hoangson091104@gmail.com>
 */

import type { WorkItem, WorkItemStatus, WorkLocation } from "../../lib/workMemoryTypes";

export const itemStates = ["open", "active", "waiting", "review", "closed"] as const;
export const overviewSeries = ["human", "recorded", "agent", "bot"] as const;

export type OverviewSeries = (typeof overviewSeries)[number];
export type OverviewRange = 7 | 14;
export type ActivityDay = { date: string } & Record<OverviewSeries, number | null>;
export type OverviewCount = { count: number; more: boolean };
export type OverviewItem = Pick<WorkItem, "id" | "title" | "status" | "projects" | "updated_at">;
export type BotRun = {
  id: string;
  name: string;
  at: string;
  status: "completed" | "failed" | "running";
};
export type EvidenceContext = {
  sessions: number;
  unavailable: number;
  more: boolean;
  originals: WorkLocation[];
};

const dayMs = 86_400_000;
export const utcDay = (at: number) => new Date(at).toISOString().slice(0, 10);
export const rangeStart = (range: OverviewRange, today: string) =>
  utcDay(Date.parse(today + "T00:00:00Z") - (range - 1) * dayMs);

export function projectActivity(items: readonly OverviewItem[]) {
  const projects = new Map<string, number>();
  for (const item of items)
    for (const project of new Set(item.projects))
      projects.set(project, (projects.get(project) ?? 0) + 1);
  return [...projects].sort(([a, x], [b, y]) => y - x || a.localeCompare(b)).slice(0, 5);
}

export function syntheticOverview(today: string, labels: (key: string) => string) {
  const end = Date.parse(today + "T00:00:00Z");
  const stamp = (days: number, hours = 0) =>
    new Date(end - days * dayMs + hours * 3_600_000).toISOString();
  const counts: Record<(typeof itemStates)[number], OverviewCount> = {
    open: { count: 4, more: false },
    active: { count: 7, more: false },
    waiting: { count: 3, more: false },
    review: { count: 2, more: false },
    closed: { count: 12, more: false },
  };
  const human = [3, 2, 4, 2, 4, 5, 3, 6, 4, 2, 7, 5, 6, 4];
  const agent = [2, 3, 4, 2, 6, 5, 5, 3, 5, 4, 7, 5, 8, 6];
  const bot = [0, 2, 1, 1, 2, 1, 3, 1, 1, 0, 2, 1, 3, 2];
  const days: ActivityDay[] = human.map((value, i) => ({
    date: utcDay(end - (13 - i) * dayMs),
    human: value,
    agent: agent[i]!,
    bot: bot[i]!,
    recorded: agent[i]! + bot[i]!,
  }));
  const rows: { status: WorkItemStatus; days: number; project: string }[] = [
    { status: "active", days: 0, project: "sampleProjectA" },
    { status: "review", days: 1, project: "sampleProjectB" },
    { status: "waiting", days: 1, project: "sampleProjectA" },
    { status: "closed", days: 3, project: "sampleProjectC" },
    { status: "active", days: 6, project: "sampleProjectB" },
    { status: "open", days: 9, project: "sampleProjectC" },
  ];
  const items: OverviewItem[] = rows.map((row, i) => ({
    id: String(i),
    title: labels("sampleItem" + (i + 1)),
    status: row.status,
    updated_at: stamp(row.days, 11),
    projects: [labels(row.project)],
  }));
  const runs: BotRun[] = [
    { id: "r1", name: labels("sampleSync"), at: stamp(0, 8), status: "completed" },
    { id: "r2", name: labels("sampleAudit"), at: stamp(1, 17), status: "failed" },
    { id: "r3", name: labels("sampleSync"), at: stamp(3, 8), status: "completed" },
    { id: "r4", name: labels("sampleAudit"), at: stamp(8, 12), status: "completed" },
  ];
  return { days, counts, items, runs };
}

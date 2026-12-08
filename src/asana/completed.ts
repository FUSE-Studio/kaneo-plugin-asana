import type { AsanaTask } from "./api-types.js";

export const COMPLETED_OPTIONS = [
  { value: "skip", label: "Leave them out" },
  { value: "30", label: "Completed in the last 30 days" },
  { value: "90", label: "Completed in the last 90 days" },
  { value: "365", label: "Completed in the last year" },
  { value: "all", label: "All completed tasks" },
] as const;

export type CompletedChoice = (typeof COMPLETED_OPTIONS)[number]["value"];

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Asana's `completed_since` filter: "now" returns only incomplete tasks, a time
 * returns those completed after it too, and no value returns every task.
 */
export function completedSince(
  choice: CompletedChoice,
  now: Date = new Date(),
): string | undefined {
  if (choice === "all") return undefined;
  if (choice === "skip") return "now";
  return new Date(now.getTime() - Number(choice) * DAY_MS).toISOString();
}

// Asana's subtask list has no completed_since filter, so subtasks are
// filtered here the same way.
export function keepsTask(task: AsanaTask, since: string | undefined): boolean {
  if (since === undefined || !task.completed) return true;
  if (since === "now" || !task.completed_at) return false;
  return Date.parse(task.completed_at) >= Date.parse(since);
}

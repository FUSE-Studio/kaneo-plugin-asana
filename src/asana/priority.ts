import type { ImportedPriority } from "@kaneo/plugin-sdk/server";
import type { AsanaTask } from "./api-types.js";

const PRIORITY_FIELD = /^priority$/i;

const PRIORITIES: Readonly<Record<string, ImportedPriority>> = {
  urgent: "urgent",
  critical: "urgent",
  highest: "urgent",
  high: "high",
  medium: "medium",
  normal: "medium",
  low: "low",
  lowest: "low",
};

// Asana has no built-in priority. Many workspaces add a "Priority" dropdown
// custom field, so its option name is used when it reads like a priority.
export function mapPriority(task: AsanaTask): ImportedPriority {
  const field = (task.custom_fields ?? []).find(
    (candidate) =>
      candidate.resource_subtype === "enum" &&
      PRIORITY_FIELD.test(candidate.name?.trim() ?? ""),
  );
  const option = field?.enum_value?.name?.trim().toLowerCase();
  return (
    (option && Object.hasOwn(PRIORITIES, option) && PRIORITIES[option]) ||
    "no-priority"
  );
}

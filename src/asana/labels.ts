import type { ImportedLabel } from "@kaneo/plugin-sdk/server";
import type { AsanaTag, AsanaTask } from "./api-types.js";

export const FALLBACK_TAG_COLOR = "#6b7280";

const TAG_COLORS: Readonly<Record<string, string>> = {
  "dark-pink": "#b4387c",
  "dark-green": "#2d7f4f",
  "dark-blue": "#2b63b8",
  "dark-red": "#c33b3b",
  "dark-teal": "#1f7f80",
  "dark-brown": "#8a5a2b",
  "dark-orange": "#c4611c",
  "dark-purple": "#6b4fbb",
  "dark-warm-gray": "#6d6461",
  "light-pink": "#f1a6cf",
  "light-green": "#a5d8b4",
  "light-blue": "#a9c8f2",
  "light-red": "#f2a7a7",
  "light-teal": "#9fdad7",
  "light-brown": "#d8b79a",
  "light-orange": "#f6c18f",
  "light-purple": "#c9b8f0",
  "light-warm-gray": "#cfc8c4",
};

export function tagColor(color: string | null | undefined): string {
  if (!color || !Object.hasOwn(TAG_COLORS, color)) return FALLBACK_TAG_COLOR;
  return TAG_COLORS[color] ?? FALLBACK_TAG_COLOR;
}

// Asana allows several tags with the same name, which would collide as
// Kaneo labels, so tags are keyed by their name.
export function tagKey(tag: AsanaTag): string {
  return tag.name.trim().normalize("NFKC").toLowerCase();
}

export function mapLabels(tasks: AsanaTask[]): ImportedLabel[] {
  const labels = new Map<string, ImportedLabel>();
  for (const task of tasks) {
    for (const tag of task.tags ?? []) {
      const key = tagKey(tag);
      if (!key || labels.has(key)) continue;
      labels.set(key, {
        key,
        name: tag.name.trim(),
        color: tagColor(tag.color),
      });
    }
  }
  return [...labels.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export function taskLabelKeys(task: AsanaTask): string[] {
  return [...new Set((task.tags ?? []).map(tagKey).filter(Boolean))];
}

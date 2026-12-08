import type { ImportedColumn } from "@kaneo/plugin-sdk/server";
import type { AsanaSection } from "./api-types.js";

export const COMPLETED_COLUMN_KEY = "asana:completed";
export const COMPLETED_COLUMN_NAME = "Done";

const BACKLOG_SECTION = /^backlog$/i;
const DONE_SECTION = /^(done|complete|completed|finished|closed)$/i;

export type AsanaColumns = {
  columns: ImportedColumn[];
  // Where a task in this section goes: a column key, or null for the backlog.
  sectionColumn(sectionGid: string | undefined): string | null | undefined;
  completedColumnKey: string;
};

// Asana marks a task done with a checkbox, not a section. Completed tasks go
// to the project's own done section when it has one, or to an added "Done"
// column. A section named "Backlog" maps to Kaneo's backlog instead of a column.
export function mapColumns(
  sections: AsanaSection[],
  hasCompletedTasks: boolean,
): AsanaColumns {
  const backlog = new Set(
    sections
      .filter((section) => BACKLOG_SECTION.test(section.name.trim()))
      .map((section) => section.gid),
  );
  const columns: ImportedColumn[] = sections
    .filter((section) => !backlog.has(section.gid))
    .map((section) => ({
      key: section.gid,
      name: section.name.trim(),
      isFinal: DONE_SECTION.test(section.name.trim()),
    }));

  const doneSection = [...columns].reverse().find((column) => column.isFinal);
  const completedColumnKey = doneSection?.key ?? COMPLETED_COLUMN_KEY;
  if (!doneSection && hasCompletedTasks) {
    columns.push({
      key: COMPLETED_COLUMN_KEY,
      name: COMPLETED_COLUMN_NAME,
      isFinal: true,
    });
  }

  const columnKeys = new Set(columns.map((column) => column.key));
  return {
    columns,
    completedColumnKey,
    sectionColumn(sectionGid) {
      if (!sectionGid) return undefined;
      if (backlog.has(sectionGid)) return null;
      return columnKeys.has(sectionGid) ? sectionGid : undefined;
    },
  };
}

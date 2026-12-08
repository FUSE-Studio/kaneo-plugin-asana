import { describe, expect, it } from "vitest";
import { COMPLETED_COLUMN_KEY, mapColumns } from "./columns.js";

const sections = (...names: string[]) =>
  names.map((name, index) => ({ gid: `s${index + 1}`, name }));

describe("mapColumns", () => {
  it("turns sections into columns, in order", () => {
    const { columns } = mapColumns(sections("To do", "Doing"), false);
    expect(columns).toEqual([
      { key: "s1", name: "To do", isFinal: false },
      { key: "s2", name: "Doing", isFinal: false },
    ]);
  });

  it("adds a final Done column only when there are completed tasks", () => {
    expect(mapColumns(sections("To do"), false).columns).toHaveLength(1);

    const result = mapColumns(sections("To do"), true);
    expect(result.columns.at(-1)).toEqual({
      key: COMPLETED_COLUMN_KEY,
      name: "Done",
      isFinal: true,
    });
    expect(result.completedColumnKey).toBe(COMPLETED_COLUMN_KEY);
  });

  it("uses the project's own done section for completed tasks", () => {
    const result = mapColumns(sections("To do", "Complete"), true);
    expect(result.columns).toEqual([
      { key: "s1", name: "To do", isFinal: false },
      { key: "s2", name: "Complete", isFinal: true },
    ]);
    expect(result.completedColumnKey).toBe("s2");
  });

  it("sends a Backlog section to the backlog instead of a column", () => {
    const result = mapColumns(sections("Backlog", "To do"), false);
    expect(result.columns.map((column) => column.name)).toEqual(["To do"]);
    expect(result.sectionColumn("s1")).toBeNull();
    expect(result.sectionColumn("s2")).toBe("s2");
    expect(result.sectionColumn("unknown")).toBeUndefined();
    expect(result.sectionColumn(undefined)).toBeUndefined();
  });
});

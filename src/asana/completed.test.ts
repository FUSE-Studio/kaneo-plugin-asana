import { describe, expect, it } from "vitest";
import { completedSince, keepsTask } from "./completed.js";

const now = new Date("2026-12-07T12:00:00.000Z");

describe("completedSince", () => {
  it("maps each choice to Asana's completed_since filter", () => {
    expect(completedSince("all", now)).toBeUndefined();
    expect(completedSince("skip", now)).toBe("now");
    expect(completedSince("30", now)).toBe("2026-11-07T12:00:00.000Z");
  });
});

describe("keepsTask", () => {
  const task = (completed: boolean, completed_at?: string) => ({
    gid: "1",
    name: "Task",
    completed,
    completed_at,
  });

  it("keeps incomplete tasks and, without a filter, everything", () => {
    expect(keepsTask(task(false), "now")).toBe(true);
    expect(keepsTask(task(true, "2020-01-01T00:00:00.000Z"), undefined)).toBe(
      true,
    );
  });

  it("keeps completed tasks only when they were completed after the cutoff", () => {
    const since = "2026-11-07T12:00:00.000Z";
    expect(keepsTask(task(true, "2026-12-01T00:00:00.000Z"), "now")).toBe(
      false,
    );
    expect(keepsTask(task(true, "2026-12-01T00:00:00.000Z"), since)).toBe(true);
    expect(keepsTask(task(true, "2026-10-01T00:00:00.000Z"), since)).toBe(
      false,
    );
    expect(keepsTask(task(true), since)).toBe(false);
  });
});

import { describe, expect, it } from "vitest";
import type { AsanaStory, AsanaTask } from "./api-types.js";
import { COMPLETED_COLUMN_KEY } from "./columns.js";
import { mapProject } from "./mapping.js";
import type { AsanaProjectData } from "./read-project.js";

const PROJECT = "p1";

function task(gid: string, overrides: Partial<AsanaTask> = {}): AsanaTask {
  return {
    gid,
    name: `Task ${gid}`,
    completed: false,
    memberships: [{ project: { gid: PROJECT }, section: { gid: "todo" } }],
    ...overrides,
  };
}

function project(
  tasks: AsanaTask[],
  overrides: Partial<AsanaProjectData> = {},
): AsanaProjectData {
  return {
    project: { gid: PROJECT, name: "Website", notes: " Our site \n" },
    sections: [
      { gid: "backlog", name: "Backlog" },
      { gid: "todo", name: "To do" },
      { gid: "doing", name: "Doing" },
    ],
    tasks,
    stories: new Map(),
    attachments: new Map(),
    skipped: [],
    ...overrides,
  };
}

describe("mapProject", () => {
  it("maps the project and its task fields", () => {
    const result = mapProject(
      project([
        task("t1", {
          name: "Fix the footer",
          html_notes: "<body>Use <strong>bold</strong> links</body>",
          created_at: "2024-03-01T10:00:00.000Z",
          start_on: "2024-03-02",
          due_at: "2024-03-05T17:00:00.000Z",
          due_on: "2024-03-05",
          assignee: {
            gid: "u1",
            name: "Anne Stevens",
            email: "anne@example.com",
          },
          custom_fields: [
            {
              name: "Priority",
              resource_subtype: "enum",
              enum_value: { name: "High" },
            },
          ],
        }),
      ]),
    );

    expect(result.name).toBe("Website");
    expect(result.description).toBe("Our site");
    expect(result.key).toBeUndefined();
    expect(result.tasks[0]).toEqual({
      key: "t1",
      columnKey: "todo",
      title: "Fix the footer",
      description: "Use **bold** links",
      priority: "high",
      startDate: "2024-03-02T00:00:00.000Z",
      dueDate: "2024-03-05T17:00:00.000Z",
      createdAt: "2024-03-01T10:00:00.000Z",
      assignee: { key: "u1", name: "Anne Stevens", email: "anne@example.com" },
      labelKeys: [],
      comments: [],
    });
  });

  it("falls back to plain notes and ignores priorities it does not know", () => {
    const [mapped] = mapProject(
      project([
        task("t1", {
          notes: "Plain text",
          custom_fields: [
            {
              name: "Priority",
              resource_subtype: "enum",
              enum_value: { name: "Someday" },
            },
          ],
        }),
      ]),
    ).tasks;
    expect(mapped?.description).toBe("Plain text");
    expect(mapped?.priority).toBe("no-priority");
  });

  it("places tasks by section, completion, and parent", () => {
    const result = mapProject(
      project([
        task("todo-task"),
        task("backlog-task", {
          memberships: [
            { project: { gid: PROJECT }, section: { gid: "backlog" } },
          ],
        }),
        task("done-task", { completed: true }),
        task("parent", {
          memberships: [
            { project: { gid: PROJECT }, section: { gid: "doing" } },
          ],
        }),
        task("subtask", { parent: { gid: "parent" }, memberships: [] }),
        task("orphan", { memberships: [] }),
        task("other-project", {
          memberships: [{ project: { gid: "p2" }, section: { gid: "todo" } }],
        }),
      ]),
    );

    const columnOf = Object.fromEntries(
      result.tasks.map((mapped) => [mapped.key, mapped.columnKey]),
    );
    expect(columnOf).toEqual({
      "todo-task": "todo",
      "backlog-task": null,
      "done-task": COMPLETED_COLUMN_KEY,
      parent: "doing",
      subtask: "doing",
      orphan: null,
      "other-project": null,
    });
    expect(result.columns.map((column) => column.name)).toEqual([
      "To do",
      "Doing",
      "Done",
    ]);
    expect(result.tasks.map((mapped) => mapped.key)).toEqual([
      "backlog-task",
      "orphan",
      "other-project",
      "todo-task",
      "parent",
      "subtask",
      "done-task",
    ]);
  });

  it("turns tags into labels, merging tags with the same name", () => {
    const result = mapProject(
      project([
        task("t1", {
          tags: [
            { gid: "g1", name: "Bug", color: "dark-red" },
            { gid: "g2", name: "ready", color: null },
          ],
        }),
        task("t2", {
          tags: [{ gid: "g3", name: "bug ", color: "light-blue" }],
        }),
      ]),
    );
    expect(result.labels).toEqual([
      { key: "bug", name: "Bug", color: "#c33b3b" },
      { key: "ready", name: "ready", color: "#6b7280" },
    ]);
    expect(result.tasks.map((mapped) => mapped.labelKeys)).toEqual([
      ["bug", "ready"],
      ["bug"],
    ]);
  });

  it("maps subtasks and dependencies within the project", () => {
    const result = mapProject(
      project([
        task("a"),
        task("b", { parent: { gid: "a" } }),
        task("c", { dependencies: [{ gid: "a" }, { gid: "elsewhere" }] }),
      ]),
    );
    expect(result.relations).toEqual([
      { sourceKey: "a", targetKey: "b", type: "subtask" },
      { sourceKey: "a", targetKey: "c", type: "blocks" },
    ]);
  });

  it("keeps only written comments, with their author and date", () => {
    const stories: AsanaStory[] = [
      { resource_subtype: "assigned", text: "assigned to Anne" },
      {
        resource_subtype: "comment_added",
        html_text:
          '<body>Thanks <a data-asana-type="user" data-asana-gid="u1" href="https://app.asana.com/0/profile/u1">@Anne</a>!</body>',
        text: "Thanks @Anne!",
        created_at: "2024-03-05T09:00:00.000Z",
        created_by: { gid: "u2", name: "Ben", email: "ben@example.com" },
      },
      { resource_subtype: "comment_added", text: "  ", html_text: null },
      { resource_subtype: "comment_added", text: "From an integration" },
    ];
    const [mapped] = mapProject(
      project([task("t1")], { stories: new Map([["t1", stories]]) }),
    ).tasks;
    expect(mapped?.comments).toEqual([
      {
        author: { key: "u2", name: "Ben", email: "ben@example.com" },
        body: "Thanks @Anne!",
        createdAt: "2024-03-05T09:00:00.000Z",
      },
      { author: { name: "Asana" }, body: "From an integration" },
    ]);
  });

  it("warns when tasks were skipped as duplicates", () => {
    expect(mapProject(project([task("t1")])).warnings).toEqual([]);
    expect(
      mapProject(project([], { skipped: [task("t1"), task("t2")] })).warnings,
    ).toEqual([
      "2 tasks are also in a project imported earlier in this run, so they were skipped here to avoid duplicates.",
    ]);
  });
});

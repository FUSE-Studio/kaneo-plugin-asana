import { describe, expect, it } from "vitest";
import type { FetchLike } from "@kaneo/plugin-sdk/server";
import type { AsanaTask } from "./api-types.js";
import { INVALID_TOKEN_MESSAGE } from "./client.js";
import { PROJECT_NOT_FOUND_MESSAGE } from "./read-project.js";
import { connectAsana, MISSING_TOKEN_MESSAGE } from "./source.js";

const TOKEN = "2/secret";

type Reply = { status?: number; body: unknown };
type Route = (url: URL) => Reply;

function fakeAsana(routes: Record<string, Route>) {
  const calls: URL[] = [];
  const fetch: FetchLike = async (input, init) => {
    const url = new URL(input);
    calls.push(url);
    expect(new Headers(init?.headers).get("Authorization")).toBe(
      `Bearer ${TOKEN}`,
    );
    const path = url.pathname.replace("/api/1.0", "");
    const route = routes[path];
    const reply = route
      ? route(url)
      : { status: 404, body: { errors: [{ message: "Not found" }] } };
    return new Response(JSON.stringify(reply.body), {
      status: reply.status ?? 200,
      headers: { "Content-Type": "application/json" },
    });
  };
  return { fetch, calls };
}

const data = (body: unknown): Reply => ({ body: { data: body } });
const page = (items: unknown[], offset: string | null = null): Reply => ({
  body: { data: items, next_page: offset ? { offset } : null },
});

function task(
  gid: string,
  project: string,
  overrides: Partial<AsanaTask> = {},
) {
  return {
    gid,
    name: `Task ${gid}`,
    completed: false,
    memberships: [
      { project: { gid: project }, section: { gid: `${project}-todo` } },
    ],
    num_subtasks: 0,
    ...overrides,
  };
}

function projectRoutes(gid: string, tasks: unknown[]): Record<string, Route> {
  return {
    [`/projects/${gid}`]: () => data({ gid, name: `Project ${gid}` }),
    [`/projects/${gid}/sections`]: () =>
      page([{ gid: `${gid}-todo`, name: "To do" }]),
    [`/projects/${gid}/tasks`]: () => page(tasks),
  };
}

const ALL = { completed: "all", attachments: false } as const;

const ME: Record<string, Route> = {
  "/users/me": () => data({ gid: "me", name: "Me" }),
};

describe("connectAsana", () => {
  it("needs a token and checks it", async () => {
    await expect(connectAsana({ apiKey: " " }, {})).rejects.toThrow(
      MISSING_TOKEN_MESSAGE,
    );

    const { fetch } = fakeAsana({
      "/users/me": () => ({
        status: 401,
        body: { errors: [{ message: "Not Authorized" }] },
      }),
    });
    await expect(connectAsana({ apiKey: TOKEN }, { fetch })).rejects.toThrow(
      INVALID_TOKEN_MESSAGE,
    );
  });

  it("lists unarchived projects from every workspace, across pages", async () => {
    const { fetch, calls } = fakeAsana({
      ...ME,
      "/workspaces": () =>
        page([
          { gid: "w1", name: "FUSE" },
          { gid: "w2", name: "Personal" },
        ]),
      "/projects": (url) => {
        if (url.searchParams.get("workspace") === "w2") {
          return page([{ gid: "p3", name: "Alpha", team: null }]);
        }
        return url.searchParams.get("offset") === "next"
          ? page([{ gid: "p2", name: "Website", team: { name: "Web" } }])
          : page(
              [{ gid: "p1", name: "Sprint", team: { name: "Web" } }],
              "next",
            );
      },
    });
    const source = await connectAsana({ apiKey: TOKEN }, { fetch });

    expect(await source.listProjects()).toEqual([
      { id: "p3", name: "Alpha", detail: "Personal" },
      { id: "p1", name: "Sprint", detail: "Web · FUSE" },
      { id: "p2", name: "Website", detail: "Web · FUSE" },
    ]);
    const projectCalls = calls.filter((url) =>
      url.pathname.endsWith("/projects"),
    );
    expect(
      projectCalls.every((url) => url.searchParams.get("archived") === "false"),
    ).toBe(true);
  });

  it("reads tasks, nested subtasks, and comments", async () => {
    const { fetch, calls } = fakeAsana({
      ...ME,
      ...projectRoutes("p1", [
        task("t1", "p1", { num_subtasks: 1 }),
        { gid: "old-section", name: "Old:", resource_subtype: "section" },
      ]),
      "/tasks/t1/subtasks": () =>
        page([
          task("t2", "p1", {
            parent: { gid: "t1" },
            memberships: [],
            num_subtasks: 1,
          }),
        ]),
      "/tasks/t2/subtasks": () =>
        page([task("t3", "p1", { parent: { gid: "t2" }, memberships: [] })]),
      "/tasks/t1/stories": () =>
        page([
          {
            resource_subtype: "comment_added",
            text: "Looks good",
            created_by: { gid: "u1", name: "Ben" },
          },
        ]),
      "/tasks/t2/stories": () => page([]),
      "/tasks/t3/stories": () => page([]),
    });
    const source = await connectAsana({ apiKey: TOKEN }, { fetch });
    const progress: string[] = [];

    const project = await source.readProject("p1", {
      includeComments: true,
      choices: ALL,
      onProgress: (message) => progress.push(message),
    });

    expect(
      project.tasks.map((mapped) => [mapped.key, mapped.columnKey]),
    ).toEqual([
      ["t1", "p1-todo"],
      ["t2", "p1-todo"],
      ["t3", "p1-todo"],
    ]);
    expect(project.relations).toEqual([
      { sourceKey: "t1", targetKey: "t2", type: "subtask" },
      { sourceKey: "t2", targetKey: "t3", type: "subtask" },
    ]);
    expect(project.tasks[0]?.comments).toEqual([
      { author: { key: "u1", name: "Ben" }, body: "Looks good" },
    ]);
    expect(progress.at(-1)).toBe("Reading comments (3 of 3 tasks)");

    const taskCall = calls.find((url) =>
      url.pathname.endsWith("/projects/p1/tasks"),
    );
    expect(taskCall?.searchParams.get("opt_fields")).toContain("dependencies");
  });

  it("skips comments when asked", async () => {
    const { fetch, calls } = fakeAsana({
      ...ME,
      ...projectRoutes("p1", [task("t1", "p1")]),
    });
    const source = await connectAsana({ apiKey: TOKEN }, { fetch });
    await source.readProject("p1", { includeComments: false, choices: ALL });
    expect(calls.some((url) => url.pathname.includes("/stories"))).toBe(false);
  });

  it("reads tasks without dependencies when the plan does not allow them", async () => {
    const { fetch } = fakeAsana({
      ...ME,
      ...projectRoutes("p1", []),
      "/projects/p1/tasks": (url) =>
        url.searchParams.get("opt_fields")?.includes("dependencies")
          ? { status: 402, body: { errors: [{ message: "Payment Required" }] } }
          : page([task("t1", "p1")]),
    });
    const source = await connectAsana({ apiKey: TOKEN }, { fetch });
    const project = await source.readProject("p1", { includeComments: false, choices: ALL });
    expect(project.tasks.map((mapped) => mapped.key)).toEqual(["t1"]);
  });

  it("imports a task in several projects only into the first one", async () => {
    const shared = {
      memberships: [
        { project: { gid: "p1" }, section: { gid: "p1-todo" } },
        { project: { gid: "p2" }, section: { gid: "p2-todo" } },
      ],
    };
    const { fetch } = fakeAsana({
      ...ME,
      ...projectRoutes("p1", [task("shared", "p1", shared), task("a", "p1")]),
      ...projectRoutes("p2", [task("shared", "p2", shared), task("b", "p2")]),
    });
    const source = await connectAsana({ apiKey: TOKEN }, { fetch });

    const first = await source.readProject("p1", { includeComments: false, choices: ALL });
    const second = await source.readProject("p2", { includeComments: false, choices: ALL });

    expect(first.tasks.map((mapped) => mapped.key)).toEqual(["shared", "a"]);
    expect(first.warnings).toEqual([]);
    expect(second.tasks.map((mapped) => mapped.key)).toEqual(["b"]);
    expect(second.warnings).toHaveLength(1);
  });

  it("leaves out completed tasks and subtasks by default", async () => {
    const { fetch, calls } = fakeAsana({
      ...ME,
      ...projectRoutes("p1", [
        task("open", "p1", {
          num_subtasks: 2,
          created_by: { gid: "u2", name: "Anne Stevens" },
        }),
      ]),
      "/tasks/open/subtasks": () =>
        page([
          task("sub-open", "p1", { memberships: [] }),
          task("sub-done", "p1", {
            memberships: [],
            completed: true,
            completed_at: "2026-01-01T00:00:00.000Z",
          }),
        ]),
    });
    const source = await connectAsana({ apiKey: TOKEN }, { fetch });

    const project = await source.readProject("p1", {
      includeComments: false,
      choices: { completed: "skip", attachments: false },
    });

    expect(project.tasks.map((mapped) => mapped.key).sort()).toEqual([
      "open",
      "sub-open",
    ]);
    expect(
      project.tasks.find((mapped) => mapped.key === "open")?.creator,
    ).toEqual({ key: "u2", name: "Anne Stevens" });
    const taskCall = calls.find((url) =>
      url.pathname.endsWith("/projects/p1/tasks"),
    );
    expect(taskCall?.searchParams.get("completed_since")).toBe("now");
  });

  it("lists project members and the people on its tasks, once each", async () => {
    const { fetch, calls } = fakeAsana({
      ...ME,
      "/projects/p1": () =>
        data({
          members: [{ gid: "u1", name: "Anne Stevens", email: "anne@x.test" }],
        }),
      "/projects/p1/tasks": () =>
        page([
          {
            gid: "t1",
            completed: false,
            assignee: { gid: "u2", name: "Ben" },
            created_by: { gid: "u1", name: "Anne Stevens" },
            followers: [{ gid: "u3", name: "Cleo", email: "cleo@x.test" }],
          },
        ]),
      "/projects/p2": () => data({ members: [{ gid: "u4" }] }),
      "/projects/p2/tasks": () =>
        page([{ gid: "t2", completed: false, created_by: { gid: "u5", name: "Dee" } }]),
    });
    const source = await connectAsana({ apiKey: TOKEN }, { fetch });

    expect(
      await source.listPeople?.(["p1", "p2"], { choices: { completed: "skip", attachments: false } }),
    ).toEqual([
      { key: "u1", name: "Anne Stevens", email: "anne@x.test" },
      { key: "u2", name: "Ben" },
      { key: "u3", name: "Cleo", email: "cleo@x.test" },
      { key: "u5", name: "Dee" },
    ]);
    const taskCall = calls.find((url) => url.pathname.endsWith("/p1/tasks"));
    expect(taskCall?.searchParams.get("completed_since")).toBe("now");
    expect(taskCall?.searchParams.get("opt_fields")).toContain("followers.email");
  });

  it("explains a project that cannot be found", async () => {
    const { fetch } = fakeAsana(ME);
    const source = await connectAsana({ apiKey: TOKEN }, { fetch });
    await expect(
      source.readProject("gone", { includeComments: false, choices: ALL }),
    ).rejects.toThrow(PROJECT_NOT_FOUND_MESSAGE);
  });

  it("passes on Asana's own error message", async () => {
    const { fetch } = fakeAsana({
      ...ME,
      "/workspaces": () => ({
        status: 400,
        body: { errors: [{ message: "limit: Must be between 1 and 100" }] },
      }),
    });
    const source = await connectAsana({ apiKey: TOKEN }, { fetch });
    await expect(source.listProjects()).rejects.toThrow(
      "Asana /workspaces: limit: Must be between 1 and 100",
    );
  });

  it("reads attachments and downloads stored files without the token", async () => {
    const asana = fakeAsana({
      ...ME,
      ...projectRoutes("p1", [
        task("t1", "p1", {
          html_notes:
            '<body>See <img data-asana-gid="a1" src="https://asana.test/inline/a1"></body>',
        }),
      ]),
      "/attachments": (url) => {
        expect(url.searchParams.get("parent")).toBe("t1");
        return page([
          {
            gid: "a1",
            name: "chart.png",
            host: "asana",
            size: 3,
            view_url: "https://asana.test/view/a1",
          },
          {
            gid: "a2",
            name: "Brief",
            host: "gdrive",
            view_url: "https://drive.test/brief",
          },
        ]);
      },
      "/attachments/a1": () =>
        data({ download_url: "https://files.asana.test/a1?signed=1" }),
    });
    const fetch: FetchLike = async (input, init) => {
      if (input.startsWith("https://files.asana.test/")) {
        expect(new Headers(init?.headers).has("Authorization")).toBe(false);
        return new Response("png");
      }
      return asana.fetch(input, init);
    };
    const source = await connectAsana({ apiKey: TOKEN }, { fetch });

    const project = await source.readProject("p1", {
      includeComments: false,
      choices: { completed: "skip", attachments: true },
    });
    const [stored, linked] = project.tasks[0]?.attachments ?? [];
    expect(stored).toMatchObject({
      name: "chart.png",
      replaces: "https://asana.test/inline/a1",
      url: "https://asana.test/view/a1",
    });
    expect(linked).toEqual({ name: "Brief", url: "https://drive.test/brief" });
    const signal = new AbortController().signal;
    const file = await stored?.download?.({ signal });
    expect(await file?.text()).toBe("png");

    asana.calls.length = 0;
    const fresh = await connectAsana({ apiKey: TOKEN }, { fetch });
    const withoutFiles = await fresh.readProject("p1", {
      includeComments: false,
      choices: { completed: "skip", attachments: false },
    });
    expect(withoutFiles.tasks).toHaveLength(1);
    expect(withoutFiles.tasks[0]?.attachments).toBeUndefined();
    expect(asana.calls.some((url) => url.pathname.endsWith("/attachments"))).toBe(
      false,
    );
  });
});

import {
  createJsonClient,
  type JsonClient,
  SourceHttpError,
} from "../http.js";
import type { FetchLike } from "@kaneo/plugin-sdk/server";
import type {
  AsanaAttachment,
  AsanaPage,
  AsanaProject,
  AsanaProjectSummary,
  AsanaSection,
  AsanaStory,
  AsanaTask,
  AsanaUser,
  AsanaWorkspace,
} from "./api-types.js";

export const ASANA_API_URL = "https://app.asana.com/api/1.0";

export const INVALID_TOKEN_MESSAGE =
  "Asana rejected the personal access token. Create a new one in the Asana developer console and try again.";

const PAGE_SIZE = 100;

const BASE_TASK_FIELDS = [
  "name",
  "resource_subtype",
  "completed",
  "completed_at",
  "created_at",
  "created_by.name",
  "created_by.email",
  "start_on",
  "start_at",
  "due_on",
  "due_at",
  "notes",
  "html_notes",
  "assignee.name",
  "assignee.email",
  "parent",
  "memberships.project",
  "memberships.section",
  "tags.name",
  "tags.color",
  "custom_fields.name",
  "custom_fields.resource_subtype",
  "custom_fields.enum_value.name",
  "num_subtasks",
];

const TASK_PEOPLE_FIELDS = [
  "completed",
  "completed_at",
  "assignee.name",
  "assignee.email",
  "created_by.name",
  "created_by.email",
  "followers.name",
  "followers.email",
];

// Dependencies are a paid Asana feature, so they are requested separately
// from the base fields and dropped when a workspace refuses them.
const DEPENDENCY_FIELD = "dependencies";

const ATTACHMENT_FIELDS = ["name", "host", "size", "permanent_url", "view_url"];

const STORY_FIELDS = [
  "resource_subtype",
  "text",
  "html_text",
  "created_at",
  "created_by.name",
  "created_by.email",
];

export type AsanaClientOptions = {
  token: string;
  fetch?: FetchLike;
  signal?: AbortSignal;
};

export type TaskListOptions = {
  withDependencies: boolean;
  /** Asana's completed_since filter for the project's task list. */
  completedSince?: string;
};

export class AsanaClient {
  private readonly options: AsanaClientOptions;
  private readonly http: JsonClient;

  constructor(options: AsanaClientOptions) {
    this.options = options;
    this.http = createJsonClient({
      service: "Asana",
      baseUrl: ASANA_API_URL,
      headers: () => ({ Authorization: `Bearer ${options.token}` }),
      fetch: options.fetch,
      signal: options.signal,
      describeUnauthorized: INVALID_TOKEN_MESSAGE,
    });
  }

  withSignal(signal: AbortSignal | undefined): AsanaClient {
    if (!signal) return this;
    const current = this.options.signal;
    return new AsanaClient({
      ...this.options,
      signal: current ? AbortSignal.any([current, signal]) : signal,
    });
  }

  async me(): Promise<AsanaUser> {
    return this.get<AsanaUser>("/users/me", { opt_fields: "name" });
  }

  listWorkspaces(): Promise<AsanaWorkspace[]> {
    return this.collect<AsanaWorkspace>("/workspaces", { opt_fields: "name" });
  }

  listProjects(workspaceGid: string): Promise<AsanaProjectSummary[]> {
    return this.collect<AsanaProjectSummary>("/projects", {
      workspace: workspaceGid,
      archived: "false",
      opt_fields: "name,team.name",
    });
  }

  async listProjectMembers(projectGid: string): Promise<AsanaUser[]> {
    const project = await this.get<{ members?: AsanaUser[] | null }>(
      `/projects/${encodeURIComponent(projectGid)}`,
      { opt_fields: "members.name,members.email" },
    );
    return project.members ?? [];
  }

  /** Each task's assignee, creator and followers. Asana adds commenters as followers. */
  listTaskPeople(
    projectGid: string,
    completedSince: string | undefined,
  ): Promise<AsanaTask[]> {
    return this.collect<AsanaTask>(
      `/projects/${encodeURIComponent(projectGid)}/tasks`,
      {
        opt_fields: TASK_PEOPLE_FIELDS.join(","),
        ...(completedSince ? { completed_since: completedSince } : {}),
      },
    );
  }

  getProject(projectGid: string): Promise<AsanaProject> {
    return this.get<AsanaProject>(
      `/projects/${encodeURIComponent(projectGid)}`,
      {
        opt_fields: "name,notes",
      },
    );
  }

  listSections(projectGid: string): Promise<AsanaSection[]> {
    return this.collect<AsanaSection>(
      `/projects/${encodeURIComponent(projectGid)}/sections`,
      { opt_fields: "name" },
    );
  }

  listProjectTasks(
    projectGid: string,
    options: TaskListOptions,
    onPage?: (count: number) => void,
  ): Promise<AsanaTask[]> {
    return this.collect<AsanaTask>(
      `/projects/${encodeURIComponent(projectGid)}/tasks`,
      {
        opt_fields: taskFields(options),
        ...(options.completedSince
          ? { completed_since: options.completedSince }
          : {}),
      },
      onPage,
    );
  }

  listSubtasks(
    taskGid: string,
    options: TaskListOptions,
  ): Promise<AsanaTask[]> {
    return this.collect<AsanaTask>(
      `/tasks/${encodeURIComponent(taskGid)}/subtasks`,
      { opt_fields: taskFields(options) },
    );
  }

  listStories(taskGid: string): Promise<AsanaStory[]> {
    return this.collect<AsanaStory>(
      `/tasks/${encodeURIComponent(taskGid)}/stories`,
      { opt_fields: STORY_FIELDS.join(",") },
    );
  }

  listAttachments(taskGid: string): Promise<AsanaAttachment[]> {
    return this.collect<AsanaAttachment>("/attachments", {
      parent: taskGid,
      opt_fields: ATTACHMENT_FIELDS.join(","),
    });
  }

  /**
   * Downloads a file stored in Asana. Its download link expires after a few
   * minutes, so a fresh one is requested first. The link is signed, so the
   * download itself goes without the token.
   */
  async downloadAttachment(attachmentGid: string): Promise<Response> {
    const { download_url: url } = await this.get<{
      download_url?: string | null;
    }>(`/attachments/${encodeURIComponent(attachmentGid)}`, {
      opt_fields: "download_url",
    });
    if (!url) throw new Error("Asana gave no download link for this file.");
    const fetchImpl =
      this.options.fetch ?? ((input, init) => fetch(input, init));
    return fetchImpl(url, { signal: this.options.signal });
  }

  private async get<T>(
    path: string,
    query: Record<string, string>,
  ): Promise<T> {
    const body = await this.request<{ data: T }>(path, query);
    return body.data;
  }

  private async collect<T>(
    path: string,
    query: Record<string, string>,
    onPage?: (count: number) => void,
  ): Promise<T[]> {
    const items: T[] = [];
    let offset: string | null = null;
    do {
      const page: AsanaPage<T> = await this.request<AsanaPage<T>>(path, {
        ...query,
        limit: String(PAGE_SIZE),
        ...(offset ? { offset } : {}),
      });
      items.push(...(page.data ?? []));
      onPage?.(items.length);
      offset = page.next_page?.offset ?? null;
    } while (offset);
    return items;
  }

  private async request<T>(
    path: string,
    query: Record<string, string>,
  ): Promise<T> {
    const search = new URLSearchParams(query).toString();
    try {
      return await this.http.request<T>(search ? `${path}?${search}` : path);
    } catch (error) {
      throw withAsanaMessage(error);
    }
  }
}

function taskFields({ withDependencies }: TaskListOptions): string {
  return (
    withDependencies
      ? [...BASE_TASK_FIELDS, DEPENDENCY_FIELD]
      : BASE_TASK_FIELDS
  ).join(",");
}

// Asana reports failures as { errors: [{ message }] }, which the shared
// client does not read, so its message is put back on the error here.
function withAsanaMessage(error: unknown): unknown {
  if (!(error instanceof SourceHttpError) || error.status === 401) {
    return error;
  }
  const message = asanaErrorMessage(error.body);
  if (!message) return error;
  const prefix = error.message.split(": ")[0];
  return new SourceHttpError(`${prefix}: ${message}`, error.status, error.body);
}

function asanaErrorMessage(body: unknown): string | undefined {
  if (typeof body !== "object" || body === null) return undefined;
  const errors = (body as { errors?: unknown }).errors;
  if (!Array.isArray(errors)) return undefined;
  const first: unknown = errors[0];
  if (typeof first !== "object" || first === null) return undefined;
  const message = (first as { message?: unknown }).message;
  return typeof message === "string" && message.trim()
    ? message.trim()
    : undefined;
}

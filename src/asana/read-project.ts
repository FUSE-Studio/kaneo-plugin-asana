import { SourceHttpError } from "../http.js";
import type {
  AsanaAttachment,
  AsanaProject,
  AsanaSection,
  AsanaStory,
  AsanaTask,
} from "./api-types.js";
import type { AsanaClient, TaskListOptions } from "./client.js";
import { keepsTask } from "./completed.js";

export const COMMENT_PROGRESS_STEP = 10;

export const PROJECT_NOT_FOUND_MESSAGE =
  "This Asana project was not found. It may have been deleted, or the token can no longer access it.";

export type AsanaProjectData = {
  project: AsanaProject;
  sections: AsanaSection[];
  tasks: AsanaTask[];
  stories: Map<string, AsanaStory[]>;
  attachments: Map<string, AsanaAttachment[]>;
  skipped: AsanaTask[];
};

export type ReadAsanaProjectOptions = {
  includeComments: boolean;
  includeAttachments?: boolean;
  // Tasks an earlier project in this import already brought in.
  alreadyImported: ReadonlySet<string>;
  /** Asana's completed_since filter; completed tasks before it are left out. Undefined keeps every task. */
  completedSince?: string;
  onProgress?: (message: string) => void;
};

export async function readAsanaProject(
  client: AsanaClient,
  projectGid: string,
  {
    includeComments,
    includeAttachments = false,
    alreadyImported,
    completedSince,
    onProgress,
  }: ReadAsanaProjectOptions,
): Promise<AsanaProjectData> {
  onProgress?.("Reading project");
  const project = await readProjectRecord(client, projectGid);

  onProgress?.("Reading sections");
  const sections = await client.listSections(projectGid);

  onProgress?.("Reading tasks");
  const { tasks: listed, options } = await listTasks(
    client,
    projectGid,
    completedSince,
    (count) => onProgress?.(`Reading tasks (${count} so far)`),
  );
  const topLevel = listed.filter(
    (task) =>
      task.resource_subtype !== "section" && keepsTask(task, completedSince),
  );
  const skipped = topLevel.filter((task) => alreadyImported.has(task.gid));
  const kept = topLevel.filter((task) => !alreadyImported.has(task.gid));

  const tasks = await withSubtasks(
    client,
    kept,
    options,
    alreadyImported,
    onProgress,
  );

  const stories = new Map<string, AsanaStory[]>();
  if (includeComments) {
    for (const [index, task] of tasks.entries()) {
      stories.set(task.gid, await client.listStories(task.gid));
      const done = index + 1;
      if (done % COMMENT_PROGRESS_STEP === 0 || done === tasks.length) {
        onProgress?.(`Reading comments (${done} of ${tasks.length} tasks)`);
      }
    }
  }

  const attachments = new Map<string, AsanaAttachment[]>();
  if (includeAttachments) {
    for (const [index, task] of tasks.entries()) {
      const listed = await client.listAttachments(task.gid);
      if (listed.length > 0) attachments.set(task.gid, listed);
      const done = index + 1;
      if (done % COMMENT_PROGRESS_STEP === 0 || done === tasks.length) {
        onProgress?.(`Reading attachments (${done} of ${tasks.length} tasks)`);
      }
    }
  }

  return { project, sections, tasks, stories, attachments, skipped };
}

async function readProjectRecord(
  client: AsanaClient,
  projectGid: string,
): Promise<AsanaProject> {
  try {
    return await client.getProject(projectGid);
  } catch (error) {
    if (
      error instanceof SourceHttpError &&
      (error.status === 403 || error.status === 404)
    ) {
      throw new Error(PROJECT_NOT_FOUND_MESSAGE);
    }
    throw error;
  }
}

// Dependencies need a paid plan. Asana answers 402 when a workspace without
// one asks for them; such a workspace has none to import anyway.
async function listTasks(
  client: AsanaClient,
  projectGid: string,
  completedSince: string | undefined,
  onPage: (count: number) => void,
): Promise<{ tasks: AsanaTask[]; options: TaskListOptions }> {
  const options = { withDependencies: true, completedSince };
  try {
    return {
      tasks: await client.listProjectTasks(projectGid, options, onPage),
      options,
    };
  } catch (error) {
    if (!(error instanceof SourceHttpError) || error.status !== 402)
      throw error;
    const fallback = { withDependencies: false, completedSince };
    return {
      tasks: await client.listProjectTasks(projectGid, fallback, onPage),
      options: fallback,
    };
  }
}

// Subtasks are usually not members of the project, so they are read task by
// task, down every level.
async function withSubtasks(
  client: AsanaClient,
  topLevel: AsanaTask[],
  options: TaskListOptions,
  alreadyImported: ReadonlySet<string>,
  onProgress?: (message: string) => void,
): Promise<AsanaTask[]> {
  const tasks = [...topLevel];
  const known = new Set(tasks.map((task) => task.gid));
  const queue = tasks.filter(hasSubtasks);
  let subtaskCount = 0;

  while (queue.length > 0) {
    const parent = queue.shift() as AsanaTask;
    for (const subtask of await client.listSubtasks(parent.gid, options)) {
      if (known.has(subtask.gid) || alreadyImported.has(subtask.gid)) continue;
      if (!keepsTask(subtask, options.completedSince)) continue;
      known.add(subtask.gid);
      tasks.push(subtask);
      subtaskCount++;
      if (hasSubtasks(subtask)) queue.push(subtask);
    }
    onProgress?.(`Reading subtasks (${subtaskCount} so far)`);
  }

  return tasks;
}

function hasSubtasks(task: AsanaTask): boolean {
  return (task.num_subtasks ?? 0) > 0;
}

import type {
  ImportConnectOptions,
  ImportedProject,
  ImportSource,
  ReadProjectOptions,
  SourcePerson,
  SourceProject,
} from "@kaneo/plugin-sdk/server";
import type { AsanaProjectSummary, AsanaWorkspace } from "./api-types.js";
import { AsanaClient } from "./client.js";
import {
  type CompletedChoice,
  completedSince,
  keepsTask,
} from "./completed.js";
import { mapProject } from "./mapping.js";
import { toSourcePeople } from "./people.js";
import { readAsanaProject } from "./read-project.js";

export type AsanaCredentials = {
  apiKey: string;
};

export type AsanaChoices = {
  completed: CompletedChoice;
  attachments: boolean;
};

export const MISSING_TOKEN_MESSAGE =
  "Enter an Asana personal access token. Create one in the Asana developer console under Personal access tokens.";

export async function connectAsana(
  credentials: AsanaCredentials,
  options: Partial<ImportConnectOptions>,
): Promise<ImportSource<AsanaChoices>> {
  const token = credentials.apiKey?.trim();
  if (!token) throw new Error(MISSING_TOKEN_MESSAGE);

  const client = new AsanaClient({
    token,
    fetch: options.fetch,
    signal: options.signal,
  });
  await client.me();

  // An Asana task can be in several projects. Within one import run, a task
  // goes to the first selected project that has it and is skipped after that.
  const imported = new Set<string>();

  return {
    async listProjects(): Promise<SourceProject[]> {
      const workspaces = await client.listWorkspaces();
      const projects: SourceProject[] = [];
      for (const workspace of workspaces) {
        for (const project of await client.listProjects(workspace.gid)) {
          projects.push({
            id: project.gid,
            name: project.name,
            ...projectDetail(project, workspace, workspaces.length > 1),
          });
        }
      }
      return projects.sort((a, b) => a.name.localeCompare(b.name));
    },

    // Project members, plus each task's assignee, creator and followers;
    // Asana makes everyone who comments on a task a follower. Subtasks aren't
    // read here, so people only on subtasks are matched automatically.
    async listPeople(projectGids, { choices, signal }): Promise<SourcePerson[]> {
      const scoped = client.withSignal(signal);
      const since = completedSince(choices?.completed ?? "skip");
      const users = [];
      for (const gid of projectGids) {
        users.push(...(await scoped.listProjectMembers(gid)));
        for (const task of await scoped.listTaskPeople(gid, since)) {
          if (!keepsTask(task, since)) continue;
          if (task.assignee) users.push(task.assignee);
          if (task.created_by) users.push(task.created_by);
          users.push(...(task.followers ?? []));
        }
      }
      return toSourcePeople(users);
    },

    async readProject(
      projectGid: string,
      readOptions: ReadProjectOptions<AsanaChoices>,
    ): Promise<ImportedProject> {
      const scoped = client.withSignal(readOptions.signal);
      const data = await readAsanaProject(
        scoped,
        projectGid,
        {
          includeComments: readOptions.includeComments,
          includeAttachments: readOptions.choices?.attachments ?? true,
          alreadyImported: imported,
          completedSince: completedSince(
            readOptions.choices?.completed ?? "skip",
          ),
          onProgress: readOptions.onProgress,
        },
      );
      for (const task of data.tasks) imported.add(task.gid);
      // Kaneo downloads the files while it saves the project, after reading is
      // done, so each download gets its own signal instead of the read's.
      return mapProject(data, (gid, signal) =>
        client.withSignal(signal).downloadAttachment(gid),
      );
    },
  };
}

function projectDetail(
  project: AsanaProjectSummary,
  workspace: AsanaWorkspace,
  showWorkspace: boolean,
): { detail?: string } {
  const parts = [
    project.team?.name?.trim(),
    showWorkspace ? workspace.name.trim() : undefined,
  ].filter((part): part is string => Boolean(part));
  return parts.length > 0 ? { detail: parts.join(" · ") } : {};
}

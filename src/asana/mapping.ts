import { toIsoDate } from "../iso-date.js";
import type { ImportedProject, ImportedTask } from "@kaneo/plugin-sdk/server";
import type { AsanaAttachment, AsanaStory, AsanaTask } from "./api-types.js";
import { type DownloadAttachment, mapAttachments } from "./attachments.js";
import { type AsanaColumns, mapColumns } from "./columns.js";
import { mapComments } from "./comments.js";
import { asanaText } from "./html.js";
import { mapLabels, taskLabelKeys } from "./labels.js";
import { toPerson } from "./people.js";
import { mapPriority } from "./priority.js";
import type { AsanaProjectData } from "./read-project.js";
import { mapRelations } from "./relations.js";

const NO_DOWNLOAD: DownloadAttachment = async () => {
  throw new Error("Attachments can't be downloaded here.");
};

export function mapProject(
  data: AsanaProjectData,
  download: DownloadAttachment = NO_DOWNLOAD,
): ImportedProject {
  const { project, sections, tasks, stories, attachments, skipped } = data;
  const columns = mapColumns(
    sections,
    tasks.some((task) => task.completed),
  );
  const columnFor = createPlacement(project.gid, tasks, columns);
  const rank = new Map<string | null, number>([[null, -1]]);
  columns.columns.forEach((column, index) => rank.set(column.key, index));

  const mapped = tasks.map((task) =>
    mapTask(
      task,
      columnFor(task),
      stories.get(task.gid) ?? [],
      attachments.get(task.gid) ?? [],
      download,
    ),
  );
  const description = project.notes?.trim();

  return {
    name: project.name,
    ...(description ? { description } : {}),
    columns: columns.columns,
    labels: mapLabels(tasks),
    tasks: sortByColumn(mapped, rank),
    relations: mapRelations(tasks),
    warnings: skippedWarning(skipped.length),
  };
}

export function mapTask(
  task: AsanaTask,
  columnKey: string | null,
  stories: AsanaStory[],
  attachments: readonly AsanaAttachment[] = [],
  download: DownloadAttachment = NO_DOWNLOAD,
): ImportedTask {
  const startDate = toIsoDate(task.start_at ?? task.start_on);
  const dueDate = toIsoDate(task.due_at ?? task.due_on);
  const createdAt = toIsoDate(task.created_at);
  const assignee = toPerson(task.assignee);
  const creator = toPerson(task.created_by);
  return {
    key: task.gid,
    columnKey,
    title: task.name,
    description: asanaText(task.html_notes, task.notes),
    priority: mapPriority(task),
    ...(startDate ? { startDate } : {}),
    ...(dueDate ? { dueDate } : {}),
    ...(createdAt ? { createdAt } : {}),
    ...(creator ? { creator } : {}),
    ...(assignee ? { assignee } : {}),
    labelKeys: taskLabelKeys(task),
    comments: mapComments(stories),
    ...(attachments.length > 0
      ? { attachments: mapAttachments(attachments, task.html_notes, download) }
      : {}),
  };
}

// Completed tasks go to the done column. Others go to their section in this
// project. A subtask that is not in the project follows its parent's section,
// and anything left unplaced goes to the backlog.
function createPlacement(
  projectGid: string,
  tasks: AsanaTask[],
  columns: AsanaColumns,
): (task: AsanaTask) => string | null {
  const byGid = new Map(tasks.map((task) => [task.gid, task]));

  function sectionPlacement(
    task: AsanaTask,
    visited: Set<string>,
  ): string | null | undefined {
    visited.add(task.gid);
    const membership = task.memberships?.find(
      (candidate) => candidate.project?.gid === projectGid,
    );
    const placed = columns.sectionColumn(membership?.section?.gid);
    if (placed !== undefined) return placed;
    const parent = task.parent ? byGid.get(task.parent.gid) : undefined;
    return parent && !visited.has(parent.gid)
      ? sectionPlacement(parent, visited)
      : undefined;
  }

  return (task) => {
    if (task.completed) return columns.completedColumnKey;
    return sectionPlacement(task, new Set()) ?? null;
  };
}

function sortByColumn(
  tasks: ImportedTask[],
  rank: ReadonlyMap<string | null, number>,
): ImportedTask[] {
  return tasks
    .map((task, index) => ({ task, index }))
    .sort(
      (a, b) =>
        (rank.get(a.task.columnKey) ?? rank.size) -
          (rank.get(b.task.columnKey) ?? rank.size) || a.index - b.index,
    )
    .map(({ task }) => task);
}

function skippedWarning(count: number): string[] {
  if (count === 0) return [];
  const tasks = count === 1 ? "1 task is" : `${count} tasks are`;
  const them = count === 1 ? "it was" : "they were";
  return [
    `${tasks} also in a project imported earlier in this run, so ${them} skipped here to avoid duplicates.`,
  ];
}

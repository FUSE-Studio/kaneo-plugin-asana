import type {
  ImportedRelation,
  ImportedRelationType,
} from "@kaneo/plugin-sdk/server";
import type { AsanaTask } from "./api-types.js";

export function mapRelations(tasks: AsanaTask[]): ImportedRelation[] {
  const taskGids = new Set(tasks.map((task) => task.gid));
  const seen = new Set<string>();
  const relations: ImportedRelation[] = [];

  function add(
    sourceKey: string,
    targetKey: string,
    type: ImportedRelationType,
  ): void {
    if (sourceKey === targetKey) return;
    if (!taskGids.has(sourceKey) || !taskGids.has(targetKey)) return;
    const id = `${type}:${sourceKey}:${targetKey}`;
    if (seen.has(id)) return;
    seen.add(id);
    relations.push({ sourceKey, targetKey, type });
  }

  for (const task of tasks) {
    if (task.parent) add(task.parent.gid, task.gid, "subtask");
    // A task's dependencies are the tasks that block it.
    for (const dependency of task.dependencies ?? []) {
      add(dependency.gid, task.gid, "blocks");
    }
  }

  return relations;
}

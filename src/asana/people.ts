import type { ImportedPerson, SourcePerson } from "@kaneo/plugin-sdk/server";
import type { AsanaUser } from "./api-types.js";

export function toPerson(
  user: AsanaUser | null | undefined,
): ImportedPerson | undefined {
  const name = user?.name?.trim();
  const email = user?.email?.trim();
  if (!name && !email) return undefined;
  return {
    ...(user?.gid ? { key: user.gid } : {}),
    ...(name ? { name } : {}),
    ...(email ? { email } : {}),
  };
}

/** The people in these projects, each once, for matching before the import. */
export function toSourcePeople(users: readonly AsanaUser[]): SourcePerson[] {
  const byGid = new Map<string, SourcePerson>();
  for (const user of users) {
    const person = toPerson(user);
    if (person && !byGid.has(user.gid)) byGid.set(user.gid, { ...person, key: user.gid });
  }
  return [...byGid.values()];
}

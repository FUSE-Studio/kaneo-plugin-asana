import { toIsoDate } from "../iso-date.js";
import type { ImportedComment } from "@kaneo/plugin-sdk/server";
import type { AsanaStory } from "./api-types.js";
import { asanaText } from "./html.js";
import { toPerson } from "./people.js";

const FALLBACK_AUTHOR = "Asana";

// A task's stories are its whole history (assignments, moves, edits). Only
// the comments people wrote are imported.
export function mapComments(stories: AsanaStory[]): ImportedComment[] {
  return stories
    .filter((story) => story.resource_subtype === "comment_added")
    .map((story) => {
      const createdAt = toIsoDate(story.created_at);
      return {
        author: toPerson(story.created_by) ?? { name: FALLBACK_AUTHOR },
        body: asanaText(story.html_text, story.text),
        ...(createdAt ? { createdAt } : {}),
      };
    })
    .filter((comment) => comment.body);
}

import { defineServer } from "@kaneo/plugin-sdk/server";
import { COMPLETED_OPTIONS } from "./asana/completed.js";
import { connectAsana } from "./asana/index.js";
import plugin from "./index.js";

export default defineServer(plugin, {
  setup(kaneo) {
    kaneo.importSource({
      name: "Asana",
      description:
        "Projects, sections, tasks, subtasks, tags, comments and attachments. Paste a personal access token.",
      intro:
        "Each Asana project becomes a project here, with its sections as columns.",
      unit: "project",
      fields: {
        apiKey: {
          type: "secret",
          label: "Personal access token",
          description:
            "In Asana, open My settings, then Apps, and choose View developer console. Under Personal access tokens, create a new token. It can read everything your Asana account can see; you can revoke it after the import.",
          placeholder: "2/1234567890...",
          required: true,
        },
      },
      choices: {
        completed: {
          type: "select",
          label: "Completed tasks",
          description:
            "Asana hides completed tasks, so a long-running project can have far more of them than you see. Each one adds requests to the import.",
          options: COMPLETED_OPTIONS,
          default: "skip",
        },
        attachments: {
          type: "boolean",
          label: "Attachments",
          description:
            "Copy files stored in Asana into Kaneo. Files linked from Google Drive, Dropbox and similar services stay links. Each task with files adds requests to the import.",
          default: true,
        },
      },
      credentialHint: "Check the personal access token.",
      connect: ({ apiKey }, options) => connectAsana({ apiKey }, options),
    });
  },
});

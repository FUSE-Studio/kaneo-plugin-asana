# kaneo-plugin-asana

A [Kaneo](https://kaneo.app) plugin that adds **Asana** to **Settings → Workspace → Import**. Each Asana project becomes a Kaneo project, with sections as columns, plus tasks, subtasks, tags, assignees, comments, attachments, and dependencies.

It uses the import source extension point in `@kaneo/plugin-sdk` (`kaneo.importSource`), so Kaneo runs the import itself: imported comments keep their author and date, imported tasks don't send notifications, and the run appears under **Recent imports**.

## Requirements

- A Kaneo version whose plugin SDK has import sources. `engines.kaneo` is set to `>=2.51.0` on the assumption that the next release ships them; adjust it once that's known.
- Until `@kaneo/plugin-sdk` with import sources is published, build against a Kaneo checkout. `package.json` links the SDK from `../kaneo/packages/plugin-sdk`, so clone this repo next to `kaneo`, then check out and build the branch with import sources there.

## Install

Like any Kaneo plugin: install it in the folder mounted at `/kaneo` and add it to your config. See [Plugins](https://kaneo.app/docs/core/plugins).

```ts
// kaneo.config.ts
import { defineConfig } from "@kaneo/config";
import asana from "kaneo-plugin-asana";

export default defineConfig({
  plugins: [asana()],
});
```

Plugins you add are off in every workspace until a workspace admin turns them on in **Settings → Workspace → Plugins**.

## Develop

```bash
pnpm install
pnpm build       # kaneo-plugin build: dist/index.js, dist/index.d.ts, dist/server.js
pnpm test
pnpm typecheck
```

The plugin is server-only: it has no web entry. Kaneo renders the connect form from the fields declared in `src/server.ts`.

`src/http.ts` is a copy of the JSON client in Kaneo's internal `@kaneo/importers` package, so the plugin doesn't depend on a private package. If Kaneo adopts this plugin as a built-in one, it can import that client again.

## Import from Asana

### Before you start

You need:

- To be an admin of the Kaneo workspace you are importing into.
- An Asana personal access token. In Asana, open **My settings → Apps**, choose **View developer console**, and create a token under **Personal access tokens**. The token can read everything your Asana account can see.

Invite your team to the Kaneo workspace first. Assignees are matched by email, so anyone who isn't a member yet will have their tasks imported unassigned.

### Connect

1. In Kaneo, open **Settings → Workspace → Import** and choose **Asana**.
2. Paste your personal access token.
3. Select the projects to import.
4. Next to each selected project, keep **New project**, or choose an existing Kaneo project to add its tasks to.
5. Under **Completed tasks**, choose whether to leave completed tasks out (the default), bring those completed in the last 30 days, 90 days, or year, or bring all of them. Asana hides completed tasks, so a long-running project can have far more of them than you see, and each one makes the import slower.
6. Leave comments on, or turn them off.
7. Leave **Attachments** on to copy files stored in Asana into Kaneo, or turn it off for a faster import.
8. Leave **Link people to members** on to credit tasks and comments to the members who wrote them. Then, under **Match people**, check the member suggested for each person in the selected projects, change any match, or choose **Don't link**. Kaneo suggests the member with the same email, or the only one with the same name.
9. Start the import. You can leave the page while it runs and check **Recent imports** later.

### What carries over

| Asana | Kaneo |
| --- | --- |
| Project | Project. Asana projects have no key, so Kaneo makes one from the project name |
| Project description | Project description |
| Sections | Columns, in Asana's order. A section named **Done**, **Complete**, **Completed**, **Finished**, or **Closed** becomes a final column |
| A section named **Backlog** | The project's **Backlog** instead of a column |
| Completed tasks | Left out by default. When included, they go to the project's done section when it has one, otherwise to a final **Done** column |
| Task | Task |
| Description | Task description, in Markdown |
| A **Priority** dropdown field with options like Urgent, High, Medium, or Low | The same priority |
| Start and due dates | Start and due dates |
| Assignee | Assignee: the member you matched, or else the member with the same email |
| Task creator | The task's creator in its history: the matched member, or else their Asana name, marked as imported by you |
| Tags | Labels, with their colors. Tags with the same name become one label |
| Comments | Comments with their date, owned by the matched member, or else shown with the author's Asana name |
| Attachments | Copied into Kaneo's file storage. Images in a description stay in place; other files are listed under **Attachments** at the end of the description. Files from Google Drive, Dropbox and other linked services stay links |
| Subtasks, at every level | Tasks with subtask relations. A subtask that isn't in the project itself goes in its parent's column |
| Dependencies | Blocks relations |

### Tasks in more than one project

An Asana task can belong to several projects, but a Kaneo task belongs to one. When you import several projects in one run, each task goes to the first selected project that has it and is skipped in the others. The report for those other projects says how many tasks were skipped.

Projects are imported in the order you select them, so select the project you want shared tasks to live in first. Importing the projects in separate runs brings the shared tasks in once per run.

### What doesn't

- **Archived projects.** They aren't listed. Unarchive a project in Asana to import it.
- **Some attachments.** A file links to Asana instead of being copied when the Kaneo server has no file storage, the file is over the server's upload limit (10 MB by default), or it can't be downloaded. The import report warns about these. Attachments on comments aren't copied. Download anything you still need from Asana before you stop using it.
- **Custom fields**, other than a **Priority** dropdown.
- **Collaborators, followers, and likes.**
- **Task history**, such as assignment and section changes. Only comments are imported.
- **Subtask and dependency links to tasks in other projects.**
- **Portfolios, goals, and status updates.**
- **Task types.** Milestones and approvals become ordinary tasks.

### Troubleshooting

**The token is rejected**: check that you copied the whole token. Asana only shows it once, so create a new one if you lost it.

**A project is missing from the list**: the token only sees projects your Asana account can see, and archived projects aren't listed.

**The import is slow**: Kaneo reads each task's comments and subtasks with separate requests, and Asana limits how many requests a token can make each minute, especially on free plans. Kaneo waits and retries when it reaches the limit. Leave completed tasks out, or turn comments or attachments off, for a faster import.

**Tasks are unassigned**: the assignee's Asana email must match a member of the Kaneo workspace. Invite them, delete the imported project, and import it again, or assign the tasks by hand.

## License

MIT

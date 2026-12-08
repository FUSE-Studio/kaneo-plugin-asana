import TurndownService from "turndown";
import { gfm } from "turndown-plugin-gfm";

const service = new TurndownService({
  headingStyle: "atx",
  codeBlockStyle: "fenced",
  bulletListMarker: "-",
});
service.use(gfm);
// A mention of a person is a link to their Asana profile. Keep the "@Name"
// text and drop the link, which only works for members of that workspace.
service.addRule("asanaMention", {
  filter: (node) =>
    node.nodeName === "A" && node.getAttribute("data-asana-type") === "user",
  replacement: (content) => content,
});

// Asana rich text (html_notes, html_text) to Markdown, falling back to the
// plain-text version when there is no rich text.
export function asanaText(
  html: string | null | undefined,
  plain: string | null | undefined,
): string {
  if (html?.trim()) {
    const markdown = service
      .turndown(html)
      .replace(/\n{3,}/g, "\n\n")
      .trim();
    if (markdown) return markdown;
  }
  return plain?.trim() ?? "";
}

import type { ImportedAttachment } from "@kaneo/plugin-sdk/server";
import type { AsanaAttachment } from "./api-types.js";

export type DownloadAttachment = (
  gid: string,
  signal: AbortSignal,
) => Promise<Response>;

const IMAGE_TAG = /<img\b[^>]*>/gi;

function attribute(tag: string, name: string): string | undefined {
  const match = new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, "i").exec(
    tag,
  );
  const value = match?.[2] ?? match?.[3];
  return value === undefined ? undefined : decodeEntities(value);
}

function decodeEntities(value: string): string {
  return value
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

/** The `src` of each image in a description, by the Asana attachment it shows. */
export function inlineImageSources(
  html: string | null | undefined,
): Map<string, string> {
  const sources = new Map<string, string>();
  for (const [tag] of (html ?? "").matchAll(IMAGE_TAG)) {
    const gid = attribute(tag, "data-asana-gid");
    const src = attribute(tag, "src");
    if (gid && src && !sources.has(gid)) sources.set(gid, src);
  }
  return sources;
}

/**
 * Files stored in Asana can be copied; files linked from other services, such
 * as Google Drive or Dropbox, stay links.
 */
export function mapAttachments(
  attachments: readonly AsanaAttachment[],
  html: string | null | undefined,
  download: DownloadAttachment,
): ImportedAttachment[] {
  const inline = inlineImageSources(html);
  return attachments.map((attachment) => {
    const name = attachment.name?.trim() || "Attachment";
    const url = attachment.view_url ?? attachment.permanent_url ?? undefined;
    const replaces = inline.get(attachment.gid);
    const stored = (attachment.host ?? "asana") === "asana";
    return {
      name,
      ...(url ? { url } : {}),
      ...(attachment.size ? { size: attachment.size } : {}),
      ...(replaces ? { replaces } : {}),
      ...(stored
        ? { download: ({ signal }) => download(attachment.gid, signal) }
        : {}),
    };
  });
}

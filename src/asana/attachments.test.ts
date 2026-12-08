import { describe, expect, it, vi } from "vitest";
import { inlineImageSources, mapAttachments } from "./attachments.js";

describe("inlineImageSources", () => {
  it("finds each inline image's source by its attachment", () => {
    expect(
      inlineImageSources(
        '<body>Hi <img data-asana-gid="11" src="https://app.asana.com/get_asset?a=1&amp;b=2"><img src="https://x.test/no-gid.png"></body>',
      ),
    ).toEqual(new Map([["11", "https://app.asana.com/get_asset?a=1&b=2"]]));
    expect(inlineImageSources(null)).toEqual(new Map());
  });
});

describe("mapAttachments", () => {
  it("downloads files stored in Asana and links the rest", async () => {
    const download = vi.fn(async () => new Response("file"));
    const mapped = mapAttachments(
      [
        {
          gid: "11",
          name: "chart.png",
          host: "asana",
          size: 120,
          permanent_url: "https://app.asana.com/app/asana/-/get_asset?asset_id=11",
          view_url: "https://asana.test/view/11",
        },
        {
          gid: "12",
          name: " Brief ",
          host: "gdrive",
          view_url: "https://drive.test/brief",
        },
      ],
      '<img data-asana-gid="11" src="https://asana.test/inline/11">',
      download,
    );

    expect(mapped).toEqual([
      {
        name: "chart.png",
        url: "https://asana.test/view/11",
        size: 120,
        replaces: "https://asana.test/inline/11",
        download: expect.any(Function),
      },
      { name: "Brief", url: "https://drive.test/brief" },
    ]);
    const signal = new AbortController().signal;
    await mapped[0]?.download?.({ signal });
    expect(download).toHaveBeenCalledWith("11", signal);
  });
});

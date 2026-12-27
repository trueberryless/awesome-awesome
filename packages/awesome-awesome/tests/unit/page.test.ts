import { describe, expect, test } from "vitest";

import { findPage } from "../../src/libs/page.ts";
import type { HttpClient } from "../../src/libs/types.ts";

describe("findPage", () => {
  test.each([
    [
      "Open Graph tags",
      `<title>Guide | Site</title>
<meta content="It's a &quot;guide&quot;" property="og:description">
<meta name=description content='Ignored'>
<META property='og:title' content='The > Guide' />`,
      { description: "It's a &quot;guide&quot;", title: "The > Guide" },
    ],
    [
      "the title and description of the document",
      `<!-- <title>Old</title> --><title>
  Guide
</title><meta name="description" content="Explains."><meta property="og:title" content="">`,
      { description: "Explains.", title: "Guide" },
    ],
    ["nothing", "<p>Hello</p>", { description: undefined, title: undefined }],
  ])("reads %s", async (_, html, value) => {
    expect(await findPage(respond(html), "https://a.dev")).toEqual({
      kind: "ok",
      value,
    });
  });

  test.each([
    [
      "https://github.com/o/a",
      "GitHub - o/a: Does: things · GitHub",
      { description: "Does: things", title: "a" },
    ],
    [
      "https://github.com/o/a",
      "GitHub - o/a · GitHub",
      { description: undefined, title: "a" },
    ],
    [
      "https://github.com/o/a/tree/HEAD/packages/b",
      "a/packages/b at HEAD · o/a · GitHub",
      { description: undefined, title: "b" },
    ],
  ])("reads the GitHub page %s titled %s", async (url, title, value) => {
    const http = respond(
      `<title>${title}</title><meta property="og:description" content="Contribute to o/a">`
    );

    expect(await findPage(http, url)).toEqual({ kind: "ok", value });
  });

  test.each([
    ["comments", "<!--"],
    ["titles", "<title"],
    ["meta tags", "<meta "],
    ["quotes", `<meta a="'`],
    ["attributes", "<meta " + "a".repeat(50_000)],
    ["spaces", "<meta a" + " ".repeat(50_000)],
  ])("reads broken %s in linear time", { timeout: 2_000 }, async (_, part) => {
    const http = respond(part.repeat(200_000 / part.length));

    expect((await findPage(http, "https://a.dev")).kind).toBe("ok");
  });

  test("asks the registries about packages", async () => {
    const http = respond(
      JSON.stringify({
        crate: { description: "A crate" },
        description: "A package",
      })
    );
    const urls = [
      "https://npmx.dev/package/@me/tool",
      "https://crates.io/crates/tool",
    ];

    const pages = await Promise.all(urls.map((url) => findPage(http, url)));

    expect(pages).toEqual([
      { kind: "ok", value: { description: "A package" } },
      { kind: "ok", value: { description: "A crate" } },
    ]);
    expect(http.urls).toEqual([
      "https://registry.npmjs.org/@me%2ftool/latest",
      "https://crates.io/api/v1/crates/tool",
    ]);
  });

  test("passes on that there is no answer", async () => {
    const unknown = { kind: "unknown", reason: "timeout" } as const;

    expect(
      await findPage({ request: async () => unknown }, "https://a.dev")
    ).toEqual(unknown);
  });
});

function respond(text: string): HttpClient & { urls: string[] } {
  const urls: string[] = [];
  return {
    async request(url) {
      urls.push(url);
      return { headers: {}, kind: "ok", status: 200, text };
    },
    urls,
  };
}

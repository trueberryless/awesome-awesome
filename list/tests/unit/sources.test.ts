import { expect, test } from "vitest";

import { parseEntries } from "../../src/sources/awesome-list.ts";

const MARKDOWN = [
  "# Awesome",
  "## Platforms",
  "- [Node.js](https://github.com/o/node#readme) - JavaScript runtime.",
  "\t- [Tools](https://github.com/o/tools) - Command line tools.",
].join("\n");

test("reads sections and names of nested lists from trusted lists", () => {
  expect(parseEntries(MARKDOWN, { isTrusted: true })).toEqual([
    {
      description: expect.stringContaining("JavaScript runtime"),
      section: "Platforms",
      title: "Node.js",
      url: "https://github.com/o/node#readme",
    },
    {
      description: expect.stringContaining("Command line tools"),
      section: "Platforms",
      title: "Node.js: Tools",
      url: "https://github.com/o/tools",
    },
  ]);
});

test("only takes the links from other lists", () => {
  expect(parseEntries(MARKDOWN, { isTrusted: false })).toEqual([
    { url: "https://github.com/o/node#readme" },
    { url: "https://github.com/o/tools" },
  ]);
});

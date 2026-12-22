import { expect, test } from "vitest";

import { parseList } from "../../src/libs/list.ts";

test("knows the headings and the items around an entry", () => {
  const markdown = [
    "# Awesome",
    "## Contents",
    "- [Platforms](#platforms)",
    "## Platforms",
    "- [Node.js](https://nodejs.example) - JavaScript runtime.",
    "\t- [Tools](https://tools.example)",
    "- Linux - Not a link.",
    "\t- [Containers](https://containers.example)",
  ].join("\n");

  expect(parseList(markdown)).toMatchObject([
    { headings: ["Platforms"], parents: [], title: "Node.js" },
    { headings: ["Platforms"], parents: ["Node.js"], title: "Tools" },
    { headings: ["Platforms"], parents: ["Linux"], title: "Containers" },
  ]);
});

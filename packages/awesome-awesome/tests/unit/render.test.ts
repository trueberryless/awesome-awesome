import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";

import { lintReadme } from "../../src/libs/lint.ts";
import { renderReadme } from "../../src/libs/render.ts";
import type { StateEntity } from "../../src/libs/state.ts";
import { cleanDescription, cleanInline } from "../../src/libs/text.ts";
import { readCassette, type HttpCassette } from "./cassette.ts";
import { createConfig, TEMPLATE } from "./utils.ts";

const config = createConfig({
  markers: { cli: "⌨️", pinned: "⭐" },
  sortPrefixes: ["thing-"],
});

const TRICKY_TEXTS = [
  "éclair recipes",
  "snake_case names",
  "_private names",
  "iOS and mdBook clients",
  "Документация для библиотеки",
  "Ελληνικά",
  "日本語のドキュメント。",
  "2nd generation",
  "@scope/name for docs",
  "v2.0 of everything",
  "l'éditeur",
  "x",
  "🚀 fast",
  "ends with emoji 🚀",
  "(in parentheses)",
  "Foo_Bar tools",
  "h264-video tools",
  "[brackets] and {braces} | pipes",
  "https://example.com is the site",
  "a “quoted ending”",
  "Really?!",
  "etc...",
  "# heading",
  "1. list",
  "foo@example.com",
].map((description, index) => ({ description, name: `tricky${index}` }));

describe("renderReadme", () => {
  test("sorts, counts and escapes entries", () => {
    const readme = renderReadme(TEMPLATE, config, [
      createEntity("thing-c", { flags: ["cli", "pinned"] }),
      createEntity("b", { description: "Uses [brackets] and *stars*." }),
      createEntity("thing-a", { status: "missing" }),
      createEntity("d", { section: "tools/cli" }),
      createEntity("hidden", { status: "candidate" }),
    ]);

    expect(readme).toMatchInlineSnapshot(`
      "# Awesome Things [![Awesome](https://awesome.re/badge.svg)](https://awesome.re)

      > A list of things.

      ## Contents

      - [Tools](#tools) (4)
        - [Command Line](#command-line) (1)

      ## Tools

      - [thing-c](https://thing-c.dev) - A thing. ⌨️ ⭐
      - [thing-a](https://thing-a.dev) - A thing.
      - [b](https://b.dev) - Uses \\[brackets] and \\*stars\\*.

      ### Command Line

      - [d](https://d.dev) - A thing.

      ## Contributing

      See the [guidelines](CONTRIBUTING.md).
      "
    `);
  });

  test("sorts equal titles by id", () => {
    const readme = renderReadme(TEMPLATE, config, [
      createEntity("b", { title: "Same" }),
      createEntity("a", { title: "same" }),
    ]);

    expect(readme.indexOf("a.dev")).toBeLessThan(readme.indexOf("b.dev"));
  });

  test("refuses to link a URL twice", () => {
    const twice = [
      createEntity("a"),
      createEntity("b", { url: "https://www.a.dev/#readme" }),
    ];

    expect(() => renderReadme(TEMPLATE, config, twice)).toThrow(
      "https://www.a.dev/#readme is linked by `url:b.dev` and by `url:a.dev`."
    );
    expect(() =>
      renderReadme(`${TEMPLATE}[A](https://a.dev)`, config, [createEntity("a")])
    ).toThrow("by `README.template.md` or a section intro");
  });

  test("refuses unknown sections and incomplete templates", () => {
    expect(() =>
      renderReadme(TEMPLATE, config, [createEntity("a", { section: "x" })])
    ).toThrow("unknown section `x`");
    expect(() => renderReadme("{{toc}}", config, [])).toThrow(
      "exactly one `{{sections}}`"
    );
  });

  test(
    "passes awesome-lint with real descriptions",
    { timeout: 30_000 },
    async () => {
      const entities = [
        ...getNpmTexts(),
        ...getCrateTexts(),
        ...TRICKY_TEXTS,
      ].map(({ description, name }, index): StateEntity => {
        const title = cleanInline(name);
        return createEntity(`site${index}`, {
          description: cleanDescription(description ?? "", title),
          title,
        });
      });
      const root = mkdtempSync(join(tmpdir(), "awesome-lint-"));
      writeFileSync(join(root, "contributing.md"), "Contribute.");
      writeFileSync(
        join(root, "readme.md"),
        renderReadme(TEMPLATE, config, entities)
      );

      try {
        expect(entities.length).toBeGreaterThan(100);
        expect(
          await lintReadme(join(root, "readme.md"), { isOffline: true })
        ).toEqual([]);
      } finally {
        rmSync(root, { force: true, recursive: true });
      }
    }
  );
});

function createEntity(
  name: string,
  entity: Partial<StateEntity> = {}
): StateEntity {
  return {
    aliases: [],
    description: "A thing.",
    flags: [],
    id: `url:${name}.dev`,
    section: "tools",
    since: { listed: "2026-01-01" },
    status: "listed",
    title: name,
    url: `https://${name}.dev`,
    ...entity,
  };
}

function getNpmTexts() {
  return readCassette<HttpCassette>("npm-search").interactions.flatMap(
    ({ response }) =>
      (response.body as { objects: { package: Texts }[] }).objects.map(
        (object) => object.package
      )
  );
}

function getCrateTexts() {
  return readCassette<HttpCassette>("crates-search").interactions.flatMap(
    ({ response }) => (response.body as { crates: Texts[] }).crates
  );
}

interface Texts {
  description?: string;
  name: string;
}

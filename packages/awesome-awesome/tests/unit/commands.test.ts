import {
  appendFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";

import {
  runCheck,
  runCompare,
  runImport,
  runRender,
  runUpdate,
  runWhy,
} from "../../src/libs/commands.ts";
import { CONFIG_URL, createList } from "./golden.ts";
import { addDays, NOW } from "./utils.ts";

const GENERATED = [
  "data/state.json",
  "README.md",
  "CONTRIBUTING.md",
  ".awesome/report.md",
  ".awesome/report.json",
];

let list: ReturnType<typeof createList>;

beforeEach(() => {
  list = createList();
});

afterEach(() => {
  list.remove();
});

describe("runUpdate", () => {
  test("creates the expected files byte for byte", async () => {
    expect(await runUpdate(list.environment)).toBe(0);
    expect(await updateAfter(6)).toBe(0);

    for (const file of GENERATED) {
      const name = file.replace(/^.*\//, "");
      await expect(read(file)).toMatchFileSnapshot(
        `../fixtures/expected/${name}`
      );
    }
  });

  test("changes nothing in git when nothing happened", async () => {
    await updateAfter(0);
    await updateAfter(6);
    const before = GENERATED.slice(0, 3).map(read);
    await updateAfter(7);

    expect(GENERATED.slice(0, 3).map(read)).toEqual(before);
    expect(read(".awesome/report.md")).toMatch(/^## Triage\n\n.*\n$/);
  });

  test("returns another exit code for an unsafe run", async () => {
    await updateAfter(0);
    await updateAfter(6);
    appendFileSync(
      join(list.root, "README.template.md"),
      "\n[CLI](https://github.com/octo-org/fixture-cli)\n"
    );

    expect(await updateAfter(7)).toBe(2);
    expect(read(".awesome/report.md")).toMatch(/^\*\*Unsafe:\*\*/);
  });
});

test("a list in a folder writes to the root of its repository", async () => {
  const folder = join(list.root, "folder");
  mkdirSync(folder);
  for (const file of ["README.template.md", "data"]) {
    cpSync(join(list.root, file), join(folder, file), { recursive: true });
  }
  writeFileSync(
    join(folder, "awesome.config.ts"),
    [
      'import config from "../awesome.config.ts";',
      'export default { ...config, directory: "folder" };',
    ].join("\n")
  );
  const environment = { ...list.environment, root: folder };
  await runUpdate(environment);

  expect(read("README.md")).toContain("# Awesome Fixtures");
  expect(read("CONTRIBUTING.md")).toContain("(folder/data/curated.yaml)");
  expect(existsSync(join(folder, "README.md"))).toBe(false);
  expect(await runCheck(environment, { isOffline: true })).toBe(0);
});

describe("snapshots", () => {
  test("replay an update without any client", async () => {
    const directory = join(list.root, "snapshot");
    const { log, now, root } = list.environment;
    await runUpdate({
      ...list.environment,
      snapshot: { directory, isRecording: true },
    });
    const state = read("data/state.json");
    rmSync(join(list.root, "data/state.json"));

    await runUpdate({
      log,
      now,
      root,
      snapshot: { directory, isRecording: false },
    });

    expect(read("data/state.json")).toBe(state);
  });
});

describe("runCheck", () => {
  test("accepts the generated files", { timeout: 20_000 }, async () => {
    await updateAfter(0);
    await updateAfter(6);

    const code = await runCheck(list.environment, { isOffline: true });

    expect(list.output.at(-1)).toBe("No problems found.\n");
    expect(code).toBe(0);
  });

  test("accepts a list that only has candidates", async () => {
    rmSync(join(list.root, "README.template.md"));
    writeFileSync(join(list.root, "data/curated.yaml"), "");
    writeFileSync(
      join(list.root, "awesome.config.ts"),
      [
        `import config from ${JSON.stringify(CONFIG_URL)};`,
        "export default { ...config, sources: config.sources.slice(1, 2), rules: config.rules.slice(1) };",
      ].join("\n")
    );
    await updateAfter(0);

    expect(read("data/state.json")).toContain('"status": "candidate"');
    expect(read("data/state.json")).not.toContain('"status": "listed"');
    expect(await runCheck(list.environment, { isOffline: true })).toBe(0);
  });

  test("reports other lint errors of a list that only has candidates", async () => {
    writeFileSync(
      join(list.root, "README.template.md"),
      "# List\n\n> Things.\n\n## Contents\n\n{{toc}}\n\n{{sections}}\n"
    );
    writeFileSync(join(list.root, "data/curated.yaml"), "");
    await runRender(list.environment);

    expect(await runCheck(list.environment, { isOffline: true })).toBe(1);
    expect(list.output.at(-1)).toMatch(/^- .*Missing Awesome badge.*\n$/);
  });

  test("reports drift and lint errors", { timeout: 20_000 }, async () => {
    await updateAfter(0);
    writeFileSync(join(list.root, "README.md"), "# list\n");

    expect(await runCheck(list.environment, { isOffline: true })).toBe(1);
    expect(list.output.at(-1)).toContain("`README.md` is outdated");
    expect(list.output.at(-1)).toContain(
      "awesome-lint: line 1: Missing Awesome badge"
    );
  });

  test("reports broken invariants", { timeout: 20_000 }, async () => {
    await updateAfter(0);
    const state = JSON.parse(read("data/state.json"));
    const [first] = state.filter(
      ({ status }: { status: string }) => status === "listed"
    );
    state.push(
      { ...first, id: "url:copy.dev" },
      { ...first, aliases: [], id: "npm:copy", section: "nowhere", since: {} }
    );
    writeFileSync(join(list.root, "data/state.json"), JSON.stringify(state));

    await runCheck(list.environment, { isOffline: true });

    const output = list.output.at(-1);
    expect(output).toContain("isn't sorted or formatted");
    expect(output).toContain("belongs to");
    expect(output).toContain("is listed without a date");
    expect(output).toContain("unknown section `nowhere`");
    expect(output).toContain("share https://");
  });
});

describe("runRender", () => {
  test("restores the generated files from the state", async () => {
    await updateAfter(0);
    const readme = read("README.md");
    writeFileSync(join(list.root, "README.md"), "");

    await runRender(list.environment);

    expect(read("README.md")).toBe(readme);
  });
});

describe("runImport", () => {
  const readme = [
    "# Old list",
    "## Contents",
    "- [Guides](#guides)",
    "## 📚 guides",
    "- [The Guide](https://guide.example.com/) - Imported guide.",
    "- [Again](https://guide.example.com) - A duplicate.",
    "- Just text",
    "## Plugins & Tools",
    "- [![badge](https://example.com/a.svg)](https://ci.dev) [Small](https://github.com/octo-org/small) – few stars",
    "### Command line",
    "- **[CLI](https://www.npmjs.com/package/fixture-cli)**: a tool",
    "## Something Else",
    "- [Lost](https://lost.dev)",
    "- [Fixtures](https://fixtures.example.com) - Part of the template.",
    "## License",
    "- [MIT](https://license.dev)",
  ].join("\n\n");

  test("lists the entries of an existing README", async () => {
    writeFileSync(join(list.root, "old.md"), readme);

    expect(await runImport(list.environment, "old.md")).toBe(0);

    const state = JSON.parse(read("data/state.json"));
    expect(
      state.map(({ id, section, status, title }: Record<string, string>) => [
        id,
        title,
        section,
        status,
      ])
    ).toEqual([
      ["gh:6", "Small", "plugins", "listed"],
      ["npm:fixture-cli", "CLI", "plugins/cli", "listed"],
      ["url:guide.example.com", "The Guide", "guides", "listed"],
      ["url:lost.dev", "Lost", null, "candidate"],
    ]);
    expect(list.output.join("")).toContain("- Lost (url:lost.dev)");
  });

  test("keeps the list filled during the first update", async () => {
    writeFileSync(join(list.root, "old.md"), readme);
    await runImport(list.environment, "old.md");

    expect(await updateAfter(0)).toBe(0);

    const report = JSON.parse(read(".awesome/report.json"));
    expect(report.removed).toEqual([]);
    expect(read("README.md")).toContain("octo-org/small");
  });

  test("keeps the entries as they were written", async () => {
    writeFileSync(join(list.root, "old.md"), readme);
    await runImport(list.environment, "old.md");
    const before = JSON.parse(read("data/state.json"));

    for (const days of [0, 10, 40]) expect(await updateAfter(days)).toBe(0);

    const after = JSON.parse(read("data/state.json"));
    const pick = ({
      description,
      id,
      section,
      status,
      title,
    }: Record<string, string>) => ({ description, id, section, status, title });
    const ids = ["gh:6", "url:guide.example.com"];
    const isListed = ({ id }: { id: string }) => ids.includes(id);
    expect(after.filter(isListed).map(pick)).toEqual(
      before.filter(isListed).map(pick)
    );
    expect(
      after.find(({ title }: { title: string }) => title === "CLI")
    ).toMatchObject({ description: "A tool.", section: "plugins/cli" });
  });

  test("doesn't touch entities it already knows", async () => {
    writeFileSync(join(list.root, "old.md"), readme);
    await runImport(list.environment, "old.md");
    const before = read("data/state.json");

    await runImport(list.environment, "old.md");

    expect(read("data/state.json")).toBe(before);
  });
});

describe("runCompare", () => {
  test("explains the differences to another list", async () => {
    await updateAfter(0);
    await updateAfter(6);
    const urls = [
      "https://guide.example.com",
      "https://github.com/octo-org/small",
      "https://github.com/octo-org/gone",
      "https://github.com/octo-org/spam",
      "https://github.com/octo-org/untitled",
      "https://github.com/topics/fixture",
      "https://new.example.com",
    ];
    writeFileSync(
      join(list.root, "other.md"),
      `# Other\n\n## Things\n\n${urls.map((url) => `- [${url.slice(8)}](${url})`).join("\n")}\n`
    );

    expect(await runCompare(list.environment, ["other.md"])).toBe(0);

    expect(read(".awesome/compare.md")).toMatchInlineSnapshot(`
      "# other.md

      1 shared, 6 only in their list, 6 only in ours.

      ## Shared

      - \`guide.example.com\` (\`url:guide.example.com\`) <https://guide.example.com>

      ## Only in their list

      - \`github.com/octo-org/spam\` (\`gh:4\`) <https://github.com/octo-org/spam>: rejected, spam
      - \`github.com/octo-org/untitled\` (\`gh:5\`) <https://github.com/octo-org/untitled>: triage
      - \`github.com/octo-org/small\` (\`gh:6\`) <https://github.com/octo-org/small>: below threshold, fewer than 30 stars
      - \`github.com/octo-org/gone\` (\`url:github.com/octo-org/gone\`) <https://github.com/octo-org/gone>: gone, repository not found
      - \`github.com/topics/fixture\` (\`url:github.com/topics/fixture\`) <https://github.com/topics/fixture>: not a list entry, not a repository
      - \`new.example.com\` (\`url:new.example.com\`) <https://new.example.com>: triage

      ## Only in ours

      - \`Fixture Blog\` (\`gh:1\`) <https://blog.example.com>
      - \`fixture-rs\` (\`gh:100\`) <https://github.com/octo-org/fixture-rs>
      - \`@octo/fixture-zoom\` (\`gh:2\`) <https://github.com/octo-org/zoom>
      - \`fixture-cli\` (\`gh:3\`) <https://github.com/octo-org/fixture-cli>
      - \`éclair\` (\`gh:7\`) <https://github.com/octo-org/eclair>
      - \`Handmade\` (\`url:handmade.example.com\`) <https://handmade.example.com>
      "
    `);
    const [comparison] = JSON.parse(read(".awesome/compare.json"));
    expect(comparison.overlap).toHaveLength(1);
  });

  test("fails for a list it can't read", async () => {
    await expect(runCompare(list.environment, ["missing.md"])).rejects.toThrow(
      "`missing.md` doesn't exist."
    );
    await expect(
      runCompare(list.environment, ["https://github.com/o/missing"])
    ).rejects.toThrow("has no readable README");
  });
});

describe("runWhy", () => {
  test("explains status, section and qualification", async () => {
    await updateAfter(0);
    await updateAfter(6);

    expect(await runWhy(list.environment, "npm:fixture-cli")).toBe(0);
    expect(list.output.at(-1)).toMatchInlineSnapshot(`
      "fixture-cli
        id: gh:3
        aliases: npm:fixture-cli
        url: https://github.com/octo-org/fixture-cli
        status: listed since 2026-06-07
        section: plugins/cli, rule 2
        qualifies: yes
        sources: npm:keywords:fixture
        bin: true
        downloads: 10
        isTemplate: false
        keywords: fixture
        names: fixture-cli
        pushedAt: 2026-05-01
        stars: 100
      "
    `);

    await runWhy(list.environment, "https://github.com/octo-org/small");
    expect(list.output.at(-1)).toContain("status: not in the state");
    expect(list.output.at(-1)).toContain("qualifies: no, fewer than 30 stars");

    await runWhy(list.environment, "npm:fixture-spam");
    expect(list.output.at(-1)).toContain("rejected: spam");
  });

  test("fails for unknown entities", async () => {
    expect(await runWhy(list.environment, "npm:nothing")).toBe(1);
  });
});

function updateAfter(days: number) {
  return runUpdate({ ...list.environment, now: addDays(NOW, days) });
}

function read(file: string) {
  return readFileSync(join(list.root, file), "utf8");
}

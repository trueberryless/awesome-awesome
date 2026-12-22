import { describe, expect, test } from "vitest";

import { cleanDescription, cleanInline } from "../../src/libs/text.ts";

describe("cleanDescription", () => {
  test.each([
    ["adds a sidebar", "Adds a sidebar."],
    ["Already done!", "Already done!"],
    ["Is it done？", "Is it done?"],
    ["trailing separator -", "Trailing separator."],
    ["with <b>HTML</b><!-- note --> &amp; `code`", "With HTML & code."],
    ["**Bold** [link](https://example.com) ![badge](a.svg)", "Bold link."],
    [":rocket: Fast docs :sparkles:", "Fast docs."],
    ["Runs at 10:30:20", "Runs at 10:30:20."],
    ["Many\n\n  lines\tof   text", "Many lines of text."],
    ["iOS client", "iOS client."],
    ["mdBook theme", "mdBook theme."],
    ["éclair recipes", '"Éclair" recipes.'],
    ["snake_case names", '"snake_case" names.'],
    ["Документация", '"Документация".'],
    ["日本語", "日本語."],
    ["Wow!!! Really??", "Wow! Really?"],
    ["“Curly” quotes", '"Curly" quotes.'],
    ['An unbalanced " quote', "An unbalanced quote."],
    ["「half", "Half."],
    ["", ""],
    ["![badge](a.svg)", ""],
  ])("cleans %j", (raw, expected) => {
    expect(cleanDescription(raw, "title")).toBe(expected);
  });

  test("drops a leading repeat of the title", () => {
    const clean = (raw: string) => cleanDescription(raw, "@scope/my-plugin");

    expect(clean("@scope/my-plugin - adds a sidebar")).toBe("Adds a sidebar.");
    expect(clean("my-plugin is a sidebar plugin")).toBe("Sidebar plugin.");
    expect(clean("My-Plugin: my-plugin: sidebar")).toBe("Sidebar.");
    expect(clean("My Plugin is great")).toBe("Great.");
    expect(clean("my-plugins everywhere")).toBe("My-plugins everywhere.");
    expect(clean("my-plugin")).toBe("");
  });

  test("truncates at a word boundary", () => {
    const long = cleanDescription("word ".repeat(50), "title");
    const unbroken = cleanDescription("a".repeat(200), "title");
    const exact = cleanDescription(`${"a".repeat(159)}.`, "title");

    expect(long.length).toBeLessThanOrEqual(160);
    expect(long).toMatch(/ word…$/);
    expect(unbroken).toHaveLength(160);
    expect(exact).toHaveLength(160);
    expect(exact).not.toContain("…");
  });
});

describe("cleanInline", () => {
  test("keeps identifiers and removes invisible characters", () => {
    expect(cleanInline("snake_case\u200b @scope/name")).toBe(
      "snake_case @scope/name"
    );
  });
});

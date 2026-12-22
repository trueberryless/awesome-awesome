import { describe, expect, test } from "vitest";

import { renderReport, type Report } from "../../src/libs/report.ts";

const EMPTY: Report = {
  isSafe: true,
  added: [],
  removed: [],
  moved: [],
  updated: [],
  triage: [],
  degraded: [],
  unverified: 0,
};

describe("renderReport", () => {
  test("describes every kind of change in a fixed order", () => {
    const entry = { id: "npm:@o/a", title: "@o/a", url: "https://a.dev" };

    expect(
      renderReport({
        isSafe: false,
        added: [{ ...entry, section: "tools" }],
        removed: [{ ...entry, reason: "archived" }],
        moved: [{ ...entry, from: "tools", to: "themes" }],
        updated: [{ ...entry, changes: ["new title", "new URL"] }],
        triage: [{ ...entry, reason: "no rule matches" }],
        degraded: [{ reason: "HTTP 500", source: "docs" }],
        unverified: 3,
      })
    ).toMatchInlineSnapshot(`
      "**Unsafe:** this run removes more than 5% of the listed entries.

      ## Added

      - \`@o/a\` (\`npm:@o/a\`) in \`tools\`

      ## Removed

      - \`@o/a\` (\`npm:@o/a\`): archived

      ## Moved

      - \`@o/a\` (\`npm:@o/a\`): \`tools\` → \`themes\`

      ## Updated

      - \`@o/a\` (\`npm:@o/a\`): new title, new URL

      ## Triage

      - \`@o/a\` (\`npm:@o/a\`): no rule matches

      ## Degraded sources

      - \`docs\`: HTTP 500
      - 3 listed entries couldn't be checked
      "
    `);
  });

  test("says when nothing happened", () => {
    expect(renderReport(EMPTY)).toBe("No changes.\n");
  });
});

import { compareCodePoints } from "./sort.ts";

export const REPORT_JSON_FILE = ".awesome/report.json";
export const REPORT_MARKDOWN_FILE = ".awesome/report.md";

export function renderReport(report: Report): string {
  const { added, degraded, moved, removed, triage, unverified, updated } =
    report;
  const sections: [string, string[]][] = [
    [
      "Added",
      added.map((entry) => `${formatEntry(entry)} in \`${entry.section}\``),
    ],
    [
      "Removed",
      removed.map((entry) => `${formatEntry(entry)}: ${entry.reason}`),
    ],
    [
      "Moved",
      moved.map(
        (entry) => `${formatEntry(entry)}: \`${entry.from}\` → \`${entry.to}\``
      ),
    ],
    [
      "Updated",
      updated.map(
        (entry) => `${formatEntry(entry)}: ${entry.changes.join(", ")}`
      ),
    ],
    ["Triage", triage.map((entry) => `${formatEntry(entry)}: ${entry.reason}`)],
    [
      "Degraded sources",
      [
        ...degraded.map(({ reason, source }) => `\`${source}\`: ${reason}`),
        ...(unverified > 0
          ? [`${unverified} listed entries couldn't be checked`]
          : []),
      ],
    ],
  ];

  const blocks = sections
    .filter(([, lines]) => lines.length > 0)
    .map(([title, lines]) => `## ${title}\n\n${formatList(lines)}`);
  const warning = report.isSafe
    ? []
    : ["**Unsafe:** this run removes more than 5% of the listed entries."];

  if (blocks.length === 0) return "No changes.\n";
  return `${[...warning, ...blocks].join("\n\n")}\n`;
}

export function serializeReport(report: Report): string {
  return `${JSON.stringify(report, undefined, 2)}\n`;
}

export function sortEntries<T extends ReportEntry>(entries: T[]): T[] {
  return entries.toSorted((a, b) => compareCodePoints(a.id, b.id));
}

/** Code spans keep npm scopes from mentioning people once the report is a commit body. */
function formatEntry({ id, title }: ReportEntry) {
  return `${toCode(title)} (${toCode(id)})`;
}

function formatList(lines: string[]) {
  return lines.map((line) => `- ${line}`).join("\n");
}

function toCode(text: string) {
  return `\`${text.replaceAll("`", "'")}\``;
}

export interface ReportEntry {
  id: string;
  title: string;
  url: string;
}

export interface Report {
  isSafe: boolean;
  added: (ReportEntry & { section: string })[];
  removed: (ReportEntry & { reason: string })[];
  moved: (ReportEntry & { from: string; to: string })[];
  updated: (ReportEntry & { changes: string[] })[];
  triage: (ReportEntry & { reason: string })[];
  degraded: { reason: string; source: string }[];
  /** Listed entries without a conclusive answer from their host. */
  unverified: number;
}

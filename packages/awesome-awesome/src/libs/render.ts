import GithubSlugger from "github-slugger";

import { type AwesomeConfig, getSectionPaths } from "./config.ts";
import { throwAwesomeError } from "./error.ts";
import { CANDIDATE_DAYS, MISSING_DAYS } from "./lifecycle.ts";
import {
  type ListEntry,
  getHeadings,
  getLinks,
  getText,
  parseMarkdown,
  stringifyList,
} from "./markdown.ts";
import { compareCodePoints, getSortKey, uniqueSorted } from "./sort.ts";
import { type StateEntity, isRendered } from "./state.ts";
import type { Thresholds } from "./types.ts";
import { toKey } from "./url.ts";

export const TEMPLATE_FILE = "README.template.md";

const SECTIONS_PLACEHOLDER = "{{sections}}";
const TOC_PLACEHOLDER = "{{toc}}";
// awesome-lint doesn't allow these in the table of contents.
const TOC_DENYLIST = new Set(["Contributing", "Footnotes", "Related Lists"]);

export function renderReadme(
  template: string,
  config: AwesomeConfig,
  state: StateEntity[]
): string {
  for (const placeholder of [TOC_PLACEHOLDER, SECTIONS_PLACEHOLDER]) {
    if (template.split(placeholder).length !== 2) {
      throwAwesomeError(
        `\`${TEMPLATE_FILE}\` needs exactly one \`${placeholder}\`.`
      );
    }
  }

  const entities = state.filter(isRendered);
  assertUniqueUrls(template, config, entities);

  const { counts, markdown } = renderSections(config, entities);
  const start = template.indexOf(SECTIONS_PLACEHOLDER);
  const readme = template.replace(SECTIONS_PLACEHOLDER, () => markdown);
  const toc = renderToc(readme, {
    counts,
    end: start + markdown.length,
    start,
  });

  return `${readme.replace(TOC_PLACEHOLDER, () => toc).trimEnd()}\n`;
}

/** Links humans wrote into the README, which entries must not repeat. */
export function getTemplateLinks(
  template: string,
  { sections }: AwesomeConfig
): string[] {
  const intros = sections.flatMap(({ intro, subsections }) => [
    intro ?? "",
    ...subsections.map((subsection) => subsection.intro ?? ""),
  ]);

  return [template, ...intros].flatMap((markdown) =>
    getLinks(parseMarkdown(markdown)).map(({ url }) => url)
  );
}

/** The README of a list without a template. */
export function createTemplate({ name }: Pick<AwesomeConfig, "name">): string {
  return `# ${name} [![Awesome](https://awesome.re/badge.svg)](https://awesome.re)

> ${name}, kept up to date automatically.

## Contents

${TOC_PLACEHOLDER}

${SECTIONS_PLACEHOLDER}

## Contributing

Read the [contribution guidelines](CONTRIBUTING.md) to add or change an entry.
`;
}

export function renderContributing(config: AwesomeConfig): string {
  const { name, sections, sources, thresholds } = config;
  const folder = config.directory ? `${config.directory}/` : "";
  const curatedFile = `${folder}data/curated.yaml`;
  const requirements = describeThresholds(thresholds);

  const lines = [
    `# Contributing to ${name}`,
    "",
    `The README of this list is generated. Edits to \`README.md\`, \`CONTRIBUTING.md\` and \`${folder}data/state.json\` are overwritten.`,
    "",
    "## Add an entry",
    "",
    ...(sources.length > 0
      ? [
          "New projects are discovered automatically in these sources:",
          "",
          ...uniqueSorted(sources.map(({ id }) => id)).map(
            (id) => `- \`${id}\``
          ),
          "",
        ]
      : []),
    ...(requirements.length > 0
      ? [
          "A project has to meet these requirements:",
          "",
          ...requirements.map((requirement) => `- ${requirement}`),
          "",
        ]
      : []),
    `It is listed once it qualifies in two runs at least ${CANDIDATE_DAYS} days apart.`,
    "",
    `If something is missing, add it to \`includes\` in [\`${curatedFile}\`](${curatedFile}) and propose the change.`,
    "",
    "## Change or remove an entry",
    "",
    "Use `overrides` in the same file to change the section, title or description of an entry, and `rejects` to remove it permanently.",
    "",
    `Entries that are gone or no longer qualify are removed after ${MISSING_DAYS} days.`,
    "",
    "## Sections",
    "",
    ...sections.flatMap(({ id, subsections, title }) => [
      `- ${title} (\`${id}\`)`,
      ...subsections.map(
        (subsection) => `  - ${subsection.title} (\`${id}/${subsection.id}\`)`
      ),
    ]),
  ];

  return `${lines.join("\n")}\n`;
}

function renderSections(config: AwesomeConfig, entities: StateEntity[]) {
  const paths = getSectionPaths(config);
  const homeless = entities.find(
    ({ section }) => section === null || !paths.includes(section)
  );
  if (homeless) {
    throwAwesomeError(
      `\`${homeless.id}\` is listed in the unknown section \`${homeless.section}\`.`
    );
  }

  const counts: number[] = [];
  const blocks: string[] = [];

  for (const { id, intro, subsections, title } of config.sections) {
    const own = entities.filter(({ section }) => section === id);
    const children = subsections
      .map((subsection) => ({
        ...subsection,
        entities: entities.filter(
          ({ section }) => section === `${id}/${subsection.id}`
        ),
      }))
      .filter(({ entities }) => entities.length > 0);
    const total = children.reduce(
      (sum, { entities }) => sum + entities.length,
      own.length
    );
    if (total === 0) continue;

    counts.push(total);
    blocks.push(`## ${title}`);
    if (intro) blocks.push(intro.trim());
    if (own.length > 0) blocks.push(renderEntities(own, config));

    for (const child of children) {
      counts.push(child.entities.length);
      blocks.push(`### ${child.title}`);
      if (child.intro) blocks.push(child.intro.trim());
      blocks.push(renderEntities(child.entities, config));
    }
  }

  return { counts, markdown: blocks.join("\n\n") };
}

function renderEntities(
  entities: StateEntity[],
  { markers, sortPrefixes }: AwesomeConfig
) {
  const items = entities
    .map((entity) => ({ entity, key: getSortKey(entity.title, sortPrefixes) }))
    .sort((a, b) => {
      const pinned =
        Number(b.entity.flags.includes("pinned")) -
        Number(a.entity.flags.includes("pinned"));
      return (
        pinned ||
        compareCodePoints(a.key, b.key) ||
        compareCodePoints(a.entity.id, b.entity.id)
      );
    })
    .map(({ entity: { description, flags, title, url } }): ListEntry => {
      const suffix = flags.flatMap((flag) => markers[flag] ?? []).join(" ");
      return {
        suffix: `${description && ` - ${description}`}${suffix && ` ${suffix}`}`,
        title,
        url,
      };
    });

  return stringifyList(items);
}

function renderToc(readme: string, sections: SectionsRange) {
  const slugger = new GithubSlugger();
  const tocStart = readme.indexOf(TOC_PLACEHOLDER);
  const counts = sections.counts.values();
  const entries: ListEntry[] = [];
  let isSkipped = false;

  for (const heading of getHeadings(parseMarkdown(readme))) {
    const title = getText(heading);
    // GitHub ignores variation selectors in anchors.
    const url = `#${slugger.slug(title.replaceAll("\uFE0F", ""))}`;
    const offset = heading.position?.start.offset ?? 0;
    if (offset < tocStart || heading.depth === 1 || heading.depth > 3) continue;

    const isGenerated = offset >= sections.start && offset < sections.end;
    const count = isGenerated ? counts.next().value : undefined;
    const entry = {
      children: [],
      suffix: count === undefined ? "" : ` (${count})`,
      title,
      url,
    };

    if (heading.depth === 2) {
      isSkipped = TOC_DENYLIST.has(title);
      if (!isSkipped) entries.push(entry);
    } else if (!isSkipped) {
      const parent: ListEntry | undefined = entries.at(-1);
      parent?.children?.push(entry);
    }
  }

  return stringifyList(entries);
}

function assertUniqueUrls(
  template: string,
  config: AwesomeConfig,
  entities: StateEntity[]
) {
  const seen = new Map(
    getTemplateLinks(template, config).map((url) => [
      toKey(url),
      `\`${TEMPLATE_FILE}\` or a section intro`,
    ])
  );

  for (const { id, url } of entities) {
    const key = toKey(url);
    const other = seen.get(key);
    if (other) {
      throwAwesomeError(`${url} is linked by \`${id}\` and by ${other}.`);
    }
    seen.set(key, `\`${id}\``);
  }
}

function describeThresholds({ downloads, pushedDays, stars }: Thresholds) {
  return [
    ...(stars ? [`At least ${stars.enter} stars.`] : []),
    ...(downloads ? [`At least ${downloads.enter} downloads.`] : []),
    ...(pushedDays ? [`An update in the last ${pushedDays.enter} days.`] : []),
  ];
}

interface SectionsRange {
  counts: number[];
  end: number;
  start: number;
}

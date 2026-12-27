import { classify } from "./classify.ts";
import type { AwesomeConfig } from "./config.ts";
import { describeGroup, mergeSignals } from "./entity.ts";
import { type DiscoveredItem, resolveGroups } from "./identity.ts";
import { toDate } from "./lifecycle.ts";
import { matchSection, parseList } from "./list.ts";
import { getTemplateLinks } from "./render.ts";
import { resolveRepositories } from "./repositories.ts";
import type { StateEntity } from "./state.ts";
import type { Lookups } from "./types.ts";

const IMPORT_SOURCE = "import";

/** Adds the entries of an existing list to the state. Entities the state already knows stay as they are. */
export async function importList({
  config,
  lookups,
  markdown,
  now,
  state,
  template,
}: ImportOptions): Promise<Import> {
  const today = toDate(now);
  const entries = parseList(markdown);
  const items = entries.map(
    ({ description, title, url }, priority): DiscoveredItem => ({
      description,
      priority,
      source: IMPORT_SOURCE,
      title,
      url,
    })
  );
  const templateLinks = getTemplateLinks(template, config);
  const { resolver } = await resolveRepositories({
    items,
    lookups,
    references: templateLinks,
    state,
  });
  const covered = new Set(
    templateLinks.map((url) => resolver.resolve(url)?.key)
  );

  const imported = resolveGroups(items, state, resolver)
    .filter(
      ({ aliases, id, items, priors }) =>
        items.length > 0 &&
        priors.length === 0 &&
        ![id, ...aliases].some((key) => covered.has(key))
    )
    .map((group): StateEntity => {
      const { flags, ...profile } = describeGroup(group, {});
      const headings = group.items.map(
        ({ priority }) => entries[priority]?.headings ?? []
      );
      const section =
        headings
          .map((titles) => matchSection(titles, config))
          .find((match) => match !== undefined) ??
        classify(config, {
          signals: mergeSignals(group, []),
          sources: headings.map((titles) => ({
            id: IMPORT_SOURCE,
            section: titles.at(-1),
          })),
          title: profile.title,
        })?.section ??
        null;

      return {
        id: group.id,
        aliases: group.aliases,
        ...profile,
        section,
        flags,
        imported: true,
        ...(section === null
          ? { status: "candidate", since: { candidate: today } }
          : { status: "listed", since: { listed: today } }),
      };
    });

  return { imported, state: [...state, ...imported] };
}

export interface ImportOptions {
  config: AwesomeConfig;
  lookups: Lookups;
  markdown: string;
  now: Date;
  state: StateEntity[];
  template: string;
}

export interface Import {
  imported: StateEntity[];
  state: StateEntity[];
}

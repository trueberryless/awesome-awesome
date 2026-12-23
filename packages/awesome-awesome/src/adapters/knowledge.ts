import { z } from "zod";

import type { Source, Status } from "../libs/types.ts";
import { type SearchOptions, createSearch, requestPage } from "./pages.ts";

const PAGE_SIZE = 100;
const OK: Status = { kind: "ok" };

const wikipediaSchema = z.object({
  continue: z.object({ gcmcontinue: z.string() }).optional(),
  query: z
    .object({
      pages: z.array(
        z.object({
          description: z.string().optional(),
          fullurl: z.string(),
          title: z.string(),
        })
      ),
    })
    .optional(),
});

const openLibrarySchema = z.object({
  docs: z.array(
    z.object({
      author_name: z.array(z.string()).optional(),
      first_publish_year: z.number().optional(),
      key: z.string(),
      title: z.string(),
    })
  ),
  numFound: z.number(),
});

/** Finds the articles of a Wikipedia category, without its subcategories. */
export function wikipediaCategory({
  category,
  language = "en",
  ...options
}: WikipediaCategoryOptions): Source {
  let next: string | undefined;

  return createSearch({
    defaultId: `wikipedia:${language}:${category}`,
    options,
    getPage: (http, page) =>
      requestPage(
        http,
        `https://${language}.wikipedia.org/w/api.php?${new URLSearchParams({
          action: "query",
          format: "json",
          formatversion: "2",
          gcmlimit: String(PAGE_SIZE),
          gcmnamespace: "0",
          gcmtitle: `Category:${category}`,
          generator: "categorymembers",
          inprop: "url",
          prop: "description|info",
          ...(page > 1 && next !== undefined && { gcmcontinue: next }),
        })}`,
        wikipediaSchema,
        ({ continue: rest, query }) => {
          next = rest?.gcmcontinue;
          return { hasNext: next !== undefined, results: query?.pages ?? [] };
        }
      ),
    toItem: ({ description, fullurl, title }) => ({
      description,
      signals: { keywords: [category], names: [title] },
      status: OK,
      title,
      url: fullurl,
    }),
  });
}

/** Finds books about a subject on Open Library, the ones with the most ratings first. */
export function openLibrarySearch({
  subject,
  ...options
}: OpenLibrarySearchOptions): Source {
  return createSearch({
    defaultId: `openlibrary:${subject}`,
    options,
    getPage: (http, page) =>
      requestPage(
        http,
        `https://openlibrary.org/search.json?${new URLSearchParams({
          fields: "key,title,author_name,first_publish_year",
          limit: String(PAGE_SIZE),
          page: String(page),
          q: `subject:"${subject}"`,
          sort: "rating",
        })}`,
        openLibrarySchema,
        ({ docs, numFound }) => ({
          hasNext: page * PAGE_SIZE < numFound,
          results: docs,
        })
      ),
    toItem: ({ author_name = [], first_publish_year, key, title }) => ({
      description: [author_name[0], first_publish_year]
        .filter(Boolean)
        .join(", "),
      signals: { keywords: [subject], names: [title] },
      status: OK,
      title,
      url: `https://openlibrary.org${key}`,
    }),
  });
}

export interface OpenLibrarySearchOptions extends SearchOptions {
  subject: string;
}

export interface WikipediaCategoryOptions extends SearchOptions {
  /** Name without the `Category:` prefix. */
  category: string;
  /**
   * Language of the Wikipedia edition.
   *
   * @default "en"
   */
  language?: string;
}

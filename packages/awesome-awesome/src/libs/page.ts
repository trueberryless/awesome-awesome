import { z } from "zod";

import { requestJson } from "./json.ts";
import type { HttpClient, Lookup, Page } from "./types.ts";
import { parseGitHubUrl, toKey } from "./url.ts";

const ATTRIBUTE_RE = /([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g;
const COMMENT_RE = /<!--.*?-->/gs;
const GITHUB_TITLE_RE = /^GitHub - [^:]+: (.+?)(?: · GitHub)?$/s;
const META_RE = /<meta\s(?:[^>"']|"[^"]*"|'[^']*')*>/gi;
const PACKAGE_KEY_RE = /^(crates|npm):(.+)$/;
const TITLE_RE = /<title[^>]*>([^<]*)<\/title>/i;

const npmSchema = z.object({ description: z.string().optional() });
const crateSchema = z.object({
  crate: z.object({ description: z.string().nullish() }),
});

/** Asks a page, or the registry of a package, how it describes itself. */
export async function findPage(
  http: HttpClient,
  url: string
): Promise<Lookup<Page>> {
  const [, kind, name = ""] = PACKAGE_KEY_RE.exec(toKey(url) ?? "") ?? [];
  if (kind === "npm") {
    return requestJson(
      http,
      `https://registry.npmjs.org/${name.replace("/", "%2f")}/latest`,
      npmSchema
    );
  }
  if (kind === "crates") {
    const lookup = await requestJson(
      http,
      `https://crates.io/api/v1/crates/${name}`,
      crateSchema
    );
    if (lookup.kind !== "ok") return lookup;
    return {
      kind: "ok",
      value: { description: lookup.value.crate.description ?? undefined },
    };
  }

  const result = await http.request(url);
  if (result.kind !== "ok") return result;

  return { kind: "ok", value: parsePage(result.text, url) };
}

function parsePage(text: string, url: string): Page {
  const html = text.replace(COMMENT_RE, "");
  const heading = TITLE_RE.exec(html)?.[1]?.trim();

  const github = parseGitHubUrl(url);
  if (github) {
    const { name, path } = github;
    return {
      // The other texts of GitHub are the same for every repository without a description.
      description: path ? undefined : GITHUB_TITLE_RE.exec(heading ?? "")?.[1],
      title: path.split("/").at(-1) || name,
    };
  }

  const meta = new Map(
    [...html.matchAll(META_RE)].reverse().flatMap(([tag]) => {
      const attributes = new Map(
        [...tag.matchAll(ATTRIBUTE_RE)].map(
          ([, key = "", double, single, bare]) => [
            key.toLowerCase(),
            double ?? single ?? bare ?? "",
          ]
        )
      );
      const key = attributes.get("property") ?? attributes.get("name");
      const content = attributes.get("content")?.trim();
      return key && content ? [[key.toLowerCase(), content] as const] : [];
    })
  );

  return {
    description: meta.get("og:description") ?? meta.get("description"),
    title: meta.get("og:title") ?? (heading || undefined),
  };
}

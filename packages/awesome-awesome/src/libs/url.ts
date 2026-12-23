const CRATE_URL_RE = /^(?:crates\.io|lib\.rs)\/crates\/([^/?#]+)/;
const GIT_SUFFIX_RE = /\.git$/;
const GITHUB_NAME_RE = /^[\w.-]+$/;
const GITHUB_KEY_RE =
  /^url:github\.com\/([^/]+)\/([^/]+)(?:\/tree\/HEAD\/(.+))?$/;
const ID_RE = /^(?:atstore|crates|gh|npm|url):./;
const INDEX_RE = /\/index\.html?$/i;
const NPM_URL_RE =
  /^(?:npmjs\.com|npmx\.dev)\/package\/((?:@[^/?#]+\/)?[^/?#]+)/;
const README_FILE_RE = /(?:^|\/)readme\.mdx?$/i;
const README_HASH_RE = /^#readme$/i;
const SCP_RE = /^(?:[\w.-]+@)?([\w.-]+\.[a-z]+):(?!\/)(.+)$/i;
const SHORTHAND_RE = /^(?:github:)?([\w.-]+\/[\w.-]+)$/;
const TRACKING_PARAM_RE = /^(?:utm_.*|ref|ref_src)$/i;
const TRAILING_SLASHES_RE = /\/+$/;

// First path segments on github.com that aren't accounts.
const GITHUB_RESERVED = new Set([
  "about",
  "apps",
  "collections",
  "customer-stories",
  "enterprise",
  "explore",
  "features",
  "login",
  "marketplace",
  "orgs",
  "search",
  "settings",
  "site",
  "sponsors",
  "stars",
  "topics",
  "trending",
  "user-attachments",
  "users",
]);

/** Returns the comparable form of a URL without its scheme, or `undefined` for anything that isn't an HTTP URL. */
export function normalizeUrl(input: string): string | undefined {
  const url = parseUrl(input);
  if (!url) return undefined;

  const trackingParams = [...url.searchParams.keys()].filter((name) =>
    TRACKING_PARAM_RE.test(name)
  );
  for (const name of trackingParams) url.searchParams.delete(name);
  url.searchParams.sort();

  const host = url.host.replace(/^www\./, "");
  const path = url.pathname
    .replace(INDEX_RE, "")
    .replace(TRAILING_SLASHES_RE, "");
  const hash = README_HASH_RE.test(url.hash) ? "" : url.hash;

  return `${host}${path}${url.search}${hash}`;
}

/** Turns the `repository` notations of package registries into an HTTPS URL. */
export function normalizeRepositoryUrl(input: string): string | undefined {
  const text = input.trim();

  const shorthand = SHORTHAND_RE.exec(text)?.[1];
  if (shorthand) return `https://github.com/${shorthand}`;

  if (text.includes("://")) {
    const url = text
      .replace(/^git\+/, "")
      .replace(/^(?:git|ssh|http):\/\//, "https://");
    if (!URL.canParse(url)) return undefined;

    const { host, pathname, hash, search } = new URL(url);
    return `https://${host}${pathname.replace(GIT_SUFFIX_RE, "")}${search}${hash}`;
  }

  const scp = SCP_RE.exec(text);
  if (!scp) return undefined;

  return `https://${scp[1]}/${scp[2]?.replace(GIT_SUFFIX_RE, "")}`;
}

export function parseGitHubUrl(input: string): GitHubReference | undefined {
  const normalized = normalizeUrl(input);
  if (!normalized) return undefined;

  const [host, owner, _name, type, , ...rest] =
    normalized.split(/[?#]/)[0]?.split("/") ?? [];
  const name = _name?.replace(GIT_SUFFIX_RE, "");
  if (host !== "github.com" || !owner || !name) return undefined;
  if (GITHUB_RESERVED.has(owner.toLowerCase())) return undefined;
  if (!GITHUB_NAME_RE.test(owner) || !GITHUB_NAME_RE.test(name))
    return undefined;
  if (type && type !== "tree" && type !== "blob") return undefined;

  return {
    name,
    owner,
    path: decodePath(rest.join("/")).replace(README_FILE_RE, ""),
  };
}

/** Turns a URL or id into an entity key. GitHub repositories stay `url:` keys until the API resolves them. */
export function toKey(reference: string): string | undefined {
  if (ID_RE.test(reference)) {
    if (!reference.startsWith("url:")) return reference;

    const url = reference.slice("url:".length);
    return toKey(url.includes("://") ? url : `https://${url}`);
  }

  const github = parseGitHubUrl(reference);
  if (github) return getGitHubKey(github);

  const normalized = normalizeUrl(reference);
  if (!normalized) return undefined;

  const npm = NPM_URL_RE.exec(normalized)?.[1];
  if (npm) return `npm:${decodePath(npm)}`;

  const crate = CRATE_URL_RE.exec(normalized)?.[1];
  if (crate) return `crates:${crate}`;

  return `url:${normalized}`;
}

export function parseGitHubKey(key: string): GitHubReference | undefined {
  const match = GITHUB_KEY_RE.exec(key);
  if (!match?.[1] || !match[2]) return undefined;
  if (GITHUB_RESERVED.has(match[1])) return undefined;

  return { name: match[2], owner: match[1], path: match[3] ?? "" };
}

export function getGitHubUrl({ name, owner, path }: GitHubReference): string {
  const suffix = path
    ? `/tree/HEAD/${path.split("/").map(encodeURIComponent).join("/")}`
    : "";

  return `https://github.com/${owner}/${name}${suffix}`;
}

function getGitHubKey({ name, owner, path }: GitHubReference) {
  const suffix = path ? `/tree/HEAD/${path}` : "";
  return `url:github.com/${owner.toLowerCase()}/${name.toLowerCase()}${suffix}`;
}

function parseUrl(input: string) {
  const text = input.trim();
  if (!/^https?:\/\//i.test(text) || !URL.canParse(text)) return undefined;

  return new URL(text.replace(/^http:/i, "https:"));
}

function decodePath(path: string) {
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}

export interface GitHubReference {
  name: string;
  owner: string;
  /** Path inside the repository, empty for the repository itself. */
  path: string;
}

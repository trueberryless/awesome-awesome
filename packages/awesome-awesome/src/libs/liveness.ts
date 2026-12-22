import type { HttpClient, Status } from "./types.ts";

/** Many servers reject or mishandle `HEAD`, so only `GET` decides that a page is gone. */
export async function checkUrl(http: HttpClient, url: string): Promise<Status> {
  const head = await http.request(url, { method: "HEAD" });
  if (head.kind === "ok") return { kind: "ok" };
  if (head.kind === "gone" && !head.reason.startsWith("HTTP")) return head;

  const get = await http.request(url);
  return get.kind === "ok" ? { kind: "ok" } : get;
}

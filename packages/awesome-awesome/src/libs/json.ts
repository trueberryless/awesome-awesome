import type { z } from "zod";

import type { HttpClient, HttpRequestOptions, Lookup } from "./types.ts";

/** An unexpected response is as inconclusive as a failed one. */
export async function requestJson<T>(
  http: HttpClient,
  url: string,
  schema: z.ZodType<T>,
  options?: HttpRequestOptions
): Promise<Lookup<T>> {
  const result = await http.request(url, options);
  if (result.kind !== "ok") return result;

  try {
    return { kind: "ok", value: schema.parse(JSON.parse(result.text)) };
  } catch {
    return { kind: "unknown", reason: "unexpected response" };
  }
}

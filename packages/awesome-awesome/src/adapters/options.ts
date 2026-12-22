import type { Source } from "../libs/types.ts";

export interface SourceOptions extends Pick<
  Source,
  "flags" | "priority" | "thresholds" | "trusted"
> {
  /** Name used in rules and reports, defaults to the adapter and its query. */
  id?: string;
}

import { uniqueSorted } from "./sort.ts";
import {
  type EntityStatus,
  type PendingFlags,
  type Since,
  isRendered,
} from "./state.ts";
import type { Signals, Status, Threshold, Thresholds } from "./types.ts";

export const CANDIDATE_DAYS = 6;
export const MISSING_DAYS = 21;

const MS_PER_DAY = 86_400_000;

/** Listed entities only leave below `exit`, everything else has to reach `enter`. */
export function qualify({
  isListed,
  now,
  signals,
  status,
  thresholds,
}: QualifyOptions): Verdict {
  if (status.kind === "gone") {
    return { exclusion: "gone", reason: status.reason, result: "out" };
  }
  if (status.kind === "unknown") {
    return { reason: status.reason, result: "unknown" };
  }

  const failures = thresholds.map((set) =>
    getFailure(set, signals, now, isListed ? "exit" : "enter")
  );
  const [failure] = failures;
  if (!failure || failures.includes(undefined)) return { result: "in" };

  return { exclusion: "below threshold", reason: failure, result: "out" };
}

export function transition({
  isEligible,
  isFrozen,
  isRejected,
  isTrusted,
  now,
  prior,
  verdict,
}: TransitionOptions): Transition | undefined {
  const today = toDate(now);

  if (isRejected) {
    if (!prior && isFrozen) return undefined;
    return {
      since: { rejected: prior?.since.rejected ?? today },
      status: "rejected",
    };
  }

  const known = prior?.status === "rejected" ? undefined : prior;
  if (known && !isEligible && isRendered(known)) {
    return {
      since: { candidate: known.since.candidate ?? today },
      status: "candidate",
    };
  }
  if (isFrozen || verdict.result === "unknown") return known;

  if (!known || known.status === "candidate") {
    if (verdict.result === "out") return undefined;

    const candidate = known?.since.candidate ?? today;
    const hasWaited = getDaysBetween(candidate, today) >= CANDIDATE_DAYS;
    if (isEligible && (isTrusted || hasWaited)) {
      return {
        since: { ...(known && { candidate }), listed: today },
        status: "listed",
      };
    }

    return { since: { candidate }, status: "candidate" };
  }

  const { candidate, listed, missing } = known.since;

  if (verdict.result === "in") {
    return { since: { candidate, listed }, status: "listed" };
  }

  if (!missing) {
    return { since: { candidate, listed, missing: today }, status: "missing" };
  }

  return getDaysBetween(missing, today) >= MISSING_DAYS ? undefined : known;
}

/** Flags of an inspection only change once two runs far enough apart agree. */
export function settleFlags({
  current,
  now,
  observed,
  pending,
}: SettleOptions): { flags: string[]; pending: PendingFlags } {
  const today = toDate(now);
  if (isSameSet(current, observed))
    return { flags: current, pending: undefined };

  if (!pending || !isSameSet(pending.flags, observed)) {
    return {
      flags: current,
      pending: { flags: uniqueSorted(observed), since: today },
    };
  }

  return getDaysBetween(pending.since, today) >= CANDIDATE_DAYS
    ? { flags: observed, pending: undefined }
    : { flags: current, pending };
}

export function toDate(now: Date): string {
  return now.toISOString().slice(0, 10);
}

function getFailure(
  thresholds: Thresholds,
  signals: Signals,
  now: Date,
  limit: keyof Threshold
) {
  const { downloads, pushedDays, stars } = thresholds;

  if (stars && signals.stars !== undefined && signals.stars < stars[limit]) {
    return `fewer than ${stars[limit]} stars`;
  }
  if (
    downloads &&
    signals.downloads !== undefined &&
    signals.downloads < downloads[limit]
  ) {
    return `fewer than ${downloads[limit]} downloads`;
  }
  if (
    pushedDays &&
    signals.pushedAt !== undefined &&
    getDaysBetween(signals.pushedAt, toDate(now)) > pushedDays[limit]
  ) {
    return `no update in ${pushedDays[limit]} days`;
  }

  return undefined;
}

function isSameSet(a: string[], b: string[]) {
  return uniqueSorted(a).join(" ") === uniqueSorted(b).join(" ");
}

function getDaysBetween(from: string, to: string) {
  return (
    (Date.parse(to.slice(0, 10)) - Date.parse(from.slice(0, 10))) / MS_PER_DAY
  );
}

export interface Verdict {
  exclusion?: "below threshold" | "gone";
  reason?: string;
  result: "in" | "out" | "unknown";
}

export interface Transition {
  since: Since;
  status: EntityStatus;
}

interface QualifyOptions {
  isListed: boolean;
  now: Date;
  signals: Signals;
  status: Status;
  /** The entity has to meet one of the sets. */
  thresholds: Thresholds[];
}

interface SettleOptions {
  current: string[];
  now: Date;
  observed: string[];
  pending: PendingFlags;
}

interface TransitionOptions {
  /** Whether the entity has a section and isn't linked elsewhere in the README. */
  isEligible: boolean;
  /** Whether a degraded source makes this run inconclusive for the entity. */
  isFrozen: boolean;
  isRejected: boolean;
  isTrusted: boolean;
  now: Date;
  prior?: Transition | undefined;
  verdict: Verdict;
}

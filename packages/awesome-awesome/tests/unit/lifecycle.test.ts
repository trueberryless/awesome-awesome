import { describe, expect, test } from "vitest";

import {
  qualify,
  transition,
  type Transition,
  type Verdict,
} from "../../src/libs/lifecycle.ts";
import type { Signals, Status, Thresholds } from "../../src/libs/types.ts";
import { addDays, NOW } from "./utils.ts";

const TODAY = "2026-06-01";
const IN: Verdict = { result: "in" };
const OUT: Verdict = { reason: "archived", result: "out" };
const UNKNOWN: Verdict = { result: "unknown" };

const THRESHOLDS: Thresholds = {
  downloads: { enter: 100, exit: 50 },
  pushedDays: { enter: 365, exit: 540 },
  stars: { enter: 30, exit: 20 },
};

describe("qualify", () => {
  test.each([
    [{ stars: 30 }, "in", "in"],
    [{ stars: 29 }, "out", "in"],
    [{ stars: 20 }, "out", "in"],
    [{ stars: 19 }, "out", "out"],
    [{ downloads: 99 }, "out", "in"],
    [{ downloads: 49 }, "out", "out"],
    [{ pushedAt: "2025-06-01" }, "in", "in"],
    [{ pushedAt: "2025-05-31" }, "out", "in"],
    [{ pushedAt: "2024-12-08" }, "out", "in"],
    [{ pushedAt: "2024-12-07" }, "out", "out"],
    [{}, "in", "in"],
  ])(
    "judges %j as %s when new and %s when listed",
    (signals, fresh, listed) => {
      expect(judge(signals, { isListed: false }).result).toBe(fresh);
      expect(judge(signals, { isListed: true }).result).toBe(listed);
    }
  );

  test("needs only one of several sets of thresholds", () => {
    expect(judge({ stars: 1 }, { thresholds: [THRESHOLDS, {}] }).result).toBe(
      "in"
    );
  });

  test("lets the status decide first", () => {
    expect(judge({}, { status: { kind: "gone", reason: "archived" } })).toEqual(
      { exclusion: "gone", reason: "archived", result: "out" }
    );
    expect(
      judge({ stars: 1 }, { status: { kind: "unknown", reason: "timeout" } })
        .result
    ).toBe("unknown");
  });
});

describe("transition", () => {
  test("lists a candidate that qualifies again after six days", () => {
    const candidate = move(undefined, IN);

    expect(candidate).toEqual({
      since: { candidate: TODAY },
      status: "candidate",
    });
    expect(move(candidate, IN, { days: 5 })).toEqual(candidate);
    expect(move(candidate, IN, { days: 6 })).toEqual({
      since: { candidate: TODAY, listed: "2026-06-07" },
      status: "listed",
    });
  });

  test("forgets a candidate that stops qualifying", () => {
    expect(move(move(undefined, IN), OUT)).toBeUndefined();
    expect(move(undefined, OUT)).toBeUndefined();
    expect(move(undefined, UNKNOWN)).toBeUndefined();
  });

  test("lists items of trusted sources immediately", () => {
    expect(move(undefined, IN, { isTrusted: true })).toEqual({
      since: { listed: TODAY },
      status: "listed",
    });
  });

  test("keeps an entity without a section as a candidate", () => {
    const options = { isEligible: false, isTrusted: true };

    expect(move(undefined, IN, options)?.status).toBe("candidate");
    expect(move(listed(), IN, options)).toEqual({
      since: { candidate: TODAY },
      status: "candidate",
    });
  });

  test("removes a missing entity after 21 days", () => {
    const missing = move(listed(), OUT);

    expect(missing).toEqual({
      since: { listed: "2026-01-01", missing: TODAY },
      status: "missing",
    });
    expect(move(missing, OUT, { days: 20 })).toEqual(missing);
    expect(move(missing, OUT, { days: 21 })).toBeUndefined();
  });

  test("lists a missing entity again when it comes back", () => {
    expect(move(move(listed(), OUT), IN, { days: 30 })).toEqual(listed());
  });

  test("never changes anything after inconclusive answers", () => {
    const missing = move(listed(), OUT);

    for (const prior of [listed(), missing]) {
      expect(move(prior, UNKNOWN, { days: 90 })).toEqual(prior);
      expect(move(prior, OUT, { days: 90, isFrozen: true })).toEqual(prior);
    }
    expect(move(undefined, IN, { isFrozen: true })).toBeUndefined();
  });

  test("rejects permanently and starts over once the reject is gone", () => {
    const rejected = move(listed(), IN, { isRejected: true });

    expect(rejected).toEqual({
      since: { rejected: TODAY },
      status: "rejected",
    });
    expect(move(rejected, IN, { days: 9, isRejected: true })).toEqual(rejected);
    expect(move(rejected, IN, { days: 9 })?.status).toBe("candidate");
  });
});

function judge(
  signals: Partial<Signals>,
  options: {
    isListed?: boolean;
    status?: Status;
    thresholds?: Thresholds[];
  } = {}
) {
  return qualify({
    isListed: false,
    now: NOW,
    signals: {
      bin: false,
      isTemplate: false,
      keywords: [],
      languages: [],
      names: [],
      peerDependencies: [],
      topics: [],
      ...signals,
    },
    status: { kind: "ok" },
    thresholds: [THRESHOLDS],
    ...options,
  });
}

function listed(): Transition {
  return { since: { listed: "2026-01-01" }, status: "listed" };
}

function move(
  prior: Transition | undefined,
  verdict: Verdict,
  {
    days = 0,
    ...options
  }: Partial<Parameters<typeof transition>[0]> & {
    days?: number;
  } = {}
) {
  return transition({
    isEligible: true,
    isFrozen: false,
    isRejected: false,
    isTrusted: false,
    now: addDays(NOW, days),
    prior,
    verdict,
    ...options,
  });
}

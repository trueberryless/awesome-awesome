import { mkdir, rm, writeFile } from "node:fs/promises";
import process from "node:process";

import { BASELINES, CASSETTES, SNAPSHOT_FILE, createReplay } from "./replay.ts";

if (process.env["RECORD"] !== "1" || !process.env["GITHUB_TOKEN"]) {
  process.stderr.write(
    "Set `RECORD=1` and `GITHUB_TOKEN` to replace the snapshot.\n"
  );
  process.exit(1);
}

const date = new Date().toISOString().slice(0, 10);
await rm(CASSETTES, { force: true, recursive: true });
await mkdir(CASSETTES);

const replay = await createReplay({ date, isRecording: true });
try {
  await replay.update();
  const { code, output } = await replay.awesome([
    "compare",
    ...BASELINES.map(toUrl),
  ]);
  if (code !== 0) throw new Error(output);
} finally {
  await replay.remove();
}

await writeFile(
  SNAPSHOT_FILE,
  `${JSON.stringify({ date, isSynthetic: false }, undefined, 2)}\n`
);

function toUrl(repository: string) {
  return `https://github.com/${repository}`;
}

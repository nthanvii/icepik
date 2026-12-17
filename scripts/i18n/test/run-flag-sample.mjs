// Runs scripts/i18n/flag.mjs on the sample in flag-sample/, which plants one
// error per rule (expected.json lists them), and checks that it flags every
// planted error and nothing else.
//
//   node scripts/i18n/test/run-flag-sample.mjs

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const sample = path.join(here, "flag-sample");
const out = fs.mkdtempSync(path.join(os.tmpdir(), "icepik-flag-"));
const expected = JSON.parse(fs.readFileSync(path.join(sample, "expected.json"), "utf8"));
const id = (f) => `${f.lang} ${f.key} ${f.rule}`;

const got = [];
for (const lang of [...new Set(expected.map((e) => e.lang))]) {
  const run = spawnSync(process.execPath, [path.join(here, "../flag.mjs"), "--lang", lang, "--messages", sample, "--out", out], {
    encoding: "utf8",
  });
  if (run.status !== 1) {
    console.error(`flag.mjs --lang ${lang} exited ${run.status}, expected 1:\n${run.stdout}${run.stderr}`);
    process.exit(1);
  }
  for (const f of JSON.parse(fs.readFileSync(path.join(out, `flags.${lang}.json`), "utf8"))) got.push({ lang, ...f });
}
const want = new Set(expected.map(id));
const have = new Set(got.map(id));
const missed = [...want].filter((x) => !have.has(x));
const extra = got.filter((f) => !want.has(id(f)));
for (const x of missed) console.log(`NOT FLAGGED ${x}`);
for (const f of extra) console.log(`FLAGGED BY MISTAKE ${id(f)}: ${f.detail}`);
const rules = new Set(expected.map((e) => e.rule));
console.log(`${want.size - missed.length} of ${want.size} planted errors flagged (${rules.size} rules); ${extra.length} flagged by mistake.`);
process.exit(missed.length || extra.length ? 1 : 0);

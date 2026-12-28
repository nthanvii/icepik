// Tests the decision log (scripts/i18n/decisions.mjs, the log rules in
// scripts/i18n/check.mjs and the decisions part of scripts/i18n/status.mjs) on
// a temporary copy: English and its notes are copied, a stand-in Spanish file
// is made from them (letters shifted, placeholders and tags kept), and the log
// starts empty. Nothing in messages/ is touched; the folder is removed after.
//
//   node scripts/i18n/test/run-decisions.mjs
//
// Exits 0 when every case passes, 1 when one fails.

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { summary } from "../../lib/cli.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../../..");
const tool = (name) => path.join(here, "..", name);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "icepik-decisions-"));
const out = path.join(tmp, "out");
fs.mkdirSync(out);
const read = (file) => JSON.parse(fs.readFileSync(file, "utf8"));
const write = (file, data) => fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);
const logPath = path.join(tmp, "decisions.json");
const esPath = path.join(tmp, "es.json");

// --- The temporary language ------------------------------------------------------

const en = read(path.join(root, "messages/en.json"));
const notes = read(path.join(root, "messages/en.notes.json"));
fs.copyFileSync(path.join(root, "messages/en.json"), path.join(tmp, "en.json"));
fs.copyFileSync(path.join(root, "messages/en.notes.json"), path.join(tmp, "en.notes.json"));
// Letters shifted by one outside {placeholders} and <tags>: same length, same
// parts, never equal to the English, and a label stays inside what contains it.
const shift = (text) =>
  text
    .split(/(\{\w+\}|<\/?\w+>)/)
    .map((part, i) => (i % 2 ? part : part.replace(/[a-y]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 1))))
    .join("");
const es = Object.fromEntries(Object.entries(en).map(([key, text]) => [key, shift(text)]));
write(esPath, es);
// Indonesian is on in the app too, so check.mjs asks for its file.
write(path.join(tmp, "id.json"), es);
write(logPath, { causes: [] });

// Two plain keys: no plural, placeholder, tag, limit or link to another text.
const linked = new Set(Object.values(notes).flatMap((n) => [n.labelOf, ...(n.refersTo ?? [])]).filter(Boolean));
const plain = Object.keys(en).filter((key) => {
  const n = notes[key];
  return !/\.(zero|one|two|few|many|other)$/.test(key) && n.max === null && !n.labelOf && !(n.refersTo ?? []).length && !linked.has(key) && !/[{<]/.test(en[key]) && es[key] !== en[key];
});
const [K, K2] = plain;
const T1 = `${es[K]} (uno)`;
const T2 = `${es[K2]} (dos)`;
const T3 = `${es[K]} (tres)`;
const LONG_WHY = "A long reason that goes well past eighty characters, with commas, so a cut or a bad row would show up here: it must come back whole.";

// --- Running and counting -------------------------------------------------------------

let checks = 0;
const failures = [];
const run = (script, args) => {
  const r = spawnSync(process.execPath, [tool(script), ...args, "--messages", tmp], { encoding: "utf8" });
  return { code: r.status, out: r.stdout, err: r.stderr, all: r.stdout + r.stderr };
};
const decisions = (...args) => run("decisions.mjs", args);
const ok = (name, condition, detail = "") => {
  checks++;
  if (!condition) failures.push(`${name}${detail ? `: ${detail}` : ""}`);
};
const expect = (name, r, code, ...parts) => {
  ok(`${name} exits ${code}`, r.code === code, `exited ${r.code}\n${r.all}`);
  for (const part of parts) ok(`${name} prints “${part}”`, r.all.includes(part), `got:\n${r.all}`);
};
const addArgs = (cause, key, to, extra = []) => ["add", "--cause", cause, ...extra, "--lang", "es", "--key", key, "--to", to, "--why", LONG_WHY, "--predict", "Fits at all 8 sizes", "--by", "GPT-6.3 Astra", "--stage", "task 8"];
const mutate = (name, change, code, part) => {
  const saved = fs.readFileSync(logPath, "utf8");
  const log = JSON.parse(saved);
  change(log);
  write(logPath, log);
  const r = run("check.mjs", ["--full"]);
  expect(`check: ${name}`, r, code, ...(part ? [part] : []));
  fs.writeFileSync(logPath, saved);
};

try {
  ok("setup found two plain keys", Boolean(K && K2));

  // --- check on an empty log; decisions.json isn't a language file ---
  expect("check, empty log", run("check.mjs", []), 0, "0 problems");

  // --- add ---
  expect("add without --cause", decisions("add", "--lang", "es"), 2, "missing-flag");
  expect("add, an unknown cause without --new", decisions(...addArgs("nope", K, T1)), 2, "no-cause");
  expect("add, an unknown key", decisions(...addArgs("tab-label-space", "no.such.key", T1, ["--new", "Tabs can't wrap"])), 2, "unknown-key");
  expect("add, English", { ...decisions("add", "--cause", "c", "--new", "x", "--lang", "en", "--key", K, "--to", "x", "--why", "x", "--predict", "x", "--by", "x", "--stage", "x") }, 2, "unknown-lang");
  expect("add, the same text", decisions(...addArgs("tab-label-space", K, es[K], ["--new", "Tabs can't wrap"])), 2, "no-change");
  expect("add, a bad id", decisions(...addArgs("Tab Label", K, T1, ["--new", "Tabs can't wrap"])), 2, "bad-id");
  expect("add, flags that belong to observe", decisions(...addArgs("tab-label-space", K, T1, ["--new", "Tabs can't wrap", "--n", "1"])), 2, "wrong-flag");
  ok("failed adds changed nothing", read(logPath).causes.length === 0 && read(esPath)[K] === es[K]);

  expect("add --new", decisions(...addArgs("tab-label-space", K, T1, ["--new", "Bottom tab labels can't wrap"])), 0, "logged tab-label-space #1");
  let log = read(logPath);
  let a = log.causes[0].attempts[0];
  ok("add: n, from, result, observed, date, by, stage", a.n === 1 && a.from === es[K] && a.to === T1 && a.result === "open" && a.observed === null && /^\d{4}-\d\d-\d\d$/.test(a.date) && a.by === "GPT-6.3 Astra" && a.stage === "task 8", JSON.stringify(a));
  ok("add: the text is in the language file", read(esPath)[K] === T1);
  ok("add: other texts untouched", Object.entries(es).every(([key, text]) => key === K || read(esPath)[key] === text));
  expect("check, an open attempt", run("check.mjs", []), 0, "0 problems");

  expect("add --new with another id and the same text joins", decisions(...addArgs("other-id", K2, T2, ["--new", "Bottom tab labels can't wrap"])), 0, "logged tab-label-space #2", "joined the existing cause");
  ok("join: one cause, two attempts", read(logPath).causes.length === 1 && read(logPath).causes[0].attempts.length === 2);
  expect("add --new with an existing id and another text", decisions(...addArgs("tab-label-space", K2, `${T2}#`, ["--new", "A different problem"])), 2, "cause-exists");
  expect("add to an existing cause", decisions(...addArgs("tab-label-space", K2, `${T2}!`)), 0, "logged tab-label-space #3");
  expect("add --new for a new cause", decisions(...addArgs("meaning-fix", K2, `${T2}?`, ["--new", "The meaning review found a changed fact"])), 0, "logged meaning-fix #1");
  ok("the latest wording is in the file", read(esPath)[K2] === `${T2}?`);
  ok("from is the wording the file had", read(logPath).causes[1].attempts[0].from === `${T2}!`);

  // --- observe ---
  expect("observe without --result", decisions("observe", "--cause", "tab-label-space", "--n", "1", "--observed", "x"), 2, "missing-flag");
  expect("observe, a bad result", decisions("observe", "--cause", "tab-label-space", "--n", "1", "--observed", "x", "--result", "open"), 2, "bad-result");
  expect("observe, an unknown cause", decisions("observe", "--cause", "nope", "--n", "1", "--observed", "x", "--result", "kept"), 2, "no-cause");
  expect("observe, an unknown attempt", decisions("observe", "--cause", "tab-label-space", "--n", "9", "--observed", "x", "--result", "kept"), 2, "no-attempt");
  expect("observe kept", decisions("observe", "--cause", "tab-label-space", "--n", "1", "--observed", "fit: 0 problems for the key at 8 sizes", "--result", "kept"), 0, "tab-label-space #1");
  ok("observe: recorded", read(logPath).causes[0].attempts[0].result === "kept" && read(logPath).causes[0].attempts[0].observed.startsWith("fit: 0"));
  expect("observe twice", decisions("observe", "--cause", "tab-label-space", "--n", "1", "--observed", "again", "--result", "kept"), 1, "not-open");
  expect("observe reverted", decisions("observe", "--cause", "tab-label-space", "--n", "2", "--observed", "wraps at 360", "--result", "reverted"), 0);
  expect("add a later attempt on the same key", decisions(...addArgs("tab-label-space", K, T3)), 0, "logged tab-label-space #4");
  ok("a later open attempt leaves the kept one kept", read(logPath).causes[0].attempts[0].result === "kept");
  expect("observe the later attempt kept", decisions("observe", "--cause", "tab-label-space", "--n", "4", "--observed", "0 problems", "--result", "kept"), 0, "tab-label-space #1 became revised");
  ok("the earlier kept attempt is revised", read(logPath).causes[0].attempts[0].result === "revised");

  // --- reading ---
  const home = decisions();
  expect("home view", home, 0, "2 cause(s), 5 attempt(s), 2 open prediction(s)", "causes[2]{id,keys,languages,attempts,open}:", "  tab-label-space,2,es,4,1", "  meaning-fix,1,es,1,1", "open[2]{cause,n,lang,key,predicted}:", "next[");
  const byKey = decisions("--key", K, "--lang", "es");
  expect("--key", byKey, 0, "2 attempt(s) on", "in 1 cause(s)", "cause{id,cause}: tab-label-space", "attempts[2]{n,lang,key,result,from,to,why,predicted,observed,by,stage,date}:");
  ok("--key prints a long text whole", byKey.out.includes(LONG_WHY.replace(/"/g, '""')));
  ok("--key shows the revised and the kept attempt", /,revised,/.test(byKey.out) && /,kept,/.test(byKey.out));
  expect("--key on a key nobody reworked", decisions("--key", plain[2] ?? "nav.rights"), 0, "0 attempts on");
  expect("--key with another language", decisions("--key", K, "--lang", "id"), 0, "0 attempts on");
  expect("--key with an unknown language", decisions("--key", K, "--lang", "xx"), 2, "unknown-lang");
  const byCause = decisions("--cause", "tab-label-space");
  expect("--cause", byCause, 0, "cause{id,cause}: tab-label-space,Bottom tab labels can't wrap", "attempts[4]");
  ok("--cause prints a long text whole", byCause.out.includes(LONG_WHY.replace(/"/g, '""')));
  expect("--cause, an unknown one", decisions("--cause", "nope"), 2, "no-cause");
  expect("--to without a subcommand", decisions("--to", "x"), 2, "wrong-flag");
  expect("an unknown flag", decisions("--nope"), 2, "unknown-flag");
  expect("--help", decisions("--help"), 0, "scripts/i18n/decisions.mjs:");
  ok("--help is at most 15 lines", decisions("--help").out.trim().split("\n").length <= 15);
  const before = fs.readFileSync(logPath, "utf8");
  decisions();
  decisions("--key", K);
  decisions("--cause", "meaning-fix");
  ok("reading changes nothing", fs.readFileSync(logPath, "utf8") === before);

  // --- check: the log as written passes, then every rule ---
  expect("check, a consistent log", run("check.mjs", []), 0, "0 problems", "logged decision attempt(s)");
  mutate("the log isn't { causes: [] }", (l) => { l.causes = {}; }, 1, "must be");
  mutate("a cause without an id in the right form", (l) => { l.causes[0].id = "Tab Label"; }, 1, "id must be");
  mutate("a cause without text", (l) => { l.causes[0].cause = ""; }, 1, "no cause text");
  mutate("a duplicate cause id", (l) => { l.causes[1].id = l.causes[0].id; }, 1, "duplicate cause id");
  mutate("n not counting up", (l) => { l.causes[0].attempts[1].n = 5; }, 1, "must count up from 1");
  mutate("observed while open", (l) => { l.causes[1].attempts[0].observed = "already"; }, 1, "observed while the result is open");
  mutate("a result that needs observed", (l) => { l.causes[0].attempts[0].observed = null; }, 1, "needs an observed text");
  mutate("an unknown result", (l) => { l.causes[0].attempts[0].result = "done"; }, 1, "result must be one of");
  mutate("a missing field", (l) => { delete l.causes[0].attempts[0].why; }, 1, "why must be a text");
  mutate("a bad date", (l) => { l.causes[0].attempts[0].date = "yesterday"; }, 1, "date must be YYYY-MM-DD");
  mutate("a key not in English", (l) => { l.causes[0].attempts[0].key = "no.such.key"; }, 1, "is not a key in messages/en.json");
  mutate("a language not in the registry", (l) => { l.causes[0].attempts[0].lang = "xx"; }, 1, "is not in lib/i18n/languages.ts");

  // A decided wording overwritten without a record.
  const decided = read(esPath);
  write(esPath, { ...decided, [K]: "Cambiado a mano" });
  const overwritten = run("check.mjs", ["--full"]);
  expect("check: a kept wording overwritten without a record", overwritten, 1, `es ${K}`, "changed without a record", "Cambiado a mano", T3, "decisions.mjs add");
  ok("check: without --full the row still says to log it", /changed without a record: log it with decisions\.mjs add/.test(run("check.mjs", []).out));
  write(esPath, { ...decided, [K2]: "Cambiado a mano" });
  expect("check: a wording whose latest attempt is open may differ", run("check.mjs", []), 0, "0 problems");
  write(esPath, decided);
  expect("check: the file matches the log again", run("check.mjs", []), 0, "0 problems");

  // --- status ---
  write(path.join(out, "flags.es.json"), [{ key: K, rule: "length", english: en[K], translation: decided[K], detail: "test" }]);
  const status = run("status.mjs", ["--out", out]);
  expect("status", status, 0, "decisions[2]{code,causes,attempts,open}:", "  es,2,5,2", "  id,0,0,0", `node scripts/i18n/decisions.mjs --key ${K} --lang es`, "2 earlier attempt(s)");
  const noLog = (fs.rmSync(logPath), run("status.mjs", ["--out", out]));
  expect("status without a log", noLog, 0, "next[");
  ok("status without a log has no decisions table", !noLog.out.includes("decisions["));
  expect("decisions without a log", decisions(), 2, "no-log");
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

summary(["checks", "passed", "failed"], [checks, checks - failures.length, failures.length], failures);
process.exit(failures.length ? 1 : 0);

// The decision log: a record, grouped by recurring problem, of every rework of
// a translated text (messages/decisions.json). What changed, why, what was
// predicted and what was observed, so the next agent or person doesn't repeat
// an attempt or undo a deliberate choice. docs/translation.md, "The decision
// log", has the rules.
//
//   node scripts/i18n/decisions.mjs                          the home view
//   node scripts/i18n/decisions.mjs --key nav.rights [--lang es]   every attempt on a key
//   node scripts/i18n/decisions.mjs --cause tab-label-space  one cause, in full
//   node scripts/i18n/decisions.mjs add --cause <id> [--new "<cause>"] --lang es --key <key>
//       --to "<text>" --why "<text>" --predict "<text>" --by "<who>" --stage "<stage>"
//   node scripts/i18n/decisions.mjs observe --cause <id> --n 1 --observed "<text>" --result kept
//   Options: --full  no cutting at 80 characters;  --messages <dir>  another folder (a copy to try)
//
// Only `add` and `observe` write the log. `add` also writes the new text into
// messages/<code>.json, so the two can't disagree. No network.
//
// The module also exports what scripts/i18n/check.mjs and status.mjs read the
// log with; importing it runs nothing.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { cli, fail, list, next, record, top } from "../lib/cli.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

export const RESULTS = ["open", "kept", "revised", "reverted"];
const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

// --- Reading ---------------------------------------------------------------------

export const logFile = (dir) => path.join(dir, "decisions.json");

// The log as it is, or null when there is no file.
export function readLog(dir) {
  const file = logFile(dir);
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : null;
}

// Every attempt with its cause, oldest first: by date, then `seq` (the order
// `add` appended them in, across causes), then the cause's place and `n`.
export function allAttempts(log) {
  const rows = [];
  (log?.causes ?? []).forEach((cause, ci) => (cause?.attempts ?? []).forEach((attempt) => rows.push({ cause, ci, attempt })));
  const seq = (r) => (Number.isInteger(r.attempt.seq) ? r.attempt.seq : 0);
  return rows.sort(
    (a, b) =>
      String(a.attempt.date).localeCompare(String(b.attempt.date)) || seq(a) - seq(b) || a.ci - b.ci || (a.attempt.n ?? 0) - (b.attempt.n ?? 0),
  );
}

// The latest attempt on each text of each language: "es\0nav.rights" → { cause, attempt }.
export function latestAttempts(log) {
  const latest = new Map();
  for (const row of allAttempts(log)) latest.set(`${row.attempt.lang}\0${row.attempt.key}`, row);
  return latest;
}

// What is wrong with the log: [[where, problem], …]. `enKeys` is a Set of
// English keys, `langs` a Set of language codes in the registry, and
// `messagesOf(code)` the language's messages or null. check.mjs prints these.
export function logProblems(log, { enKeys, langs, messagesOf }) {
  const found = [];
  const bad = (where, text) => found.push([where, text]);
  if (!log || typeof log !== "object" || Array.isArray(log) || !Array.isArray(log.causes)) {
    bad("decisions.json", 'must be { "causes": [ … ] }');
    return { found, attempts: 0 };
  }
  const ids = new Set();
  let attempts = 0;
  log.causes.forEach((cause, ci) => {
    const where = `decisions cause #${ci + 1}`;
    if (!cause || typeof cause !== "object" || Array.isArray(cause)) return bad(where, "must be an object");
    if (typeof cause.id !== "string" || !ID.test(cause.id)) bad(where, "id must be lower-case words joined by hyphens");
    else if (ids.has(cause.id)) bad(`decisions ${cause.id}`, "duplicate cause id");
    else ids.add(cause.id);
    const name = typeof cause.id === "string" ? `decisions ${cause.id}` : where;
    if (typeof cause.cause !== "string" || !cause.cause.trim()) bad(name, "no cause text");
    if (!Array.isArray(cause.attempts)) return bad(name, "attempts must be a list");
    cause.attempts.forEach((a, i) => {
      attempts++;
      const at = `${name} #${i + 1}`;
      if (!a || typeof a !== "object" || Array.isArray(a)) return bad(at, "must be an object");
      if (a.n !== i + 1) bad(at, `n is ${JSON.stringify(a.n)}, it must count up from 1 (this is ${i + 1})`);
      for (const field of ["lang", "key", "from", "to", "why", "predicted", "by", "stage"]) {
        if (typeof a[field] !== "string" || !a[field].trim()) bad(at, `${field} must be a text`);
      }
      if (!RESULTS.includes(a.result)) bad(at, `result must be one of ${RESULTS.join(", ")}`);
      if (!(a.observed === null || typeof a.observed === "string")) bad(at, "observed must be a text, or null while open");
      else if (a.result === "open" && a.observed !== null) bad(at, "observed while the result is open");
      else if (RESULTS.includes(a.result) && a.result !== "open" && !String(a.observed ?? "").trim()) bad(at, `${a.result} needs an observed text`);
      if (typeof a.date !== "string" || !DATE.test(a.date)) bad(at, "date must be YYYY-MM-DD");
      if (a.seq !== undefined && !(Number.isInteger(a.seq) && a.seq > 0)) bad(at, "seq must be a whole number above 0");
      if (typeof a.key === "string" && !enKeys.has(a.key)) bad(at, `${a.key} is not a key in messages/en.json`);
      if (typeof a.lang === "string" && !langs.has(a.lang)) bad(at, `${a.lang} is not in lib/i18n/languages.ts`);
    });
  });
  // No decided wording overwritten without a record.
  for (const { cause, attempt: a } of latestAttempts(log).values()) {
    if (a.result !== "kept" || typeof a.to !== "string" || !langs.has(a.lang)) continue;
    const messages = messagesOf(a.lang);
    if (!messages || typeof messages[a.key] !== "string") continue;
    if (messages[a.key] !== a.to) {
      bad(
        `decisions ${a.lang} ${a.key}`,
        `changed without a record: log it with decisions.mjs add (latest kept: ${cause.id} #${a.n}). messages/${a.lang}.json has “${messages[a.key]}”, the kept decision is “${a.to}”. ` +
          `Run: node scripts/i18n/decisions.mjs add --cause ${cause.id} --lang ${a.lang} --key ${a.key} --to "<text>" --why "<why>" --predict "<what you expect>" --by "<who>" --stage "<stage>"`,
      );
    }
  }
  return { found, attempts };
}

// --- The command -------------------------------------------------------------------

const HELP = [
  "scripts/i18n/decisions.mjs: the decision log (messages/decisions.json) of reworked translations.",
  "  (no arguments)                  home view: causes, open predictions, next steps",
  "  --key <key> [--lang <code>]     every attempt on a key, in full, with its cause: read it before reworking",
  "  --cause <id>                    one cause in full",
  '  add --cause <id> [--new "<cause>"] --lang <code> --key <key> --to "<text>" --why "<text>"',
  '      --predict "<text>" --by "<who>" --stage "<stage>"   logs an open attempt, writes --to into messages/<code>.json',
  '  observe --cause <id> --n <n> --observed "<text>" --result kept|revised|reverted',
  "  --full                          don't cut texts at 80 characters",
  "  --messages <dir>                another messages folder (a copy to try)",
  "  --help                          this text",
  "Only add and observe write the log. Rules: docs/translation.md, \"The decision log\".",
  'example: node scripts/i18n/decisions.mjs --key nav.rights --lang es',
];

function main() {
  const argv = process.argv.slice(2);
  if (argv.includes("--help") || argv.includes("-h")) {
    for (const line of HELP) process.stdout.write(`${line}\n`);
    process.exit(0);
  }
  const sub = argv[0] === "add" || argv[0] === "observe" ? argv[0] : null;
  const args = cli({
    name: "scripts/i18n/decisions.mjs",
    about: "the decision log of reworked translations",
    flags: {
      key: "key:a message key",
      lang: "code:a language",
      cause: "id:a cause",
      new: "text:the cause, for add",
      to: "text:the new wording",
      why: "text:why",
      predict: "text:what you expect",
      by: "who:who made the change",
      stage: "stage:the plan's stage",
      n: "n:an attempt's number",
      observed: "text:what was observed",
      result: "result:kept, revised or reverted",
      messages: "dir:another messages folder",
    },
    switches: { full: "no cutting" },
    argv: sub ? argv.slice(1) : argv,
  });
  const dir = path.resolve(args.messages ?? path.join(root, "messages"));
  const rel = (file) => path.relative(root, file) || file;

  const enFile = path.join(dir, "en.json");
  if (!fs.existsSync(enFile)) fail("no-messages", `No en.json in ${rel(dir)}`, "Give a folder that holds en.json");
  const en = JSON.parse(fs.readFileSync(enFile, "utf8"));
  const registry = fs.readFileSync(path.join(root, "lib/i18n/languages.ts"), "utf8");
  const block = registry.match(/const BASE = \{([\s\S]*?)\n\} satisfies/)?.[1] ?? "";
  const codes = [...block.matchAll(/^ {2}(\w+): \{/gm)].map((m) => m[1]);
  if (!codes.length) fail("no-registry", "lib/i18n/languages.ts couldn't be read", "Check its BASE block");

  let log;
  try {
    log = readLog(dir);
  } catch {
    fail("bad-log", `${rel(logFile(dir))} isn't valid JSON`, "Fix it by hand, then run npm run i18n:check");
  }
  if (!log) fail("no-log", `No ${rel(logFile(dir))}`, 'Create it as { "causes": [] }');
  if (!Array.isArray(log.causes)) fail("bad-log", `${rel(logFile(dir))} has no causes list`, "Run npm run i18n:check");
  const writeLog = () => fs.writeFileSync(logFile(dir), `${JSON.stringify(log, null, 2)}\n`);
  const find = (id) => log.causes.find((c) => c.id === id);
  const need = (...names) => {
    const lacking = names.filter((name) => args[name] === undefined || !String(args[name]).trim());
    if (lacking.length) fail("missing-flag", `Missing ${lacking.map((n) => `--${n}`).join(", ")}`, "Run node scripts/i18n/decisions.mjs --help");
  };
  const langFile = (code) => path.join(dir, `${code}.json`);
  const full = Boolean(args.full);

  // ---- add ----
  if (sub === "add") {
    need("cause", "lang", "key", "to", "why", "predict", "by", "stage");
    const unused = ["n", "observed", "result"].filter((f) => args[f] !== undefined);
    if (unused.length) fail("wrong-flag", `${unused.map((f) => `--${f}`).join(", ")} belongs to observe, not add`, "Run node scripts/i18n/decisions.mjs --help");
    if (args.lang === "en" || !codes.includes(args.lang)) fail("unknown-lang", `${args.lang} isn't a translation language`, `Use one of ${codes.filter((c) => c !== "en").join(" ")}`);
    if (!(args.key in en)) fail("unknown-key", `${args.key} is not in messages/en.json`, "Check the key");
    const file = langFile(args.lang);
    if (!fs.existsSync(file)) fail("no-file", `No ${rel(file)}`, "The first full draft isn't logged: translate the language first");
    const messages = JSON.parse(fs.readFileSync(file, "utf8"));
    if (typeof messages[args.key] !== "string") fail("no-text", `${args.key} is not in ${rel(file)} yet`, "The first draft isn't logged: translate it first");
    if (messages[args.key] === args.to) fail("no-change", `${args.key} already reads “${args.to}” in ${args.lang}`, "Give the new wording as --to");

    let cause;
    if (args.new !== undefined) {
      need("new");
      const same = log.causes.find((c) => c.cause === args.new);
      const byId = find(args.cause);
      if (same) cause = same;
      else if (byId) fail("cause-exists", `Cause ${args.cause} exists with a different text`, "Drop --new to join it, or choose another id");
      else if (!ID.test(args.cause)) fail("bad-id", `${args.cause} isn't a valid cause id`, "Lower-case words joined by hyphens, such as tab-label-space");
      else {
        cause = { id: args.cause, cause: args.new, attempts: [] };
        log.causes.push(cause);
      }
    } else {
      cause = find(args.cause);
      if (!cause) fail("no-cause", `No cause ${args.cause}`, `Cite one of: ${log.causes.map((c) => c.id).join(" ") || "(none yet)"}, or add --new "<the problem>"`);
    }
    const seq = Math.max(0, ...allAttempts(log).map((r) => (Number.isInteger(r.attempt.seq) ? r.attempt.seq : 0))) + 1;
    const attempt = {
      n: cause.attempts.length + 1,
      lang: args.lang,
      key: args.key,
      from: messages[args.key],
      to: args.to,
      why: args.why,
      predicted: args.predict,
      observed: null,
      result: "open",
      by: args.by,
      stage: args.stage,
      date: new Date().toISOString().slice(0, 10),
      seq,
    };
    cause.attempts.push(attempt);
    messages[args.key] = args.to;
    writeLog();
    fs.writeFileSync(file, `${JSON.stringify(messages, null, 2)}\n`);
    console.log(`logged ${cause.id} #${attempt.n}: ${args.lang} ${args.key} (open); wrote ${rel(file)}${args.new !== undefined && cause.id !== args.cause ? `; joined the existing cause ${cause.id}` : ""}.`);
    next([
      `node scripts/i18n/flag.mjs --lang ${args.lang}`,
      `node scripts/i18n/decisions.mjs observe --cause ${cause.id} --n ${attempt.n} --observed "<what flag or fit showed>" --result kept`,
    ]);
    return;
  }

  // ---- observe ----
  if (sub === "observe") {
    need("cause", "n", "observed", "result");
    const unused = ["lang", "key", "new", "to", "why", "predict", "by", "stage"].filter((f) => args[f] !== undefined);
    if (unused.length) fail("wrong-flag", `${unused.map((f) => `--${f}`).join(", ")} belongs to add, not observe`, "Run node scripts/i18n/decisions.mjs --help");
    if (!["kept", "revised", "reverted"].includes(args.result)) fail("bad-result", `--result ${args.result} isn't allowed`, "Use kept, revised or reverted");
    const cause = find(args.cause);
    if (!cause) fail("no-cause", `No cause ${args.cause}`, `Causes: ${log.causes.map((c) => c.id).join(" ") || "(none yet)"}`);
    const attempt = cause.attempts.find((a) => String(a.n) === String(args.n));
    if (!attempt) fail("no-attempt", `Cause ${cause.id} has no attempt ${args.n}`, `It has ${cause.attempts.length}`);
    if (attempt.result !== "open") fail("not-open", `${cause.id} #${attempt.n} is already ${attempt.result}`, "Only an open prediction can be observed; log a new attempt with add", 1);
    attempt.observed = args.observed;
    attempt.result = args.result;
    const replaced = [];
    if (args.result === "kept") {
      // A later attempt that is kept replaces an earlier kept one on the same text.
      for (const row of allAttempts(log)) {
        const a = row.attempt;
        if (a !== attempt && a.lang === attempt.lang && a.key === attempt.key && a.result === "kept") {
          a.result = "revised";
          replaced.push(`${row.cause.id} #${a.n}`);
        }
      }
    }
    writeLog();
    console.log(`recorded ${cause.id} #${attempt.n}: ${attempt.lang} ${attempt.key} is ${attempt.result}${replaced.length ? `; ${replaced.join(", ")} became revised` : ""}.`);
    next([`node scripts/i18n/decisions.mjs --cause ${cause.id}`, "npm run i18n:check"]);
    return;
  }

  // ---- reading ----
  const writing = ["to", "why", "predict", "by", "stage", "new", "n", "observed", "result"].filter((f) => args[f] !== undefined);
  if (writing.length) fail("wrong-flag", `${writing.map((f) => `--${f}`).join(", ")} needs add or observe`, "Run node scripts/i18n/decisions.mjs --help");
  const ATTEMPT_FIELDS = ["n", "lang", "key", "result", "from", "to", "why", "predicted", "observed", "by", "stage", "date"];
  const row = (a) => ATTEMPT_FIELDS.map((f) => a[f]);

  if (args.key !== undefined) {
    if (args.lang !== undefined && !codes.includes(args.lang)) fail("unknown-lang", `${args.lang} is not in lib/i18n/languages.ts`, `Use one of ${codes.join(" ")}`);
    if (args.cause !== undefined) fail("wrong-flag", "--key and --cause can't be used together", "Use one");
    const rows = allAttempts(log).filter((r) => r.attempt.key === args.key && (!args.lang || r.attempt.lang === args.lang));
    const scope = `${args.key}${args.lang ? ` (${args.lang})` : ""}`;
    if (!rows.length) {
      console.log(`0 attempts on ${scope} in ${rel(logFile(dir))}: nothing was reworked before.`);
      next(["node scripts/i18n/decisions.mjs"]);
      return;
    }
    const causes = [...new Set(rows.map((r) => r.cause.id))];
    console.log(`${rows.length} attempt(s) on ${scope}, in ${causes.length} cause(s).`);
    for (const id of causes) {
      const group = rows.filter((r) => r.cause.id === id);
      record("cause", ["id", "cause"], [id, group[0].cause.cause]);
      list("attempts", ATTEMPT_FIELDS, group.map((r) => row(r.attempt)), { full: true });
    }
    next(causes.slice(0, 3).map((id) => `node scripts/i18n/decisions.mjs --cause ${id}`));
    return;
  }

  if (args.cause !== undefined) {
    const cause = find(args.cause);
    if (!cause) fail("no-cause", `No cause ${args.cause}`, `Causes: ${log.causes.map((c) => c.id).join(" ") || "(none yet)"}`);
    record("cause", ["id", "cause"], [cause.id, cause.cause]);
    list("attempts", ATTEMPT_FIELDS, cause.attempts.map(row), { full: true });
    next(["node scripts/i18n/decisions.mjs", "npm run i18n:status"]);
    return;
  }

  if (args.lang !== undefined) fail("wrong-flag", "--lang goes with --key", "Run node scripts/i18n/decisions.mjs --key <key> --lang <code>");

  // The home view.
  const total = log.causes.reduce((n, c) => n + c.attempts.length, 0);
  const open = allAttempts(log).filter((r) => r.attempt.result === "open");
  console.log(`${log.causes.length} cause(s), ${total} attempt(s), ${open.length} open prediction(s) in ${rel(logFile(dir))}.`);
  const table = log.causes
    .map((c) => [
      c.id,
      new Set(c.attempts.map((a) => a.key)).size,
      [...new Set(c.attempts.map((a) => a.lang))].join(" "),
      c.attempts.length,
      c.attempts.filter((a) => a.result === "open").length,
    ])
    .sort((a, b) => b[3] - a[3] || a[0].localeCompare(b[0]));
  if (table.length) list("causes", ["id", "keys", "languages", "attempts", "open"], top(table, full), { full, total: table.length });
  else console.log("causes[0]: nothing logged yet.");
  if (open.length) {
    list("open", ["cause", "n", "lang", "key", "predicted"], top(open.map((r) => [r.cause.id, r.attempt.n, r.attempt.lang, r.attempt.key, r.attempt.predicted]), full), {
      full,
      total: open.length,
    });
  } else console.log("0 open predictions.");
  const first = open[0];
  next(
    first
      ? [
          `node scripts/i18n/decisions.mjs observe --cause ${first.cause.id} --n ${first.attempt.n} --observed "<what flag or fit showed>" --result kept`,
          ...(table.length ? [`node scripts/i18n/decisions.mjs --cause ${table[0][0]}`] : []),
        ]
      : table.length
        ? [`node scripts/i18n/decisions.mjs --cause ${table[0][0]}`, "node scripts/i18n/decisions.mjs --key <key> --lang <code>"]
        : ['node scripts/i18n/decisions.mjs add --cause <id> --new "<the problem>" --lang <code> --key <key> --to "<text>" --why "<why>" --predict "<what you expect>" --by "<who>" --stage "<stage>"'],
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();

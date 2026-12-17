// What every tool in scripts/ prints, the same way, so an agent that runs it
// many times reads a few lines, not hundreds (docs/translation.md, "What the
// tools print"). No package: plain text.
//
//   const args = cli({ name, about, flags: { lang: "code:what it is" }, switches: { full: "what it does" }, example });
//   args.lang, args.full                       a flag's value, or true for a switch given
//   fail("no-lang", "No language given", "Add --lang es")   one error block, exit 2
//   list("problems", ["key", "kind", "where"], rows)        a compact table
//   next(["npm run i18n:check"])                             the closing next[] block
//
// Exit codes: 0 it ran and found nothing to fix, 1 it found problems or
// failed, 2 a usage error (an unknown flag, a missing value) or it couldn't
// start.

const LIMIT = 80;

// A text cut at about 80 characters, unless `full`.
export const cut = (text, full = false) => {
  const value = String(text ?? "").replace(/\s+/g, " ").trim();
  return full || value.length <= LIMIT ? value : `${value.slice(0, LIMIT - 1)}…`;
};

// One value of a row: no line breaks; quoted only when it holds a comma, so
// a row still splits on commas.
const cell = (value, full) => {
  const text = cut(value === null || value === undefined ? "" : value, full);
  return /[,"]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

const out = (lines, stream = process.stdout) => {
  for (const line of lines) stream.write(`${line}\n`);
};

// name[N]{a,b}: then one row per item, two spaces in. `shown` rows of `total`
// give name[10 of 120].
function listLines(name, fields, rows, { full = false, total = rows.length } = {}) {
  const count = total > rows.length ? `${rows.length} of ${total}` : String(rows.length);
  return [`${name}[${count}]{${fields.join(",")}}:`, ...rows.map((row) => `  ${row.map((v) => cell(v, full)).join(",")}`)];
}
export const list = (name, fields, rows, options) => out(listLines(name, fields, rows, options));

// The first `limit` rows, or all of them with `full`.
export const top = (rows, full, limit = 10) => (full ? rows : rows.slice(0, limit));

// name{a,b}: 1,2 on one line.
export const record = (name, fields, values) => out([`${name}{${fields.join(",")}}: ${values.map((v) => cell(v, true)).join(",")}`]);

// The commands that make sense after this result, one to three.
export const next = (commands) => out([`next[${commands.length}]:`, ...commands.map((c) => `  ${c}`)]);

// A usage error or a failure to start: one block on stderr, then exit.
export function fail(code, message, fix, exitCode = 2) {
  out([`error{code,message,fix}:`, `  ${[code, message, fix].map((v) => cell(v, true)).join(",")}`], process.stderr);
  process.exit(exitCode);
}

// The closing summary of a check: summary{checks,passed,failed}: 124,124,0,
// then the failures' names, one a line (the first `limit`, the rest counted).
export function summary(fields, values, failures = [], limit = Infinity) {
  record("summary", fields, values);
  const shown = failures.slice(0, limit);
  for (const name of shown) out([`  ${String(name).replace(/\s*\n\s*/g, " ")}`]);
  if (failures.length > shown.length) out([`  +${failures.length - shown.length} more, listed above`]);
}

// Reads process.argv: `flags` take a value ({ lang: "code:what it is" }),
// `switches` don't ({ full: "what it does" }). --help prints `about`, the
// flags and `example` (at most 15 lines) and exits 0; an unknown flag, a bare
// word or a missing value is a usage error (exit 2). Returns { name: value },
// true for a switch given.
export function cli({ name, about, flags = {}, switches = {}, example, argv = process.argv.slice(2) }) {
  const all = { ...switches, help: "this text" };
  const valued = Object.fromEntries(Object.entries(flags).map(([flag, spec]) => [flag, { what: spec.split(":")[0], about: spec.split(":").slice(1).join(":") }]));
  if (argv.includes("--help") || argv.includes("-h")) {
    const lines = [`${name}: ${about}`, "flags:"];
    for (const [flag, spec] of Object.entries(valued)) lines.push(`  --${flag} <${spec.what}>${spec.about ? `  ${spec.about}` : ""}`);
    for (const [flag, what] of Object.entries(all)) lines.push(`  --${flag}${what ? `  ${what}` : ""}`);
    if (example) lines.push(`example: ${example}`);
    out(lines.slice(0, 15));
    process.exit(0);
  }
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const word = argv[i];
    const flag = word.startsWith("--") ? word.slice(2) : null;
    if (flag && flag in valued) {
      const value = argv[i + 1];
      if (value === undefined || value.startsWith("--")) fail("missing-value", `--${flag} needs a value (${valued[flag].what})`, `Give it as --${flag} <${valued[flag].what}>`);
      args[flag] = value;
      i++;
    } else if (flag && flag in all) args[flag] = true;
    else fail("unknown-flag", `${flag ? "Unknown flag" : "Unexpected word"} ${word}`, `Run node ${name} --help for its flags`);
  }
  return args;
}

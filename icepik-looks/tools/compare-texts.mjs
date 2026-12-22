// Compares every text that leftovers.mjs --all saw in two runs.
//   node compare-texts.mjs <origin/main's output> <a look's output>
// Prints the texts only one of them has. Times, test usernames, emoji and
// recovery keys change on every run, so they are written as marks first.
import { readFileSync } from "node:fs";
const plain = (text) =>
  text
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\p{Extended_Pictographic}[\ufe0f\u200d\p{Extended_Pictographic}]*/gu, "<emoji>")
    .replace(/\b\d{1,2}:\d{2}(\s|\u202f)?([AP]M)?/g, "<time>")
    .replace(/\b[a-z]+_?\d{3,}\b/g, "<name>")
    .replace(/([0-9A-Z]{4}[- ]){3,}[0-9A-Z]{4}/g, "<key>")
    .replace(/\b\d+(?=\s*(\S*min|\S*hour|\S*sec))/gi, "<n>")
    .replace(/\s+/g, " ")
    .trim();
const read = (file) => {
  const seen = new Map();
  for (const line of readFileSync(file, "utf8").split("\n")) {
    const m = line.match(/^\s+(\d+x\d+) (\S+) (.+?): (.*)$/);
    if (m) seen.set(plain(m[4]), `${m[2]} ${m[3]}`);
  }
  return seen;
};
const [a, b] = process.argv.slice(2).map(read);
const only = (x, y) => [...x].filter(([text]) => !y.has(text));
const [gone, fresh] = [only(a, b), only(b, a)];
console.log(`${a.size} different texts in the first, ${b.size} in the second.`);
console.log(`\nOnly in the first (${gone.length}):`);
for (const [text, where] of gone) console.log(`  ${text}   [${where}]`);
console.log(`\nOnly in the second (${fresh.length}):`);
for (const [text, where] of fresh) console.log(`  ${text}   [${where}]`);

// Every picture and link in the notes that points inside the repo exists, and
// the folder stays under 100 MB.   node check-links.mjs
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const all = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? all(join(dir, e.name)) : [join(dir, e.name)]));
const files = all(root);
let bad = 0, seen = 0;
for (const file of files.filter((f) => /\.md$/.test(f) && !f.endsWith("brief.md"))) {
  const text = readFileSync(file, "utf8");
  for (const [, , a, b] of text.matchAll(/(!?\[[^\]]*\]\(([^)\s]+)\))|(?:src|href)="([^"]+)"/g)) {
    const link = a ?? b;
    if (/^(https?:|#|mailto:)/.test(link)) continue;
    seen++;
    if (!existsSync(join(dirname(file), decodeURIComponent(link.split("#")[0])))) { bad++; console.log(`missing in ${file.slice(root.length + 1)}: ${link}`); }
  }
}
const size = files.reduce((n, f) => n + statSync(f).size, 0) / 1e6;
const count = (pattern) => files.filter((f) => pattern.test(f)).length;
console.log(`${seen} pictures and links checked, ${bad} missing; ${files.length} files, ${size.toFixed(1)} MB`);
console.log(`${count(/\/sheets\/.*\.webp$/)} sheets, ${count(/\/screens\/.*\.webp$/)} single pictures, ${count(/\/gifs\/.*\.gif$/)} GIFs, the largest ${Math.max(0, ...files.filter((f) => f.endsWith(".gif")).map((f) => statSync(f).size / 1e6)).toFixed(2)} MB`);
process.exit(bad || size > 100 ? 1 : 0);

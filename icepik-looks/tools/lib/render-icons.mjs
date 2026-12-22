// The icon components of a worktree as plain markup: icons.tsx and what it
// imports are translated by the repo's own TypeScript and rendered by its own
// React, so a picture or a page shows the icons that ship.
//
//   const icons = await loadIcons(worktree);         { CloseIcon, … }
//   markup(icons.PlaceIcon, { name: "home" }, "a1")  a string, ids made unique
import { mkdtempSync, readFileSync, writeFileSync, existsSync, symlinkSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

// Each worktree brings its own React, so an icon is drawn by the one it came with.
const reactOf = new WeakMap();
export async function loadIcons(worktree) {
  const need = createRequire(join(resolve(worktree), "package.json"));
  const ts = need("typescript");
  const react = { h: need("react").createElement, render: need("react-dom/server").renderToStaticMarkup };
  const out = mkdtempSync(join(tmpdir(), "icons-"));
  symlinkSync(join(resolve(worktree), "node_modules"), join(out, "node_modules"));
  writeFileSync(join(out, "package.json"), '{"type":"commonjs"}');
  const done = new Set();
  const translate = (file) => {
    if (done.has(file)) return;
    done.add(file);
    const js = ts
      .transpileModule(readFileSync(file, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, esModuleInterop: true } })
      .outputText.replace(/require\("(\.{1,2}\/[^"]+|@\/[^"]+)"\)/g, (all, path) => {
        const base = path.startsWith("@/") ? join(resolve(worktree), path.slice(2)) : join(dirname(file), path);
        const found = [".tsx", ".ts", ""].map((x) => base + x).find((p) => existsSync(p));
        translate(found);
        return `require("./${basename(found).replace(/\.tsx?$/, "")}.js")`;
      });
    writeFileSync(join(out, basename(file).replace(/\.tsx?$/, ".js")), js);
  };
  translate(join(resolve(worktree), "app/_components/icons.tsx"));
  const icons = (await import(pathToFileURL(join(out, "icons.js")).href)).default;
  for (const icon of Object.values(icons)) if (typeof icon === "function") reactOf.set(icon, react);
  return icons;
}

export function markup(Icon, props, unique) {
  const react = reactOf.get(Icon);
  const html = react.render(react.h(Icon, props));
  return html.replace(/_R_[\w]*_|_r_[\w]*_/g, (id) => `${unique}${id}`);
}

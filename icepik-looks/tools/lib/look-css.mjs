// A page that uses a built look's own CSS and typefaces, without the app
// running: http://look.test/ is answered from the worktree's build.
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
export function lookCss(wt) {
  const files = readdirSync(join(wt, ".next/static/chunks")).filter((f) => f.endsWith(".css"));
  // Next puts the typeface variables on <html> through a class of its own.
  const all = files.map((f) => readFileSync(join(wt, ".next/static/chunks", f), "utf8")).join("\n");
  const fonts = [...new Set([...all.matchAll(/\.([\w-]+__variable)\s*\{/g)].map((m) => m[1]))].join(" ");
  return {
    links: files.map((f) => `<link rel="stylesheet" href="/_next/static/chunks/${f}">`).join(""),
    route: (html) => (route) => {
      const { pathname } = new URL(route.request().url());
      if (pathname === "/") return route.fulfill({ contentType: "text/html", body: html.replace("<html ", `<html class="${fonts}" `) });
      const file = join(wt, pathname.replace("/_next/", ".next/"));
      if (!existsSync(file)) return route.fulfill({ status: 404, body: "" });
      return route.fulfill({ body: readFileSync(file), contentType: file.endsWith(".css") ? "text/css" : "font/woff2" });
    },
  };
}

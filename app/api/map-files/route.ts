// A small script for people who agreed before (lib/start-script.ts adds it to
// the page): it knows the names of the map's files, and asks for them while
// the last of the shell's own code is still arriving. Without it the browser
// learns those names only once all of that code is here, and then waits for
// one more round trip.
//
// The names change with every build, and only the build knows them: this
// answer is made at the end of the build and served as a file. If the names
// can't be found there, the script does nothing and the map's code is asked
// for as usual (instrumentation-client.ts), only later.
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { enabledLanguages } from "@/lib/i18n/languages";

export const dynamic = "force-static";

export async function GET() {
  const files = process.env.NODE_ENV === "production" ? await mapFiles() : [];
  return new Response(`(${askForFiles})(${JSON.stringify(files)})`, {
    headers: { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "public, max-age=0, must-revalidate" },
  });
}

// What the shell's code downloads for the imports in map-code.tsx and
// lib/i18n/languages.ts: the lists of files in it. A list of one file is a
// language's texts. With more than one language the script can't tell which
// texts to ask for, so it leaves them to the map's code.
async function mapFiles(): Promise<string[]> {
  const build = path.join(process.cwd(), ".next");
  const inBuild = (file: string) => path.join(/* turbopackIgnore: true */ build, file);
  const read = (file: string) => readFile(inBuild(file), "utf8");
  try {
    const { rootMainFiles } = JSON.parse(await read("build-manifest.json")) as { rootMainFiles: string[] };
    const shell = await Promise.all(rootMainFiles.map(read));
    const lists = shell.flatMap((code) => code.match(/\["static\/chunks\/[^\]]+\](?=\.map\()/g) ?? []);
    const wanted = lists
      .map((list) => JSON.parse(list) as string[])
      .filter((list) => list.length > 1 || enabledLanguages().length === 1);
    // Leaflet and the map in it last, the list with the largest file: the
    // screen can be prepared without them (icepik-app.tsx), but not without
    // its texts and styles.
    const size = async (list: string[]) =>
      Math.max(...(await Promise.all(list.map(async (file) => (await stat(inBuild(file))).size))));
    const sizes = await Promise.all(wanted.map(size));
    const last = sizes.indexOf(Math.max(...sizes));
    return [...new Set([...wanted.filter((_, i) => i !== last), ...wanted.slice(last, last + 1)].flat())];
  } catch {
    return [];
  }
}

// Runs in the page, on its own: nothing from outside this function.
function askForFiles(files: string[]) {
  const nonce = (document.currentScript as HTMLScriptElement).nonce;
  const look = () => {
    if (document.readyState === "loading") return;
    const scripts = [...document.querySelectorAll<HTMLScriptElement>("script[src]")];
    // The page's scripts that aren't here yet. At two or more, the map's
    // files would only slow them down.
    const missing = scripts.filter((script) => !script.noModule && !performance.getEntriesByName(script.src).length);
    if (missing.length > 1) return;
    document.removeEventListener("load", look, true);
    // Exactly the address the map's code will ask for, or the file would be
    // downloaded twice: like the shell's own files, with what the host adds
    // to them to tell one version of the site from the next ("?dpl=...").
    const [, before, after] = scripts.map(({ src }) => /^(.*\/_next\/)static\/[^?]*(.*)$/.exec(src)).find(Boolean) ?? [];
    if (before === undefined) return;
    const known = [...scripts.map(({ src }) => src), ...[...document.querySelectorAll("link")].map(({ href }) => href)];
    for (const file of files) {
      const href = `${before}${file}${after}`;
      if (known.includes(href)) continue;
      const link = document.createElement("link");
      Object.assign(link, { rel: "preload", as: file.endsWith(".css") ? "style" : "script", nonce, href });
      document.head.append(link);
    }
  };
  // A script's load event doesn't bubble, but can be seen on its way down.
  document.addEventListener("load", look, true);
  look();
}

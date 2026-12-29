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
import { readFile } from "node:fs/promises";
import path from "node:path";
import { EN } from "@/lib/i18n/english";
import { enabledLanguages, languageInfo, type LangCode } from "@/lib/i18n/languages";

export const dynamic = "force-static";

export async function GET() {
  const files = process.env.NODE_ENV === "production" ? await mapFiles() : [];
  return new Response(`(${askForFiles})(${JSON.stringify(files)})`, {
    headers: { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "public, max-age=0, must-revalidate" },
  });
}

// A file, or one for each language.
type MapFile = string | Partial<Record<LangCode, string>>;

// What the shell's code downloads for the imports in map-code.tsx and
// lib/i18n/languages.ts: the lists of files in it.
async function mapFiles(): Promise<MapFile[]> {
  const build = path.join(process.cwd(), ".next");
  const read = (file: string) => readFile(path.join(/* turbopackIgnore: true */ build, file), "utf8");
  try {
    const { rootMainFiles } = JSON.parse(await read("build-manifest.json")) as { rootMainFiles: string[] };
    const shell = await Promise.all(rootMainFiles.map(read));
    const lists = shell
      .flatMap((code) => code.match(/\["static\/chunks\/[^\]]+\](?=\.map\()/g) ?? [])
      .map((list) => JSON.parse(list) as string[]);
    // A list of one file is a language's texts.
    const texts: Partial<Record<LangCode, string>> = {};
    const markers = await textsToFind();
    for (const [file] of lists.filter((list) => list.length === 1)) {
      const code = await read(file);
      const lang = enabledLanguages().find((lang) => markers[lang] && code.includes(markers[lang]));
      if (lang) texts[lang] = file;
    }
    // Leaflet and the map in it last: the screen can be prepared without them
    // (icepik-app.tsx), but not without its texts and styles. The screen's list
    // is the one with a stylesheet.
    const map = lists.filter((list) => list.length > 1);
    const screen = map.filter((list) => list.some((file) => file.endsWith(".css")));
    const rest = map.filter((list) => !screen.includes(list));
    return [...new Set([...screen.flat(), texts, ...rest.flat()])];
  } catch {
    return [];
  }
}

// For each language, a long text that no other has. In plain letters, which
// the build leaves as they are.
async function textsToFind() {
  const all = await Promise.all(
    enabledLanguages().map(async (lang) => ({ lang, texts: Object.values((await languageInfo(lang).load?.()) ?? EN) })),
  );
  return Object.fromEntries(
    all.map(({ lang, texts }) => {
      const own = texts.filter((text) => /^[\w ,.]+$/.test(text) && !all.some((other) => other.lang !== lang && other.texts.includes(text)));
      return [lang, own.sort((a, b) => b.length - a.length)[0]];
    }),
  );
}

// Runs in the page, on its own: nothing from outside this function.
function askForFiles(files: MapFile[]) {
  // lang: the phone's language, from lib/start-script.ts.
  const { nonce, lang } = document.currentScript as HTMLScriptElement;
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
    for (const entry of files) {
      const file = typeof entry === "string" ? entry : entry[lang as LangCode];
      if (!file) continue;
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

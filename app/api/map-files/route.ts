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
import { loadEnglish } from "@/lib/i18n/english";
import { DEFAULT_LANG, LANGUAGES, languageInfo, type LangCode } from "@/lib/i18n/languages";

export const dynamic = "force-static";

export async function GET() {
  const files = process.env.NODE_ENV === "production" ? await mapFiles() : [];
  return new Response(`(${askForFiles})(${JSON.stringify(files)})`, {
    headers: { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "public, max-age=0, must-revalidate" },
  });
}

// A file, or the files of one language's texts.
type MapFile = string | Partial<Record<LangCode, string[]>>;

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
    const texts: Partial<Record<LangCode, string[]>> = {};
    const screen: string[] = [];
    const leaflet: string[] = [];
    const parts = await textsToFind();
    for (const list of lists) {
      const code = (await Promise.all(list.map(read))).join("");
      const part = parts.find(({ text }) => code.includes(text));
      // The later texts come with the dialogs: nothing waits for them here.
      if (part?.part === "first") texts[part.lang] = list;
      // The screen's code has the styles with it.
      else if (!part) (list.some((file) => file.endsWith(".css")) ? screen : leaflet).push(...list);
    }
    // Leaflet and the map in it last: the screen can be prepared without them
    // (icepik-app.tsx), but not without its texts and styles.
    return [...new Set([...screen, texts, ...leaflet])];
  } catch {
    return [];
  }
}

// For each part of each language's texts, a long one that is nowhere else. Of
// letters and digits, which the build leaves as they are. Also for a language
// that is switched off: its files are in the build too, and nobody wants them.
async function textsToFind() {
  const all = await Promise.all(
    (Object.keys(LANGUAGES) as LangCode[]).flatMap((lang) => {
      const load = lang === DEFAULT_LANG ? loadEnglish : languageInfo(lang).load;
      return load ? (["first", "later"] as const).map(async (part) => ({ lang, part, texts: Object.values(await load(part)) })) : [];
    }),
  );
  return all.map((one) => {
    const own = one.texts.filter((text) => /^[\p{L}\p{M}\p{N} ,.]+$/u.test(text) && !all.some((other) => other !== one && other.texts.includes(text)));
    const [text] = own.sort((a, b) => b.length - a.length);
    if (!text) throw new Error(`No text that is only in ${one.lang}, ${one.part}`);
    return { lang: one.lang, part: one.part, text };
  });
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
    for (const file of files.flatMap((entry) => (typeof entry === "string" ? entry : (entry[lang as LangCode] ?? [])))) {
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

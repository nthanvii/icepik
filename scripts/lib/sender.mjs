// The sender of push alerts (supabase/functions/push-sightings), run in Node
// inside a check, with stand-ins for Supabase's runtime, the network and the
// clock: nothing leaves the machine, and no wait takes any time.
//
//   const sender = await loadSender();
//   await sender.call(body, answer)   calls it as the database's webhook does,
//                                     and waits for its work in the background.
//                                     answer(url, body) gives the Response to
//                                     each request it makes. Returns
//                                     { status, log, waits }: what it logged,
//                                     and its waits in milliseconds
//   sender.pass(ms)                   time passes, for its clock
//   sender.strays()                   how many requests it made outside a call:
//                                     they are refused, and never leave the
//                                     machine
//
// Another Edge Function runs in the same way: loadSender("moderation-photo").
// call() also returns the Response it gave, as "answer".
//
// Needs a Node that reads TypeScript as it is (22.18 or later).
import { webcrypto } from "node:crypto";

const SECRET = "test-webhook-secret";

export async function loadSender(name = "push-sightings") {
  const { privateKey } = await webcrypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign"]);
  const env = {
    SUPABASE_URL: "http://sender.invalid",
    SUPABASE_SECRET_KEYS: JSON.stringify({ default: "test-secret-key" }),
    VAPID_PRIVATE_JWK: JSON.stringify(await webcrypto.subtle.exportKey("jwk", privateKey)),
    VAPID_SUBJECT: "mailto:test@icepik.invalid",
    PUSH_WEBHOOK_SECRET: SECRET,
    MODERATION_GOOGLE_TRANSLATE_KEY: "test-google-key",
  };
  let handle;
  let passed = 0;
  const work = new Set();
  globalThis.Deno = { env: { get: (name) => env[name] }, errors: {}, serve: (handler) => (handle = handler) };
  globalThis.EdgeRuntime = { waitUntil: (task) => work.add(task) };
  // It also listens for stray errors, which a check should see instead.
  globalThis.addEventListener ??= () => {};
  await import(`../../supabase/functions/${name}/index.ts`);
  // From now on: what it still sends after a call has ended goes nowhere. The
  // checks themselves only ask this machine.
  const machine = fetch;
  let strays = 0;
  globalThis.fetch = async (url, init) => {
    if (["127.0.0.1", "localhost"].includes(new URL(url instanceof Request ? url.url : url).hostname)) return machine(url, init);
    strays++;
    throw new TypeError("refused");
  };

  async function call(body, answer) {
    const log = [];
    const waits = [];
    const real = { fetch, setTimeout, now: Date.now, log: console.log, error: console.error };
    globalThis.fetch = async (url, init) => answer(String(url), init.body, init);
    globalThis.setTimeout = (done, ms) => {
      waits.push(ms);
      passed += ms;
      return real.setTimeout(done, 0);
    };
    Date.now = () => real.now() + passed;
    console.log = console.error = (line) => log.push(line);
    try {
      const headers = { "content-type": "application/json", "x-icepik-webhook": SECRET };
      const answer = await handle(new Request("http://sender.invalid/", { method: "POST", headers, body: JSON.stringify(body) }));
      for (const task of work) await task;
      return { status: answer.status, answer, log: log.join("\n"), waits };
    } finally {
      work.clear();
      globalThis.fetch = real.fetch;
      globalThis.setTimeout = real.setTimeout;
      Date.now = real.now;
      Object.assign(console, { log: real.log, error: real.error });
    }
  }
  return { call, pass: (ms) => (passed += ms), strays: () => strays };
}

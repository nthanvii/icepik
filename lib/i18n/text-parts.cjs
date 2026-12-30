// Each language's texts are one file (messages/<code>.json), but the browser
// gets them in two downloads: what the map can show at once, and then the
// texts of the dialogs, which come with the dialogs' code
// (app/_components/dialogs.tsx). So nobody waits for them before the first
// pins.
//
// This is the loader that takes a file apart while the app is built
// (next.config.ts): "@/messages/es.json?first" and "@/messages/es.json?later".
//
// The later ones are those of the groups below, except the few that the map's
// own code uses too. `npm run i18n:check` looks at that code and says when one
// is missing from the list, or needn't be on it any more.
const LATER_GROUPS = ["recovery", "report", "rights", "settings", "setup"];
const FIRST_ALL_THE_SAME = [
  "report.close",
  "report.closeTitle",
  "report.closeUnsure",
  "report.discard",
  "report.modalTitle",
  "rights.opensNewTab",
  "settings.leadGeneral",
  "settings.leadPlaces",
  "settings.loginButton",
  "settings.tabAccount",
  "settings.tabAlerts",
  "settings.tabGeneral",
  "settings.tabPlaces",
  "settings.tabPrivacy",
  "setup.close",
  "setup.closeTitle",
  "setup.title",
];

const isLater = (key) => LATER_GROUPS.includes(key.split(".")[0]) && !FIRST_ALL_THE_SAME.includes(key);

module.exports = function takePart(source) {
  const later = this.getOptions().part === "later";
  return JSON.stringify(Object.fromEntries(Object.entries(JSON.parse(source)).filter(([key]) => isLater(key) === later)));
};
module.exports.isLater = isLater;
module.exports.FIRST_ALL_THE_SAME = FIRST_ALL_THE_SAME;

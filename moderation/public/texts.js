// Every text a moderator sees or hears, in one place. English only. Sentences
// are written whole, with their values filled in, and the database's codes pick
// them: nothing is decided by comparing shown texts. The tab's title is in
// index.html.
export const T = {
  // The two emergency buttons, on every screen.
  clearAndLogOut: "Clear and log out",
  clearKeys: "Esc Esc",
  lockEveryone: "Lock everyone out",
  lockKeys: "Ctrl+Shift+Enter",

  // Logging in.
  logIn: "Log in",
  loginName: "Login name",
  password: "Password",
  logInWithPasskey: "Log in with your passkey",
  firstTime: "First time here? Set up your passkey",
  setUpPasskey: "Set up your passkey",
  setupCode: "Setup code",
  makePasskey: "Make my passkey",
  keepPassword: "Keep the password on paper or on another device, never on the one with your passkey. Whoever has both can log in.",
  backToLogin: "Back to log in",
  loginFailed: "That didn’t work. The name, password or passkey was wrong, or the site is locked.",
  passkeyMade: "Your passkey is set up. Log in with it now.",
  pleaseWait: "Please wait…",
  unreachable: "The server couldn’t be reached. Try again.",
  loggedOut: "You have been logged out.",
  noPasskeys: "This browser can’t use passkeys.",
  // What the passkey is called in the device's list.
  passkeyName: "Account",

  // The list of views.
  views: "Views",
  reports: "Reports",
  waiting: "Waiting",
  waitingNew: "Waiting (new)",
  hidden: "Hidden",
  blocks: "Blocks",
  here: (names) => `Here: ${names.join(", ")}`,

  // Reports.
  checkFirst: "Check first",
  refresh: "Refresh",
  atRandom: "Some of these are here at random. It proves nothing.",
  otherReports: "Other live reports",
  noneToCheck: "Nothing to check first.",
  noOthers: "No other live reports.",
  lastLogin: (when) => `Your last login before this one: ${when}.`,
  firstLogin: "This is your first login.",

  // One report.
  kinds: { patrol: "Patrol", vehicle: "Vehicle", checkpoint: "Checkpoint", raid: "Raid", other: "Other" },
  justNow: "just now",
  minutesAgo: (count) => `${count} min ago`,
  hoursAgo: (count) => `${count} h ago`,
  stillOnMap: "still on the map",
  disputed: "Disputed",
  sameText: "Same text as others",
  verified: "Verified",
  unverified: "Unverified",
  votes: (yes, no) => `${yes} yes, ${no} no`,
  photoCount: (count) => (count === 1 ? "1 photo" : `${count} photos`),
  needsSecond: "needs a second moderator",
  agents: (count) => (count === 1 ? "1 agent" : `${count} agents`),
  vehicles: (count) => (count === 1 ? "1 vehicle" : `${count} vehicles`),
  quoted: (text) => `“${text}”`,
  noText: "no text",
  takenOff: "Its text and photos have been taken off the map.",
  showPhoto: "Show photo",
  showPhotos: "Show photos",
  photoAlt: (number, of) => `Photo ${number} of ${of} of the report`,
  photoGone: "That photo is no longer there.",

  // Why, as written after "Reason given:" and after a moderator's name.
  reasons: {
    not_true: "not true",
    shows_who: "shows who someone is",
    threat: "threat",
    same_text: "the same text again and again",
    not_ice: "has nothing to do with ICE",
  },

  // Waiting.
  oneRequest: "One request at a time",
  nothingWaits: "No request waits for you.",
  requests: {
    hide: () => "Hide this report? Two or more people confirmed it.",
    restore: () => "Restore this report? Two moderators hid it.",
    block: (days) => `Block this account for ${days} days?`,
    delete: () => "Delete this account?",
    lift: () => "Lift this block? Two moderators agreed on it.",
  },
  reasonGiven: (reason) => `Reason given: ${reason}`,
  reportLeft: "The report it was made from has left the map.",

  // Hidden.
  hiddenReports: "Hidden reports",
  noneHidden: "No hidden reports.",
  hiddenBy: (names, when, reason) => `Hidden by ${names.join(" and ")} ${when}: ${reason}`,
  textTakenOffBy: (names, when, reason) => `Text taken off by ${names.join(" and ")} ${when}: ${reason}`,

  // Blocks.
  blocksHiding: "Blocks that still hide a report",
  noBlocks: "No block hides a report.",
  blockedBy: (names, when, reason) => `By ${names.join(" and ")} ${when}: ${reason}`,

  // Times: the hour only, as the database keeps it.
  around: (hour) => `around ${hour === 0 ? "midnight" : hour === 12 ? "noon" : `${hour % 12} ${hour < 12 ? "am" : "pm"}`}`,
  onDay: (when, day) => `${when} on ${day}`,

  wentWrong: "That didn’t work.",

  // Cover and warning.
  clickToGoOn: "Click to go on",
  stillThere: "Are you still there? You will be logged out in 1 minute.",
  stay: "Stay",
};

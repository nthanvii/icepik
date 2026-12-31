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
  // On the emptied page, once the server has the lock.
  locked: "Done",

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
  skipViews: "Skip to the list",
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

  // Under a report's text.
  translate: "Translate with Google",
  alreadyEnglish: "This text is already in English.",
  googleBadge: "Powered by Google Translate",
  opensNewTab: "(opens in a new tab)",
  aboutTranslation: "About this translation",
  // Google's own words, as in ICEPik's notice (policy.privacy.googleDisclaimer).
  googleDisclaimer:
    "THIS SERVICE MAY CONTAIN TRANSLATIONS POWERED BY GOOGLE. GOOGLE DISCLAIMS ALL WARRANTIES RELATED TO THE TRANSLATIONS, EXPRESS OR IMPLIED, INCLUDING ANY WARRANTIES OF ACCURACY, RELIABILITY, AND ANY IMPLIED WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT.",
  notTranslated: {
    gone: "This text is no longer there.",
    limit: "You have reached your limit for translations. Try again later.",
    day: "No more translations today. They start again at midnight UTC.",
    failed: "Google’s translation didn’t come. Try again.",
    unreachable: "The server couldn’t be reached. Try again.",
  },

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

  // What can be done from the lists.
  hide: "Hide",
  askHide: "Ask to hide",
  restore: "Restore",
  restoreText: "Restore the text",
  askRestore: "Ask to restore",
  lift: "Lift this block",
  askLift: "Ask to lift this block",
  youAskedHide: "You have asked to hide it.",
  youAskedRestore: "You have asked to restore it.",
  youAskedLift: "You have asked to lift it.",
  no: "No",
  yes: { hide: "Yes, hide it", restore: "Yes, restore it", block: "Yes, block it", delete: "Yes, delete it", lift: "Yes, lift it" },
  bothWithPasskey: "both with your passkey",

  // Why, before an action.
  seeAccount: "See the account",
  why: {
    open: "Why do you want to see the account?",
    hide: "Why do you want to hide this report?",
    block: "Why do you want to block this account?",
    delete: "Why do you want to delete this account?",
  },
  choices: {
    not_true: "Not true",
    shows_who: "Shows who someone is: name, home, face, license plate",
    threat: "Threat, or calls for hurting someone",
    same_text: "The same text again and again",
    not_ice: "Has nothing to do with ICE",
  },
  secondHasToAgree: "Two or more people confirmed it, so a second moderator has to agree.",
  takeOffNow: "Take its text and photos off the map now",
  logged: (more) => `This is logged. ${more}`,
  more: {
    open: (n) => `You can see ${n} more ${n === 1 ? "account" : "accounts"} this hour.`,
    hide: (n) => `You can hide ${n} more ${n === 1 ? "report" : "reports"} this hour.`,
    ask_hide: (n) => `You can ask ${n} more ${n === 1 ? "time" : "times"} this hour.`,
    block: (n) => `You can block ${n} more ${n === 1 ? "time" : "times"} this hour.`,
    delete: (n) => `You can ask ${n} more ${n === 1 ? "time" : "times"} this hour.`,
  },
  cancel: "Cancel",
  goOn: "Go on with your passkey",

  // What happened.
  done: {
    hidden: () => "The report is hidden.",
    asked: () => "Asked. A second moderator has to agree.",
    askedAndTakenOff: () => "Its text and photos are off the map. A second moderator has to agree to hide the report.",
    restored: () => "The report is back.",
    lifted: () => "The block is lifted.",
    refused: () => "You said no.",
    // After a yes to a request the database doesn't say for how long.
    blocked: (days) => (days === undefined ? "The account is blocked." : days === 1 ? "The account is blocked for 1 day." : `The account is blocked for ${days} days.`),
    blockedAndAsked: (days) => `The account is blocked for ${days === 1 ? "1 day" : `${days} days`}. The rest waits for a second moderator.`,
  },
  failed: {
    cancelled: "Nothing was done.",
    passkey: "Your passkey didn’t confirm it. Nothing was done.",
    limit: "You have reached the limit for this. Nothing was done.",
    busy: "Something else was working on it. Nothing was done. Try again.",
    gone: "This has changed meanwhile. Nothing was done.",
    too_old: "This report is more than 4 hours old, so its account can’t be seen any more. This didn’t count toward your limit.",
    own: "You have asked for this yourself. Another moderator has to agree.",
    author_gone: "The author has deleted the account. Nothing can be blocked.",
    unavailable: "This can’t be done at the moment. Nothing was done.",
    unreachable: "The server couldn’t be reached. Load the list again to see whether it was done.",
    input: "That didn’t work.",
  },

  // The account behind a report.
  caseNumber: (number) => `Case ${number}`,
  onlyThisVisit: "only for this visit",
  accountGone: "The author has deleted the account. Then there is nothing to show or block.",
  liveReports: "Live reports",
  live: { 1: "1", "2-5": "2 to 5", ">5": "more than 5" },
  postedSoFar: "Posted so far",
  posted: { "<5": "under 5", "5-20": "5 to 20", ">20": "more than 20" },
  accountAge: "Account",
  accountAges: { "<day": "less than a day old", "<week": "less than a week old", older: "older than a week" },
  otherOfAccount: "Its other live reports from within 4 hours of this one, in random order, without places",
  postedALot: "This account has posted a lot. 7 or 30 days need a second moderator. Until then, it is 1 day.",
  blockFor: "Block for",
  days: (days) => (days === 1 ? "1 day" : `${days} days`),
  askDelete: "Ask to delete this account",
  back: "Back",

  // Cover and warning.
  clickToGoOn: "Click to go on",
  stillThere: "Are you still there? You will be logged out in 1 minute.",
  stay: "Stay",
};

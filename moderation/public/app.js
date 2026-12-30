import { h } from "./dom.js";
import { showLogin, whenLoggedIn } from "./login.js";
import { show, whenLoggedOut } from "./session.js";
import { T } from "./texts.js";

whenLoggedOut(showLogin);
whenLoggedIn(() => show([h("main", {}, h("h1", {}, T.reports))]));
showLogin();

import "./emergency.js";
import { showLogin, whenLoggedIn } from "./login.js";
import { whenLoggedOut } from "./session.js";
import { forgetViews, go } from "./views.js";

whenLoggedOut(forgetViews, showLogin);
whenLoggedIn(() => go("reports"));
showLogin();

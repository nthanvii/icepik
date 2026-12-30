import { showLogin, whenLoggedIn } from "./login.js";
import { whenLoggedOut } from "./session.js";
import { forgetViews, go } from "./views.js";

whenLoggedOut((message) => {
  forgetViews();
  showLogin(message);
});
whenLoggedIn(() => go("reports"));
showLogin();

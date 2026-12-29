// Throws if the account EMAIL / PASSWORD has a diary named NAME on the backend,
// for offline-account-switch.yaml.
//
// Why the server and not the app: what went wrong there is a request sent from
// the previous user's queue under the new user's token. The app wipes its local
// copy a moment later, so its screens may look clean while the diary is already
// in somebody else's account.
//
// Runs on the host, inside the Maestro JVM, like unread-notifications.js.
var base = "http://localhost:8000";

(function () {
  var login = http.post(base + "/api-auth/login/", {
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
  });
  if (login.status !== 200) {
    throw new Error("API login failed: HTTP " + login.status);
  }

  var res = http.get(base + "/myapi/diary2/?per_page=100", {
    headers: { Authorization: "Bearer " + json(login.body).access },
  });
  if (res.status !== 200) {
    throw new Error("diary2 list failed: HTTP " + res.status);
  }

  var found = json(res.body).results;
  for (var i = 0; i < found.length; i++) {
    if (found[i].name === NAME) {
      throw new Error(EMAIL + " has the diary \"" + NAME + "\" on the server");
    }
  }
})();

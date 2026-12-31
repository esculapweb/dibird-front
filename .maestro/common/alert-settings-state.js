// The alert settings of the test account on the server, for
// alert-settings.yaml. ACTION:
//
//   prepare — remembers them in output.alertSettings, then turns the alerts off
//             and empties the schedule, so that the flow knows where it starts;
//   check   — throws unless is_enabled is ENABLED ("true" / "false") and the
//             schedule is WINDOWS, as JSON ("[[8,22]]");
//   restore — puts back what `prepare` has remembered; a no-op when it never
//             ran.
//
// Why the server and not the app: the settings are changed on the screen first
// and sent afterwards, so the screen looks the same either way.
//
// Runs on the host, inside the Maestro JVM, like profile-first-name.js.
var url = "http://localhost:8000/myapi/alert-settings/me/";

(function () {
  if (ACTION === "restore" && !output.alertSettings) return;

  var login = http.post("http://localhost:8000/api-auth/login/", {
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: TEST_EMAIL, password: TEST_PASSWORD }),
  });
  if (login.status !== 200) {
    throw new Error("API login failed: HTTP " + login.status);
  }
  var headers = {
    Authorization: "Bearer " + json(login.body).access,
    "Content-Type": "application/json",
  };

  function patch(body) {
    var res = http.request(url, {
      method: "PATCH",
      headers: headers,
      body: JSON.stringify(body),
    });
    if (res.status !== 200) {
      throw new Error("alert-settings PATCH failed: HTTP " + res.status);
    }
  }

  if (ACTION === "restore") {
    patch(JSON.parse(output.alertSettings));
    return;
  }

  var res = http.get(url, { headers: headers });
  if (res.status !== 200) {
    throw new Error("alert-settings failed: HTTP " + res.status);
  }
  var settings = json(res.body);

  if (ACTION === "prepare") {
    output.alertSettings = JSON.stringify({
      is_enabled: settings.is_enabled,
      active_hours_utc: settings.active_hours_utc,
    });
    patch({ is_enabled: false, active_hours_utc: [] });
  } else if (ACTION === "check") {
    var windows = JSON.stringify(settings.active_hours_utc);
    if (String(settings.is_enabled) !== ENABLED || windows !== WINDOWS) {
      throw new Error("the server has is_enabled " + settings.is_enabled + ", schedule " + windows);
    }
  } else {
    throw new Error("alert-settings-state.js: unknown ACTION '" + ACTION + "'");
  }
})();

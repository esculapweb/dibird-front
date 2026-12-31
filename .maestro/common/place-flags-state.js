// Backend side of place-flags.yaml. ACTION:
//
//   seed    — a place of the account's own, in its country, with no flags; its
//             id and name go to output.flagsPlaceId / output.flagsPlaceName.
//             Leftovers of a run that died before its cleanup go first;
//   remind  — sets a reminder for tomorrow from the outside (iOS: the wheel of
//             the date picker can't be driven from a flow);
//   check   — throws unless the place has FAVOURITE and WANT ("true" /
//             "false") and a reminder exactly when REMINDER is "true";
//   cleanup — deletes the place; a no-op when `seed` never ran.
//
// Why the server and not the app: the flags are set on the screen first and
// sent afterwards.
//
// Runs on the host, inside the Maestro JVM, like merge-places-state.js.
var base = "http://localhost:8000";
// As wide as the card, so that a swipe that starts on it has a way to go (see
// swipe-cards.pre.sh).
var PREFIX = "E2E Flags with a name for the whole line ";

(function () {
  if (ACTION === "cleanup" && !output.flagsPlaceId) return;

  var login = http.post(base + "/api-auth/login/", {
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

  function call(method, path, body) {
    var options = { method: method, headers: headers };
    if (body) options.body = JSON.stringify(body);
    var res = http.request(base + path, options);
    if (res.status < 200 || res.status > 299) {
      throw new Error(method + " " + path + " failed: HTTP " + res.status + " " + res.body);
    }
    return res.body ? json(res.body) : null;
  }

  if (ACTION === "seed") {
    call("GET", "/myapi/place2/?per_page=100").results.forEach(function (row) {
      if (row.name.indexOf(PREFIX) === 0) call("DELETE", "/myapi/place2/" + row.id + "/");
    });
    var place = call("POST", "/myapi/place2/", {
      name: PREFIX + Date.now(),
      territory: call("GET", "/myapi/profile/me/").territory,
      // Away from the point where the other flows put their places.
      location: { type: "Point", coordinates: [5.37, 43.3] },
    });
    output.flagsPlaceId = String(place.id);
    output.flagsPlaceName = place.name;
    return;
  }

  var path = "/myapi/place2/" + output.flagsPlaceId + "/";
  if (ACTION === "remind") {
    call("PATCH", path, {
      visit_reminder_at: new Date(Date.now() + 86400000).toISOString(),
    });
  } else if (ACTION === "check") {
    var now = call("GET", path);
    var state = [now.favourite, now.want_to_visit, now.visit_reminder_at != null].join();
    var expected = [FAVOURITE, WANT, REMINDER].join();
    if (state !== expected) {
      throw new Error("favourite, want to visit, reminder: " + state + ", expected " + expected);
    }
  } else if (ACTION === "cleanup") {
    call("DELETE", path);
  } else {
    throw new Error("place-flags-state.js: unknown ACTION '" + ACTION + "'");
  }
})();

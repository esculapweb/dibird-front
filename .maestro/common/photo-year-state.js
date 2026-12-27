// Server-side reads and cleanup for photo-year.yaml. ACTION picks what it does:
//
//   collection — remembers in output.photoYearSpecies the species of the
//                newest tile of the own photo collection, and throws unless
//                that tile shows a frame. The newest one is the private
//                observation common/photo-year.pre.sh seeded: the flow then
//                checks on screen that its own private photo is not replaced
//                by the "photo hidden" placeholder;
//   push       — throws unless profile/me says rating_push is EXPECTED
//                ("true" / "false");
//   cleanup    — deletes the account's observations seeded by the pre-hook
//                (notes "E2E photo year") and switches rating_push back on.
//                Runs from onFlowComplete, on failure too.
//
// Why the server for `push`: the profile lives in a Drizzle mirror, so after a
// relaunch the switch shows the local value whether or not it ever reached
// the backend (same reason as profile-first-name.js).
//
// Runs on the host, inside the Maestro JVM, like profile-first-name.js.
var base = "http://localhost:8000";
var NOTES = "E2E photo year";

function authHeaders() {
  var login = http.post(base + "/api-auth/login/", {
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: TEST_EMAIL, password: TEST_PASSWORD }),
  });
  if (login.status !== 200) {
    throw new Error("API login failed: HTTP " + login.status);
  }
  return {
    Authorization: "Bearer " + json(login.body).access,
    "Content-Type": "application/json",
  };
}

function ratingPush(headers) {
  var res = http.get(base + "/myapi/profile/me/", { headers: headers });
  if (res.status !== 200) {
    throw new Error("profile/me failed: HTTP " + res.status);
  }
  return json(res.body).rating_push;
}

(function () {
  var headers = authHeaders();

  if (ACTION === "collection") {
    var res = http.get(base + "/myapi/photo-collection/", { headers: headers });
    if (res.status !== 200) {
      throw new Error("photo-collection failed: HTTP " + res.status);
    }
    var top = json(res.body).results[0];
    if (!top) {
      throw new Error("own photo collection is empty — did the pre-hook run?");
    }
    if (top.hidden || !top.photo) {
      throw new Error("own private photo is hidden from its owner: " + JSON.stringify(top));
    }
    output.photoYearSpecies = String(top.species_data.id);
  } else if (ACTION === "push") {
    var actual = ratingPush(headers);
    if (String(actual) !== EXPECTED) {
      throw new Error("server rating_push is " + actual + ", expected " + EXPECTED);
    }
  } else if (ACTION === "cleanup") {
    var list = http.get(base + "/myapi/observation2/?o=-created_at&per_page=50", {
      headers: headers,
    });
    if (list.status !== 200) {
      throw new Error("observation2 failed: HTTP " + list.status);
    }
    json(list.body)
      .results.filter(function (row) {
        return row.notes === NOTES;
      })
      .forEach(function (row) {
        var del = http.request(base + "/myapi/observation2/" + row.id + "/", {
          method: "DELETE",
          headers: headers,
        });
        if (del.status !== 204) {
          throw new Error("delete " + row.id + " failed: HTTP " + del.status);
        }
      });

    var patch = http.request(base + "/myapi/profile/me/", {
      method: "PATCH",
      headers: headers,
      body: JSON.stringify({ rating_push: true }),
    });
    if (patch.status !== 200 || ratingPush(headers) !== true) {
      throw new Error("could not switch rating_push back on: HTTP " + patch.status);
    }
  } else {
    throw new Error("photo-year-state.js: unknown ACTION '" + ACTION + "'");
  }
})();

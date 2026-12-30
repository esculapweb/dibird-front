// A place named NAME of the test account, on the server. ACTION picks what it
// does:
//
//   create — makes one, in the country of FIX_LAT / FIX_LNG but 5 km off that
//            point, so that it is not suggested as a nearby place;
//   delete — deletes every place with that name; fine if there is none;
//   expect — throws unless there is exactly one.
//
// Runs on the host, inside the Maestro JVM, like clear-places-at-fix.js — which
// is what lets a flow change the server while the device is offline.
// TEST_EMAIL / TEST_PASSWORD come from run.sh.
var base = "http://localhost:8000";

(function () {
  function ok(res, what) {
    if (res.status < 200 || res.status > 299) {
      throw new Error(what + " failed: HTTP " + res.status + " " + res.body);
    }
    return res.body ? json(res.body) : null;
  }

  var login = ok(
    http.post(base + "/api-auth/login/", {
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: TEST_EMAIL, password: TEST_PASSWORD }),
    }),
    "API login",
  );
  var headers = {
    Authorization: "Bearer " + login.access,
    "Content-Type": "application/json",
  };

  if (ACTION === "create") {
    var lat = parseFloat(FIX_LAT) + 0.045;
    var lng = parseFloat(FIX_LNG);
    // Country code to territory id, as in merge-places-state.js.
    var geo = ok(
      http.get(
        base + "/myapi/geocoding/reverse/?latitude=" + lat + "&longitude=" + lng,
        { headers: headers },
      ),
      "reverse geocode",
    );
    var countries = ok(
      http.get(base + "/myapi/territory2/?o=name", { headers: headers }),
      "territory2 list",
    );
    var match = countries.filter(function (item) {
      return item.code.toLowerCase() === String(geo.country_code).toLowerCase();
    })[0];
    if (!match) throw new Error("no territory for " + geo.country_code);
    ok(
      http.post(base + "/myapi/place2/", {
        headers: headers,
        body: JSON.stringify({
          name: NAME,
          territory: match.territory_id,
          location: { type: "Point", coordinates: [lng, lat] },
        }),
      }),
      "place2 create",
    );
    return;
  }

  var found = ok(
    http.get(base + "/myapi/place2/?per_page=100&name=" + encodeURIComponent(NAME), {
      headers: headers,
    }),
    "place2 list",
  ).results.filter(function (place) {
    return place.name === NAME;
  });

  if (ACTION === "delete") {
    found.forEach(function (place) {
      ok(
        http.delete(base + "/myapi/place2/" + place.id + "/", { headers: headers }),
        "place2 delete",
      );
    });
  } else if (ACTION === "expect") {
    if (found.length !== 1) {
      throw new Error(found.length + ' places named "' + NAME + '", expected 1');
    }
  } else {
    throw new Error("unknown ACTION " + ACTION);
  }
})();

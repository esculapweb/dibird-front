// Backend side of online-merge-places.yaml. ACTION picks what it does:
//
//   seed    — a favourite place "output.mergeSeedName" about 30 m north of
//             (FIX_LAT, FIX_LNG) with one diary attached to it;
//   expect  — throws unless that place is gone, and its diary and its
//             favourite flag are now on the place named TARGET_NAME;
//   cleanup — deletes the diary and whichever of the two places are left; a
//             no-op when `seed` never ran.
//
// Why the server and not the app: after a merge the app shows the response it
// got; that the records really moved is only visible there.
//
// Runs on the host, inside the Maestro JVM, like clear-places-at-fix.js — the
// backend is localhost:8000 for both platforms. TEST_EMAIL / TEST_PASSWORD
// come from run.sh.
var base = "http://localhost:8000";

function request(method, path, headers, body) {
  var options = { headers: headers };
  if (body) options.body = JSON.stringify(body);
  return http[method](base + path, options);
}

function ok(res, what) {
  if (res.status < 200 || res.status > 299) {
    throw new Error(what + " failed: HTTP " + res.status + " " + res.body);
  }
  return res.body ? json(res.body) : null;
}

function placeByName(headers, name) {
  var found = ok(
    request("get", "/myapi/place2/?per_page=100&name=" + encodeURIComponent(name), headers),
    "place2 list",
  ).results;
  for (var i = 0; i < found.length; i++) {
    if (found[i].name === name) return found[i];
  }
  return null;
}

(function () {
  if (ACTION === "cleanup" && !output.mergeSeedId) return;

  var login = ok(
    request("post", "/api-auth/login/", { "Content-Type": "application/json" }, {
      email: TEST_EMAIL,
      password: TEST_PASSWORD,
    }),
    "API login",
  );
  var headers = {
    Authorization: "Bearer " + login.access,
    "Content-Type": "application/json",
  };

  if (ACTION === "seed") {
    var lat = parseFloat(FIX_LAT) + 0.0003;
    var lng = parseFloat(FIX_LNG);
    // The country the app itself will put the second place into: neighbours are
    // only looked for within one.
    var geo = ok(
      request("get", "/myapi/geocoding/reverse/?latitude=" + lat + "&longitude=" + lng, headers),
      "reverse geocode",
    );
    // The geocoder answers with a country code; the id is matched by it, the way
    // PlaceForm.tsx does.
    var countries = ok(request("get", "/myapi/territory2/?o=name", headers), "territory2 list");
    var territory = null;
    for (var i = 0; i < countries.length; i++) {
      if (countries[i].code.toLowerCase() === String(geo.country_code).toLowerCase()) {
        territory = countries[i].territory_id;
      }
    }
    if (!territory) throw new Error("no territory for country code " + geo.country_code);
    var name = "Merge Seed " + Date.now();
    var place = ok(
      request("post", "/myapi/place2/", headers, {
        name: name,
        territory: territory,
        favourite: true,
        location: { type: "Point", coordinates: [lng, lat] },
      }),
      "place2 create",
    );
    output.mergeSeedId = String(place.id);
    output.mergeSeedName = name;
    var diary = ok(
      request("post", "/myapi/diary2/", headers, {
        name: "Merge Seed Diary",
        territory: territory,
        place: place.id,
        date_time: new Date().toISOString(),
        private: true,
      }),
      "diary2 create",
    );
    output.mergeSeedDiaryId = String(diary.id);
    return;
  }

  if (ACTION === "expect") {
    if (placeByName(headers, output.mergeSeedName)) {
      throw new Error("the merged place is still on the server");
    }
    var target = placeByName(headers, TARGET_NAME);
    if (!target) throw new Error("the place that should have stayed is gone");
    if (!target.favourite) throw new Error("the favourite flag did not move");
    var moved = ok(
      request("get", "/myapi/diary2/" + output.mergeSeedDiaryId + "/", headers),
      "diary2 read",
    );
    if (moved.place !== target.id) {
      throw new Error("the diary is at place " + moved.place + ", not " + target.id);
    }
    return;
  }

  request("delete", "/myapi/diary2/" + output.mergeSeedDiaryId + "/", headers);
  request("delete", "/myapi/place2/" + output.mergeSeedId + "/", headers);
  var left = output.mergeTargetName ? placeByName(headers, output.mergeTargetName) : null;
  if (left) request("delete", "/myapi/place2/" + left.id + "/", headers);
})();

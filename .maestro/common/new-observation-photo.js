// Checks on the backend what became of the observation created by
// offline-observation-photo.yaml. "New" means an id above the newest one seen
// at the start of the flow, which needs no marker on the record itself.
// onboarding.yaml uses only `read` and `cleanup`, to delete the first
// observation its step 5 creates.
// ACTION picks what it does:
//
//   read    — remembers the account's newest observation id in
//             output.photoFlowMaxId, and the species already in its photo
//             collection in output.photoFlowCollected;
//   none    — throws if a new observation exists (proves the device really
//             was offline, see the wifi note in RELEASE_CHECKLIST.md §1);
//   photo   — throws unless there is exactly one new observation holding
//             exactly one stored photo;
//   counted — throws unless that photo counts for the photo year
//             (rating_status "counted") with no shooting date (taken_at
//             null — the picked PNG has no EXIF, and "no EXIF still counts"
//             is what this proves; a date that merely matched would pass the
//             status check alone), its species is in the photo
//             collection and the account has a place in the photo rating.
//             Also throws if the species was in the collection before the
//             flow: then the card on Main has no reason to change, and the
//             flow's check that it does would prove nothing;
//   exif    — for online-observation-photo-exif.yaml: throws unless there
//             is exactly one new observation with two photos — one whose
//             taken_at is from 2019 and that does not count
//             (rating_status "date_mismatch"), and one whose taken_at is
//             within a few days of now and that counts ("counted");
//   five    — for online-observation-photo-limit.yaml: throws unless there is
//             exactly one new observation, dated 2019-06-15 as its first photo
//             is, with five stored photos, and that first photo counts.
//             Remembers their ids in output.photoFlowIds;
//   removed — throws unless the same observation has lost exactly the first of
//             those photos;
//   cleanup — deletes the new observations; a no-op when `read` never ran, so
//             a cleanup from onFlowComplete cannot touch older records.
//
// Why the server and not the app: until it is uploaded the photo is drawn from
// its local file, so the strip looks the same whether or not it ever left the
// device.
//
// Runs on the host, inside the Maestro JVM, like profile-first-name.js.
var base = "http://localhost:8000";

// Unfiltered: all territories, all time — whatever the app's shared filters
// are, the synced photo is in here.
function photoCollection(headers) {
  var res = http.get(base + "/myapi/photo-collection/", { headers: headers });
  if (res.status !== 200) {
    throw new Error("photo-collection failed: HTTP " + res.status);
  }
  return json(res.body);
}

(function () {
  var login = http.post(base + "/api-auth/login/", {
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: TEST_EMAIL, password: TEST_PASSWORD }),
  });
  if (login.status !== 200) {
    throw new Error("API login failed: HTTP " + login.status);
  }
  var headers = { Authorization: "Bearer " + json(login.body).access };

  // -created_at: the endpoint rejects `o=-id` with a 400.
  var res = http.get(base + "/myapi/observation2/?o=-created_at&per_page=20", {
    headers: headers,
  });
  if (res.status !== 200) {
    throw new Error("observation2 failed: HTTP " + res.status);
  }
  var rows = json(res.body).results;

  if (ACTION === "read") {
    output.photoFlowMaxId = rows.reduce(function (max, row) {
      return Math.max(max, row.id);
    }, 0);
    output.photoFlowCollected = photoCollection(headers).results.map(function (row) {
      return row.species_data.id;
    });
    return;
  }

  if (output.photoFlowMaxId === undefined) {
    if (ACTION === "cleanup") return;
    throw new Error("new-observation-photo.js: ACTION 'read' never ran");
  }

  var fresh = rows.filter(function (row) {
    return row.id > output.photoFlowMaxId;
  });

  if (ACTION === "none") {
    if (fresh.length !== 0) {
      throw new Error("observation " + fresh[0].id + " reached the server while offline");
    }
  } else if (ACTION === "photo") {
    if (fresh.length !== 1) {
      throw new Error("expected 1 new observation, found " + fresh.length);
    }
    var photos = fresh[0].photos || [];
    if (photos.length !== 1 || !photos[0].image) {
      throw new Error("expected 1 stored photo, found " + JSON.stringify(photos));
    }
  } else if (ACTION === "counted") {
    if (fresh.length !== 1) {
      throw new Error("expected 1 new observation, found " + fresh.length);
    }
    var obs = fresh[0];
    // observation2 nests the species: there is no flat `species` field.
    var speciesId = (obs.species_data || {}).id;
    var synced = (obs.photos || [])[0] || {};
    if (synced.rating_status !== "counted") {
      throw new Error(
        "the synced photo does not count for the photo year: " + synced.rating_status,
      );
    }
    if (synced.taken_at != null) {
      throw new Error(
        "the picked PNG has no EXIF, yet taken_at is " + synced.taken_at +
          " — did the picker hand over another picture?",
      );
    }
    if ((output.photoFlowCollected || []).indexOf(speciesId) !== -1) {
      throw new Error(
        "species " + speciesId + " was photographed before the flow — the card " +
          "check would prove nothing; delete that account's photos of it first",
      );
    }
    var collection = photoCollection(headers);
    var found = collection.results.some(function (row) {
      return row.species_data.id === speciesId;
    });
    if (!found) {
      throw new Error("species " + speciesId + " is missing from the photo collection");
    }
    if (collection.rank == null) {
      throw new Error("the account has no place in the photo rating");
    }
  } else if (ACTION === "exif") {
    if (fresh.length !== 1) {
      throw new Error("expected 1 new observation, found " + fresh.length);
    }
    var shots = fresh[0].photos || [];
    if (shots.length !== 2) {
      throw new Error("expected 2 stored photos, found " + JSON.stringify(shots));
    }
    // Told apart by taken_at, not by position: the order is the server's.
    // Year only for 2019: the client turns the EXIF local time into UTC.
    var old = shots.filter(function (p) {
      return p.taken_at && p.taken_at.indexOf("2019-") === 0;
    })[0];
    var recent = shots.filter(function (p) {
      return p.taken_at && Math.abs(Date.parse(p.taken_at) - Date.now()) < 3 * 86400000;
    })[0];
    if (!old || !recent) {
      throw new Error(
        "taken_at did not reach the server as one 2019 and one recent date: " +
          JSON.stringify(shots.map(function (p) { return p.taken_at; })),
      );
    }
    if (old.rating_status !== "date_mismatch") {
      throw new Error("2019 photo: expected date_mismatch, got " + old.rating_status);
    }
    if (recent.rating_status !== "counted") {
      throw new Error("recent photo: expected counted, got " + recent.rating_status);
    }
  } else if (ACTION === "five") {
    if (fresh.length !== 1) {
      throw new Error("expected 1 new observation, found " + fresh.length);
    }
    var five = fresh[0].photos || [];
    if (five.length !== 5) {
      throw new Error("expected 5 stored photos, found " + JSON.stringify(five));
    }
    if (fresh[0].date_time.indexOf("2019-06-15") !== 0) {
      throw new Error("the observation is dated " + fresh[0].date_time);
    }
    if (five[0].rating_status !== "counted") {
      throw new Error("the first photo is " + five[0].rating_status + ", not counted");
    }
    output.photoFlowIds = five.map(function (p) { return p.id; }).join();
  } else if (ACTION === "removed") {
    var left = ((fresh[0] || {}).photos || []).map(function (p) { return p.id; }).join();
    if (left !== output.photoFlowIds.split(",").slice(1).join()) {
      throw new Error("photos were " + output.photoFlowIds + ", now " + left);
    }
  } else if (ACTION === "cleanup") {
    fresh.forEach(function (row) {
      var del = http.request(base + "/myapi/observation2/" + row.id + "/", {
        method: "DELETE",
        headers: headers,
      });
      if (del.status !== 204) {
        throw new Error("delete " + row.id + " failed: HTTP " + del.status);
      }
    });
  } else {
    throw new Error("new-observation-photo.js: unknown ACTION '" + ACTION + "'");
  }
})();

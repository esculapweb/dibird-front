// Reads what common/moderation-report-kinds.pre.sh has seeded, and checks the
// complaints made about it. ACTION:
//
//   read  — puts the ids of the observations and photos, the author and the
//           address of the species page into output.report;
//   check — throws unless the server already holds a complaint of the test
//           account about TARGET ("observation" / "photo" / "target_profile")
//           TARGET_ID with this REASON and COMMENT. The API lists no
//           complaints, but it answers a repeated one with the row it has
//           (200), and only a new one with 201;
//   strip — throws unless the server shows the test account PHOTOS photos of
//           the observation TARGET_ID.
//
// Runs on the host, inside the Maestro JVM, like moderation-feed-state.js.
var base = "http://localhost:8000";

(function () {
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

  function read(path) {
    var res = http.get(base + path, { headers: headers });
    if (res.status !== 200) throw new Error(path + " failed: HTTP " + res.status);
    return json(res.body);
  }

  if (ACTION === "read") {
    var seeded = {};
    read("/myapi/community2/?o=-date_time&per_page=50").results.forEach(function (row) {
      var match = /^E2E report (photos|text|gallery)$/.exec(row.notes || "");
      // Both platforms seed the same notes, each for an author of its own.
      if (match && row.owner.username === "e2e_report-author-" + PLATFORM) {
        seeded[match[1]] = row;
      }
    });
    if (!seeded.photos || !seeded.text || !seeded.gallery) {
      throw new Error("the seeded observations are not at the top of the feed");
    }
    output.report = {
      photos: String(seeded.photos.id),
      firstPhoto: String(seeded.photos.photos[0].id),
      text: String(seeded.text.id),
      gallery: String(seeded.gallery.id),
      galleryPhoto: String(seeded.gallery.photos[0].id),
      segment: seeded.gallery.species_data.segment,
      author: String(seeded.photos.owner.id),
    };
  } else if (ACTION === "check") {
    var body = { reason: "sexual", comment: "asked by moderation-reports.js" };
    body[TARGET] = Number(TARGET_ID);
    var res = http.post(base + "/myapi/reports/", {
      headers: headers,
      body: JSON.stringify(body),
    });
    if (res.status !== 200) {
      throw new Error("no complaint about " + TARGET + " " + TARGET_ID + ": HTTP " + res.status);
    }
    var report = json(res.body);
    if (report.reason !== REASON || report.comment !== COMMENT) {
      throw new Error("the complaint is " + res.body);
    }
  } else if (ACTION === "strip") {
    var left = read("/myapi/community2/" + TARGET_ID + "/").photos.length;
    if (String(left) !== PHOTOS) {
      throw new Error("the server shows " + left + " photos, expected " + PHOTOS);
    }
  } else {
    throw new Error("moderation-reports.js: unknown ACTION '" + ACTION + "'");
  }
})();

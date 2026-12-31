// What the server knows about the account of privacy-settings.yaml. ACTION:
//
//   profile — throws unless FIELD of its profile is EXPECTED
//             ("true" / "false" / "null");
//   visible — throws unless another user (the platform's account) gets HTTP
//             EXPECTED for its photo collection: 200 for a public profile, 404
//             for a private one;
//   newest  — throws unless its newest observation has `private` EXPECTED.
//
// Why the server and not the app: the profile lives in a local mirror, so the
// switch shows the new value whether or not it ever left the device. And what a
// private profile hides is hidden from others: nothing on the owner's own
// screens shows it.
//
// Runs on the host, inside the Maestro JVM, like profile-first-name.js.
var base = "http://localhost:8000";

function signIn(email, password) {
  var res = http.post(base + "/api-auth/login/", {
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: email, password: password }),
  });
  if (res.status !== 200) {
    throw new Error("API login of " + email + " failed: HTTP " + res.status);
  }
  return { Authorization: "Bearer " + json(res.body).access };
}

function read(path, headers) {
  var res = http.get(base + path, { headers: headers });
  if (res.status !== 200) throw new Error(path + " failed: HTTP " + res.status);
  return json(res.body);
}

(function () {
  var owner = signIn(
    "e2e-privacy-" + PLATFORM + "@dibird.test",
    "e2e-second-local-only",
  );

  if (ACTION === "profile") {
    var value = read("/myapi/profile/me/", owner)[FIELD];
    if (String(value) !== EXPECTED) {
      throw new Error("server " + FIELD + " is " + value + ", expected " + EXPECTED);
    }
  } else if (ACTION === "visible") {
    var id = read("/myapi/profile/me/", owner).user;
    var res = http.get(base + "/myapi/photo-collection/?profile=" + id, {
      headers: signIn(TEST_EMAIL, TEST_PASSWORD),
    });
    if (String(res.status) !== EXPECTED) {
      throw new Error("others get HTTP " + res.status + ", expected " + EXPECTED);
    }
  } else if (ACTION === "newest") {
    var newest = read("/myapi/observation2/?o=-created_at&per_page=5", owner).results[0];
    if (String(newest.private) !== EXPECTED) {
      throw new Error("newest observation has private " + newest.private);
    }
  } else {
    throw new Error("privacy-state.js: unknown ACTION '" + ACTION + "'");
  }
})();

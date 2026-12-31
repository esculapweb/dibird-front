// The photo collection of the test account on the server, for
// photo-viewer-cover.yaml. ACTION:
//
//   read    — finds the species seeded by photo-viewer-cover.pre.sh, and puts
//             its id and the id of its cover into output.cover;
//   changed — throws unless its cover is another photo now;
//   cleanup — deletes the seeded observations (notes "E2E photo cover").
//
// Runs on the host, inside the Maestro JVM, like photo-year-state.js.
var base = "http://localhost:8000";

(function () {
  var login = http.post(base + "/api-auth/login/", {
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: TEST_EMAIL, password: TEST_PASSWORD }),
  });
  if (login.status !== 200) {
    throw new Error("API login failed: HTTP " + login.status);
  }
  var headers = { Authorization: "Bearer " + json(login.body).access };

  function read(path) {
    var res = http.get(base + path, { headers: headers });
    if (res.status !== 200) throw new Error(path + " failed: HTTP " + res.status);
    return json(res.body);
  }

  if (ACTION === "cleanup") {
    read("/myapi/observation2/?o=-created_at&per_page=50").results.forEach(function (row) {
      if (row.notes !== "E2E photo cover") return;
      var del = http.request(base + "/myapi/observation2/" + row.id + "/", {
        method: "DELETE",
        headers: headers,
      });
      if (del.status !== 204) {
        throw new Error("delete " + row.id + " failed: HTTP " + del.status);
      }
    });
    return;
  }

  var item = read("/myapi/photo-collection/").results.filter(function (row) {
    return row.species_data.name_latin === "Strigops habroptilus";
  })[0];
  if (!item || item.photos_count !== 2) {
    throw new Error("expected two photos of the seeded species: " + JSON.stringify(item));
  }
  if (ACTION === "read") {
    output.cover = { species: String(item.species_data.id), photo: item.photo.id };
  } else if (ACTION === "changed") {
    if (item.photo.id === output.cover.photo) {
      throw new Error("the cover on the server is still photo " + item.photo.id);
    }
  } else {
    throw new Error("photo-cover-state.js: unknown ACTION '" + ACTION + "'");
  }
})();

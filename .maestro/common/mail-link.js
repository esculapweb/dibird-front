// The link in the newest letter to EMAIL, from the local mail catcher (mailpit,
// localhost:8025 — every letter of the local backend ends up there).
//
//   ACTION "clear" — deletes the letters EMAIL already has, so that `link`
//                    cannot pick up one of an earlier run;
//   ACTION "link"  — waits for a letter whose text has a link with PATH in it
//                    and leaves the part after the host in output.mailPath.
//
// The path, not the whole link: it points at localhost:8000, which no phone
// opens the app for. The flows put the app's own scheme in front.
//
// Runs on the host, inside the Maestro JVM, like unread-notifications.js.
var mailpit = "http://localhost:8025/api/v1";

(function () {
  var query = "/search?query=" + encodeURIComponent('to:"' + EMAIL + '"');

  if (ACTION === "clear") {
    var cleared = http.delete(mailpit + query);
    if (cleared.status !== 200) {
      throw new Error("mailpit delete failed: HTTP " + cleared.status);
    }
    return;
  }

  // The letter goes through celery, so it arrives a little after the answer.
  var deadline = Date.now() + 30000;
  while (Date.now() < deadline) {
    var found = http.get(mailpit + query + "&limit=1");
    if (found.status !== 200) {
      throw new Error("mailpit search failed: HTTP " + found.status);
    }
    var letters = json(found.body).messages;
    if (letters.length > 0) {
      var letter = json(http.get(mailpit + "/message/" + letters[0].ID).body);
      var link = letter.Text.match(/https?:\/\/[^\/\s]+\/(\S+)/g) || [];
      for (var i = 0; i < link.length; i++) {
        if (link[i].indexOf(PATH) !== -1) {
          output.mailPath = link[i].replace(/^https?:\/\/[^\/]+\//, "");
          return;
        }
      }
    }
    var pause = Date.now() + 1000;
    while (Date.now() < pause) {}
  }
  throw new Error("no letter to " + EMAIL + " with a link to " + PATH);
})();

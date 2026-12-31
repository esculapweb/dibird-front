// Throws unless the "write to us" form's letter with SUBJECT has arrived: the
// local backend addresses it to the administrator, and mailpit catches it like
// any other (see mail-link.js). BODY has to be in its text, and its Reply-To
// has to be EMAIL — a letter one cannot answer is the whole form failing.
//
// The letter is deleted afterwards, so SUBJECT only has to be unique enough.
//
// Runs on the host, inside the Maestro JVM, like unread-notifications.js.
var mailpit = "http://localhost:8025/api/v1";

(function () {
  var query = "/search?query=" + encodeURIComponent('"' + SUBJECT + '"');
  var deadline = Date.now() + 30000;
  var letters = [];
  while (letters.length === 0 && Date.now() < deadline) {
    var found = http.get(mailpit + query);
    if (found.status !== 200) {
      throw new Error("mailpit search failed: HTTP " + found.status);
    }
    letters = json(found.body).messages;
    if (letters.length === 0) {
      var pause = Date.now() + 1000;
      while (Date.now() < pause) {}
    }
  }
  if (letters.length !== 1) {
    throw new Error(letters.length + ' letters about "' + SUBJECT + '", expected 1');
  }
  var letter = json(http.get(mailpit + "/message/" + letters[0].ID).body);
  http.delete(mailpit + query);
  if (letter.Text.indexOf(BODY) === -1) {
    throw new Error("the message is not in the letter: " + letter.Text);
  }
  var replyTo = (letter.ReplyTo || []).map(function (to) {
    return to.Address;
  });
  if (replyTo.indexOf(EMAIL) === -1) {
    throw new Error("Reply-To is " + JSON.stringify(replyTo) + ", not " + EMAIL);
  }
})();

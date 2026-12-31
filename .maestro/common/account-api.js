// The server side of an account (EMAIL / PASSWORD), for the flows about closing
// and reopening one. ACTION picks what it does:
//
//   expect-pending — throws unless the account is waiting to be erased;
//   close          — asks for the deletion, the way the website or another
//                    phone would. Every session of the account ends with it;
//   restore        — takes that deletion back;
//   expect-diary   — throws unless exactly one diary is named NAME.
//
// Only for the accounts of common/seed-account.sh.
//
// Runs on the host, inside the Maestro JVM, like unread-notifications.js.
var base = "http://localhost:8000";

(function () {
  if (EMAIL.indexOf("@dibird.test") === -1) {
    throw new Error("not a throwaway account: " + EMAIL);
  }

  function login() {
    return http.post(base + "/api-auth/login/", {
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
    });
  }

  function signedIn() {
    var res = login();
    if (res.status !== 200) {
      throw new Error("API login failed: HTTP " + res.status);
    }
    return {
      Authorization: "Bearer " + json(res.body).access,
      "Content-Type": "application/json",
    };
  }

  function restoreToken() {
    var res = login();
    var body = res.body ? json(res.body) : {};
    if (res.status !== 409 || body.code !== "account_pending_deletion") {
      throw new Error("the account is not pending deletion: HTTP " + res.status);
    }
    return body.restore_token;
  }

  if (ACTION === "expect-pending") {
    restoreToken();
  } else if (ACTION === "close") {
    var closed = http.request(base + "/myapi/profile/delete-me/", {
      method: "DELETE",
      headers: signedIn(),
      body: JSON.stringify({ email: EMAIL }),
    });
    if (closed.status !== 204) {
      throw new Error("delete-me failed: HTTP " + closed.status);
    }
  } else if (ACTION === "restore") {
    var restored = http.post(base + "/myapi/account/restore/", {
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: restoreToken() }),
    });
    if (restored.status !== 200) {
      throw new Error("restore failed: HTTP " + restored.status);
    }
  } else if (ACTION === "expect-diary") {
    var res = http.get(base + "/myapi/diary2/?per_page=100", {
      headers: signedIn(),
    });
    if (res.status !== 200) {
      throw new Error("diary2 list failed: HTTP " + res.status);
    }
    var found = json(res.body).results.filter(function (diary) {
      return diary.name === NAME;
    });
    if (found.length !== 1) {
      throw new Error(found.length + ' diaries named "' + NAME + '", expected 1');
    }
  } else {
    throw new Error("unknown ACTION " + ACTION);
  }
})();

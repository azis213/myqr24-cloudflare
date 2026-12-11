/**
 * Client-JavaScript der Startseite (Authorization Code + PKCE, RFC 7636).
 *
 * Die Startseite ist statisch; sie hält keine eigenen Cookies und braucht keinen
 * API-Key. Ablauf:
 *   1. Klick auf „Anmelden": Verifier + state erzeugen, `code_challenge` (S256)
 *      an das Login-Ziel hängen, Verifier im sessionStorage merken.
 *   2. Rücksprung auf /auth/callback?code=…&state=…: state prüfen, Code zusammen
 *      mit dem Verifier gegen ein Token tauschen (`POST /api/v1/token`).
 *   3. Token im sessionStorage; die Kopfzeile fragt `GET /api/v1/session` mit
 *      `Authorization: Bearer`.
 *
 * Ohne JavaScript bleibt die Seite vollständig nutzbar (nur ohne Konto-Chip).
 */
(function () {
  var STATE_KEY = "myqr24_pkce_state";
  var VERIFIER_KEY = "myqr24_pkce_verifier";
  var TOKEN_KEY = "myqr24_session";

  function base64url(bytes) {
    var binary = Array.prototype.map
      .call(bytes, function (byte) {
        return String.fromCharCode(byte);
      })
      .join("");

    return window.btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  function randomBytes(length) {
    var bytes = new Uint8Array(length);
    window.crypto.getRandomValues(bytes);

    return bytes;
  }

  function challengeFor(verifier) {
    return window.crypto.subtle
      .digest("SHA-256", new TextEncoder().encode(verifier))
      .then(function (digest) {
        return base64url(new Uint8Array(digest));
      });
  }

  function element(tag, className, text) {
    var node = document.createElement(tag);

    if (className) {
      node.className = className;
    }

    if (text) {
      node.textContent = text;
    }

    return node;
  }

  function slot() {
    return document.querySelector("[data-auth-slot]");
  }

  function accountBase(target) {
    return new URL(target.dataset.accountUrl).origin;
  }

  /* ---------- Anmeldung starten (PKCE) ---------- */

  function startLogin(link) {
    var verifier = base64url(randomBytes(32));
    var state = base64url(randomBytes(16));

    return challengeFor(verifier).then(function (challenge) {
      try {
        window.sessionStorage.setItem(VERIFIER_KEY, verifier);
        window.sessionStorage.setItem(STATE_KEY, state);
      } catch (error) {
        return;
      }

      var url = new URL(link.href, window.location.origin);
      url.searchParams.set("state", state);
      url.searchParams.set("code_challenge", challenge);
      url.searchParams.set("code_challenge_method", "S256");
      window.location.assign(url.toString());
    });
  }

  /* ---------- Rücksprung: Code gegen Token tauschen ---------- */

  function setCallbackMessage(text) {
    var target = document.querySelector("[data-auth-message]");

    if (target) {
      target.textContent = text;
    }
  }

  function completeLogin() {
    var url = new URL(window.location.href);
    var code = url.searchParams.get("code");
    var state = url.searchParams.get("state");
    var target = slot();

    if (!target || !code) {
      setCallbackMessage("Es kam kein Anmelde-Code an. Bitte erneut anmelden.");
      return;
    }

    var storedState = null;
    var verifier = null;

    try {
      storedState = window.sessionStorage.getItem(STATE_KEY);
      verifier = window.sessionStorage.getItem(VERIFIER_KEY);
    } catch (error) {
      setCallbackMessage("Der Browser erlaubt keinen Sitzungsspeicher. Bitte Speicher zulassen.");
      return;
    }

    if (!verifier || !state || state !== storedState) {
      setCallbackMessage("Die Anmeldung konnte nicht zugeordnet werden. Bitte erneut anmelden.");
      return;
    }

    fetch(target.dataset.tokenUrl, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        code: code,
        redirect_uri: target.dataset.redirectUri,
        code_verifier: verifier,
      }),
    })
      .then(function (response) {
        return response.ok ? response.json() : Promise.reject(new Error(String(response.status)));
      })
      .then(function (payload) {
        try {
          window.sessionStorage.setItem(
            TOKEN_KEY,
            JSON.stringify({
              token: payload.token,
              expiresAt: payload.expiresAt,
              email: payload.user && payload.user.email,
            }),
          );
          window.sessionStorage.removeItem(VERIFIER_KEY);
          window.sessionStorage.removeItem(STATE_KEY);
        } catch (error) {
          /* Token nicht speicherbar: Anmeldung gilt nur für diese Seite. */
        }

        window.location.replace("/de/");
      })
      .catch(function () {
        setCallbackMessage("Der Anmelde-Code konnte nicht eingelöst werden. Bitte erneut anmelden.");
      });
  }


  /* ---------- Kopfzeile ---------- */

  function readSession() {
    try {
      var raw = window.sessionStorage.getItem(TOKEN_KEY);

      if (!raw) {
        return null;
      }

      var session = JSON.parse(raw);

      if (!session || !session.token) {
        return null;
      }

      if (session.expiresAt && Date.parse(session.expiresAt) <= Date.now()) {
        window.sessionStorage.removeItem(TOKEN_KEY);
        return null;
      }

      return session;
    } catch (error) {
      return null;
    }
  }

  function renderSignedIn(target, user) {
    var chip = element("a", "account-chip", user && user.email ? user.email : "Mein Konto");
    chip.href = target.dataset.accountUrl;
    chip.title = "Konto öffnen";

    var tags = element("a", "btn-primary btn-sm", "Meine Tags");
    tags.href = target.dataset.tagsUrl;

    var button = element("button", "btn-link", "Abmelden");
    button.type = "button";
    button.setAttribute("data-logout", "");

    target.replaceChildren(chip, tags, button);
  }

  function loadSession(target) {
    var session = readSession();

    if (session === null) {
      return;
    }

    fetch(accountBase(target) + "/api/v1/session", {
      headers: { authorization: "Bearer " + session.token, accept: "application/json" },
      cache: "no-store",
    })
      .then(function (response) {
        if (response.status === 401) {
          window.sessionStorage.removeItem(TOKEN_KEY);
          return null;
        }

        return response.ok ? response.json() : null;
      })
      .then(function (payload) {
        if (payload && payload.authenticated === true) {
          renderSignedIn(target, payload.user);
        }
      })
      .catch(function () {
        /* Abgemeldet bleiben und nichts weiter tun. */
      });
  }

  function logout(target) {
    try {
      window.sessionStorage.removeItem(TOKEN_KEY);
    } catch (error) {
      /* nichts zu löschen */
    }

    fetch(target.dataset.csrfUrl, { credentials: "include", headers: { accept: "application/json" } })
      .then(function (response) {
        return response.json();
      })
      .then(function (payload) {
        return fetch(target.dataset.logoutUrl, {
          method: "POST",
          credentials: "include",
          headers: { "x-csrf-token": payload.csrf_token },
        });
      })
      .catch(function () {
        /* Ohne CSRF-Token bleibt der Weg über die Konto-Seite. */
      })
      .then(function () {
        window.location.reload();
      });
  }

  document.addEventListener(
    "click",
    function (event) {
      var target = event.target;

      if (!target || typeof target.closest !== "function") {
        return;
      }

      var logoutButton = target.closest("[data-logout]");

      if (logoutButton) {
        event.preventDefault();
        logout(logoutButton.closest("[data-auth-slot]"));
        return;
      }

      var link = target.closest("[data-auth]");

      if (!link || link.tagName !== "A") {
        return;
      }

      event.preventDefault();
      startLogin(link);
    },
    true,
  );

  function start() {
    if (document.body && document.body.classList.contains("page-auth-callback")) {
      completeLogin();
      return;
    }

    var target = slot();

    if (target) {
      loadSession(target);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
})();

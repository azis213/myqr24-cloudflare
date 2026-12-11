/**
 * Komfort-JavaScript der Startseite (max. ~1 KB, keine Abhängigkeiten).
 *
 * Zweck: Beim Klick auf „Anmelden"/„TAG anlegen" einen zufälligen `state`
 * erzeugen und an das Login-Ziel hängen (CSRF-/Rücksprungschutz der
 * account-app, Muster B). Ohne JavaScript funktionieren die Links weiterhin –
 * dann fehlt nur `state`, `redirect_uri` und `lang` bleiben gesetzt.
 */
(function () {
  var STORAGE_KEY = "myqr24_auth_state";

  function randomState() {
    var bytes = new Uint8Array(16);
    window.crypto.getRandomValues(bytes);

    return Array.prototype.map
      .call(bytes, function (value) {
        return value.toString(16).padStart(2, "0");
      })
      .join("");
  }

  document.addEventListener(
    "click",
    function (event) {
      var target = event.target;

      if (!target || typeof target.closest !== "function") {
        return;
      }

      var link = target.closest("[data-auth]");

      if (!link || link.tagName !== "A") {
        return;
      }

      try {
        var state = randomState();
        window.sessionStorage.setItem(STORAGE_KEY, state);

        var url = new URL(link.href, window.location.origin);
        url.searchParams.set("state", state);
        link.href = url.toString();
      } catch (error) {
        /* Privater Modus ohne sessionStorage: Link bleibt ohne state nutzbar. */
      }
    },
    true,
  );
})();

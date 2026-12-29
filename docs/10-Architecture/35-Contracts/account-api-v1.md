# Zeiger: myQR24 Account API v1

**Kanonisch:** [`apps/account-app/docs/account-api-v1.md`](../../../apps/account-app/docs/account-api-v1.md)
**Version:** `v1` · **Status:** `implemented-staging`
**Owner:** myQR24 Account Worker — eigenständiges Repository geplant (Split aus `apps/account-app`)
**Consumer:** TAG Control Plane · TAG App · TAG Control Center · Platform Home

> Dieser Eintrag ist ein **Zeiger**, kein Vertrag. Payloads, Fehlerform, Idempotenz und alle Regeln
> stehen ausschließlich in der kanonischen Datei. Änderungen erfolgen ausschließlich dort — und im
> selben Commit wie Code und Spezifikation.

**Permalink nach dem Repository-Split:**
`<TODO: https://github.com/azis213/myqr24-account/blob/<tag>/doc/account-api-v1.md>`

**Endpunkte (Kurzform):** `POST /register` · `POST /verify-email` · `POST /resend-verification` ·
`POST /login` · `POST /logout` · `GET /session` · `GET /session/verify` · `GET /regions` ·
`GET /csrf` · `POST /token`

**Verwandt:** [`Account-Specification.md`](../../../apps/account-app/docs/Account-Specification.md)
(Innensicht/Bauplan) · [`10-ROUTING-AND-URL-CONTRACT.md`](../../20-Special-Specifications/TAG-EDGE-APIS/10-ROUTING-AND-URL-CONTRACT.md) § 9
(reservierter Namensraum `/api/v1/account/...` auf dem TAG-Host)

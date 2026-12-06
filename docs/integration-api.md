# Integrations-API

Kleine, per OAuth geschützte Schnittstelle für andere Apps (z. B. ein CRM): Kunde in kerncms anlegen und dessen
Website, einen Top-Level-Ordner eines GitHub-Monorepos, als Website verbinden. Sie nutzt dieselbe Logik wie
die Admin-Oberfläche (`Admin → Kunden` / `Admin → Websites → Website verbinden`), die GitHub App muss also
eingerichtet und beim Konto des Repositorys installiert sein.

## Einrichtung: ein Administrator erlaubt die Verbindung

Es gibt kein gemeinsames Geheimnis in der Konfiguration. Die andere App verbindet sich per OAuth
(derselbe Server wie für den MCP-Connector: `/oauth/register`, `/oauth/authorize`, `/oauth/token`,
Authorization Code mit PKCE S256, rotierende Refresh-Tokens), mit dem Scope `kerncms:integration`:

1. Die App registriert sich einmal (`POST /oauth/register`, `client_name` und `redirect_uris`).
2. Sie schickt den Browser zu `/oauth/authorize?response_type=code&client_id=…&redirect_uri=…&code_challenge=…&code_challenge_method=S256&scope=kerncms:integration&state=…`.
3. Dort meldet sich der Administrator an und erlaubt den Zugriff. **Nur Administratoren können diesen Scope erlauben**
   (Seite und Server-Aktion prüfen es), alle anderen sehen eine Meldung.
4. Die App tauscht den Code gegen ein Access-Token (1 Stunde) und ein Refresh-Token (30 Tage, wird bei jeder Nutzung erneuert).

Die Verbindung steht danach bei dem Administrator unter Profil → Verbundene Apps und lässt sich dort entfernen.
Ein Token des Scopes `kerncms:integration` öffnet nur diese API, nicht den MCP (und umgekehrt). Ob das Konto noch
Administrator ist, wird bei jeder Anfrage geprüft: verliert es die Rolle, antworten alle Endpunkte mit `403`.

Jede Anfrage trägt das Access-Token als `Authorization: Bearer <token>`; ein falsches, fehlendes oder abgelaufenes
Token gibt `401` (dann mit dem Refresh-Token erneuern, sonst neu verbinden).
Body und Antworten sind JSON, jede Antwort hat das Feld `ok`. Fehlertexte sind deutsch. Kein CORS: die API ist
für Server-zu-Server-Aufrufe gedacht.

```sh
export CMS=https://app.kerncms.com
export TOKEN=...   # Access-Token aus /oauth/token
```

## GET /api/integration/status

```sh
curl -s $CMS/api/integration/status -H "Authorization: Bearer $TOKEN"
```

```json
{ "ok": true, "version": 1, "github": { "configured": true, "installations": [{ "id": "12345678", "account": "meine-agentur" }] } }
```

`configured: false` heißt: die GitHub App ist noch nicht eingerichtet (Admin → GitHub). Ist GitHub nicht
erreichbar, kommt `502` mit `ok: false`.

## POST /api/integration/inspect

Liest `kern.config.yaml` eines Ordners über die GitHub App und fasst sie zusammen. Verbindet nichts.

```sh
curl -s $CMS/api/integration/inspect -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"repo":"meine-agentur/websites","branch":"main","rootDir":"mueller-bau"}'
```

| Feld             | Pflicht | Bedeutung                                                                                       |
| ---------------- | ------- | ----------------------------------------------------------------------------------------------- |
| `repo`           | ja      | `owner/name`                                                                                    |
| `branch`         | ja      | Live-Branch                                                                                     |
| `rootDir`        | ja      | Ordner der Website auf der ersten Ebene, `""` für die Wurzel des Repositorys                    |
| `installationId` | nein    | GitHub-Installation; ohne Angabe wird die einzige Installation der App genommen                 |

```json
{ "ok": true, "site": { "name": "Müller Bau", "key": "mueller-bau", "url": "https://mueller-bau.de", "blocks": ["Hero"], "collections": ["Projekte"], "globals": ["Kontakt"], "forms": ["Anfrage"] }, "connectedAs": null }
```

`connectedAs` ist der Name der Website, falls dieser Ordner schon verbunden ist, sonst `null`.
Fehlt der Ordner oder die Config, oder ist sie ungültig: `200` mit `{"ok":false,"error":"…"}`. Fehlerhafte
Anfragen (ungültiges JSON, `repo` ohne `owner/name`, …) geben `400`.

## POST /api/integration/link

Legt den Kunden an (oder nimmt einen vorhandenen) und verbindet die Website mit ihm. Wiederholbar.

```sh
curl -s $CMS/api/integration/link -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"customer":{"name":"Müller Bau GmbH","contactName":"Anna Müller","contactEmail":"anna@mueller-bau.de","phone":"0171 1234567","notes":"Aus Aquisa"},
       "repo":"meine-agentur/websites","branch":"main","rootDir":"mueller-bau"}'
```

- `customer.id` (UUID): bestehender Kunde, seine Felder werden nicht verändert; dann ist `customer.name` nicht nötig.
  Ohne `id` wird ein Kunde angelegt (`name` Pflicht, `contactName`, `contactEmail`, `phone`, `notes` optional).
- `customer.externalId` (UUID, optional): die eigene ID des Kunden in der anderen App (Aquisa). Gibt es dazu schon einen
  Kunden in kerncms (zum Beispiel weil er dort aus Aquisas Liste übernommen wurde), ist das der Kunde, und es wird kein
  zweiter angelegt; sonst wird er mit dieser ID angelegt.
- `repo`, `branch`, `rootDir`, `installationId` wie bei `inspect`.
- Gibt es für `repo` + `rootDir` schon eine GitHub-Website, wird sie nicht neu verbunden, sondern dem Kunden
  zugewiesen. Gehört sie schon einem anderen Kunden, gibt es `409` (und es wird kein Kunde angelegt).

```json
{ "ok": true, "customerId": "…", "siteId": "…", "siteName": "Müller Bau", "created": { "customer": true, "site": true },
  "customerUrl": "https://app.kerncms.com/admin/customers/…", "siteUrl": "https://app.kerncms.com/admin/sites" }
```

Scheitert die Website (Config ungültig, Repository nicht erreichbar, Klonen fehlgeschlagen, mehrere
Installationen ohne `installationId`), bleibt ein dabei neu angelegter Kunde bestehen. Die Antwort enthält
dann `customerId`, mit dem der Aufruf gefahrlos wiederholt werden kann:

```json
{ "ok": false, "error": "In meine-agentur/websites fehlt mueller-bau/kern.config.yaml auf dem Branch main.", "customerId": "…", "created": { "customer": true, "site": false } }
```

Statuscodes: `200` (auch bei `ok:false`, wenn der Fehler am Repository oder an der Config liegt), `400`
fehlerhafte Anfrage, `401`/`403` Auth, `404` unbekannte `customer.id`, `409` Website gehört einem anderen Kunden,
`413` Body über 20 KB, `502`/`500` Klon- oder Serverfehler.

## POST /api/integration/customer

Legt nur den Kunden an, noch ohne Website (die kommt später über `link`). Wiederholbar: `customer` wie bei `link`;
gibt es zur `externalId` schon einen Kunden, ist das der Kunde.

```json
{ "ok": true, "customerId": "…", "created": { "customer": true }, "customerUrl": "https://app.kerncms.com/admin/customers/…" }
```

## Die andere Richtung: kerncms liest Aquisas Kundenliste

Unter `Admin → Aquisa` verbindet ein kerncms-Administrator kerncms mit Aquisa (OAuth gegen Aquisas
`/api/oauth/*`, Scope `customers`; nur ein Aquisa-Administrator kann zustimmen). kerncms bekommt ein Token, das
nur `GET /api/integration/customers?q=` in Aquisa lesen darf. Beim Anlegen eines Kunden (`Admin → Kunden → Neuer
Kunde`) erscheint dann eine Suche in dieser Liste; die Auswahl füllt das Formular und merkt sich Aquisas ID
(`customers.aquisa_id`, pro Aquisa-Kunde nur ein Kunde in kerncms).

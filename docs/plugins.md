# kerncms-Plugins

## Verwaltung

Der Superadmin vergibt unter **Admin → Nutzer → ⋮ → Plugin-Zugriff geben** ein kontoweites Recht für alle Websites des Kontos. Die Freigabe erteilt keine Mitgliedschaft. Das Superadmin-Konto bestimmt `KERN_ADMIN_EMAIL`. Ohne diese Konfiguration wird bei der Migration der einzige vorhandene Plattform-Admin als Ursprungskonto markiert. Bei mehreren vorhandenen Admins muss die Adresse konfiguriert werden.

Unter **Einstellungen → Plugins** öffnet die Karte die Detailseite. Prüfen Sie die Zugriffe im Installationsdialog. Die Installation schreibt die Website-Dateien in den Entwurf. Das CMS aktiviert die zugehörige Ansicht sofort. Prüfen Sie die Vorschau und veröffentlichen Sie anschließend die Website.

Vor der Deinstallation benötigte Daten sichern. Der Rückbau entfernt gespeicherte Plugin-Datensätze, zugehörige generierte Seiten und Bausteine sowie Verweise auf die Plugin-Variablen im verwalteten Inhalt. Anschließend die Website erneut veröffentlichen. Ein Git-Rollback stellt die separat gespeicherten Plugin-Daten nicht wieder her.

## ZIP im Store veröffentlichen

Unter **Admin → Plugins** veröffentlicht ausschließlich der Superadmin ein ZIP bis 3 MB. Die Installation erfolgt separat pro Website. Im Hauptverzeichnis liegt `manifest.json`, daneben liegen die referenzierten Bilder in PNG, JPEG oder WebP. Beispiel für eine Terminseite mit eigenem Endpunkt:

```json
{
  "id": "beratung",
  "version": "1.0.0",
  "name": "Beratung",
  "description": "Beratungstermine anfragen.",
  "details": "Anfragen werden im CMS gesammelt. Das Team bestätigt Termine persönlich.",
  "logo": "logo.png",
  "screenshots": ["bilder/formular.webp"],
  "title": "Beratung anfragen",
  "text": "Wie können wir Ihnen helfen?",
  "pageSlug": "beratung",
  "bookingEndpoint": "anfragen"
}
```

Ein bis fünf Screenshots, maximal 16 Megapixel je Bild. Das ZIP enthält nur Manifest und Bilder. Für IDs, Seiten- und Endpunktnamen sind Kleinbuchstaben, Zahlen und Bindestriche erlaubt, beginnend mit einem Buchstaben (maximal 48 Zeichen). Die Version besteht aus drei durch Punkte getrennten Zahlen. Eine höhere Version derselben ID erscheint bei Neuinstallationen. Bestehende Installationen behalten ihre Version. Eine Deinstallation löscht die zugehörigen Inhalte und Daten.

Jedes Paket liefert einen editierbaren Seitenbereich und Variablen wie `{{addon-beratung.title}}` und `{{addon-beratung.text}}`. Ohne `pageSlug` entsteht keine eigene Seite. Ohne `bookingEndpoint` bleibt es ein Textbereich. Mit diesem Feld wird der Terminanfragen-Adapter einschließlich CMS-Posteingang und öffentlicher POST-Route unter `/api/public/{Website-Schlüssel}/plugins/beratung/anfragen` aktiviert. Berechtigungen leitet kerncms aus den Funktionen ab. Hochgeladener Code wird nicht ausgeführt.

## Neue programmierte Adapter

Eigene Verarbeitungslogik, JavaScript und zusätzliche CMS-Ansichten benötigen weiterhin geprüften Code im kerncms-Repository.

1. In `src/lib/plugins.ts` eine eindeutige ID, Version, Icon-Schlüssel, Beschreibung, Rechte, Scopes, Seiten, Variablen und Seitenbereiche definieren. Dieselben Scopes müssen im Installationsdialog verständlich beschrieben sein.
2. In `src/components/plugins/icons.ts` das Icon registrieren. Die Sidebar, die Suche und die Überschrift verwenden denselben Schlüssel. Neue Ansichten in `src/components/plugins/routes.tsx` registrieren und in `src/lib/plugin-access.ts` die zusätzlichen Nutzerrechte prüfen.
3. Das UI-Kit aus `@/components/plugins/kit` liefert Stack, Row, Card, Badge, Button, Input, Textarea, Select, Switch und Modal. Die Komponenten übernehmen Layout, Fokus und Farben. Ein vollständiges Beispiel mit Dialog und Serveraktion steht in `src/components/plugins/plugin-checks.tsx`.
4. In `src/server/plugin-runtime.ts` den Astro-Adapter und gegebenenfalls das JavaScript registrieren. Ein öffentliches Formular benötigt einen eigenen Endpunkt mit Herkunfts-, Installations-, Eingabe- und Ratenprüfung. Die Website benötigt die unterstützte Struktur mit Blocks.astro, Inhaltsschema, Layout und öffentlichem Ordner.
5. In Serveraktionen die ID fest im Code binden und niemals aus der Anfrage übernehmen. Die Plugin-API prüft Installation, gespeicherte Scopes und den aktuellen Website-Kontext. Schreiboperationen nutzen die regulären CMS-Aktionen und deren Berechtigungen.

```ts
const api = await pluginApi("test-kit");
const pages = await api.pages.list();
const page = await api.pages.read(pages[0].name);
const block = api.blocks.create("test-kit", { title: "Beispiel" });
// Erst nach einer bewussten Benutzeraktion speichern.
const result = await api.blocks.append(pages[0].name, page, block);
```

Die API umfasst Website- und Kundendaten, Seiten und Seiteneinstellungen, Seitenbereiche, globale Inhalte, Sammlungen, Medien, Team, Formulare und eigenen Speicher. Kundennotizen und Kontaktdaten sind auf Plattform-Admins beschränkt. Datensätze liegen unter dem Datenverzeichnis pro Website und Plugin. Die Anmeldung und Schlüssel der Instanz werden nicht an Plugins ausgegeben.

## Testablauf

Eine Testwebsite mit Beispieldaten verwenden. Das Test-Plugin installieren und die Prüfung auf der Plugin-Seite starten. Der Speichertest entfernt seinen Prüfdatensatz selbst. Die übrigen Prüfungen verändern keine Website-Inhalte. Auf der generierten Seite `/plugin-test` zusätzlich die Variable und den Testbutton prüfen. Einen Testbereich in eine vorhandene Seite einfügen, deinstallieren und den Entwurf mit dem Ausgangszustand vergleichen.

## Öffentliche Endpunkte

Unter `/api/public/{Website-Schlüssel}/plugins/{Plugin-ID}/` verarbeitet kerncms die im Plugin definierten Pfade. In `src/server/plugin-endpoints/` legt jedes Plugin seine Liste aus Pfad, HTTP-Methode und Handler an. Die Zuordnung der ID zur Liste steht in `index.ts`. Die Registrierung erfordert derzeit ein CMS-Release.

Der Dispatcher prüft Website, Installation, Herkunft, HTTP-Methode und Anfragelimit. Der Handler validiert seine Nutzdaten. Seine Speicherfunktion schreibt nur für das aktuelle Plugin und die zugeordnete Website. Der öffentliche Schlüssel ist keine Benutzeranmeldung. Geben Sie hier keine privaten Datensätze zurück.

- `POST booking/requests` nimmt Terminanfragen an.
- `GET test-kit/status` prüft die Erreichbarkeit ohne Schreibzugriff.
- `POST test-kit/events` speichert ein Testereignis.
- Die bisherigen POST-Adressen direkt unter der Plugin-ID bleiben kompatibel.

## Plugins mit MCP entwickeln

1. `kerncms_guide` mit `{"part":"plugins"}` liefert diese Anleitung. Das maschinenlesbare Schema ist als Ressource `kerncms://plugins/manifest.schema.json` und in der Werkzeugbeschreibung verfügbar. Für die Website-Informationen gibt es `{"part":"globals"}`.
2. `list_plugins` liefert mit Plugin-Berechtigung den Store. Mit `{"site":"Website-ID"}` enthält jeder Eintrag zusätzlich die installierte Version oder `null`. Die Berechtigungen beziehen sich auf die angebotene Store-Version.
3. `validate_plugin_manifest` erhält das JSON-Objekt unter `manifest` und nennt die benötigten Bildpfade. Die erlaubten Dateinamen bestehen aus Buchstaben (ASCII), Ziffern, Bindestrich und Unterstrich mit Endung .png, .jpg, .jpeg oder .webp. Bis zu drei Unterordner sind möglich. Das Manifest darf 32 KiB groß sein. Maximal 24 ZIP-Einträge und 8 MiB entpackt.
4. `build_plugin_zip` erhält `manifest` und `assets`. Jeder Schlüssel in `assets` ist ein referenzierter Bildpfad. Der Wert enthält den vollständigen Base64-Inhalt ohne URL-Präfix. Das Ergebnis enthält `filename` und `zipBase64`. Die Base64-Daten einmal binär dekodieren und unter dem Dateinamen speichern. Bei großen Bildern und kleinen MCP-Kontextfenstern lokal packen.
5. `validate_plugin_zip` erhält `zipBase64`. Aufbau und Validierung nutzen den Admin-Importer und geben unter anderem Seiten, Variablen, Endpunkte und Berechtigungen zurück. Versionskonflikte werden erst beim Veröffentlichen und Website-Konflikte bei der Installation geprüft. Kein MCP-Werkzeug veröffentlicht oder installiert ein Paket.

### Schnittstellen programmierter Plugins

Die folgenden Methoden gehören zur internen Server-API. Der jeweilige Scope und die Benutzerrechte gelten gemeinsam. ZIP-Pakete können diese Methoden nicht direkt aufrufen.

| Scope | Methoden |
| --- | --- |
| site | website() |
| customer | customer() |
| pages | pages.list, pages.read, pages.create, pages.save, pages.settings, blocks.definitions, blocks.create, blocks.append |
| globals | globals.list, globals.save |
| entries | collections.list, collections.entries, collections.read, collections.save |
| media | media() |
| team | team() |
| forms | forms() |
| storage | storage.list, storage.add, storage.remove |

# kerncms · Website-Informationen für Astro

## Auftrag für den Website-Agenten

**Allgemein, Firmendaten und Navigation sind auf jeder Website Pflicht.** Die Pflicht betrifft die Struktur. Einzelne Werte dürfen leer bleiben. Verwende die vier Datenquellen in dieser Reihenfolge auf jeder Website. Behalte alle Felder, auch wenn Angaben fehlen. Ergänze projektspezifische Bereiche erst danach. Das CMS fasst „Firmendaten“ und „Kontaktdaten“ zu einem Tab zusammen. Der erste zusätzliche Bereich kann den vierten Tab belegen. Weitere Bereiche erscheinen unter „Mehr“.

Unter **Allgemein** zeigt kerncms die erste Sitemap-URL der Hauptdomain schreibgeschützt zum Kopieren an. Die robots.txt selbst ist bearbeitbar. Bei einem Nginx-Alias auf `sitemaps/robots-main.txt` wird diese Datei verwendet, sonst `public/robots.txt`. Beide Felder stellt kerncms automatisch bereit. Keine zusätzlichen Felder dafür in site.json oder kern.config.yaml anlegen.

1. **Allgemein** beginnt mit dem Logo als Bild-Upload. Verwende das Logo im Kopfbereich und den Website-Namen als Ersatz, falls das Bild fehlt.
2. **Firmendaten** enthält die zentralen Stammdaten. Nutze sie auch für strukturierte Daten, soweit sie tatsächlich zutreffen.
   - **Kontaktdaten** steht als Unterabschnitt in derselben Karte unter den Firmendaten. Verwende dafür keine eigene Spalte und keinen eigenen Tab. Die separate Datenquelle `kontakt` erhält bestehende Variablen und versorgt alle Kontaktblöcke. Pflege die Anschrift ausschließlich in den Firmendaten. Setze sie bei der Ausgabe aus Straße, PLZ, Ort und gegebenenfalls Land zusammen. Bei einer Migration die bisherige Sichtbarkeit beibehalten, ohne einen Schalter anzuzeigen. Blende leere Links und zugehörige Symbole aus.
   - **Rechtliche Angaben** bündelt die optionalen Kennzeichen im Tab Firmendaten. Übernimm ausschließlich bestätigte Angaben. Bewahre führende Nullen, Länderpräfixe und Unterscheidungsmerkmale. Verknüpfe vorhandene Impressumsangaben mit diesen Feldern und lasse leere Zeilen aus.
3. **Navigation** steuert das Hauptmenü. Die Schlüssel mit „leistungen“ bezeichnen den optionalen Menüpunkt mit Untermenü. Seine sichtbare Beschriftung ist frei wählbar.

Übernimm den folgenden Abschnitt in die bestehende `kern.config.yaml`. Lege für jeden Bereich die angegebene JSON-Datei an. Übernimm vorhandene Werte und zusätzliche Felder verlustfrei. Migriere abweichende Schlüssel zusammen mit ihren Verwendungen. Prüfe vor dem Umstellen, welche Komponenten die alten Schlüssel lesen. Ändere keine veröffentlichten Daten unmittelbar.

Für fehlende Inhalte verwende leere Strings, für Listen und Tags leere Arrays und für Schalter `false`. Lass optionale Verweise ohne Ziel weg. Erfinde keine Firmendaten. Die PLZ bleibt Text. Speichere Suchbegriffe als kommagetrennten Text für den Chip-Input. Nutze die Bildpfade aus der Mediathek unverändert.

```yaml
globals:
  site:
    label: Allgemein
    description: Logo, Name der Website und Standard-Angaben für Suchmaschinen
    icon: globe
    path: src/content/globals/site.json
    fields:
      logo: { type: image, label: Logo }
      logoAlt: { type: text, label: Logo – Beschreibung }
      logoDark: { type: image, label: Logo für dunkle Hintergründe }
      favicon: { type: image, label: Website-Icon }
      siteName: { type: text, label: Name der Website }
      claim: { type: text, label: Slogan }
      sprache: { type: text, label: Standardsprache }
      zeitzone: { type: text, label: Zeitzone }
      copyright: { type: text, label: Urheberhinweis }
      autor: { type: text, label: Autor oder Herausgeber }
      metaTitle: { type: text, label: Standard-Titel }
      metaDescription: { type: textarea, label: Standard-Beschreibung }
      keywords: { type: textarea, label: Suchbegriffe, description: Durch Kommas getrennt }
      ogTitle: { type: text, label: Vorschautitel }
      ogDescription: { type: textarea, label: Vorschautext }
      ogImageAlt: { type: text, label: Beschreibung des Vorschaubilds }
      ogImage: { type: image, label: Vorschaubild für soziale Netzwerke }

  firma:
    label: Firmendaten
    description: Stammdaten und strukturierte Daten
    icon: building-2
    path: src/content/globals/firma.json
    fields:
      name: { type: text, label: Firmenname }
      marke: { type: text, label: Markenname }
      branche: { type: text, label: Branche }
      gruendung: { type: text, label: Gründungsjahr }
      beschreibung: { type: textarea, label: Beschreibung }
      strasse: { type: text, label: Straße }
      hausnummer: { type: text, label: Hausnummer }
      adresszusatz: { type: text, label: Adresszusatz }
      plz: { type: text, label: PLZ }
      ort: { type: text, label: Ort }
      region: { type: text, label: Bundesland }
      land: { type: text, label: Land }
      kartenLink: { type: link, label: Kartenlink }
      lat: { type: text, label: Breitengrad }
      lng: { type: text, label: Längengrad }
      oeffnetUm: { type: text, label: Öffnet um }
      schliesstUm: { type: text, label: Schließt um }
      orte: { type: tags, label: Einsatzorte für Google }
      themen: { type: tags, label: Fachgebiete für Google }

      # Rechtliche Angaben
      rechtsform: { type: text, label: Rechtsform }
      vertretung: { type: text, label: Vertretungsberechtigte }
      ustId: { type: text, label: Umsatzsteuer-Identifikationsnummer (USt-IdNr.) }
      wirtschaftsId: { type: text, label: Wirtschafts-Identifikationsnummer (W-IdNr.) }
      registerart: { type: text, label: Registerart }
      registergericht: { type: text, label: Registergericht }
      registernummer: { type: text, label: Registernummer }
      euid: { type: text, label: Europäische Registerkennung (EUID) }
      aufsichtsbehoerde: { type: text, label: Zuständige Aufsichtsbehörde }
      kammer: { type: text, label: Berufskammer }
      berufsbezeichnung: { type: text, label: Berufsbezeichnung }
      verleihungsstaat: { type: text, label: Verleihungsstaat }
      berufsrecht: { type: text, label: Berufsrechtliche Regelungen }
      inhaltlichVerantwortlich: { type: text, label: Inhaltlich verantwortlich }

  kontakt:
    label: Kontaktdaten
    description: Telefon, E-Mail, WhatsApp und Öffnungszeiten
    icon: phone
    path: src/content/globals/kontakt.json
    fields:
      telefon: { type: text, label: Telefon }
      email: { type: email, label: E-Mail }
      mobil: { type: text, label: Mobiltelefon }
      fax: { type: text, label: Fax }
      ansprechpartner: { type: text, label: Ansprechperson }
      terminLink: { type: link, label: Terminbuchung }
      whatsapp: { type: text, label: WhatsApp-Nummer, description: Mit Ländervorwahl, z. B. +49… }
      oeffnungszeiten: { type: textarea, label: Öffnungszeiten, description: "Eine Zeile pro Tag, z. B. „Mo – Sa: 07:00 – 19:00“" }

      kanaele:
        type: list
        label: Soziale Netzwerke und weitere Kontaktwege
        itemLabel: label
        fields:
          label: { type: text, label: Kanal }
          link: { type: link, label: Profil oder Kontaktziel }

  navigation:
    label: Navigation
    description: Menü oben auf jeder Seite
    icon: menu
    path: src/content/globals/navigation.json
    fields:
      leistungenLabel: { type: text, label: Menüpunkt mit Untermenü }
      leistungenLink: { type: link, label: Menüpunkt mit Untermenü – Ziel }
      leistungen:
        type: list
        label: Untermenü
        itemLabel: label
        fields:
          label: { type: text, label: Text }
          link: { type: link, label: Ziel }
      links:
        type: list
        label: Weitere Menüpunkte
        itemLabel: label
        fields:
          label: { type: text, label: Text }
          link: { type: link, label: Ziel }
      footerLinks:
        type: list
        label: Fußzeile und rechtliche Seiten
        itemLabel: label
        fields:
          label: { type: text, label: Text }
          link: { type: link, label: Ziel }
      ctaLabel: { type: text, label: Button – Text }
      ctaLink: { type: link, label: Button – Ziel }
```

## Projektspezifische Ergänzungen

Erfasse vor dem Aufbau alle wiederkehrenden Angaben in Kopfzeile, Fußzeile, Kontaktblöcken, Metadaten und strukturierten Daten. Ergänze fehlende Felder einmal an der fachlich passenden Stelle. Verwende Listen für weitere Standorte, abweichende Öffnungszeiten und zusätzliche Ansprechpartner. Vermeide doppelte Eingaben. Steht die Hausnummer bereits in der Straße, trenne sie bei der Migration nur bei eindeutiger Zuordnung. Bewahre projektspezifische Sonderfälle. Verwende nur zur Veröffentlichung bestimmte Daten. Zugangsdaten gehören nicht in die Website-Informationen.

## Variablen in Texten

Speichere beispielsweise `Willkommen bei {{firma.name}}` oder `Ruf uns an unter {{kontakt.telefon}}` unverändert im Seitentext. Verwende stabile Schlüssel aus der Konfiguration. Ein geänderter Firmenname muss nach dem nächsten Build überall erscheinen.

Implementiere die Auflösung in der gemeinsamen Astro-Ausgabe für Entwurf und Produktion. Aktiviere erst nach bestandenem Test auf oberster Ebene der Konfiguration die Option `globalVariables: true`. Bei bestehenden Websites ohne diesen Schritt bleibt die Einfügehilfe aus.

Erzeuge aus den konfigurierten Feldern vom Typ `text`, `textarea`, `email` und `number` eine Map. Verwende als Schlüssel den Bereich und Feldnamen mit Punkt dazwischen. Übernimm nur eigene, öffentliche Felder aus den zugehörigen JSON-Dateien. Verwende für leere Werte einen leeren String. Beispiel für die einmalige Auflösung in normalem Text:

```ts
export function resolveText(text: string, values: ReadonlyMap<string, string>) {
  return text.replace(/\{\{\s*([\w-]+\.[\w-]+)\s*\}\}/g,
    (token, key: string) => values.get(key) ?? token);
}
```

Gib das Ergebnis in Astro als Text mit automatischem Escaping aus. Bei Inline- und Richtext nur Textknoten im bereinigten HTML bearbeiten, anschließend sicher serialisieren. Attribute, URLs, Skripte und Markup bleiben unberührt. Werte weder Code noch verschachtelte Variablen aus. Melde unbekannte Schlüssel beim Build. Binde den Resolver auch bei der Aktualisierung der Editor-Vorschau ein.

## Abnahme

- In kernCMS erscheinen zuerst „Allgemein“, „Firmendaten“ mit integriertem Kontaktabschnitt und „Navigation“. Logo-Upload, Kontaktschalter und Menülinks funktionieren.
- Prüfe leere Werte, führende Nullen, Umlaute und Sonderzeichen wie `&` und `<`.
- Ändere einen Firmennamen im Entwurf und prüfe zwei Verwendungen in Vorschau und lokalem Produktionsbuild. Im Quelltext der Seite bleibt die Variable erhalten.
- Prüfe, dass ohne aktivierte Funktion bestehende Seiten unverändert bleiben.

## Dynamische Variablen

Die Einfügehilfe bietet zusätzliche Werte unabhängig vom Schalter für Website-Informationen. Reservieren Sie den Schlüssel `system`. Die JavaScript-Ausgabe ersetzt die Platzhalter in Textknoten. Sie benötigt ein unterstütztes Astro-Layout. Vorhandene Build-Resolver müssen die Platzhalter unverändert durchreichen.

- Datum und Uhrzeit stammen aus der Browserzeit. Verfügbar sind `{{system.date}}`, `{{system.time}}`, `{{system.year}}` und `{{system.weekday}}`.
- `{{system.language}}`, `{{system.timezone}}` und `{{system.country}}` stammen aus den Browsereinstellungen. Die Region kann leer sein und belegt keinen Aufenthaltsort.
- `{{system.url}}` enthält Ursprung und Pfad der aktuellen Seite ohne Suchparameter und Fragment. In der Vorschau ist dies die Vorschauadresse.

Für eigene Variablen siehe [Plugins](plugins.md).

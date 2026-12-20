# Rollen und Rechte pro Website

Unter **Einstellungen → Team** gibt es die Reiter **Mitglieder** und **Rollen**. Änderungen gelten nur für die gerade geöffnete Website.

## Einer Person Zugriff geben

1. Unter **Rollen** die Rechte der Standardrollen **Inhaber**, **Admin**, **Redakteur** und **Betrachter** ansehen. Diese Rollen bleiben fest vorgegeben.
2. Für eine eigene Aufgabe **Neue Rolle** wählen, einen Namen vergeben und die benötigten Rechte auswählen. Für eine Bildredaktion reichen beispielsweise „Hochladen und duplizieren“ und „Bilder und Metadaten bearbeiten“. Das Löschen, die Ordnerverwaltung und die Veröffentlichung lassen sich getrennt erlauben.
3. Die Rolle bei der Einladung oder in der Mitgliederliste auswählen. Änderungen an einer eigenen Rolle gelten für alle zugeordneten Personen und offenen Einladungen. Eine Rolle lässt sich erst löschen, wenn sie dort nicht mehr verwendet wird.
4. Über das **Schildsymbol** neben der Person die wirksamen Rechte ansehen und bei Bedarf Zusatzrechte vergeben oder entfernen. Diese bleiben bei einem Rollenwechsel erhalten. Wer weniger Rechte braucht, erhält eine entsprechend eingeschränkte Rolle. Danach auch die Zusatzrechte prüfen.

Alle Mitglieder können Website-Inhalte, Vorschau und Verlauf ansehen. Eine eigene Rolle erhält darüber hinaus nur die ausgewählten Rechte und die erforderlichen Leserechte. Beispielsweise schließt der Export das Lesen der Formularnachrichten ein. Rechte zur Teamverwaltung schließen die Teamansicht ein.

## Grenzen der Rechte

- Niemand kann sich im Team selbst Rechte geben oder die eigene zugewiesene Rolle bearbeiten. Wer andere verwaltet, muss auch deren Rechte einschließlich der Zusatzrechte selbst besitzen. Höhere Standardrollen bleiben gesperrt. Nur Inhaber können andere Inhaber verwalten. Der letzte Inhaber muss vor seinem Austritt eine weitere Person zum Inhaber machen.
- Eine Website-Rolle verleiht keinen Zugang zur Plattformverwaltung.
- Bei aktiver Freigabepflicht reicht „Veröffentlichen“ allein nicht aus. „Freigeben und veröffentlichen oder ablehnen“ erlaubt die Entscheidung über eine Anfrage. Die Freigabe startet die Veröffentlichung.
- Das Wiederherstellen einer Version ersetzt die ganze Inhaltsdatei. Direkte Quellcodeänderungen über Assistent und Versionsverlauf bleiben Website-Admins und Inhabern vorbehalten.
- Für den Assistenten gilt zusätzlich die zentrale Freigabe. Damit eigene Rollen oder Betrachter mit dem Zusatzrecht „Assistent nutzen“ ihn verwenden können, muss die Plattformverwaltung **Nach Website-Berechtigung** wählen. Bestehende zentrale Einstellungen bleiben erhalten.

## Migration und Tests

Die Migration `0023_site_roles.sql` folgt auf `0022_collection_appearance.sql`. Sie ergänzt vorhandene Mitgliedschaften und Einladungen um eine optionale Rollenzuordnung. Bestehende Mitglieder starten mit einer leeren Liste individueller Zusatzrechte. Zusammengesetzte Fremdschlüssel binden jede eigene Rolle an die Website.

Der Rechtekatalog steht in [permissions.ts](../src/lib/permissions.ts). Die Tests laufen mit `node --import tsx --test tests/*.test.ts`. Der Datenbanktest benötigt `TEST_DATABASE_URL` für eine PostgreSQL-Testdatenbank mit der Berechtigung zum Erstellen eines Schemas. Er legt ein isoliertes Schema an und rollt die Transaktion zurück.

# Abo-Radar

Abo-Radar behält deine Abonnements im Blick – als installierbare Web-App (PWA) für Handy und Computer.

- **Abos erfassen** mit Preis, Intervall, Kategorie und Abbuchungsdatum
- **Schnellauswahl bekannter Dienste** (Netflix, Spotify & Co.) mit vorausgefüllten Angaben
- **Nächste Abbuchungen** auf einen Blick
- **Statistik** der Kosten pro Tag, Woche und Monat
- **Kategorien-Auswertung**: wofür geht wie viel Geld drauf?
- **KI-Suche mit Websuche**: Preis, Intervall und Kategorie automatisch ermitteln lassen
- **Sync zwischen Handy und Computer** per Kopplungscode oder QR-Code – ganz ohne Benutzerkonto
- **Installierbar als App** (PWA), funktioniert auch offline
- **Funktioniert auch ohne Supabase** – dann werden die Daten nur lokal im Browser gespeichert

## Schnellstart

```bash
npm install
npm run dev
```

Ohne weitere Konfiguration läuft die App rein lokal. Für den Sync zwischen Geräten wird Supabase benötigt.

## Supabase einrichten (für den Sync)

1. Unter [supabase.com](https://supabase.com) ein kostenloses Projekt anlegen.
2. Im Dashboard den **SQL-Editor** öffnen, den Inhalt von [`supabase/schema.sql`](supabase/schema.sql) einfügen und ausführen.
   Wer bereits eine ältere Version von `schema.sql` ausgeführt hat, führt einfach die aktuelle Datei erneut aus – bestehende Daten bleiben erhalten.
3. Unter *Project Settings → API* die **Project URL** und den **anon key** kopieren.
4. `.env.example` nach `.env.local` kopieren und ausfüllen:

   ```env
   VITE_SUPABASE_URL=https://dein-projekt.supabase.co
   VITE_SUPABASE_ANON_KEY=dein-anon-key
   ```

5. Dev-Server neu starten.

## Deployment

**Vercel oder Netlify** (empfohlen):

- Repository importieren
- Build-Befehl: `npm run build`
- Ausgabeverzeichnis: `dist`
- Umgebungsvariablen `VITE_SUPABASE_URL` und `VITE_SUPABASE_ANON_KEY` setzen

**Alternativ GitHub Pages**: `npm run build` ausführen und den Inhalt von `dist` veröffentlichen (z. B. per GitHub Action). Die Umgebungsvariablen müssen dabei schon beim Build gesetzt sein.

Hinweis: PWA-Installation und Kamera (QR-Scan) funktionieren nur über HTTPS.

## Am Handy installieren

- **iPhone/iPad (Safari):** Seite öffnen → *Teilen* → *Zum Home-Bildschirm*
- **Android (Chrome):** Seite öffnen → Menü → *App installieren*

## Geräte koppeln

1. Am Computer auf **„Geräte verbinden“** tippen.
2. Mit dem Handy den angezeigten **QR-Code scannen** – oder den **8-stelligen Code** eingeben.
3. Der Code ist **10 Minuten gültig** und kann nur einmal verwendet werden.

Verbundene Geräte lassen sich in der App einsehen und wieder entfernen.

## KI-Suche mit Websuche

1. In den **Einstellungen** einen Anbieter wählen (Anthropic Claude, OpenAI, Google Gemini, OpenRouter, Perplexity), den **API-Schlüssel** eintragen und optional das Modell ändern.
2. Im Abo-Formular den Namen eingeben (z. B. „chess.com Diamond“) und **„Mit KI suchen“** tippen.
3. Die KI sucht im Web nach aktuellem Preis in Euro, Abrechnungszeitraum und Kategorie und füllt das Formular aus. **Werte vor dem Speichern prüfen.**

Kosten entstehen beim jeweiligen Anbieter pro Suche. Der Browser ruft den Anbieter direkt auf; Perplexity kann solche direkten Browser-Aufrufe blockieren (CORS) – dann OpenRouter mit einem Perplexity-Modell verwenden.

**Sicherheit:** Die Schlüssel werden im Browser gespeichert und, wenn Geräte gekoppelt sind, per TLS verschlüsselt über Supabase an die anderen gekoppelten Geräte übertragen. In der Datenbank liegen sie im Klartext, geschützt nur durch das Geräte-Token. Am besten Schlüssel mit Ausgabenlimit verwenden.

## Datenschutz

- Es gibt **kein Konto**, keine E-Mail-Adresse, kein Passwort.
- Jedes Gerät erhält ein zufälliges, geheimes **Geräte-Token**. Nur damit sind die Daten erreichbar; in der Datenbank wird lediglich dessen Hash gespeichert.
- Die Tabellen sind per Row Level Security gesperrt; der Zugriff läuft ausschließlich über geprüfte Datenbankfunktionen.
- Ohne Supabase verlassen die Daten das Gerät nie.
- Die Preise der bekannten Dienste sind **ungefähre Richtwerte** und können vom tatsächlichen Preis abweichen.

## Projektstruktur

```
src/        React-App (Komponenten, Logik, Sync)
public/     Icons, Manifest und statische Dateien der PWA
supabase/   schema.sql – Datenbankschema und RPC-Funktionen
```

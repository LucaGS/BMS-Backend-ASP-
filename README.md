# BMS Backend API (.NET 8)
Backend fuer ein Baum-Management-System mit JWT-gesicherter REST-API, Domain-Modell fuer Gruenflaechen/Baeume/Inspektionen/Bilder und sauberem Testing-Setup.

## Was Arbeitgeber hier sehen
- Mehrmandantenfaehige Domaene: Alle Entities sind an den angemeldeten User gebunden (`CurrentUserService`, Controller-Guards via JWT).
- Datenhaltung: EF Core, InMemory-DB fuer lokale Entwicklung; PostgreSQL + automatische Migrationen fuer Stage/Prod.
- Validierte Fachlogik: Keine doppelten Baum-Nummern pro User (`Tree` Index, `TreeService`), Inspektionen inkl. Krone/Stamm/Wurzelbereich und Folge-Intervall.
- API-Oberflaeche: Swagger/Scalar im Dev-Modus, wohldefinierte Controller fuer Auth, Gruenflaechen, Baeume, Inspektionen, Bilder und baumpflegerische Massnahmen.
- Tests als Sicherheitsnetz: Unit- und Integrationstests pruefen Auth-Flow, Services und Endpunkte mit `WebApplicationFactory` und EF InMemory.

## Architektur in Kurzform
- Einstieg: `Program.cs` richtet Controller, CORS, JWT-Validation, DB-Kontext und Auto-Migrationen (nur echte DB) ein.
- Domaene: `Entities/` modelliert Baeume (inkl. Geo/Fachdaten), Inspektionen mit Teilpruefungen, Bilder und Massnahmen.
- Services: `AuthService`, `GreenAreaService`, `TreeService`, `InspectionService`, `ImageService`, `ArboriculturalMeasuresService` kapseln Fachlogik und User-Scoping.
- Controller: CRUD-Endpunkte unter `Controllers/` mit Pfaden wie `api/Trees/Create`, `api/Inspections/ByTreeId/{id}`, `api/Images/GetImages/{treeId}`.
- Bilder: `api/Images/GetImages/{treeId}` liefert nur Metadaten (ohne Bilddaten). Die Bilddatei selbst kommt über `api/Images/{id}/content` mit `Cache-Control: private, max-age=31536000, immutable` und ETag, damit der Browser sie cacht. Ein Update legt deshalb ein neues Bild mit neuer ID an.
- Datenzugriff: `Data/AppDbContext` mit EF Core; Index auf (`UserId`, `Number`) bei `Tree` verhindert Nummern-Duplikate pro Nutzer.

## Setup & Run
Voraussetzungen: .NET 8 SDK, optional PostgreSQL.

Lokales Dev (InMemory-DB):
1. `dotnet restore`
2. `dotnet run`
3. Swagger/Scalar-Doku im Dev-Modus unter `/openapi/v1.json` bzw. UI ueber Scalar.

Stage/Prod mit PostgreSQL:
1. Environment setzen: `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER`, `POSTGRES_PASSWORD`, `AppSettings__Token` (JWT-Schluessel, siehe unten). Optional `CORS_ALLOWED_ORIGINS` fuer Frontends.
2. `ASPNETCORE_ENVIRONMENT=Production` (Migrationen laufen beim Start).
3. `dotnet run`

Auth nutzen:
1. `POST /api/Auth/Register` mit `Username`, `Password`, `Email`.
2. `POST /api/Auth/Login` -> JWT aus `token` nehmen und als `Authorization: Bearer <token>` fuer geschuetzte Endpunkte senden.

## JWT-Signaturschluessel
Der Schluessel steht **nicht** in `appsettings.json`, sondern wird nur aus der Umgebung gelesen:
- `AppSettings__Token` (bevorzugt), sonst `JWT_SECRET_KEY` (alter Name, wird weiter unterstuetzt).
- Mindestens 64 Bytes (HS512). Erzeugen z. B. mit `openssl rand -base64 64 | tr -d '\n'`.
- Ausserhalb von Development startet die App ohne gueltigen Schluessel **nicht** (Fail-fast).
- In Development wird ohne Schluessel ein zufaelliger Schluessel pro Start erzeugt (Tokens gelten dann nur bis zum Neustart). Fuer feste Tokens lokal z. B. `export AppSettings__Token=...` setzen.

### Schluessel auf Railway rotieren
1. Neuen Schluessel erzeugen: `openssl rand -base64 64 | tr -d '\n'`.
2. Railway -> Projekt **BMS** -> Service **BMS BACKEND** -> Tab **Variables**, je Environment (`production`, `Demo`) einzeln:
   - `AppSettings__Token` auf den neuen Wert setzen.
   - Den alten `JWT_SECRET_KEY` loeschen, damit nur noch ein Schluessel existiert.
3. Railway zeigt die Aenderung als "staged changes" an -> **Deploy** klicken. Der Service startet mit dem neuen Schluessel neu.
4. Folge: Alle bisher ausgegebenen Tokens sind ungueltig, alle Nutzer muessen sich neu einloggen. Das ist bei einer Rotation gewollt.
5. Pruefen: Deploy-Logs ohne `JWT signing key is missing`, danach Login im Frontend testen.

Jeder Schluessel, der jemals im Git-Verlauf stand, gilt als kompromittiert und muss rotiert werden (aus der Git-Historie zu loeschen reicht nicht, da das Repo oeffentlich ist).

## Tests
- Alle Tests: `dotnet test`
- Abdeckung: Token-Handling und HTTP-Methoden-Guarding (`AuthEndpointTests`), Benutzerkontext (`CurrentUserServiceTests`), Gruenflaechen/Baeume/Inspektionen/Bilder/Massnahmen-Services (inkl. Konflikt- und Besitz-Pruefungen), InMemory-Kontext-Isolation.

## API-Schwerpunkte
- Gruenflaechen: Anlegen, Listen, Aktualisieren, Loeschen pro Nutzer.
- Baeume: Nummern-Validierung pro User, Filter nach Gruenflaeche, letzter erstellter Baum, vollstaendige Update- und Delete-Pfade.
- Inspektionen: Erstellen mit Teilpruefungen (Krone/Stamm/Wurzel), Intervall-Planung, CRUD pro Baum/User.
- Bilder: Hochladen, Listen, Update, Delete pro Baum/User.
- Massnahmen: CRUD fuer baumpflegerische Massnahmen auf Inspektionen.

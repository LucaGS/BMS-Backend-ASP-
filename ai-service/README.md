# BMS KI-Dienst (Python)

Kleiner FastAPI-Dienst, der aus **Fotos eines Baums** und einem **diktierten Befund** einen
Vorschlag für das Kontrollformular erzeugt. Die Auswertung macht Google Gemini (Flash) über die
kostenlose Stufe von Google AI Studio. Das Ergebnis ist immer nur ein Vorschlag: der Kontrolleur
prüft und bestätigt im Formular.

```
Browser ──(Foto + Diktat)──> ASP.NET-Backend ──(privates Netz)──> ai-service ──> Gemini API
```

Der Dienst wird nur vom Backend aufgerufen, nicht direkt vom Browser. Die Spracherkennung läuft
kostenlos im Browser (Web Speech API), hier kommt nur der fertige Text an.

Der Ordner ist eigenständig (eigenes Dockerfile, eigene Abhängigkeiten) und kann unverändert
als `ai-service/` in ein Monorepo neben Frontend und Backend wandern.

## Endpunkte

### `GET /health`
`{"status": "ok", "geminiConfigured": true, "model": "gemini-flash-latest"}`

### `POST /analyze` (multipart/form-data)

| Feld | Pflicht | Inhalt |
|---|---|---|
| `transcript` | eins von beiden | Diktierter Befund, z. B. „Totholz in der Krone, Pilz am Stammfuß, Brandkrustenpilz“ |
| `images` | eins von beiden | 1 bis 4 Fotos (`image/jpeg`, `png`, `webp`, `heic`), je höchstens 5 MB |
| `treeContext` | nein | Kurze Angaben zum Baum, z. B. „Stieleiche, 18 m, StD 60 cm“ |

Header `X-Internal-Token` muss `AI_SERVICE_TOKEN` entsprechen, sobald die Variable gesetzt ist.

Antwort (gekürzt):

```json
{
  "model": "gemini-flash-latest",
  "suggestion": {
    "isSafeForTraffic": null,
    "developmentalStage": "Reifungsphase",
    "vitality": "2 - Schwach geschädigt, kränkelnd",
    "description": "Totholz in der Krone, Fruchtkörper am Stammfuß ...",
    "newInspectionIntervall": null,
    "measureDeadline": "Innerhalb von 4 Wochen",
    "suggestedMeasures": ["Totholzentfernung", "Eingehende Untersuchung"],
    "crownInspection": {
      "notes": "",
      "findings": [{"key": "deadwood", "label": "Totholz", "description": "bis 5 cm, Südseite", "source": "beides"}]
    },
    "trunkInspection": {"notes": "", "findings": []},
    "stemBaseInspection": {
      "notes": "",
      "findings": [{"key": "fungalFruitingBody", "label": "Fruchtkörper", "description": "Brandkrustenpilz", "source": "sprache"}]
    }
  },
  "hints": ["Stammfuß auf dem Foto teilweise verdeckt."],
  "discardedFindings": []
}
```

### `POST /analyze-tree` (multipart/form-data)

Vorschlag für das Formular „Baum anlegen“. Gleiche Grenzen für Fotos und Token wie `/analyze`.

| Feld | Pflicht | Inhalt |
|---|---|---|
| `transcript` | eins von beiden | Diktierte Beschreibung, z. B. „Nummer 12, Stieleiche, Umfang 1,20 m, am Gehweg“ |
| `images` | eins von beiden | 1 bis 4 Fotos |
| `areaContext` | nein | Name der Grünfläche |

Diktierte Werte haben Vorrang. Höhe und Kronendurchmesser darf die KI vom Foto schätzen
(`treeSizeEstimated`, `crownDiameterEstimated`), Stammdurchmesser nur aus dem Diktat
(Umfang wird durch 3,14 geteilt). Nicht beurteilte Werte sind `null`.

```json
{
  "model": "gemini-flash-latest",
  "suggestion": {
    "species": "Stieleiche (Quercus robur)",
    "speciesCertainty": "diktiert",
    "number": 12,
    "treeSizeMeters": 18.0,
    "treeSizeEstimated": true,
    "crownDiameterMeters": null,
    "crownDiameterEstimated": false,
    "numberOfTrunks": 1,
    "trunkDiametersCm": [38.2],
    "trafficSafetyExpectation": "Höher"
  },
  "hints": ["Höhe vom Foto geschätzt."]
}
```

- `findings[].key` sind genau die bool-Felder aus `CrownInspection`, `TrunkInspection` und
  `StemBaseInspection` (camelCase). `description` gehört ins passende `...Description`-Feld.
- `null` heißt: die KI hat das nicht beurteilt, das Formularfeld bleibt wie es ist.
- `isSafeForTraffic` setzt die KI nur, wenn der Kontrolleur es ausdrücklich diktiert.
- Befunde, die nicht im Katalog stehen, werden verworfen (`discardedFindings`).

Fehler kommen als `{"detail": "..."}` mit verständlichem deutschen Text:
400 (nichts mitgeschickt), 401 (Token), 413/415 (Foto), 429 (Gratis-Kontingent aufgebraucht),
502 (Gemini-Fehler), 503 (`GEMINI_API_KEY` fehlt).

## Umgebungsvariablen

| Variable | Pflicht | Standard | Zweck |
|---|---|---|---|
| `GEMINI_API_KEY` | ja | – | Key aus https://aistudio.google.com/app/apikey |
| `AI_SERVICE_TOKEN` | empfohlen | – | Gemeinsames Geheimnis mit dem Backend |
| `GEMINI_MODEL` | nein | `gemini-flash-latest` | Anderes Gemini-Modell |
| `MAX_IMAGES` | nein | `4` | Fotos pro Auswertung |
| `MAX_IMAGE_BYTES` | nein | `5242880` | Größe je Foto |
| `PORT` | nein | `8000` | Setzt Railway selbst |

## Lokal starten und testen

```bash
cd ai-service
python -m venv .venv && . .venv/bin/activate
pip install -r requirements-dev.txt
pytest
GEMINI_API_KEY=... uvicorn app.main:app --reload --port 8000
curl -F transcript="Totholz in der Krone, Pilz am Stammfuß" -F images=@baum.jpg localhost:8000/analyze
```

## Auf Railway einrichten (im selben Projekt wie das Backend)

1. Im Railway-Projekt **+ New → GitHub Repo** und dieses Repo wählen.
2. Im neuen Dienst unter **Settings → Source → Root Directory** `ai-service` eintragen.
   Railway baut dann mit `ai-service/Dockerfile`.
3. Unter **Settings → Watch Paths** `/ai-service/**` eintragen, damit nur Änderungen hier den
   Dienst neu bauen. Beim Backend-Dienst umgekehrt `ai-service/**` ausschließen (`!/ai-service/**`).
4. **Keine öffentliche Domain** erzeugen. Das Backend erreicht den Dienst über das private Netz unter
   `http://<dienstname>.railway.internal:8000` (Port als Variable `PORT=8000` festlegen).
5. Variablen setzen: `GEMINI_API_KEY`, `AI_SERVICE_TOKEN` (z. B. `openssl rand -hex 32`),
   `PORT=8000`. Dasselbe Token bekommt das Backend.
6. Kein Healthcheck-Pfad setzen: mit App-Sleeping schlug der Railway-Healthcheck fehl, obwohl der Dienst lief.

Eingerichtet ist das bereits: Dienst `ai-service` im Railway-Projekt BMS (Production und Demo), Region
europe-west4, App-Sleeping an. Das Backend hat `AI_SERVICE_URL` und `AI_SERVICE_TOKEN` als Referenz auf
diesen Dienst. Fehlt nur noch `GEMINI_API_KEY` beim Dienst `ai-service`.

## Befundkatalog pflegen

`app/catalog.py` spiegelt die Befunde des Backends. Ein Test (`test_catalog_matches_backend_entities`)
vergleicht ihn mit den Entities und schlägt fehl, wenn ein Befund dazukommt oder umbenannt wird.

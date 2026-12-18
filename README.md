# Baum-Management-System

Software für Baumkontrolleure: Bäume der Kunden verwalten, Kontrollen dokumentieren und Auswertungen erstellen.

Dieses Monorepo enthält drei eigenständige Dienste. Jeder Ordner wird auf Railway als eigener Service mit eigenem Root-Verzeichnis gebaut.

| Ordner | Dienst | Technik | Railway Root-Verzeichnis | Watch Path |
|---|---|---|---|---|
| [`frontend/`](frontend/) | Web-App | React, Vite, TypeScript (in `frontend/vite-react-template-main/`) | `/frontend` | `/frontend/**` |
| [`backend/`](backend/) | REST-API | ASP.NET Core 8, EF Core, PostgreSQL | `/backend` | `/backend/**` |
| [`ai-service/`](ai-service/) | KI-Befunde aus Foto und Sprache | Python, FastAPI, Gemini | `/ai-service` | `/ai-service/**` |

## Herkunft

Die Git-Historie der früheren Einzel-Repos ist vollständig erhalten:

- `frontend/` stammt aus `LucaGS/BMS-Frontnend-React-` (Branch `main`)
- `backend/` ist der bisherige Inhalt dieses Repos (früher `LucaGS/BMS-Backend-ASP-`)
- `ai-service/` kam mit PR #25 dazu

`git log --follow -- backend/Program.cs` zeigt zum Beispiel die Historie einer Datei über den Umzug hinweg.

## Lokal starten

Siehe die README im jeweiligen Ordner.

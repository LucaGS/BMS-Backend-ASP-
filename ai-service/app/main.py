"""KI-Dienst für Kontrollvorschläge aus Foto und Diktat.

Wird nur vom ASP.NET-Backend über Railways privates Netz aufgerufen, nie direkt vom Browser.
"""

import hmac
import logging
import os
from typing import Annotated

from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, UploadFile
from fastapi.responses import JSONResponse

from .gemini import AnalyzerError, GeminiAnalyzer, ImageInput
from .models import AnalyzeResponse, AnalyzeTreeResponse
from .sanitize import sanitize, sanitize_tree

logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO"))
logger = logging.getLogger("ai-service")

MAX_IMAGES = int(os.getenv("MAX_IMAGES", "4"))
MAX_IMAGE_BYTES = int(os.getenv("MAX_IMAGE_BYTES", str(5 * 1024 * 1024)))
MAX_TRANSCRIPT_CHARS = 8000
ALLOWED_MIME_TYPES = {"image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"}

app = FastAPI(title="BMS KI-Dienst", version="1.0.0")
_analyzer: GeminiAnalyzer | None = None


def get_analyzer() -> GeminiAnalyzer:
    global _analyzer
    if _analyzer is None:
        _analyzer = GeminiAnalyzer()
    return _analyzer


def require_internal_token(x_internal_token: Annotated[str | None, Header()] = None) -> None:
    """Gemeinsames Geheimnis mit dem Backend. Ohne AI_SERVICE_TOKEN ist der Dienst offen (nur lokal sinnvoll)."""
    expected = os.getenv("AI_SERVICE_TOKEN", "")
    if not expected:
        return
    if not x_internal_token or not hmac.compare_digest(x_internal_token, expected):
        raise HTTPException(status_code=401, detail="Nicht berechtigt.")


@app.exception_handler(AnalyzerError)
async def analyzer_error_handler(_, exc: AnalyzerError) -> JSONResponse:
    return JSONResponse(status_code=exc.status_code, content={"detail": exc.message})


@app.get("/health")
def health(analyzer: Annotated[GeminiAnalyzer, Depends(get_analyzer)]) -> dict:
    return {"status": "ok", "geminiConfigured": analyzer.configured, "model": analyzer.model}


async def _read_inputs(transcript: str, images: list[UploadFile] | None) -> tuple[str, list[ImageInput]]:
    """Prüft Diktat und Fotos; wirft verständliche Fehler für das Frontend."""
    transcript = transcript.strip()[:MAX_TRANSCRIPT_CHARS]
    files = [f for f in (images or []) if f.filename]

    if not transcript and not files:
        raise HTTPException(status_code=400, detail="Bitte ein Foto oder ein Diktat mitschicken.")
    if len(files) > MAX_IMAGES:
        raise HTTPException(status_code=400, detail=f"Höchstens {MAX_IMAGES} Fotos pro Auswertung.")

    image_inputs: list[ImageInput] = []
    for upload in files:
        mime_type = (upload.content_type or "").lower()
        if mime_type not in ALLOWED_MIME_TYPES:
            raise HTTPException(status_code=415, detail=f"Dateityp {mime_type or 'unbekannt'} wird nicht unterstützt.")
        data = await upload.read(MAX_IMAGE_BYTES + 1)
        if len(data) > MAX_IMAGE_BYTES:
            raise HTTPException(status_code=413, detail="Ein Foto ist zu groß. Bitte verkleinert hochladen.")
        image_inputs.append(ImageInput(data=data, mime_type=mime_type))
    return transcript, image_inputs


@app.post("/analyze", response_model=AnalyzeResponse, dependencies=[Depends(require_internal_token)])
async def analyze(
    analyzer: Annotated[GeminiAnalyzer, Depends(get_analyzer)],
    transcript: Annotated[str, Form(description="Diktierter Befund (Web Speech API).")] = "",
    treeContext: Annotated[str, Form(description="Optional, z. B. 'Stieleiche, 18 m, StD 60 cm'.")] = "",
    images: Annotated[list[UploadFile] | None, File(description="Fotos des Baums.")] = None,
) -> AnalyzeResponse:
    transcript, image_inputs = await _read_inputs(transcript, images)
    raw = await analyzer.analyze(transcript, image_inputs, treeContext.strip()[:500])
    suggestion, discarded = sanitize(raw)
    if discarded:
        logger.info("Verworfene Befunde: %s", ", ".join(discarded))

    return AnalyzeResponse(
        model=analyzer.model,
        suggestion=suggestion,
        hints=[h.strip() for h in raw.hints if h.strip()],
        discardedFindings=discarded,
    )


@app.post("/analyze-tree", response_model=AnalyzeTreeResponse, dependencies=[Depends(require_internal_token)])
async def analyze_tree(
    analyzer: Annotated[GeminiAnalyzer, Depends(get_analyzer)],
    transcript: Annotated[str, Form(description="Diktat zum neuen Baum (Art, Maße, Lage).")] = "",
    areaContext: Annotated[str, Form(description="Optional: Name der Grünfläche.")] = "",
    images: Annotated[list[UploadFile] | None, File(description="Fotos des Baums.")] = None,
) -> AnalyzeTreeResponse:
    transcript, image_inputs = await _read_inputs(transcript, images)
    raw = await analyzer.analyze_tree(transcript, image_inputs, areaContext.strip()[:200])
    return AnalyzeTreeResponse(
        model=analyzer.model,
        suggestion=sanitize_tree(raw),
        hints=[h.strip() for h in raw.hints if h.strip()],
    )

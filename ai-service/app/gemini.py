"""Anbindung an die Google Gemini API (kostenlose Stufe über Google AI Studio)."""

import logging
import os
from dataclasses import dataclass

from google import genai
from google.genai import errors, types

from .models import RawSuggestion
from .prompt import SYSTEM_INSTRUCTION, build_user_prompt

logger = logging.getLogger(__name__)

DEFAULT_MODEL = "gemini-flash-latest"


@dataclass
class ImageInput:
    data: bytes
    mime_type: str


class AnalyzerError(Exception):
    """Fehler mit HTTP-Status und einer Meldung, die bis ins Frontend durchgereicht werden darf."""

    def __init__(self, status_code: int, message: str):
        super().__init__(message)
        self.status_code = status_code
        self.message = message


class GeminiAnalyzer:
    def __init__(self, api_key: str | None = None, model: str | None = None):
        self.api_key = api_key if api_key is not None else os.getenv("GEMINI_API_KEY", "")
        self.model = model or os.getenv("GEMINI_MODEL", DEFAULT_MODEL)
        self._client = genai.Client(api_key=self.api_key) if self.api_key else None

    @property
    def configured(self) -> bool:
        return self._client is not None

    async def analyze(self, transcript: str, images: list[ImageInput], tree_context: str) -> RawSuggestion:
        if self._client is None:
            raise AnalyzerError(503, "KI-Auswertung ist noch nicht eingerichtet (GEMINI_API_KEY fehlt).")

        contents: list[types.Part | str] = [
            types.Part.from_bytes(data=image.data, mime_type=image.mime_type) for image in images
        ]
        contents.append(build_user_prompt(transcript, tree_context, len(images)))

        config = types.GenerateContentConfig(
            system_instruction=SYSTEM_INSTRUCTION,
            response_mime_type="application/json",
            response_schema=RawSuggestion,
            temperature=0.2,
        )

        try:
            response = await self._client.aio.models.generate_content(
                model=self.model, contents=contents, config=config
            )
        except errors.ClientError as exc:
            if exc.code == 429:
                raise AnalyzerError(429, "Das kostenlose KI-Kontingent ist gerade aufgebraucht. Bitte später erneut versuchen.") from exc
            logger.warning("Gemini lehnt die Anfrage ab: %s", exc)
            raise AnalyzerError(502, "Die KI hat die Anfrage abgelehnt.") from exc
        except errors.APIError as exc:
            logger.warning("Gemini-Fehler: %s", exc)
            raise AnalyzerError(502, "Die KI ist gerade nicht erreichbar.") from exc

        parsed = response.parsed
        if isinstance(parsed, RawSuggestion):
            return parsed
        if response.text:
            try:
                return RawSuggestion.model_validate_json(response.text)
            except ValueError:
                logger.warning("Antwort der KI nicht lesbar: %.500s", response.text)
        raise AnalyzerError(502, "Die KI hat keine verwertbare Antwort geliefert.")

"""Anbindung an die Google Gemini API (kostenlose Stufe über Google AI Studio)."""

import asyncio
import logging
import os
import re
from dataclasses import dataclass

from google import genai
from google.genai import errors, types

from typing import TypeVar

from pydantic import BaseModel

from .models import RawSuggestion, RawTreeSuggestion
from .prompt import SYSTEM_INSTRUCTION, TREE_SYSTEM_INSTRUCTION, build_tree_user_prompt, build_user_prompt

T = TypeVar("T", bound=BaseModel)

logger = logging.getLogger(__name__)

DEFAULT_MODEL = "gemini-flash-latest"
# Die Modellliste und Aliase wie "gemini-flash-latest" gibt es nur in v1beta; v1 kennt sie nicht.
API_VERSION = "v1beta"
RETRY_ATTEMPTS = 3
RETRY_BASE_SECONDS = 1.5
_EXCLUDED_MODEL_PARTS = ("lite", "tts", "image", "live", "audio", "embedding", "robotics", "computer-use", "native")


def pick_flash_model(
    models: list[tuple[str, list[str]]], exclude: str | None = None, allow_lite: bool = False
) -> str | None:
    """Wählt aus (Name, unterstützte Aktionen) das neueste allgemeine Flash-Modell, stabile vor Preview."""
    excluded_parts = tuple(p for p in _EXCLUDED_MODEL_PARTS if not (allow_lite and p == "lite"))
    candidates = []
    for name, actions in models:
        short = name.removeprefix("models/")
        if "flash" not in short or "generateContent" not in (actions or []) or short == exclude:
            continue
        if any(part in short for part in excluded_parts) or short.endswith("-latest"):
            continue
        version = tuple(int(n) for n in re.findall(r"\d+", short.split("flash")[0]))
        is_stable = "preview" not in short and "exp" not in short
        candidates.append((is_stable, version, -len(short), short))
    return max(candidates)[3] if candidates else None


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
        self._client = (
            genai.Client(api_key=self.api_key, http_options=types.HttpOptions(api_version=API_VERSION))
            if self.api_key
            else None
        )
        self._fallback_tried = False

    @property
    def configured(self) -> bool:
        return self._client is not None

    async def analyze(self, transcript: str, images: list[ImageInput], tree_context: str) -> RawSuggestion:
        """Kontrollvorschlag aus Fotos und Diktat."""
        prompt = build_user_prompt(transcript, tree_context, len(images))
        return await self._run(SYSTEM_INSTRUCTION, RawSuggestion, prompt, images)

    async def analyze_tree(self, transcript: str, images: list[ImageInput], area_context: str) -> RawTreeSuggestion:
        """Stammdaten für einen neuen Baum aus Fotos und Diktat."""
        prompt = build_tree_user_prompt(transcript, area_context, len(images))
        return await self._run(TREE_SYSTEM_INSTRUCTION, RawTreeSuggestion, prompt, images)

    async def _run(self, system_instruction: str, schema: type[T], prompt: str, images: list[ImageInput]) -> T:
        if self._client is None:
            raise AnalyzerError(503, "KI-Auswertung ist noch nicht eingerichtet (GEMINI_API_KEY fehlt).")

        contents: list[types.Part | str] = [
            types.Part.from_bytes(data=image.data, mime_type=image.mime_type) for image in images
        ]
        contents.append(prompt)

        config = types.GenerateContentConfig(
            system_instruction=system_instruction,
            response_mime_type="application/json",
            response_schema=schema,
            temperature=0.2,
        )

        try:
            try:
                response = await self._generate_with_retry(self.model, contents, config)
            except errors.ClientError as exc:
                # Modellname unbekannt (z. B. Alias abgeschaltet): einmal ein verfügbares Flash-Modell suchen.
                if exc.code != 404 or not await self._switch_to_available_model():
                    raise
                response = await self._generate_with_retry(self.model, contents, config)
            except errors.ServerError as exc:
                # Modell überlastet (in der Gratisstufe häufig): einmalig ein anderes Flash-Modell versuchen.
                fallback = await self._find_alternative_model()
                if not fallback:
                    raise
                logger.warning("Modell %s überlastet (%s), versuche %s.", self.model, exc.code, fallback)
                response = await self._generate_with_retry(fallback, contents, config, attempts=1)
        except errors.ClientError as exc:
            if exc.code == 429:
                raise AnalyzerError(429, "Das kostenlose KI-Kontingent ist gerade aufgebraucht. Bitte später erneut versuchen.") from exc
            logger.warning("Gemini lehnt die Anfrage ab: %s", exc)
            raise AnalyzerError(502, "Die KI hat die Anfrage abgelehnt.") from exc
        except errors.ServerError as exc:
            logger.warning("Gemini-Fehler: %s", exc)
            raise AnalyzerError(503, "Die KI ist gerade überlastet. Bitte in einer Minute erneut versuchen.") from exc
        except errors.APIError as exc:
            logger.warning("Gemini-Fehler: %s", exc)
            raise AnalyzerError(502, "Die KI ist gerade nicht erreichbar.") from exc

        return self._parse(response, schema)

    async def _generate_with_retry(self, model: str, contents, config, attempts: int = RETRY_ATTEMPTS):
        """Wiederholt bei Überlastung (5xx) mit kurzer Pause; andere Fehler gehen direkt weiter."""
        for attempt in range(attempts):
            try:
                return await self._client.aio.models.generate_content(model=model, contents=contents, config=config)
            except errors.ServerError:
                if attempt == attempts - 1:
                    raise
                await asyncio.sleep(RETRY_BASE_SECONDS * (2**attempt))
        raise RuntimeError("unreachable")

    async def _list_models(self) -> list[tuple[str, list[str]]]:
        pager = await self._client.aio.models.list()
        return [(m.name or "", list(m.supported_actions or [])) async for m in pager]

    async def _find_alternative_model(self) -> str | None:
        try:
            models = await self._list_models()
        except errors.APIError as exc:
            logger.warning("Modellliste nicht abrufbar: %s", exc)
            return None
        return pick_flash_model(models, exclude=self.model) or pick_flash_model(models, exclude=self.model, allow_lite=True)

    async def _switch_to_available_model(self) -> bool:
        if self._fallback_tried or self._client is None:
            return False
        self._fallback_tried = True
        try:
            models = await self._list_models()
        except errors.APIError as exc:
            logger.warning("Modellliste nicht abrufbar: %s", exc)
            return False
        chosen = pick_flash_model(models)
        if not chosen:
            logger.warning("Kein passendes Flash-Modell gefunden (%d Modelle).", len(models))
            return False
        logger.warning("Modell %s nicht verfügbar, nutze %s. GEMINI_MODEL setzen, um das festzulegen.", self.model, chosen)
        self.model = chosen
        return True

    @staticmethod
    def _parse(response, schema: type[T]) -> T:
        parsed = response.parsed
        if isinstance(parsed, schema):
            return parsed
        if response.text:
            try:
                return schema.model_validate_json(response.text)
            except ValueError:
                logger.warning("Antwort der KI nicht lesbar: %.500s", response.text)
        raise AnalyzerError(502, "Die KI hat keine verwertbare Antwort geliefert.")

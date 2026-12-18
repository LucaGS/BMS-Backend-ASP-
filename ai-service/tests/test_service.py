import asyncio
import re
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from app import main
from app.catalog import FINDINGS_BY_AREA
from app.gemini import AnalyzerError, GeminiAnalyzer
from app.models import RawFinding, RawSuggestion
from app.sanitize import sanitize

JPEG = b"\xff\xd8\xff\xe0" + b"0" * 100


def raw(**overrides) -> RawSuggestion:
    base = dict(
        findings=[],
        crownNotes="",
        trunkNotes="",
        stemBaseNotes="",
        description="",
        developmentalStage="",
        vitality=0,
        isSafeForTraffic="unklar",
        suggestedMeasures=[],
        measureDeadline="",
        newInspectionIntervalMonths=0,
        hints=[],
    )
    base.update(overrides)
    return RawSuggestion(**base)


class FakeAnalyzer:
    model = "fake-model"
    configured = True

    def __init__(self, result: RawSuggestion | Exception):
        self.result = result
        self.calls: list[tuple] = []

    async def analyze(self, transcript, images, tree_context):
        self.calls.append((transcript, images, tree_context))
        if isinstance(self.result, Exception):
            raise self.result
        return self.result

    async def analyze_tree(self, transcript, images, area_context):
        return await self.analyze(transcript, images, area_context)


@pytest.fixture
def client_with(monkeypatch):
    def make(result, token=""):
        monkeypatch.setenv("AI_SERVICE_TOKEN", token)
        fake = FakeAnalyzer(result)
        main.app.dependency_overrides[main.get_analyzer] = lambda: fake
        return TestClient(main.app), fake

    yield make
    main.app.dependency_overrides.clear()


def _find_backend_entity(entity: str) -> Path | None:
    """Sucht Entities/<entity>.cs neben dem Dienst, egal ob im Backend-Repo oder im Monorepo."""
    service_root = Path(__file__).resolve().parents[1]
    for base in service_root.parents[:2]:
        for candidate in [base / "Entities", *base.glob("*/Entities")]:
            if (candidate / f"{entity}.cs").is_file():
                return candidate / f"{entity}.cs"
    return None


# --- Katalog -----------------------------------------------------------------------------------

@pytest.mark.parametrize(
    ("area", "entity"),
    [("crown", "CrownInspection"), ("trunk", "TrunkInspection"), ("stemBase", "StemBaseInspection")],
)
def test_catalog_matches_backend_entities(area, entity):
    """Jeder bool-Befund im Backend steht im Katalog und umgekehrt."""
    entity_file = _find_backend_entity(entity)
    if entity_file is None:
        pytest.skip("Backend-Entities nicht gefunden (Dienst ohne Backend ausgecheckt).")
    source = entity_file.read_text(encoding="utf-8-sig")
    flags = {name[0].lower() + name[1:] for name in re.findall(r"public bool (\w+)", source)}
    assert flags == set(FINDINGS_BY_AREA[area])


# --- Bereinigung -------------------------------------------------------------------------------

def test_sanitize_keeps_valid_values_and_drops_unknown_findings():
    suggestion, discarded = sanitize(
        raw(
            findings=[
                RawFinding(area="crown", key="deadwood", description="Totholz bis 5 cm, Südseite", source="sprache"),
                RawFinding(area="crown", key="deadwood", description="mehrere Äste", source="foto"),
                RawFinding(area="stemBase", key="fungalFruitingBody", description="Brandkrustenpilz", source="beides"),
                RawFinding(area="trunk", key="dryBranches", description="", source="foto"),  # gibt es nur in der Krone
                RawFinding(area="crown", key="erfunden", description="", source="foto"),
            ],
            vitality=2,
            developmentalStage="reifungsphase",
            isSafeForTraffic="nein",
            suggestedMeasures=["Totholzentfernung", "Totholzentfernung", "Eingehende Untersuchung"],
            measureDeadline="Innerhalb von 4 Wochen",
            newInspectionIntervalMonths=6,
        )
    )

    assert discarded == ["trunk.dryBranches", "crown.erfunden"]
    crown = suggestion.crownInspection.findings
    assert len(crown) == 1
    assert crown[0].label == "Totholz"
    assert crown[0].description == "Totholz bis 5 cm, Südseite; mehrere Äste"
    assert crown[0].source == "beides"
    assert suggestion.stemBaseInspection.findings[0].label == "Fruchtkörper"
    assert suggestion.vitality == "2 - Schwach geschädigt, kränkelnd"
    assert suggestion.developmentalStage == "Reifungsphase"
    assert suggestion.isSafeForTraffic is False
    assert suggestion.suggestedMeasures == ["Totholzentfernung", "Eingehende Untersuchung"]
    assert suggestion.measureDeadline == "Innerhalb von 4 Wochen"
    assert suggestion.newInspectionIntervall == 6


def test_sanitize_leaves_unclear_values_empty():
    suggestion, _ = sanitize(
        raw(developmentalStage="Greisenphase", vitality=9, measureDeadline="Sofort", newInspectionIntervalMonths=500)
    )
    assert suggestion.isSafeForTraffic is None
    assert suggestion.developmentalStage is None
    assert suggestion.vitality is None
    assert suggestion.measureDeadline is None  # ohne Maßnahme keine Frist
    assert suggestion.newInspectionIntervall is None


# --- API ---------------------------------------------------------------------------------------

def test_analyze_with_transcript_and_photo(client_with):
    client, fake = client_with(
        raw(
            findings=[RawFinding(area="trunk", key="cavity", description="Höhlung in 1 m Höhe", source="beides")],
            hints=["Krone auf dem Foto nur teilweise sichtbar."],
        )
    )
    response = client.post(
        "/analyze",
        data={"transcript": "  Höhlung am Stamm in einem Meter Höhe ", "treeContext": "Stieleiche"},
        files=[("images", ("baum.jpg", JPEG, "image/jpeg"))],
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["model"] == "fake-model"
    assert body["suggestion"]["trunkInspection"]["findings"][0]["key"] == "cavity"
    assert body["hints"] == ["Krone auf dem Foto nur teilweise sichtbar."]
    transcript, images, context = fake.calls[0]
    assert transcript == "Höhlung am Stamm in einem Meter Höhe"
    assert images[0].mime_type == "image/jpeg" and images[0].data == JPEG
    assert context == "Stieleiche"


def test_analyze_requires_photo_or_transcript(client_with):
    client, fake = client_with(raw())
    response = client.post("/analyze", data={"transcript": "   "})
    assert response.status_code == 400
    assert fake.calls == []


def test_analyze_rejects_wrong_file_type_and_too_many_photos(client_with):
    client, _ = client_with(raw())
    assert client.post("/analyze", files=[("images", ("a.pdf", b"%PDF", "application/pdf"))]).status_code == 415
    too_many = [("images", (f"{i}.jpg", JPEG, "image/jpeg")) for i in range(main.MAX_IMAGES + 1)]
    assert client.post("/analyze", files=too_many).status_code == 400


def test_analyze_checks_internal_token(client_with):
    client, _ = client_with(raw(), token="geheim")
    assert client.post("/analyze", data={"transcript": "Totholz"}).status_code == 401
    assert client.post("/analyze", data={"transcript": "Totholz"}, headers={"X-Internal-Token": "falsch"}).status_code == 401
    ok = client.post("/analyze", data={"transcript": "Totholz"}, headers={"X-Internal-Token": "geheim"})
    assert ok.status_code == 200


def test_analyzer_errors_are_passed_on(client_with):
    client, _ = client_with(AnalyzerError(429, "Kontingent aufgebraucht"))
    response = client.post("/analyze", data={"transcript": "Totholz"})
    assert response.status_code == 429
    assert response.json() == {"detail": "Kontingent aufgebraucht"}


def test_health_reports_missing_key(monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    main.app.dependency_overrides[main.get_analyzer] = lambda: GeminiAnalyzer(api_key="")
    try:
        body = TestClient(main.app).get("/health").json()
    finally:
        main.app.dependency_overrides.clear()
    assert body["status"] == "ok"
    assert body["geminiConfigured"] is False


# --- Gemini-Anbindung --------------------------------------------------------------------------

def test_gemini_without_key_returns_503():
    with pytest.raises(AnalyzerError) as exc:
        asyncio.run(GeminiAnalyzer(api_key="").analyze("Totholz", [], ""))
    assert exc.value.status_code == 503


def test_gemini_request_contains_photo_prompt_and_schema(monkeypatch):
    analyzer = GeminiAnalyzer(api_key="test-key", model="gemini-test")
    captured = {}
    expected = raw(description="Totholz in der Krone.")

    async def fake_generate_content(*, model, contents, config):
        captured.update(model=model, contents=contents, config=config)
        return SimpleNamespace(parsed=None, text=expected.model_dump_json())

    monkeypatch.setattr(analyzer._client.aio.models, "generate_content", fake_generate_content)
    from app.gemini import ImageInput

    result = asyncio.run(analyzer.analyze("Totholz", [ImageInput(JPEG, "image/jpeg")], "Linde"))

    assert result == expected
    assert captured["model"] == "gemini-test"
    assert captured["contents"][0].inline_data.mime_type == "image/jpeg"
    assert "Totholz" in captured["contents"][-1] and "Linde" in captured["contents"][-1]
    assert captured["config"].response_schema is RawSuggestion
    assert "fungalFruitingBody" in captured["config"].system_instruction


def test_uses_v1beta_where_model_aliases_exist():
    analyzer = GeminiAnalyzer(api_key="test-key")
    assert analyzer._client._api_client._http_options.api_version == "v1beta"


def test_pick_flash_model_prefers_newest_stable_general_flash():
    from app.gemini import pick_flash_model

    models = [
        ("models/gemini-2.5-flash", ["generateContent"]),
        ("models/gemini-3.6-flash", ["generateContent", "countTokens"]),
        ("models/gemini-3.7-flash-preview", ["generateContent"]),
        ("models/gemini-3.6-flash-lite", ["generateContent"]),
        ("models/gemini-3.6-flash-tts", ["generateContent"]),
        ("models/gemini-flash-latest", ["generateContent"]),
        ("models/text-embedding-004", ["embedContent"]),
    ]
    assert pick_flash_model(models) == "gemini-3.6-flash"
    assert pick_flash_model([("models/gemini-3.7-flash-preview", ["generateContent"])]) == "gemini-3.7-flash-preview"
    assert pick_flash_model([("models/text-embedding-004", ["embedContent"])]) is None


def test_unknown_model_falls_back_to_an_available_flash_model(monkeypatch):
    from google.genai import errors

    from app.gemini import ImageInput

    analyzer = GeminiAnalyzer(api_key="test-key", model="gemini-flash-latest")
    used_models = []
    expected = raw(description="ok")

    async def fake_generate_content(*, model, contents, config):
        used_models.append(model)
        if model == "gemini-flash-latest":
            raise errors.ClientError(404, {"error": {"code": 404, "message": "not found", "status": "NOT_FOUND"}})
        return SimpleNamespace(parsed=expected, text=None)

    class Pager:
        def __init__(self):
            self.items = [SimpleNamespace(name="models/gemini-3.6-flash", supported_actions=["generateContent"])]

        def __aiter__(self):
            async def gen():
                for item in self.items:
                    yield item
            return gen()

    async def fake_list(**_):
        return Pager()

    monkeypatch.setattr(analyzer._client.aio.models, "generate_content", fake_generate_content)
    monkeypatch.setattr(analyzer._client.aio.models, "list", fake_list)

    assert asyncio.run(analyzer.analyze("Totholz", [ImageInput(JPEG, "image/jpeg")], "")) == expected
    assert used_models == ["gemini-flash-latest", "gemini-3.6-flash"]
    assert analyzer.model == "gemini-3.6-flash"


def test_overloaded_model_is_retried_then_replaced(monkeypatch):
    from google.genai import errors

    from app import gemini
    from app.gemini import ImageInput

    monkeypatch.setattr(gemini, "RETRY_BASE_SECONDS", 0)
    analyzer = GeminiAnalyzer(api_key="test-key", model="gemini-3.6-flash")
    used_models = []
    expected = raw(description="ok")

    async def fake_generate_content(*, model, contents, config):
        used_models.append(model)
        if model == "gemini-3.6-flash":
            raise errors.ServerError(503, {"error": {"code": 503, "message": "high demand", "status": "UNAVAILABLE"}})
        return SimpleNamespace(parsed=expected, text=None)

    class Pager:
        def __aiter__(self):
            async def gen():
                for name in ["models/gemini-3.6-flash", "models/gemini-3.6-flash-lite"]:
                    yield SimpleNamespace(name=name, supported_actions=["generateContent"])
            return gen()

    async def fake_list(**_):
        return Pager()

    monkeypatch.setattr(analyzer._client.aio.models, "generate_content", fake_generate_content)
    monkeypatch.setattr(analyzer._client.aio.models, "list", fake_list)

    assert asyncio.run(analyzer.analyze("Totholz", [ImageInput(JPEG, "image/jpeg")], "")) == expected
    assert used_models == ["gemini-3.6-flash"] * 3 + ["gemini-3.6-flash-lite"]


def test_overload_without_alternative_returns_503(monkeypatch):
    from google.genai import errors

    from app import gemini

    monkeypatch.setattr(gemini, "RETRY_BASE_SECONDS", 0)
    analyzer = GeminiAnalyzer(api_key="test-key", model="gemini-3.6-flash")

    async def fake_generate_content(*, model, contents, config):
        raise errors.ServerError(503, {"error": {"code": 503, "message": "high demand", "status": "UNAVAILABLE"}})

    class Pager:
        def __aiter__(self):
            async def gen():
                if False:
                    yield None
            return gen()

    async def fake_list(**_):
        return Pager()

    monkeypatch.setattr(analyzer._client.aio.models, "generate_content", fake_generate_content)
    monkeypatch.setattr(analyzer._client.aio.models, "list", fake_list)

    with pytest.raises(AnalyzerError) as exc:
        asyncio.run(analyzer.analyze("Totholz", [], ""))
    assert exc.value.status_code == 503
    assert "überlastet" in exc.value.message



# --- Neuer Baum ----------------------------------------------------------------------------------

def raw_tree(**overrides):
    from app.models import RawTreeSuggestion

    base = dict(
        species="",
        speciesCertainty="unklar",
        number=0,
        treeSizeMeters=0,
        treeSizeEstimated=False,
        crownDiameterMeters=0,
        crownDiameterEstimated=False,
        numberOfTrunks=0,
        trunkDiametersCm=[],
        trafficSafetyExpectation="unklar",
        hints=[],
    )
    base.update(overrides)
    return RawTreeSuggestion(**base)


def test_sanitize_tree_keeps_plausible_values():
    from app.sanitize import sanitize_tree

    tree = sanitize_tree(
        raw_tree(
            species=" Spitzahorn (Acer platanoides) ",
            speciesCertainty="diktiert",
            number=17,
            treeSizeMeters=14.04,
            treeSizeEstimated=True,
            crownDiameterMeters=500,
            crownDiameterEstimated=True,
            numberOfTrunks=2,
            trunkDiametersCm=[45, 38, 0, 30, 20],
            trafficSafetyExpectation="Höher",
        )
    )
    assert tree.species == "Spitzahorn (Acer platanoides)"
    assert tree.number == 17
    assert tree.treeSizeMeters == 14.0 and tree.treeSizeEstimated
    assert tree.crownDiameterMeters is None and not tree.crownDiameterEstimated
    assert tree.numberOfTrunks == 2
    assert tree.trunkDiametersCm == [45, 38, 30]
    assert tree.trafficSafetyExpectation == "Höher"


def test_sanitize_tree_leaves_unknown_values_empty():
    from app.sanitize import sanitize_tree

    tree = sanitize_tree(raw_tree(speciesCertainty="vermutet"))
    assert tree.species is None and tree.speciesCertainty == "unklar"
    assert tree.number is None and tree.numberOfTrunks is None and tree.trafficSafetyExpectation is None


def test_analyze_tree_endpoint(client_with):
    client, fake = client_with(raw_tree(species="Winterlinde (Tilia cordata)", speciesCertainty="vermutet", hints=["Höhe geschätzt."]))
    response = client.post(
        "/analyze-tree",
        data={"transcript": "Linde, Umfang 1,20 Meter", "areaContext": "Stadtpark"},
        files=[("images", ("baum.jpg", JPEG, "image/jpeg"))],
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["suggestion"]["species"] == "Winterlinde (Tilia cordata)"
    assert body["hints"] == ["Höhe geschätzt."]
    assert fake.calls[0][0] == "Linde, Umfang 1,20 Meter" and fake.calls[0][2] == "Stadtpark"
    assert client.post("/analyze-tree", data={"transcript": " "}).status_code == 400


def test_gemini_tree_request_uses_tree_schema(monkeypatch):
    from app.models import RawTreeSuggestion

    analyzer = GeminiAnalyzer(api_key="test-key", model="gemini-test")
    captured = {}
    expected = raw_tree(species="Stieleiche (Quercus robur)")

    async def fake_generate_content(*, model, contents, config):
        captured.update(contents=contents, config=config)
        return SimpleNamespace(parsed=None, text=expected.model_dump_json())

    monkeypatch.setattr(analyzer._client.aio.models, "generate_content", fake_generate_content)
    assert asyncio.run(analyzer.analyze_tree("Eiche", [], "Stadtpark")) == expected
    assert captured["config"].response_schema is RawTreeSuggestion
    assert "Stammdurchmesser nur aus dem Diktat" in captured["config"].system_instruction
    assert "Stadtpark" in captured["contents"][-1]

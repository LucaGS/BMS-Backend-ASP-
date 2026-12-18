"""Bereinigt die Rohantwort der KI, damit nur gültige Werte im Kontrollformular landen."""

from .catalog import DEVELOPMENTAL_STAGES, FINDINGS_BY_AREA, MEASURE_DEADLINES, VITALITY_OPTIONS
from .models import AreaSuggestion, Finding, InspectionSuggestion, RawSuggestion

_AREA_FIELD = {"crown": "crownInspection", "trunk": "trunkInspection", "stemBase": "stemBaseInspection"}
MAX_INTERVAL_MONTHS = 60


def _match(value: str, options: tuple[str, ...]) -> str | None:
    cleaned = value.strip().lower()
    if not cleaned:
        return None
    for option in options:
        if option.lower() == cleaned:
            return option
    return None


def sanitize(raw: RawSuggestion) -> tuple[InspectionSuggestion, list[str]]:
    """Gibt den Vorschlag und die verworfenen Befunde (`bereich.schlüssel`) zurück."""
    areas: dict[str, AreaSuggestion] = {
        "crown": AreaSuggestion(notes=raw.crownNotes.strip()),
        "trunk": AreaSuggestion(notes=raw.trunkNotes.strip()),
        "stemBase": AreaSuggestion(notes=raw.stemBaseNotes.strip()),
    }
    discarded: list[str] = []

    for finding in raw.findings:
        catalog = FINDINGS_BY_AREA.get(finding.area, {})
        key = finding.key.strip()
        if key not in catalog:
            discarded.append(f"{finding.area}.{key}")
            continue
        target = areas[finding.area]
        existing = next((f for f in target.findings if f.key == key), None)
        description = finding.description.strip()
        if existing:
            # Doppelt genannter Befund: Beschreibungen zusammenführen, Quelle auf "beides".
            if description and description not in existing.description:
                existing.description = f"{existing.description}; {description}".strip("; ")
            if existing.source != finding.source:
                existing.source = "beides"
            continue
        target.findings.append(Finding(key=key, label=catalog[key], description=description, source=finding.source))

    vitality = VITALITY_OPTIONS[raw.vitality - 1] if 1 <= raw.vitality <= 5 else None
    interval = raw.newInspectionIntervalMonths if 0 < raw.newInspectionIntervalMonths <= MAX_INTERVAL_MONTHS else None
    measures = [m.strip() for m in raw.suggestedMeasures if m.strip()]
    deadline = _match(raw.measureDeadline, MEASURE_DEADLINES) if measures else None

    suggestion = InspectionSuggestion(
        isSafeForTraffic={"ja": True, "nein": False}.get(raw.isSafeForTraffic),
        developmentalStage=_match(raw.developmentalStage, DEVELOPMENTAL_STAGES),
        vitality=vitality,
        description=raw.description.strip(),
        newInspectionIntervall=interval,
        measureDeadline=deadline,
        suggestedMeasures=list(dict.fromkeys(measures)),
        **{_AREA_FIELD[area]: value for area, value in areas.items()},
    )
    return suggestion, discarded

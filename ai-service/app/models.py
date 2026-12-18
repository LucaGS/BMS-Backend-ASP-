"""Datenmodelle: Rohantwort von Gemini und bereinigte Antwort an das Backend."""

from typing import Literal

from pydantic import BaseModel, Field

Area = Literal["crown", "trunk", "stemBase"]
Source = Literal["foto", "sprache", "beides"]


# --- Rohantwort, wie Gemini sie per Structured Output liefert --------------------------------

class RawFinding(BaseModel):
    area: Area = Field(description="Bereich des Baums: crown, trunk oder stemBase.")
    key: str = Field(description="Schlüssel des Befunds exakt aus dem Katalog des Bereichs.")
    description: str = Field(description="Kurze Beschreibung auf Deutsch, z. B. Lage und Ausmaß. Leer, wenn nichts Konkretes bekannt ist.")
    source: Source = Field(description="Woher der Befund stammt: foto, sprache oder beides.")


class RawSuggestion(BaseModel):
    findings: list[RawFinding] = Field(description="Alle erkannten Befunde. Nur Befunde aus dem Katalog.")
    crownNotes: str = Field(description="Bemerkungen zur Krone, die in keinen Katalogbefund passen. Sonst leer.")
    trunkNotes: str = Field(description="Bemerkungen zum Stamm, die in keinen Katalogbefund passen. Sonst leer.")
    stemBaseNotes: str = Field(description="Bemerkungen zum Stammfuß, die in keinen Katalogbefund passen. Sonst leer.")
    description: str = Field(description="Zusammenfassender Befundtext für das Kontrollprotokoll, sachlich, 1 bis 4 Sätze.")
    developmentalStage: str = Field(description="Jugendphase, Reifungsphase oder Alterungsphase. Leer, wenn nicht erkennbar.")
    vitality: int = Field(description="Vitalitätsstufe 1 bis 5 (1 = ohne Schadensmerkmale, 5 = abgestorben). 0, wenn nicht beurteilbar.")
    isSafeForTraffic: Literal["ja", "nein", "unklar"] = Field(description="Nur ja oder nein, wenn das Diktat es ausdrücklich sagt. Sonst unklar.")
    suggestedMeasures: list[str] = Field(description="Vorgeschlagene Maßnahmen, möglichst aus der Standardliste.")
    measureDeadline: str = Field(description="Ausführungsfrist aus der erlaubten Liste. Leer, wenn keine Maßnahme oder unklar.")
    newInspectionIntervalMonths: int = Field(description="Kontrollintervall in Monaten, nur wenn diktiert. Sonst 0.")
    hints: list[str] = Field(description="Kurze Hinweise an den Kontrolleur, z. B. was auf dem Foto nicht beurteilbar war.")


# --- Bereinigte Antwort an das Backend ----------------------------------------------------------

class Finding(BaseModel):
    key: str
    label: str
    description: str
    source: Source


class AreaSuggestion(BaseModel):
    notes: str = ""
    findings: list[Finding] = Field(default_factory=list)


class InspectionSuggestion(BaseModel):
    """Vorschlag für das Kontrollformular. Felder mit None hat die KI nicht beurteilt."""

    isSafeForTraffic: bool | None = None
    developmentalStage: str | None = None
    vitality: str | None = None
    description: str = ""
    newInspectionIntervall: int | None = None
    measureDeadline: str | None = None
    suggestedMeasures: list[str] = Field(default_factory=list)
    crownInspection: AreaSuggestion = Field(default_factory=AreaSuggestion)
    trunkInspection: AreaSuggestion = Field(default_factory=AreaSuggestion)
    stemBaseInspection: AreaSuggestion = Field(default_factory=AreaSuggestion)


class AnalyzeResponse(BaseModel):
    model: str
    suggestion: InspectionSuggestion
    hints: list[str] = Field(default_factory=list)
    discardedFindings: list[str] = Field(
        default_factory=list,
        description="Befunde, die die KI genannt hat, die aber nicht im Katalog stehen (zur Fehlersuche).",
    )


# --- Neuer Baum ---------------------------------------------------------------------------------

class RawTreeSuggestion(BaseModel):
    species: str = Field(description="Baumart auf Deutsch, botanischer Name in Klammern, z. B. 'Stieleiche (Quercus robur)'. Leer, wenn nicht bestimmbar.")
    speciesCertainty: Literal["diktiert", "sicher", "vermutet", "unklar"] = Field(description="diktiert, wenn genannt; sonst wie sicher die Bestimmung vom Foto ist.")
    number: int = Field(description="Baumnummer, nur wenn diktiert. Sonst 0.")
    treeSizeMeters: float = Field(description="Baumhöhe in Metern. Diktiert oder vom Foto geschätzt. 0, wenn nicht beurteilbar.")
    treeSizeEstimated: bool = Field(description="true, wenn die Höhe vom Foto geschätzt und nicht diktiert ist.")
    crownDiameterMeters: float = Field(description="Kronendurchmesser in Metern. Diktiert oder vom Foto geschätzt. 0, wenn nicht beurteilbar.")
    crownDiameterEstimated: bool = Field(description="true, wenn der Kronendurchmesser geschätzt ist.")
    numberOfTrunks: int = Field(description="Anzahl Stämme. Diktiert oder auf dem Foto klar erkennbar. 0, wenn unklar.")
    trunkDiametersCm: list[float] = Field(description="Stammdurchmesser in Zentimetern, höchstens 3, NUR wenn diktiert (Umfang in cm durch 3,14 teilen). Sonst leer.")
    trafficSafetyExpectation: Literal["Keine", "Höher", "Niedriger", "unklar"] = Field(description="Sicherheitserwartung des Verkehrs. Nur wenn diktiert oder eindeutig (Baum direkt an Straße/Gehweg/Spielplatz = Höher). Sonst unklar.")
    hints: list[str] = Field(description="Kurze Hinweise an den Kontrolleur, z. B. welche Werte geschätzt sind.")


class TreeSuggestion(BaseModel):
    """Vorschlag für das Formular 'Baum anlegen'. None = nicht beurteilt."""

    species: str | None = None
    speciesCertainty: str = "unklar"
    number: int | None = None
    treeSizeMeters: float | None = None
    treeSizeEstimated: bool = False
    crownDiameterMeters: float | None = None
    crownDiameterEstimated: bool = False
    numberOfTrunks: int | None = None
    trunkDiametersCm: list[float] = Field(default_factory=list)
    trafficSafetyExpectation: str | None = None


class AnalyzeTreeResponse(BaseModel):
    model: str
    suggestion: TreeSuggestion
    hints: list[str] = Field(default_factory=list)

"""Befundkatalog, abgeleitet aus dem Kontrollmodell (Backend-Entities und Frontend-Formular).

Die Schlüssel entsprechen den bool-Feldern in CrownInspection, TrunkInspection und
StemBaseInspection (camelCase wie im JSON der API). Wird ein Befund im Backend ergänzt,
muss er hier nachgetragen werden.
"""

from typing import Final

CROWN_FINDINGS: Final[dict[str, str]] = {
    "abioticDisturbance": "Abiotische Störung",
    "dying": "Absterbend",
    "overloadedBranchOrCrown": "Überlastete Krone/Ast",
    "branchBreak": "Astbruch",
    "branchBreakWound": "Astbruchwunde",
    "pruningWound": "Schnittwunde",
    "exudation": "Exsudation",
    "treeInGroup": "Baum in Gruppe",
    "treeIsDead": "Baum tot",
    "foreignVegetation": "Fremdbewuchs",
    "bioticDisturbance": "Biotische Störung",
    "lightningDamage": "Blitzschaden",
    "deformed": "Verformt",
    "compressionFork": "Druckzwiesel",
    "dryBranches": "Trockenäste",
    "includedBark": "Eingewachsene Rinde",
    "oneSidedCrown": "Einseitige Krone",
    "foreignObject": "Fremdkörper",
    "topped": "Kappung",
    "habitatStructure": "Habitatstruktur",
    "resinFlow": "Harzfluss",
    "cavity": "Höhlung",
    "competingBranch": "Konkurrenzast",
    "competingTree": "Konkurrenzbaum",
    "canker": "Krebs",
    "crownSecured": "Krone gesichert",
    "longitudinalCrack": "Längsriss",
    "clearanceProfile2_50m": "Lichtraumprofil 2,50 m",
    "clearanceProfile4_50m": "Lichtraumprofil 4,50 m",
    "burl": "Maserknolle/Burl",
    "openDecay": "Offene Fäule",
    "withoutLeaderShoot": "Ohne Leittrieb",
    "fungalFruitingBody": "Fruchtkörper",
    "rubbingBranches": "Reibende Äste",
    "slimeFlux": "Schleimfluss",
    "secondaryCrowns": "Sekundärkronen",
    "woodpeckerHole": "Spechthöhle",
    "compressionDamage": "Druckschäden",
    "torsionCrack": "Torsionsriss",
    "deadwood": "Totholz",
    "widowmakerBranch": "Störerast/Widowmaker",
    "unfavorableCrownDevelopment": "Ungünstige Kronenentwicklung",
    "graftPoint": "Veredlungsstelle",
    "utilityLineConflict": "Konflikt mit Leitung",
    "topDieback": "Spitzendürre",
    "wound": "Wunde",
    "woundWithCallusRidge": "Wunde mit Kallusrand",
    "woundCallusClosed": "Wunde geschlossen",
    "tensionFork": "Zugzwiesel",
    "forkedCrown": "Gabelkrone",
    "forkCrack": "Zwieselriss",
}

TRUNK_FINDINGS: Final[dict[str, str]] = {
    "abioticDisturbance": "Abiotische Störung",
    "branchBreakWound": "Astbruchwunde",
    "pruningWound": "Schnittwunde",
    "exudation": "Exsudation",
    "treeRemoved": "Baum entfernt",
    "bulgeOrSwelling": "Beule/Schwellung",
    "foreignVegetation": "Fremdbewuchs",
    "bioticDisturbance": "Biotische Störung",
    "lightningDamage": "Blitzschaden",
    "leavesBrokenOff": "Blatt-/Nadelbruch",
    "deformed": "Verformt",
    "spiralGrain": "Drehwuchs",
    "compressionFork": "Druckzwiesel",
    "includedBark": "Eingewachsene Rinde",
    "foreignObject": "Fremdkörper",
    "topped": "Kappung",
    "habitatStructures": "Habitatstrukturen",
    "resinFlow": "Harzfluss",
    "cavity": "Höhlung",
    "canker": "Krebs",
    "longitudinalCrack": "Längsriss",
    "mowingDamage": "Mahdschäden",
    "burl": "Maserknolle/Burl",
    "openDecay": "Offene Fäule",
    "fungalFruitingBody": "Fruchtkörper",
    "leaning": "Geneigt",
    "slimeFlux": "Schleimfluss",
    "secondaryRadialGrowthMissing": "Sekundäres Dickenwachstum fehlt",
    "woodpeckerHole": "Spechthöhle",
    "compressionDamage": "Druckschäden",
    "torsionCrack": "Torsionsriss",
    "deadwood": "Totholz",
    "widowmakerBranch": "Störerast/Widowmaker",
    "graftPoint": "Veredlungsstelle",
    "supplyShadow": "Versorgungsschatten",
    "wobbles": "Wackelt",
    "wound": "Wunde",
    "woundCallusRidge": "Wunde mit Kallusrand",
    "woundCallusClosed": "Wunde geschlossen",
    "tensionFork": "Zugzwiesel",
    "forkedTrunk": "Gabelstamm",
    "forkCrack": "Zwieselriss",
}

STEM_BASE_FINDINGS: Final[dict[str, str]] = {
    "excavation": "Freilegung",
    "adventitiousRootFormation": "Adventivwurzelbildung",
    "exudation": "Exsudation",
    "structuresAtStemBase": "Strukturen am Stammfuß",
    "structuresNearTree": "Strukturen in der Nähe",
    "bulgeOrSwelling": "Beule/Schwellung",
    "foreignVegetation": "Fremdbewuchs",
    "boreDust": "Bohrmehl",
    "bottleneck": "Engstelle",
    "foreignObject": "Fremdkörper",
    "habitatStructures": "Habitatstrukturen",
    "treeOnSlope": "Baum am Hang",
    "resinFlow": "Harzfluss",
    "cavity": "Höhlung",
    "canker": "Krebs",
    "openDecay": "Offene Fäule",
    "fungalFruitingBody": "Fruchtkörper",
    "slimeFlux": "Schleimfluss",
    "stemBaseThickened": "Stammfuß verdickt",
    "compressionDamage": "Druckschäden",
    "overfilled": "Aufgefüllt",
    "graftPoint": "Veredlungsstelle",
    "girdlingRoot": "Würgewurzel",
    "rootDamage": "Wurzelschäden",
}
FINDINGS_BY_AREA: Final[dict[str, dict[str, str]]] = {
    "crown": CROWN_FINDINGS,
    "trunk": TRUNK_FINDINGS,
    "stemBase": STEM_BASE_FINDINGS,
}

AREA_LABELS: Final[dict[str, str]] = {
    "crown": "Krone",
    "trunk": "Stamm",
    "stemBase": "Stammfuß",
}

# Werte wie im Frontend (entities/inspection/model.ts, inspectionFormConfig.ts).
DEVELOPMENTAL_STAGES: Final[tuple[str, ...]] = ("Jugendphase", "Reifungsphase", "Alterungsphase")

VITALITY_OPTIONS: Final[tuple[str, ...]] = (
    "1 - Ohne Schadensmerkmale",
    "2 - Schwach geschädigt, kränkelnd",
    "3 - Mittelstark geschädigt, krank",
    "4 - Stark geschädigt, sehr krank",
    "5 - Abgestorben",
)

MEASURE_DEADLINES: Final[tuple[str, ...]] = (
    "Sofort",
    "Innerhalb von 4 Wochen",
    "Innerhalb von 3 Monaten",
    "Bis zur nächsten Kontrolle",
)

STANDARD_MEASURES: Final[tuple[str, ...]] = (
    "Totholzentfernung",
    "Kronenpflege",
    "Kronenentlastung",
    "Kronensicherung",
    "Lichtraumprofil herstellen",
    "Fällung",
    "Eingehende Untersuchung",
    "Wiederholte Sichtkontrolle",
)


def catalog_as_prompt_text() -> str:
    """Katalog als kompakte Liste für den Prompt: `bereich.schlüssel = Bezeichnung`."""
    lines: list[str] = []
    for area, findings in FINDINGS_BY_AREA.items():
        lines.append(f"## {AREA_LABELS[area]} (area = \"{area}\")")
        lines.extend(f"- {key}: {label}" for key, label in findings.items())
    return "\n".join(lines)

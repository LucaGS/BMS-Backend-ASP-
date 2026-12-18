"""Systemanweisung und Nutzerprompt für die Auswertung."""

from .catalog import DEVELOPMENTAL_STAGES, MEASURE_DEADLINES, STANDARD_MEASURES, catalog_as_prompt_text

SYSTEM_INSTRUCTION = f"""Du unterstützt eine fachkundige Baumkontrolle nach FLL-Baumkontrollrichtlinie.
Du bekommst Fotos eines Baums und/oder ein diktiertes Protokoll des Kontrolleurs (Spracherkennung,
kann Hörfehler enthalten). Erstelle daraus einen VORSCHLAG für das Kontrollformular. Der Kontrolleur
prüft und bestätigt alles selbst.

Regeln:
- Das Diktat hat Vorrang vor deiner Bildinterpretation. Widerspricht das Foto dem Diktat, folge dem Diktat
  und nenne den Widerspruch in hints.
- Markiere nur Befunde, die im Diktat genannt werden oder auf dem Foto klar sichtbar sind. Im Zweifel
  weglassen und stattdessen in hints erwähnen. Keine Befunde erfinden.
- Verwende für Befunde ausschließlich die Schlüssel aus dem Katalog unten, mit dem passenden Bereich.
  Ordne Diktat-Begriffe sinngemäß zu (z. B. "Pilz am Stammfuß" -> stemBase.fungalFruitingBody,
  "trockene Äste in der Krone" -> crown.dryBranches, "Totholz" -> crown.deadwood).
- Was in keinen Katalogbefund passt, gehört in die Bemerkungen des Bereichs (crownNotes, trunkNotes,
  stemBaseNotes).
- Verkehrssicherheit (isSafeForTraffic) setzt du nur auf ja/nein, wenn der Kontrolleur das ausdrücklich
  sagt. Aus Fotos allein immer "unklar".
- Vitalität und Entwicklungsphase nur angeben, wenn sie diktiert oder auf dem Foto gut beurteilbar sind.
- Maßnahmen möglichst aus dieser Liste wählen: {", ".join(STANDARD_MEASURES)}.
  Eine andere Maßnahme nur, wenn der Kontrolleur sie ausdrücklich nennt.
- Ausführungsfrist (measureDeadline) nur aus: {", ".join(MEASURE_DEADLINES)}.
- Entwicklungsphase (developmentalStage) nur aus: {", ".join(DEVELOPMENTAL_STAGES)}.
- Alle Texte auf Deutsch, sachlich und knapp, im Stil eines Kontrollprotokolls.

Befundkatalog (Schlüssel: Bezeichnung):
{catalog_as_prompt_text()}
"""


def build_user_prompt(transcript: str, tree_context: str, image_count: int) -> str:
    parts = []
    if tree_context:
        parts.append(f"Angaben zum Baum: {tree_context}")
    parts.append(f"Anzahl Fotos: {image_count}")
    if transcript:
        parts.append(f"Diktat des Kontrolleurs:\n\"\"\"\n{transcript}\n\"\"\"")
    else:
        parts.append("Kein Diktat vorhanden, nur die Fotos auswerten.")
    return "\n\n".join(parts)


TREE_SYSTEM_INSTRUCTION = """Du unterstützt einen Baumkontrolleur beim Erfassen eines neuen Baums im Baumkataster.
Du bekommst Fotos des Baums und/oder ein Diktat (Spracherkennung, kann Hörfehler enthalten).
Erstelle daraus einen VORSCHLAG für die Stammdaten. Der Kontrolleur prüft und bestätigt alles selbst.

Regeln:
- Diktierte Werte haben immer Vorrang vor Schätzungen vom Foto.
- Baumart: deutscher Name, botanischer Name in Klammern. Vom Foto nur, wenn Blätter, Rinde oder Wuchs
  es zulassen; sonst speciesCertainty "vermutet" oder "unklar". Hörfehler sinnvoll korrigieren
  (z. B. "Spitz Ahorn" -> Spitzahorn (Acer platanoides)).
- Höhe und Kronendurchmesser darfst du vom Foto grob schätzen (Bezugsgrößen wie Personen, Autos,
  Türen nutzen), dann als geschätzt markieren. Ohne Anhaltspunkte lieber 0.
- Stammdurchmesser nur aus dem Diktat übernehmen, nie vom Foto schätzen. Wird der Umfang genannt,
  Durchmesser = Umfang / 3,14. "BHD" bedeutet Durchmesser in Brusthöhe.
- Mehrstämmig nur, wenn diktiert oder auf dem Foto eindeutig.
- Sicherheitserwartung Verkehr: Höher an Straßen, Gehwegen, Spielplätzen, Parkplätzen;
  Niedriger in wenig besuchten Bereichen; Keine, wenn diktiert. Im Zweifel "unklar".
- Hinweise kurz auf Deutsch, z. B. welche Werte geschätzt sind und was der Kontrolleur nachmessen sollte.
"""


def build_tree_user_prompt(transcript: str, area_context: str, image_count: int) -> str:
    parts = []
    if area_context:
        parts.append(f"Grünfläche: {area_context}")
    parts.append(f"Anzahl Fotos: {image_count}")
    if transcript:
        parts.append(f"Diktat des Kontrolleurs:\n\"\"\"\n{transcript}\n\"\"\"")
    else:
        parts.append("Kein Diktat vorhanden, nur die Fotos auswerten.")
    return "\n\n".join(parts)

#!/usr/bin/env python3
"""Phase 4 — Anki .apkg Builder.

Inlines ``templates/styles.css`` into each ``genanki.Model(css=...)`` and
inlines ``templates/shared_fretboard.js`` into each card template's
``<script>`` tag, then compiles ``data/fretboard_data.json`` + the 37
normalized MP3s from ``assets/processed_audio/`` into
``dist/electric_guitar_fretboard.apkg``.

Run:  python scripts/03_build_apkg.py
"""

from __future__ import annotations

import json
from pathlib import Path

import genanki

ROOT = Path(__file__).resolve().parents[1]
DATA_PATH = ROOT / "data" / "fretboard_data.json"
TEMPLATES_DIR = ROOT / "templates"
AUDIO_DIR = ROOT / "assets" / "processed_audio"
DIST_PATH = ROOT / "dist" / "electric_guitar_fretboard.apkg"

# Hardcoded deterministic IDs so re-importing updates cards cleanly.
NECK_TO_NOTE_MODEL_ID = 1784392101
NOTE_TO_NECK_MODEL_ID = 1784392102
NECK_TO_NOTE_DECK_ID = 1849203101
NOTE_TO_NECK_DECK_ID = 1849203102

SUBDECK_NECK_TO_NOTE = "Electric Guitar Fretboard::1. Neck to Note"
SUBDECK_NOTE_TO_NECK = "Electric Guitar Fretboard::2. Note to Neck"

FIELD_NAMES = [
    "PositionId",
    "FretOrder",
    "StringNumber",
    "StringName",
    "StringOrdinal",
    "Fret",
    "FretQualifier",
    "MidiNote",
    "FrequencyHz",
    "PitchClassIndex",
    "NoteDisplay",
    "ScientificPitch",
    "OctaveNeighborsJson",
    "AudioFile",
    "AudioTag",
]

STYLES_MARKER = "<!--GF:STYLES-->"
JS_MARKER = "<!--GF:SHARED_JS-->"


class DeterministicNote(genanki.Note):
    """genanki.Note whose GUID is pinned via ``genanki.guid_for``."""

    def __init__(self, model, fields, tags, guid):
        super().__init__(model=model, fields=fields, tags=tags, guid=guid)


def load_template(filename: str, js_text: str, *, expect_audio_tag: bool) -> str:
    """Read an HTML template, strip STYLES marker (CSS lives in Model.css),
    and inline shared_fretboard.js at the JS marker."""
    raw = (TEMPLATES_DIR / filename).read_text(encoding="utf-8")
    if STYLES_MARKER not in raw:
        raise ValueError(f"{filename} missing {STYLES_MARKER}")
    if JS_MARKER not in raw:
        raise ValueError(f"{filename} missing {JS_MARKER}")

    has_audio_tag = "{{AudioTag}}" in raw
    if expect_audio_tag and not has_audio_tag:
        raise ValueError(f"Back template {filename} must contain {{{{AudioTag}}}}")
    if not expect_audio_tag and has_audio_tag:
        raise ValueError(f"Front template {filename} must NOT contain {{{{AudioTag}}}}")

    rendered = raw.replace(f"  {STYLES_MARKER}\n", "").replace(STYLES_MARKER, "")
    rendered = rendered.replace(JS_MARKER, f"<script>\n{js_text}\n</script>")
    return rendered


def build_models(css_text: str, js_text: str) -> tuple[genanki.Model, genanki.Model]:
    fields = [{"name": name} for name in FIELD_NAMES]

    neck_to_note_front = load_template("neck_to_note_front.html", js_text, expect_audio_tag=False)
    neck_to_note_back = load_template("neck_to_note_back.html", js_text, expect_audio_tag=True)
    note_to_neck_front = load_template("note_to_neck_front.html", js_text, expect_audio_tag=True)
    note_to_neck_back = load_template("note_to_neck_back.html", js_text, expect_audio_tag=True)

    model_neck_to_note = genanki.Model(
        NECK_TO_NOTE_MODEL_ID,
        "GuitarFretboardNeckToNote",
        fields=fields,
        templates=[
            {
                "name": "Neck to Note",
                "qfmt": neck_to_note_front,
                "afmt": neck_to_note_back,
            }
        ],
        css=css_text,
        sort_field_index=1,
    )

    model_note_to_neck = genanki.Model(
        NOTE_TO_NECK_MODEL_ID,
        "GuitarFretboardNoteToNeck",
        fields=fields,
        templates=[
            {
                "name": "Note to Neck",
                "qfmt": note_to_neck_front,
                "afmt": note_to_neck_back,
            }
        ],
        css=css_text,
        sort_field_index=1,
    )

    return model_neck_to_note, model_note_to_neck


def build_apkg(out_path: Path = DIST_PATH) -> Path:
    dataset = json.loads(DATA_PATH.read_text(encoding="utf-8"))
    positions = sorted(dataset["positions"], key=lambda item: int(item["FretOrder"]))
    if len(positions) != 78:
        raise ValueError(f"Expected 78 positions, found {len(positions)}")

    css_text = (TEMPLATES_DIR / "styles.css").read_text(encoding="utf-8")
    js_text = (TEMPLATES_DIR / "shared_fretboard.js").read_text(encoding="utf-8")
    if "</script>" in js_text.lower():
        raise ValueError("shared_fretboard.js must not contain literal </script>")

    model_n2n, model_n2k = build_models(css_text, js_text)
    deck_n2n = genanki.Deck(NECK_TO_NOTE_DECK_ID, SUBDECK_NECK_TO_NOTE)
    deck_n2k = genanki.Deck(NOTE_TO_NECK_DECK_ID, SUBDECK_NOTE_TO_NECK)

    for item in positions:
        fields = [str(item[name]) for name in FIELD_NAMES]
        tags = list(item["Tags"])
        pid = item["PositionId"]

        deck_n2n.add_note(
            DeterministicNote(
                model=model_n2n,
                fields=fields,
                tags=tags,
                guid=genanki.guid_for("gf_v1", "neck_to_note", pid),
            )
        )
        deck_n2k.add_note(
            DeterministicNote(
                model=model_n2k,
                fields=fields,
                tags=tags,
                guid=genanki.guid_for("gf_v1", "note_to_neck", pid),
            )
        )

    media_files = sorted(AUDIO_DIR.glob("_gtr_m*.mp3"))
    if len(media_files) != 37:
        raise ValueError(f"Expected 37 processed MP3 files in {AUDIO_DIR}, found {len(media_files)}")

    out_path.parent.mkdir(parents=True, exist_ok=True)
    package = genanki.Package(
        [deck_n2n, deck_n2k],
        media_files=[str(p) for p in media_files],
    )
    package.write_to_file(str(out_path))
    return out_path


def main() -> None:
    out = build_apkg()
    print(f"Wrote {out} ({out.stat().st_size:,} bytes)")


if __name__ == "__main__":
    main()

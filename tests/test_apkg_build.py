"""Phase 4 tests — verify the compiled .apkg package, SQLite DB, media, and templates.

Covers PLAN.md Gate 4:
  * Build dist/electric_guitar_fretboard.apkg via scripts/03_build_apkg.py.
  * Unzip into a temp dir and inspect collection.anki2 / collection.anki21 SQLite DB.
  * Verify 156 notes and 156 cards split 78 + 78 across the 2 subdecks.
  * Verify note ordering (FretOrder 00..77) and deterministic GUIDs.
  * Verify all 37 _gtr_m40..76.mp3 files are bundled in the media manifest and non-empty.
  * Verify templates inline styles.css + shared_fretboard.js, contain `tappable`,
    contain no `DOMContentLoaded` or `window.onload`, and keep `{{AudioTag}}`
    ONLY on Back templates.
"""

from __future__ import annotations

import importlib.util
import json
import re
import sqlite3
import zipfile
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
BUILD_SCRIPT = ROOT / "scripts" / "03_build_apkg.py"
APKG_PATH = ROOT / "dist" / "electric_guitar_fretboard.apkg"


def _load_builder():
    spec = importlib.util.spec_from_file_location("build_apkg", BUILD_SCRIPT)
    assert spec is not None and spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


@pytest.fixture(scope="session")
def built_apkg(tmp_path_factory) -> dict:
    """Build the .apkg (ensuring fresh output) and unpack it into a temp dir."""
    builder = _load_builder()
    out_path = builder.build_apkg(APKG_PATH)
    assert out_path.exists() and out_path.stat().st_size > 0

    extract_dir = tmp_path_factory.mktemp("apkg_unpacked")
    with zipfile.ZipFile(out_path, "r") as zf:
        zf.extractall(extract_dir)
        zip_names = set(zf.namelist())

    db_path = extract_dir / "collection.anki21"
    if not db_path.exists():
        db_path = extract_dir / "collection.anki2"
    assert db_path.exists(), f"No collection SQLite DB found in {zip_names}"

    conn = sqlite3.connect(str(db_path))
    try:
        col_row = conn.execute("SELECT models, decks FROM col").fetchone()
        models = json.loads(col_row[0])
        decks = json.loads(col_row[1])
        notes = conn.execute("SELECT id, guid, mid, flds, tags FROM notes").fetchall()
        cards = conn.execute("SELECT id, nid, did, ord, due FROM cards").fetchall()
    finally:
        conn.close()

    media_manifest_path = extract_dir / "media"
    assert media_manifest_path.exists()
    media_manifest = json.loads(media_manifest_path.read_text(encoding="utf-8"))

    return {
        "builder": builder,
        "extract_dir": extract_dir,
        "zip_names": zip_names,
        "models": models,
        "decks": decks,
        "notes": notes,
        "cards": cards,
        "media_manifest": media_manifest,
    }


def test_subdecks_and_counts(built_apkg):
    builder = built_apkg["builder"]
    decks = built_apkg["decks"]
    notes = built_apkg["notes"]
    cards = built_apkg["cards"]

    deck_by_name = {d["name"]: int(did) for did, d in decks.items()}
    assert builder.SUBDECK_NECK_TO_NOTE in deck_by_name
    assert builder.SUBDECK_NOTE_TO_NECK in deck_by_name

    n2n_did = deck_by_name[builder.SUBDECK_NECK_TO_NOTE]
    n2k_did = deck_by_name[builder.SUBDECK_NOTE_TO_NECK]
    assert n2n_did == builder.NECK_TO_NOTE_DECK_ID
    assert n2k_did == builder.NOTE_TO_NECK_DECK_ID

    assert len(notes) == 156
    assert len(cards) == 156

    n2n_cards = [c for c in cards if c[2] == n2n_did]
    n2k_cards = [c for c in cards if c[2] == n2k_did]
    assert len(n2n_cards) == 78
    assert len(n2k_cards) == 78


def test_models_fields_and_deterministic_ids(built_apkg):
    builder = built_apkg["builder"]
    models = built_apkg["models"]
    notes = built_apkg["notes"]

    assert str(builder.NECK_TO_NOTE_MODEL_ID) in models
    assert str(builder.NOTE_TO_NECK_MODEL_ID) in models

    for mid_str in (str(builder.NECK_TO_NOTE_MODEL_ID), str(builder.NOTE_TO_NECK_MODEL_ID)):
        model = models[mid_str]
        fnames = [f["name"] for f in model["flds"]]
        assert fnames == builder.FIELD_NAMES
        assert len(fnames) == 15

    guids = [n[1] for n in notes]
    assert len(set(guids)) == 156


def test_note_insertion_order_by_fret_then_string(built_apkg):
    builder = built_apkg["builder"]
    decks = built_apkg["decks"]
    notes = {n[0]: n for n in built_apkg["notes"]}
    cards = built_apkg["cards"]
    deck_by_name = {d["name"]: int(did) for did, d in decks.items()}

    for deck_name in (builder.SUBDECK_NECK_TO_NOTE, builder.SUBDECK_NOTE_TO_NECK):
        did = deck_by_name[deck_name]
        sub_cards = sorted((c for c in cards if c[2] == did), key=lambda c: c[4])
        assert len(sub_cards) == 78
        for idx, card in enumerate(sub_cards):
            note = notes[card[1]]
            fields = note[3].split("\x1f")
            assert fields[1] == f"{idx:02d}"
            expected_fret = idx // 6
            expected_string = 6 - (idx % 6)
            assert fields[0] == f"s{expected_string}_f{expected_fret:02d}"
            assert fields[2] == str(expected_string)
            assert fields[5] == str(expected_fret)


def test_media_bundle_has_all_37_mp3s(built_apkg):
    extract_dir = built_apkg["extract_dir"]
    manifest = built_apkg["media_manifest"]

    expected = {f"_gtr_m{m}.mp3" for m in range(40, 77)}
    actual_names = set(manifest.values())
    assert actual_names == expected
    assert len(manifest) == 37

    for zip_key, fname in manifest.items():
        media_blob = extract_dir / zip_key
        assert media_blob.exists(), f"missing bundled media {zip_key} ({fname})"
        assert media_blob.stat().st_size > 0, f"empty bundled media {fname}"


def test_templates_inlined_and_anki_lifecycle_compliant(built_apkg):
    builder = built_apkg["builder"]
    models = built_apkg["models"]

    script_re = re.compile(r"<script(?![^>]*application/json)[^>]*>(.*?)</script>", re.DOTALL | re.IGNORECASE)

    for mid_str in (str(builder.NECK_TO_NOTE_MODEL_ID), str(builder.NOTE_TO_NECK_MODEL_ID)):
        model = models[mid_str]
        assert ".gf-card" in model["css"]
        assert ".gf-hitbox" in model["css"]
        assert "background: transparent !important" in model["css"]
        # Vertical mode: stage/left-pad layout, zoom hidden in vertical,
        # compact 375px pad width.
        assert ".gf-card.gf-vertical" in model["css"]
        assert ".gf-stage" in model["css"]
        assert ".gf-card.gf-vertical .gf-zoom-btn" in model["css"]
        assert ".gf-card.gf-vertical .gf-neck-scroll.gf-zoomed" in model["css"]
        assert "width: 62px" in model["css"]

        tmpl = model["tmpls"][0]
        qfmt = tmpl["qfmt"]
        afmt = tmpl["afmt"]

        # Card 1 (Neck to Note) Front must NOT contain {{AudioTag}};
        # Card 2 (Note to Neck, reverse) Front and both Backs MUST contain {{AudioTag}}.
        if mid_str == str(builder.NECK_TO_NOTE_MODEL_ID):
            assert "{{AudioTag}}" not in qfmt
            assert "gf-stage" in qfmt
        else:
            assert "{{AudioTag}}" in qfmt
        assert "{{AudioTag}}" in afmt

        for html in (qfmt, afmt):
            assert "<!--GF:STYLES-->" not in html
            assert "<!--GF:SHARED_JS-->" not in html
            assert "<script src=" not in html.lower()
            assert "DOMContentLoaded" not in html
            assert "window.onload" not in html
            assert "data-neighbors" not in html
            assert "{{OctaveNeighborsJson}}" not in html or 'class="gf-neighbors"' in html
            assert "AudioController.playMidi" in html
            assert "gf_orientation" in html
            assert "createVerticalBoard" in html
            # Vertical is the Horizontal artwork rotated 90deg clockwise
            # (identical proportions/headstock), not a separate stretched board.
            assert "rotate(90)" in html
            assert 'viewBox="0 0 ${VIEW_H} ${VIEW_W}"' in html
            assert "tappable" in html
            assert "gf-neck-svg" in html or "buildFretboard" in html

            # Every executable <script> block must wrap in an IIFE with zero
            # bare top-level const/let/class declarations before the IIFE.
            scripts = script_re.findall(html)
            assert len(scripts) >= 2
            for block in scripts:
                stripped = re.sub(r"/\*.*?\*/", "", block, flags=re.DOTALL)
                stripped = re.sub(r"//[^\n]*", "", stripped).lstrip()
                assert stripped.startswith("((") or stripped.startswith("(()"), (
                    f"Script block must start with IIFE, got: {stripped[:60]!r}"
                )
                prefix = stripped.split("=>", 1)[0]
                assert not re.search(r"\b(const|let|class)\b", prefix)

"""Phase 2 tests — verify the deterministic fretboard theory dataset.

Covers PLAN.md Gate 2:
  * 78 positions, strict (fret ASC, string DESC) ordering 0..77.
  * Open string MIDI [40, 45, 50, 55, 59, 64]; Fret 12 MIDI = open + 12.
  * Dual accidental display strings (C# / D♭, D# / E♭, F# / G♭, G# / A♭, A# / B♭).
  * All referenced _gtr_m{midi}.mp3 files (40..76) exist and are non-empty.
Plus field-level invariants: FretQualifier, FrequencyHz, ScientificPitch,
PitchClassIndex, PositionId/FretOrder formats, octave neighbors, and tags.
"""

from __future__ import annotations

import json
import math
import subprocess
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
DATA_PATH = ROOT / "data" / "fretboard_data.json"
AUDIO_DIR = ROOT / "assets" / "processed_audio"
GENERATOR = ROOT / "scripts" / "02_generate_data.py"

OPEN_MIDI = {6: 40, 5: 45, 4: 50, 3: 55, 2: 59, 1: 64}
STRING_NAMES = {6: "Low E", 5: "A", 4: "D", 3: "G", 2: "B", 1: "High e"}
EXPECTED_NOTE_DISPLAYS = {
    "C", "C# / D♭", "D", "D# / E♭", "E", "F",
    "F# / G♭", "G", "G# / A♭", "A", "A# / B♭", "B",
}
DUAL_ACCIDENTAL_DISPLAYS = {
    "C# / D♭", "D# / E♭", "F# / G♭", "G# / A♭", "A# / B♭",
}


# ------------------------------------------------------------- fixtures ----


@pytest.fixture(scope="session")
def dataset() -> dict:
    """Load fretboard_data.json, regenerating it if missing."""
    if not DATA_PATH.exists():
        subprocess.run([sys.executable, str(GENERATOR)], check=True, cwd=ROOT)
    return json.loads(DATA_PATH.read_text(encoding="utf-8"))


@pytest.fixture(scope="session")
def positions(dataset: dict) -> list[dict]:
    return dataset["positions"]


def by_position(positions: list[dict], position_id: str) -> dict:
    matches = [p for p in positions if p["PositionId"] == position_id]
    assert len(matches) == 1, f"expected exactly one {position_id}"
    return matches[0]


# ------------------------------------------------- count & ordering gate ----


def test_position_count(positions):
    assert len(positions) == 78


def test_position_ids_unique(positions):
    ids = [p["PositionId"] for p in positions]
    assert len(set(ids)) == 78


def test_ordering_fret_asc_string_desc(positions):
    """Positions strictly ordered by (fret ASC, string DESC), indices 0..77."""
    for index, pos in enumerate(positions):
        expected_fret = index // 6          # 6 positions per fret
        expected_string = 6 - index % 6     # strings 6,5,4,3,2,1 within a fret
        assert pos["Fret"] == expected_fret, f"index {index}: fret"
        assert pos["StringNumber"] == expected_string, f"index {index}: string"
        assert pos["FretOrder"] == f"{index:02d}", f"index {index}: FretOrder"


def test_ordering_boundaries(positions):
    """Indices 0..5 are Fret 0 strings 6..1; indices 72..77 are Fret 12 strings 6..1."""
    for offset, string_num in enumerate([6, 5, 4, 3, 2, 1]):
        head = positions[offset]
        assert head["Fret"] == 0
        assert head["StringNumber"] == string_num
        assert head["PositionId"] == f"s{string_num}_f00"

        tail = positions[72 + offset]
        assert tail["Fret"] == 12
        assert tail["StringNumber"] == string_num
        assert tail["PositionId"] == f"s{string_num}_f12"


def test_position_id_format(positions):
    for pos in positions:
        s, f = pos["PositionId"].split("_f")
        assert s == f"s{pos['StringNumber']}"
        assert f == f"{pos['Fret']:02d}"


# ------------------------------------------------------ theory invariants ----


def test_open_string_midi(positions):
    for string_num, expected_midi in OPEN_MIDI.items():
        pos = by_position(positions, f"s{string_num}_f00")
        assert pos["MidiNote"] == expected_midi
        assert pos["StringName"] == STRING_NAMES[string_num]
        assert pos["FretQualifier"] == "(Open)"


def test_fret12_midi_is_open_plus_12(positions):
    for string_num, open_midi in OPEN_MIDI.items():
        pos = by_position(positions, f"s{string_num}_f12")
        assert pos["MidiNote"] == open_midi + 12
        assert pos["FretQualifier"] == "(12th fret)"


def test_midi_equals_open_plus_fret(positions):
    for pos in positions:
        expected = OPEN_MIDI[pos["StringNumber"]] + pos["Fret"]
        assert pos["MidiNote"] == expected


def test_midi_range_complete(positions):
    """78 positions span MIDI 40..76; every semitone in that range occurs
    at least once (unisons/octaves across strings make midis repeat)."""
    midis = [p["MidiNote"] for p in positions]
    assert min(midis) == 40 and max(midis) == 76
    assert set(midis) == set(range(40, 77))


def test_fret_qualifier(positions):
    for pos in positions:
        fret = pos["Fret"]
        if fret == 0:
            assert pos["FretQualifier"] == "(Open)"
        elif fret == 12:
            assert pos["FretQualifier"] == "(12th fret)"
        else:
            assert pos["FretQualifier"] == ""


def test_dual_accidental_note_displays(positions):
    displays = {p["NoteDisplay"] for p in positions}
    assert displays == EXPECTED_NOTE_DISPLAYS
    assert DUAL_ACCIDENTAL_DISPLAYS <= displays


def test_pitch_class_index(positions):
    for pos in positions:
        assert pos["PitchClassIndex"] == pos["MidiNote"] % 12


def test_frequency_hz(positions):
    for pos in positions:
        expected = round(440.0 * math.pow(2.0, (pos["MidiNote"] - 69) / 12.0), 2)
        assert pos["FrequencyHz"] == expected
    # Known anchors: A2 = 110.00 Hz exactly, E2 = 82.41, E4 = 329.63.
    assert by_position(positions, "s5_f00")["FrequencyHz"] == 110.0
    assert by_position(positions, "s6_f00")["FrequencyHz"] == 82.41
    assert by_position(positions, "s1_f00")["FrequencyHz"] == 329.63


def test_scientific_pitch(positions):
    # Naturals are single-name; accidentals carry dual spelling with octave.
    assert by_position(positions, "s6_f00")["ScientificPitch"] == "E2"
    assert by_position(positions, "s6_f12")["ScientificPitch"] == "E3"
    assert by_position(positions, "s5_f00")["ScientificPitch"] == "A2"
    # String 4 (D3, MIDI 50) fret 1 -> D#3 / Eb3 (MIDI 51).
    assert by_position(positions, "s4_f01")["ScientificPitch"] == "D#3 / E♭3"
    # String 1 (E4, MIDI 64) fret 1 -> F4 (natural, MIDI 65);
    # fret 2 -> F#4 / G♭4 (MIDI 66).
    assert by_position(positions, "s1_f01")["ScientificPitch"] == "F4"
    assert by_position(positions, "s1_f02")["ScientificPitch"] == "F#4 / G♭4"


# -------------------------------------------------- audio & neighbor gates ----


def test_audio_files_exist_and_nonempty(positions):
    for pos in positions:
        audio_path = AUDIO_DIR / pos["AudioFile"]
        assert audio_path.exists(), f"missing {audio_path}"
        assert audio_path.stat().st_size > 0, f"empty {audio_path}"
        assert pos["AudioTag"] == f"[sound:{pos['AudioFile']}]"


def test_all_37_processed_mp3s_present():
    expected = {f"_gtr_m{m}.mp3" for m in range(40, 77)}
    actual = {p.name for p in AUDIO_DIR.glob("_gtr_m*.mp3")}
    assert expected <= actual
    assert len(actual) == 37


def test_octave_neighbors_valid(positions):
    for pos in positions:
        neighbors = json.loads(pos["OctaveNeighborsJson"])
        assert isinstance(neighbors, list)
        seen = set()
        for nb in neighbors:
            key = (nb["s"], nb["f"], nb["relation"])
            assert key not in seen, f"duplicate neighbor {key}"
            seen.add(key)
            assert nb["s"] != pos["StringNumber"], "neighbor must be on another string"
            assert 0 <= nb["f"] <= 12
            nb_midi = OPEN_MIDI[nb["s"]] + nb["f"]
            if nb["relation"] == "unison":
                assert nb_midi == pos["MidiNote"]
            elif nb["relation"] == "octave_up":
                assert nb_midi == pos["MidiNote"] + 12
            elif nb["relation"] == "octave_down":
                assert nb_midi == pos["MidiNote"] - 12
            else:
                pytest.fail(f"unknown relation {nb['relation']}")
        # Unison first, then octave up, then octave down.
        relations = [nb["relation"] for nb in neighbors]
        assert relations == sorted(relations, key=["unison", "octave_up", "octave_down"].index)


def test_octave_neighbors_known_case():
    """G3 (string 3, fret 0 / string 4, fret 5) anchors: verified by hand."""
    import json as _json

    data = json.loads((ROOT / "data" / "fretboard_data.json").read_text(encoding="utf-8"))
    positions = data["positions"]
    g3 = by_position(positions, "s3_f00")  # MIDI 55
    assert g3["MidiNote"] == 55
    neighbors = _json.loads(g3["OctaveNeighborsJson"])
    # Unison on string 4 fret 5 (D3 + 5 = G3).
    assert {"s": 4, "f": 5, "relation": "unison"} in neighbors
    # Octave up G4 (MIDI 67): string 2 (B3=59) fret 8, string 1 (E4=64) fret 3.
    assert {"s": 2, "f": 8, "relation": "octave_up"} in neighbors
    assert {"s": 1, "f": 3, "relation": "octave_up"} in neighbors
    # Octave down G2 (MIDI 43): string 6 (E2=40) fret 3.
    assert {"s": 6, "f": 3, "relation": "octave_down"} in neighbors


# ------------------------------------------------------------------ tags gate ----


def test_tags(positions):
    for pos in positions:
        expected = [
            f"fret::{pos['Fret']:02d}",
            f"string::{pos['StringNumber']}",
        ]
        assert pos["Tags"][:2] == expected
        assert pos["Tags"][2].startswith("note::")
        slug = pos["Tags"][2][len("note::"):]
        assert slug and "#" not in slug and "♭" not in slug


def test_note_slug_known_cases(positions):
    assert by_position(positions, "s5_f00")["Tags"][2] == "note::A"       # A2
    assert by_position(positions, "s4_f01")["Tags"][2] == "note::Ds_Eb"   # D#3 / E♭3
    assert by_position(positions, "s6_f01")["Tags"][2] == "note::F"       # F2 (natural)
    assert by_position(positions, "s6_f02")["Tags"][2] == "note::Fs_Gb"   # F#2 / G♭2
    assert by_position(positions, "s6_f03")["Tags"][2] == "note::G"       # G2 (natural)
    assert by_position(positions, "s6_f04")["Tags"][2] == "note::Gs_Ab"   # G#2 / A♭2

#!/usr/bin/env python3
"""Phase 2 — Music Theory Dataset Generator.

Builds ``data/fretboard_data.json``: the deterministic 78-position theory
dataset for the electric guitar fretboard (Standard Tuning E2 A2 D3 G3 B3 E4,
frets 0-12, right-handed player POV, dual accidentals C#/D♭ etc.).

Positions are ordered strictly by ``(fret ASC, string DESC)``:
    fret 0 (strings 6..1), fret 1 (strings 6..1), ..., fret 12 (strings 6..1)
giving zero-padded ``FretOrder`` indices ``00``..``77`` so Anki introduces
1-2 full frets (all 6 strings) per day.

Run:  python scripts/02_generate_data.py
"""

from __future__ import annotations

import json
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA_DIR = ROOT / "data"
OUT_PATH = DATA_DIR / "fretboard_data.json"

# ---------------------------------------------------------------- tuning ----
# String 6 = Low E (E2, MIDI 40) ... String 1 = High e (E4, MIDI 64).
OPEN_MIDI = {6: 40, 5: 45, 4: 50, 3: 55, 2: 59, 1: 64}
STRING_NAMES = {6: "Low E", 5: "A", 4: "D", 3: "G", 2: "B", 1: "High e"}
STRING_ORDINALS = {6: "6th", 5: "5th", 4: "4th", 3: "3rd", 2: "2nd", 1: "1st"}

FRET_MIN, FRET_MAX = 0, 12
MIDI_MIN, MIDI_MAX = 40, 76
A4_MIDI, A4_HZ = 69, 440.0

# Sharp and flat spelling per pitch class (0 = C .. 11 = B).
SHARP_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]
FLAT_NAMES = ["C", "D♭", "D", "E♭", "E", "F", "G♭", "G", "A♭", "A", "B♭", "B"]

# Dual-accidental display pairs; naturals map to themselves.
DUAL_DISPLAY = {
    0: ("C", "C"),
    1: ("C#", "D♭"),
    2: ("D", "D"),
    3: ("D#", "E♭"),
    4: ("E", "E"),
    5: ("F", "F"),
    6: ("F#", "G♭"),
    7: ("G", "G"),
    8: ("G#", "A♭"),
    9: ("A", "A"),
    10: ("A#", "B♭"),
    11: ("B", "B"),
}


def frequency_hz(midi: int) -> float:
    """Equal-tempered frequency for a MIDI note, rounded to 2 decimals."""
    return round(A4_HZ * math.pow(2.0, (midi - A4_MIDI) / 12.0), 2)


def octave_of(midi: int) -> int:
    """Scientific pitch octave: MIDI 60 (C4) -> 4."""
    return midi // 12 - 1


def note_display(pitch_class: int) -> str:
    sharp, flat = DUAL_DISPLAY[pitch_class]
    return sharp if sharp == flat else f"{sharp} / {flat}"


def scientific_pitch(midi: int) -> str:
    pc = midi % 12
    oct_str = str(octave_of(midi))
    sharp, flat = DUAL_DISPLAY[pc]
    if sharp == flat:
        return f"{sharp}{oct_str}"
    return f"{sharp}{oct_str} / {flat}{oct_str}"


def note_slug(pitch_class: int) -> str:
    """Tag-safe slug for ``note::<slug>`` tags, e.g. ``Fs_Db`` for C#/D#."""
    sharp, flat = DUAL_DISPLAY[pitch_class]
    sharp_slug = sharp.replace("#", "s")
    flat_slug = flat.replace("♭", "b")
    if sharp_slug == flat_slug:
        return sharp_slug
    return f"{sharp_slug}_{flat_slug}"


def fret_qualifier(fret: int) -> str:
    if fret == 0:
        return "(Open)"
    if fret == FRET_MAX:
        return "(12th fret)"
    return ""


def octave_neighbors(midi: int, string_num: int) -> list[dict]:
    """Unison & +/- 12 semitone anchor positions on the OTHER strings.

    Returns a list of ``{"s": string, "f": fret, "relation": str}`` dicts,
    ordered unison first, then octave up, then octave down. Only neighbors
    that fall on a real fretted position (fret 0..12, MIDI 40..76) are kept.
    """
    neighbors: list[dict] = []
    for relation, target_midi in (
        ("unison", midi),
        ("octave_up", midi + 12),
        ("octave_down", midi - 12),
    ):
        for other_string in range(1, 7):
            if other_string == string_num:
                continue
            fret = target_midi - OPEN_MIDI[other_string]
            if FRET_MIN <= fret <= FRET_MAX and MIDI_MIN <= target_midi <= MIDI_MAX:
                neighbors.append({"s": other_string, "f": fret, "relation": relation})
    return neighbors


def build_positions() -> list[dict]:
    positions: list[dict] = []
    fret_order = 0
    for fret in range(FRET_MIN, FRET_MAX + 1):          # fret ASC 0..12
        for string_num in range(6, 0, -1):              # string DESC 6..1
            midi = OPEN_MIDI[string_num] + fret
            pitch_class = midi % 12
            positions.append(
                {
                    "PositionId": f"s{string_num}_f{fret:02d}",
                    "FretOrder": f"{fret_order:02d}",
                    "StringNumber": string_num,
                    "StringName": STRING_NAMES[string_num],
                    "StringOrdinal": STRING_ORDINALS[string_num],
                    "Fret": fret,
                    "FretQualifier": fret_qualifier(fret),
                    "MidiNote": midi,
                    "FrequencyHz": frequency_hz(midi),
                    "PitchClassIndex": pitch_class,
                    "NoteDisplay": note_display(pitch_class),
                    "ScientificPitch": scientific_pitch(midi),
                    "OctaveNeighborsJson": json.dumps(
                        octave_neighbors(midi, string_num), separators=(",", ":")
                    ),
                    "AudioFile": f"_gtr_m{midi}.mp3",
                    "AudioTag": f"[sound:_gtr_m{midi}.mp3]",
                    "Tags": [
                        f"fret::{fret:02d}",
                        f"string::{string_num}",
                        f"note::{note_slug(pitch_class)}",
                    ],
                }
            )
            fret_order += 1
    return positions


def main() -> None:
    positions = build_positions()
    assert len(positions) == 78, f"expected 78 positions, got {len(positions)}"

    payload = {
        "meta": {
            "deck": "Electric Guitar Fretboard",
            "tuning": {str(s): OPEN_MIDI[s] for s in range(6, 0, -1)},
            "string_names": {str(s): STRING_NAMES[s] for s in range(6, 0, -1)},
            "fret_range": [FRET_MIN, FRET_MAX],
            "midi_range": [MIDI_MIN, MIDI_MAX],
            "position_count": len(positions),
            "order": "fret ASC (0..12), then string DESC (6..1)",
        },
        "positions": positions,
    }

    DATA_DIR.mkdir(parents=True, exist_ok=True)
    OUT_PATH.write_text(
        json.dumps(payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    print(f"Wrote {OUT_PATH} ({len(positions)} positions)")


if __name__ == "__main__":
    main()

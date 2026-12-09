# Electric Guitar Fretboard (Anki Deck)

An offline Anki deck for memorizing the notes on an electric guitar in standard tuning (frets 0–12, all 6 strings). Every fret has real guitar audio, accidentals show both sharp and flat names (`C# / D♭`), and everything is self-contained in the `.apkg` file—no add-ons or internet connection needed.

<p>
  <img src="screenshots/horizontal.png" alt="Horizontal card view" width="550">
  <img src="screenshots/vertical.png" alt="Vertical mobile card view" width="260">
</p>

Live demo:
https://parsophia.github.io/guitar-fretboard-anki

## Getting Started

1. Download `dist/electric_guitar_fretboard.apkg`. or [Releases](https://github.com/Parsophia/guitar-fretboard-anki/releases)
2. Open Anki (Desktop, AnkiMobile, or AnkiDroid) and import the file via **File → Import**.
3. Study **`Electric Guitar Fretboard::1. Neck to Note`** and **`Electric Guitar Fretboard::2. Note to Neck`**.

Re-importing a newer build updates existing cards in place without losing your review history.

## How the Cards Work

There are **156 cards** total (78 fretboard positions × 2 card types), ordered from fret 0 up to fret 12 (6th string to 1st) so Anki introduces the neck one fret at a time.

### 1. Neck to Note
- **Front:** Highlights a position on the fretboard and gives you a 12-button note pad (`C`, `C#/D♭`, …, `B`).
- **Back:** Shows the note, scientific pitch (e.g. `E2`), and string/fret, along with dashed rings marking unison/octave positions elsewhere on the neck.

### 2. Note to Neck
- **Front:** Plays the note's audio and shows its name. Tap every position across frets 0–12 where that note appears (6–8 spots depending on the note); a counter tracks your progress.
- **Back:** Highlights the target spot with audio and octave/unison anchors.

### Extras on the Cards
- **Tap to hear:** On both the front and back of cards, you can tap any fret to hear that exact pitch and see the string pluck. Wrong guesses on the note pad play the closest matching pitch so you can hear the difference.
- **Horizontal / Vertical toggle:** Defaults to horizontal (headstock on the left, high E on top). The toolbar has a button to flip it vertically (headstock at the top, note pad moved to the left side), which fits narrow phone screens without horizontal scrolling. Your choice is saved on the device.
- **Themes:** Transparent background with light/dark mode support.

*(If you want a recommended pace, 6–12 new cards a day works out to roughly 1–2 frets per day.)*

## Previewing in a Browser

To test the card templates locally (includes dark mode and a 375px mobile width toggle):

```bash
python -m http.server 8000
# open http://localhost:8000/preview/preview_harness.html
```

## Building from Source

Requires **Python 3.10+**. (If you also want to re-render the audio files from scratch, you'll need [FluidSynth](https://www.fluidsynth.org/) and [FFmpeg](https://ffmpeg.org/) installed.)

```bash
python -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install genanki pytest        # or: pip install .
```

Build and test:

```bash
# Optional: re-render the 37 MP3s from a SoundFont (.sf2 placed in assets/raw_sf2/)
# Not needed unless you want to replace the included audio.
python scripts/01_prepare_audio.py

# Regenerate data/fretboard_data.json
python scripts/02_generate_data.py

# Rebuild dist/electric_guitar_fretboard.apkg
python scripts/03_build_apkg.py

# Run the test suite (25 tests)
pytest
```

## Repo Layout

```text
.
├── dist/electric_guitar_fretboard.apkg   # ready-to-import Anki deck
├── assets/
│   ├── processed_audio/                  # 37 MP3s (MIDI 40–76)
│   └── raw_sf2/                          # optional .sf2 folder (git-ignored)
├── data/fretboard_data.json              # note/position dataset
├── scripts/
│   ├── 01_prepare_audio.py               # SoundFont -> normalized MP3s
│   ├── 02_generate_data.py               # generates fretboard_data.json
│   └── 03_build_apkg.py                  # packages templates + media into .apkg
├── templates/                            # HTML/CSS/JS inlined into the deck
├── preview/preview_harness.html          # browser preview
└── tests/                                # dataset, audio, and .apkg tests
```

## Audio Credits & Limitations

- Guitar audio was rendered from [FreePats' Electric Guitar FSBS (clean)](https://github.com/freepats/electric-guitar-FSBS-clean) (CC0 1.0 public domain). The raw sound bank isn't included here—only the 37 rendered MP3s are committed.
- Standard tuning only (`E2 A2 D3 G3 B3 E4`), frets 0–12, right-handed view.
- In vertical mode, fret numbers rotate sideways along the right edge.

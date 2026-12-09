# PLAN.md — Interactive Electric Guitar Fretboard Anki Deck

## 1. Remaining File Structure to Implement
*(Phase 1 audio pipeline and 37 MP3s in `assets/processed_audio/` already exist.)*

    guitar-fretboard-anki/
    ├── AGENTS.md
    ├── PLAN.md
    ├── pyproject.toml                 # Dependencies: genanki, pytest
    ├── data/
    │   └── fretboard_data.json        # Deterministic 78-position theory dataset
    ├── scripts/
    │   ├── 01_prepare_audio.py        # EXISTING — do not modify
    │   ├── 02_generate_data.py        # Phase 2: Build data/fretboard_data.json
    │   └── 03_build_apkg.py           # Phase 4: Inline templates & compile .apkg
    ├── templates/
    │   ├── styles.css                 # Light/Dark mode + responsive layout + UI polish
    │   ├── shared_fretboard.js        # Realistic SVG guitar + Jackson headstock + string physics + audio
    │   ├── neck_to_note_front.html    # Subdeck 1 Front (dot on neck + 12 clickable note buttons)
    │   ├── neck_to_note_back.html     # Subdeck 1 Back (answer + octave anchors + live neck)
    │   ├── note_to_neck_front.html    # Subdeck 2 Front (note + string prompt + clickable full neck)
    │   └── note_to_neck_back.html     # Subdeck 2 Back (attempt feedback + octave anchors + live neck)
    ├── preview/
    │   └── preview_harness.html       # Phase 3: Standalone browser test harness
    ├── tests/
    │   ├── test_music_theory.py       # Phase 2: Verify 78 positions, MIDI, Hz, ordering, MP3 existence
    │   └── test_apkg_build.py         # Phase 4: Inspect .apkg SQLite DB, media, subdecks, templates
    └── dist/
        └── electric_guitar_fretboard.apkg

---

## 2. Subdecks, Models & Scheduling Design

### Two Independent Subdecks (78 Notes Each = 156 Cards Total)
1. **`Electric Guitar Fretboard::1. Neck to Note`** (`GuitarFretboardNeckToNote` model)
2. **`Electric Guitar Fretboard::2. Note to Neck`** (`GuitarFretboardNoteToNeck` model)

* **Note Insertion Order:** Strictly sorted by `(fret ASC, string DESC)`:
  * `fret = 0` (`s6..s1`), `fret = 1` (`s6..s1`), …, `fret = 12` (`s6..s1`).
  * Setting New Cards/Day = `6` or `12` in each subdeck lets the user learn 1–2 frets (all 6 strings) per day, independently across subdecks. Once learned, Anki's FSRS/SM-2 mixes reviews based on answer history and difficulty.
* **Tags per Note:** `fret::00`..`fret::12`, `string::1`..`string::6`, `note::<slug>` (e.g., `note::Fs_Db`).
* **Shared Note Fields (Both Models):**
  * `PositionId` (`s6_f00`..`s1_f12`)
  * `FretOrder` (`00`..`77` zero-padded insertion index)
  * `StringNumber` (`1`..`6`)
  * `StringName` (`High e`, `B`, `G`, `D`, `A`, `Low E`)
  * `Fret` (`0`..`12`)
  * `FretQualifier` (`(Open)` when `Fret == 0`, `(12th fret)` when `Fret == 12`, empty string for `1..11` so `0` vs `12` is unambiguous on every string)
  * `MidiNote` (`40`..`76`)
  * `FrequencyHz` (e.g., `110.00`)
  * `PitchClassIndex` (`0` = C through `11` = B)
  * `NoteDisplay` (e.g., `A`, `C# / D♭`)
  * `ScientificPitch` (e.g., `A2`, `C#3 / D♭3`)
  * `OctaveNeighborsJson` (JSON array of `{s, f, relation}` for unison & octave anchors on other strings)
  * `AudioFile` (`_gtr_m45.mp3`)
  * `AudioTag` (`[sound:_gtr_m45.mp3]`)

---

## 3. Visual & Interactive SVG Guitar Specification (`shared_fretboard.js`)

### SVG Canvas & Proportions (`viewBox="0 0 1040 320"`)
* **Left Region (`x = 10..210`): Glossy Black Angled Jackson JS11 Dinky Style Headstock**
  * **Silhouette:** Non-reverse 6-in-line pointed "shark-fin" headstock in Player POV (nut at `x = 210`).
    * Top edge angles upward-left from Nut top `(210, 52)` cleanly to sharp tip `(14, 22)`.
    * Bottom edge sweeps back with a crisp Jackson concave bevel from tip `(14, 22)` down through `(115, 138)` and `(185, 254)` to Nut bottom `(210, 268)`.
  * **Finish:** Deep glossy jet-black `<linearGradient>` (`#090a0d` → `#1e222a` → `#050608`), subtle edge bevel highlight stroke (`#383e4a`), diagonal semi-transparent white specular gloss sheen across the face, and small black bevel truss-rod cover near the nut.
  * **6 Inline Chrome Tuners:** Positioned along the top edge (`String 6` closest to nut, `String 1` closest to tip) so strings NEVER cross:
    * Post coordinates `(x, y)` for `String 6..1`: `(186, 58)`, `(158, 55)`, `(130, 52)`, `(102, 49)`, `(74, 46)`, `(46, 43)`.
    * Each tuner renders a protruding metallic tuning key/button above the top edge + chrome washer & post ring on the face.
* **Nut (`x = 210..222`, Fret 0):**
  * Dark graphite/ivory nut strip with string slots and clear `0` label above.
* **Natural Dark Wood Fretboard (`x = 222..1014`, `y = 52..268`):**
  * Rich dark rosewood/ebony multi-stop `<linearGradient>` (`#241610` → `#342017` → `#281812` → `#1a100c`) overlaid with subtle organic wood-grain SVG `<path>` streaks (`opacity: 0.18–0.28`, warm umber/espresso hues—no heavy SVG `feTurbulence` filters so animation stays 60 FPS on mobile).
  * **Ergonomic Tapered Frets 1–12:** Progressive fret wire Xs from `222` to `1014` (`Fret 1` width `~78`, gently tapering to `Fret 12` width `~54` so fret 12 remains easy to tap on mobile).
  * **Fret Wires & Binding:** Metallic nickel-silver fret wires (`#c9d1d9` highlight + `#6e7681` shadow edge), subtle neck binding edge top/bottom, and crisp fret numbers (`0, 1, 2, …, 12`) along the top margin.
  * **Inlays:** Subtle satin pearloid dot inlays centered between strings 3 & 4 at frets `3, 5, 7, 9`, and double dots at fret `12`.
* **Realistic Silver Strings (`y = [70, 106, 142, 178, 214, 250]` for Strings `6..1`):**
  * Each string has:
    1. Headstock segment from Tuner Post → Nut `(210, y)`.
    2. Subtle dark drop shadow offset `+2px` down onto the fretboard.
    3. Main playable SVG `<path>` from Nut `(210, y)` → Bridge edge `(1032, y)`.
    4. Realistic gauge tapering & metallic silver finish: Strings `6, 5, 4` thicker wound silver/nickel (`3.8px`, `3.1px`, `2.5px` with subtle specular highlight); Strings `3, 2, 1` crisp plain bright steel (`1.9px`, `1.5px`, `1.2px`).
* **Damped Vibrating String Animation (`pluckedString(stringNum, fretNum)`):**
  * Uses `requestAnimationFrame` (~550 ms duration) with exponential decay `amp = maxAmp * Math.exp(-t * 6.5) * Math.sin(t * 95)`:
    * From Nut `x=210` to `frettedX`, the string stays **completely still** (`L frettedX y`).
    * From `frettedX` to right edge `x=1032`, a quadratic Bézier curve `Q midX (y + amp)` oscillates rapidly with an accompanying faint translucent silver motion-blur envelope path.
    * For Open String (`Fret 0`), the entire segment from Nut `x=210` to `x=1032` vibrates.
* **Responsive Mobile Usability:**
  * Compact toolbar with a `Fit / Zoom` toggle (on narrow portrait screens `< 600px`, allows toggling full-guitar view vs. comfortable horizontally scrollable zoom).

---

## 4. Card Mode Details

### Subdeck 1: `Neck to Note`
* **Front:**
  * Full 6-string fretboard + Jackson headstock. Target `(StringNumber, Fret)` displays a glowing high-contrast beacon dot (centered on the fret space, or centered on the Nut for Fret `0`). No note label shown.
  * **12 Clickable Note Buttons** below the fretboard in a clean responsive grid:
    `C`, `C# / D♭`, `D`, `D# / E♭`, `E`, `F`, `F# / G♭`, `G`, `G# / A♭`, `A`, `A# / B♭`, `B`.
  * **Audio & Feedback on Front:** Card opens silent. Clicking any of the 12 note buttons:
    1. Plays that note's electric guitar `.mp3` (if it matches the target pitch class, play `_gtr_m{targetMidi}.mp3` AND vibrate the target string; if wrong, compute the closest MIDI note in `[40..76]` matching the clicked pitch class relative to the target's register and play `_gtr_m{closestMidi}.mp3`).
    2. Highlights the clicked button **Green** (correct) or **Red + gentle shake** (wrong), storing `{ attempts, wrongChoices, solved }` in `sessionStorage` keyed by `PositionId`.
* **Back:**
  * Native `{{AudioTag}}` auto-plays the target sound on flip; JS triggers the target string vibration animation immediately on render (without double-playing audio).
  * Shows Front attempt status (gracefully omitted in Previewer if `sessionStorage` is empty), large answer pill (`F# / G♭ • F#3 / G♭3 • 4th String (D), Fret 4`), faint dashed **unison/octave anchor rings** on adjacent strings, and **Live Interactive Neck** (clicking any fret on any string vibrates that string, plays its `.mp3`, and updates a live pill readout).

### Subdeck 2: `Note to Neck`
* **Front:**
  * Full 6-string fretboard visible (all 6 strings shown so vertical relationships are visible).
  * Prompt header: e.g., `Find  F# / G♭  on the D String (4th)` (or `Find  D (Open)  on the D String (4th)` / `Find  D (12th fret)  on the D String (4th)`).
  * Target string gets a glowing pill highlight on its left string badge + subtle row guide tint without obscuring any other strings.
  * **Audio & Feedback on Front:** Silent until user clicks. Clicking **any fret** on the neck triggers that string's **vibrating animation** and plays `_gtr_m{clickedMidi}.mp3`:
    * Correct `(string, fret)` glows **Green** with note confirmation.
    * Wrong `(string, fret)` flashes **Red** briefly (letting user hear the wrong pitch and compare vertically).
    * Stores `{ attempts, solved }` in `sessionStorage`.
* **Back:**
  * Native `{{AudioTag}}` auto-plays target sound on flip + JS animates target string vibration.
  * Shows Front accuracy summary, highlights target dot + octave/unison anchors on adjacent strings, and unlocks full Live Interactive Neck exploration.

---

## 5. Phased Execution Plan

### Phase 2: Music Theory Dataset & Tests (`02_generate_data.py`)
1. Create `pyproject.toml` (`genanki`, `pytest`).
2. Write `scripts/02_generate_data.py` to generate `data/fretboard_data.json` containing all 78 positions sorted strictly by `(fret ASC, string DESC)` (`0..77`), complete with `FretQualifier`, `OctaveNeighborsJson` (unison & +/- 12 semitone positions on other strings), `AudioFile`, and `AudioTag`.
3. Write `tests/test_music_theory.py`:
   * Verify 78 positions, correct ordering (`0..5` are Fret 0 Strings `6..1`, `72..77` are Fret 12 Strings `6..1`).
   * Verify open string MIDI `[40, 45, 50, 55, 59, 64]`, Fret 12 MIDI `open + 12`, dual accidental strings (`C# / D♭`, etc.).
   * Verify all referenced `_gtr_m{midi}.mp3` files (`40..76`) exist and are non-empty in `assets/processed_audio/`.
4. **Gate 2:** `pytest tests/test_music_theory.py` passes 100%.

### Phase 3: SVG Fretboard, Card Templates & Browser Preview Harness
1. Implement `templates/styles.css` supporting Anki Light & Dark Mode (`.nightMode`, `.night_mode`, `prefers-color-scheme: dark`), responsive mobile/desktop layout, 12-note pad styling, and shake/pulse states.
2. Implement `templates/shared_fretboard.js` with the Jackson Dinky glossy black headstock, dark rosewood grain, tapered silver strings, damped string-vibration `requestAnimationFrame` engine, `tappable` hitboxes, audio controller, and `sessionStorage`/`localStorage` helpers.
3. Implement all 4 HTML card templates (`neck_to_note_front.html`, `neck_to_note_back.html`, `note_to_neck_front.html`, `note_to_neck_back.html`).
4. Implement `preview/preview_harness.html`:
   * Loads `data/fretboard_data.json`, lets you select any Fret `0–12` & String `6–1`, switch between `Neck to Note` and `Note to Neck`, flip Front/Back, toggle Anki Dark Mode, and test mobile width (`375px`).
5. **Gate 3:** Serve via `python -m http.server`, test both card types, verify string vibration animation, headstock alignment, mobile responsiveness, Dark Mode, and audio clicks with zero console errors.

### Phase 4: Anki `.apkg` Builder & Integration Tests (`03_build_apkg.py`)
1. Implement `scripts/03_build_apkg.py` using `genanki`:
   * Create `GuitarFretboardNeckToNote` and `GuitarFretboardNoteToNeck` models with hardcoded IDs, inlining `styles.css` and `shared_fretboard.js` directly into each template.
   * Create subdecks `Electric Guitar Fretboard::1. Neck to Note` and `Electric Guitar Fretboard::2. Note to Neck` with hardcoded deck IDs.
   * Build deterministic GUIDs (`genanki.guid_for("gf_v1", subdeck_tag, position_id)`).
   * Pack all 37 `.mp3` files from `assets/processed_audio/` into `Package.media_files` and output `dist/electric_guitar_fretboard.apkg`.
2. Write `tests/test_apkg_build.py`:
   * Unzip `dist/electric_guitar_fretboard.apkg`, query its SQLite `collection.anki2`/`collection.anki21` database, verify `78 + 78 = 156` notes & cards across the 2 subdecks, verify all 37 `.mp3` files are present in `media`, verify templates have no `DOMContentLoaded` and include `tappable` + inlined CSS/JS.
3. **Gate 4:** Run full `pytest` suite (`tests/`) and verify zero failures.
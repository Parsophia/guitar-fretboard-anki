# PLAN.md — Interactive Electric Guitar Fretboard Anki Deck

## 1. Repository Structure

    guitar-fretboard-anki/
    ├── AGENTS.md
    ├── PLAN.md
    ├── pyproject.toml
    ├── assets/
    │   ├── raw_sf2/
    │   └── processed_audio/           # 37 MP3s: _gtr_m40.mp3 .. _gtr_m76.mp3
    ├── data/
    │   └── fretboard_data.json        # 78 positions sorted fret 0..12, string 6..1
    ├── scripts/
    │   ├── 01_prepare_audio.py        # Existing audio generator
    │   ├── 02_generate_data.py        # Existing theory data generator
    │   └── 03_build_apkg.py           # Inlines templates/assets -> dist/*.apkg
    ├── templates/
    │   ├── styles.css                 # Transparent dark/light UI + responsive horizontal/vertical layout
    │   ├── shared_fretboard.js        # Dual Horizontal + Vertical SVG engine, audio, storage, physics
    │   ├── neck_to_note_front.html    # Subdeck 1 Front (beacon + 12 note buttons)
    │   ├── neck_to_note_back.html     # Subdeck 1 Back (answer + anchors + live neck)
    │   ├── note_to_neck_front.html    # Subdeck 2 Front (autoplay + note prompt + 0/N find-all)
    │   └── note_to_neck_back.html     # Subdeck 2 Back (answer + anchors + live neck)
    ├── preview/
    │   └── preview_harness.html       # Local browser tester
    ├── tests/
    │   ├── test_music_theory.py       # Theory & MP3 verification
    │   └── test_apkg_build.py         # .apkg SQLite, media & template checks
    └── dist/
        └── electric_guitar_fretboard.apkg

---

## 2. Subdecks, Models & Card Behavior

### Subdeck 1: `Electric Guitar Fretboard::1. Neck to Note`
* **Model:** `GuitarFretboardNeckToNote` (78 notes ordered `FretOrder 00..77`).
* **Front (`neck_to_note_front.html`):**
  * Silent on load. Shows full fretboard with glowing beacon dot at target `(StringNumber, Fret)` and 12 clickable note buttons (`C`, `C#/D♭`, …, `B`).
  * Clicking any note button plays an electric guitar `.mp3` (`MidiNote` when right; nearest MIDI in `40..76` matching pitch class when wrong), highlights green/red, and plucks the target string when solved.
  * Clicking any fret on the SVG neck plays that fret's `.mp3` and plucks its string without displaying note text.
* **Back (`neck_to_note_back.html`):**
  * Auto-plays `{{AudioTag}}` natively + plucks target string on render.
  * Shows `{{NoteDisplay}} • {{ScientificPitch}} • String {{StringNumber}}, Fret {{Fret}}`, dashed unison/octave anchor rings on other strings, and live interactive neck with pitch readout pill.

### Subdeck 2: `Electric Guitar Fretboard::2. Note to Neck`
* **Model:** `GuitarFretboardNoteToNeck` (78 notes ordered `FretOrder 00..77`).
* **Front (`note_to_neck_front.html`):**
  * Auto-plays `{{AudioTag}}` on load and displays **only** `{{NoteDisplay}}` (e.g., `E` or `C# / D♭`).
  * User taps all matching pitch-class occurrences across frets `0–12` (`0/6`, `0/7`, or `0/8` progress pill + confirmation pill per hit); every click plucks that string and plays `_gtr_m{clickedMidi}.mp3`.
* **Back (`note_to_neck_back.html`):**
  * Auto-plays `{{AudioTag}}` natively + plucks target string on render, displays answer pill, dashed octave/unison anchors, and live interactive neck.

---

## 3. Dual-Orientation SVG Fretboard Engine (`templates/shared_fretboard.js`)

### Orientation State & Toggle Control
* Persist orientation in `localStorage["gf_orientation"]` (`"horizontal"` default, `"vertical"` when toggled), wrapped in `try/catch`.
* Render a compact toggle button (`⟳ Vertical` when horizontal; `⟳ Horizontal` when vertical) inside `.gf-toolbar`, visible and active at **all** viewport widths (desktop and mobile).
* Clicking the toggle updates `"gf_orientation"`, toggles `.gf-vertical` / `.gf-horizontal` on the closest `.gf-card` (fallback `.gf-stage` / mount), and re-renders the SVG in-place while preserving active `beacon`, `anchors`, `found` dots, and attempt state.
* Each `makePluck(svgEl)` instance maintains its own local `vibState` map so string animations never collide across renders.

### Mode A: Horizontal Guitar (Default — `createHorizontalBoard()`)
* `viewBox="0 0 1370 396"`, traced Jackson JS11 Dinky `HEADSTOCK_D` (`matrix(0, 0.8084, 0.8084, 0, 16.68, -27.59)`), Nut `490..498`, Tapered Neck `498..1340` (`ratio = (1 - 2^(-n/12)) / 0.5`).
* String `1` (High e) at **TOP** (`102.3 -> 89`) down to String `6` (Low E) at **BOTTOM** (`202.8 -> 214`).
* Keep all horizontal coordinates, gradients, inlays, strings, fret numbers, and vertical-`Y` pluck animation completely unchanged.

### Mode B: Vertical Guitar (`createVerticalBoard()`)
* Dedicated upright SVG using `viewBox="0 0 380 860"` so the headstock and all 12 frets fit cleanly together with comfortable string spacing and zero distortion.
* **Upright Glossy Black Jackson-Style Headstock (`y = 8..275`):**
  * Connects flush to the Nut (`x = 112..268`, `y = 275..283`).
  * Left (tuner) edge flares from Nut left `(112, 275)` to shoulder `(66, 226)`, rises in a straight diagonal line to `(206, 32)`, and continues to the sharp top-right tip `(296, 8)`.
  * Right edge sweeps smoothly from Nut right `(268, 275)` up-right to `(296, 8)`.
  * Glossy dark finish (`#242021` -> `#131112`), thin pale bevel outline (`#d9bcae`, `1.6px`), and centered black trapezoid truss-rod cover flush above the nut (`x = 166..214`, `y = 224..275`, `#f1eeee` hairline border).
  * 6 inline tuners evenly spaced along that straight diagonal left edge at posts `[(96, 218), (120, 185), (144, 152), (167, 119), (191, 86), (215, 53)]` for Strings `6..1`, matching the dark metallic post/washer/hex-nut style of the horizontal tuners, with tuning buttons rotated `-54deg` around each post (`transform="rotate(-54, px, py)"`) perpendicular to the edge.
  * 6 straight silver headstock strings running from Nut Xs `[124, 148, 172, 196, 220, 244]` directly to those 6 posts.
* **Tapered Vertical Dark Wood Fretboard (`y = 283..845`):**
  * Nut (`y = 275..283`, `x = 112..268`): Strings `6..1` (Low E left -> High e right) at `x = [124, 148, 172, 196, 220, 244]`.
  * Fret 12 (`y = 835`): widens symmetrically to `x = 88..292`, Strings `6..1` at `x = [102, 137.2, 172.4, 207.6, 242.8, 278]`.
  * Equal-temperament fret spacing (`ratio = (1 - 2^(-n/12)) / 0.5`) from `y = 283` down to `y = 838`.
  * Upright fret numbers `0..12` placed along the **RIGHT** edge of the neck (`x = neckRightEdgeAtY + 16`).
  * Keep the nut clean and unadorned (no string-number circles cluttering the nut).
  * Dedicated left-to-right metallic string gradients (`x1="0" y1="0" x2="1" y2="0"`): `gfVStringWound` and `gfVStringPlain` so silver shading runs across each string's thickness properly.
  * Linearly interpolate `stringXAtY(s, y)` for pearloid inlays (`x = 190` at frets `3, 5, 7, 9`; `x = 155` and `x = 225` at fret `12`), beacon dot, anchor rings, found dots, `cellFlash`, 78 `<rect class="tappable fret-hitbox">` hitboxes, and horizontal `X`-axis damped string vibration (`pluck(s, f)` from `fretY` down to `y = 852`).

---

## 4. Responsive CSS & Parallel Pad Layout (`templates/styles.css`, `templates/neck_to_note_front.html`)

* **Transparent Canvas:** `.card`, `.gf-card`, `.gf-neck-scroll`, and stage wrappers have transparent backgrounds and zero borders/shadows so the guitar sits directly on Anki's `#000000` dark canvas (and light mode in day mode).
* **Neck-to-Note Stage (`.gf-stage`):**
  * Wrap `.gf-neck` and `.gf-notepad` in `<div class="gf-stage">` inside `templates/neck_to_note_front.html`.
  * **Horizontal Mode (default):** `.gf-stage` stacks `.gf-neck` above the `12 x 1` horizontal `.gf-notepad`.
  * **Vertical Mode (`.gf-vertical`):**
    * `.gf-stage` arranges `.gf-notepad` and `.gf-neck` side by side (`display: flex; flex-direction: row; align-items: center; gap: 10px;`).
    * `.gf-notepad` sits **in parallel on the LEFT side of the neck** (`order: -1`) as a clean `1 column x 12 rows` vertical stack (`grid-template-columns: 1fr; width: 64px; flex-shrink: 0;`), with compact padding so `C# / D♭` fits cleanly inside all 12 buttons.
    * `.gf-neck` sits to its **RIGHT** (`flex: 1; min-width: 0;`).
* **Vertical SVG Scaling:**
  * On desktop (`min-width: 641px`), constrain `.gf-vertical svg.gf-neck-svg` with `max-height: 82vh; width: auto; max-width: 100%; margin: 0 auto;`.
  * On mobile (`max-width: 640px`), use `width: 100%; height: auto;` so the vertical neck fills the space cleanly beside the left pad (or full width on `Note to Neck` and Back cards).

---

## 5. Build & Verification (`scripts/03_build_apkg.py`, `tests/test_apkg_build.py`)

* `scripts/03_build_apkg.py`:
  * Reads `data/fretboard_data.json` (`78` positions).
  * Builds `GuitarFretboardNeckToNote` (`Electric Guitar Fretboard::1. Neck to Note`) and `GuitarFretboardNoteToNeck` (`Electric Guitar Fretboard::2. Note to Neck`) with hardcoded IDs, deterministic `guid_for(...)`, inlined CSS/JS, and all 37 `.mp3` files packed into `dist/electric_guitar_fretboard.apkg`.
* `tests/test_apkg_build.py`:
  * Unzips `dist/electric_guitar_fretboard.apkg`, verifies `156` notes & cards across the 2 subdecks, `37` bundled `.mp3` files, clean IIFE template structure, `tappable` hitboxes, and presence of both horizontal and vertical rendering paths.
* **Final Gate:** `python scripts/03_build_apkg.py` and `pytest` pass 100%.
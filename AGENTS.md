# AGENTS.md — Electric Guitar Fretboard Anki Deck

## Project Overview
Self-contained, offline-capable interactive Anki deck (`dist/electric_guitar_fretboard.apkg`) for memorizing the electric guitar fretboard (Standard Tuning `E2 A2 D3 G3 B3 E4`, Frets `0–12`, Dual Accidentals `C# / D♭`).

## Completed Pipeline (Keep Intact)
- `scripts/01_prepare_audio.py` and the 37 normalized mono `.mp3` files in `assets/processed_audio/` (`_gtr_m40.mp3`..`_gtr_m76.mp3`) are finalized.
- `scripts/02_generate_data.py`, `data/fretboard_data.json` (78 positions sorted `fret 0..12`, then `string 6..1`), and `tests/test_music_theory.py` are finalized.
- Keep all existing Horizontal SVG geometry (`HEADSTOCK_D`, tapered neck, fret spacing, gradients, string shaders) intact.

## Technical Constraints
1. **Vanilla Frontend Only:** Card templates use vanilla HTML5, CSS3, and ES6 JavaScript only. Keep verification strictly in Python (`pytest` + `scripts/03_build_apkg.py`); visual inspection in browsers/Anki is performed by the user.
2. **Inline Everything Into Anki Templates:** Edit `templates/styles.css` and `templates/shared_fretboard.js` modularly. `scripts/03_build_apkg.py` passes `styles.css` into `genanki.Model(..., css=...)` (stripping `<!--GF:STYLES-->`) and inlines `shared_fretboard.js` inside `<script>` tags (replacing `<!--GF:SHARED_JS-->`).
3. **Anki Card Lifecycle Safety:**
   - Wrap `shared_fretboard.js` in a single top-level IIFE `((global) => { ... })(window)` exporting `window.GF` with zero bare top-level `const`/`let`/`class` declarations outside the IIFE, so executing Front then Back in the same WebView never throws redeclaration errors.
   - Wrap every template's inline script in an IIFE `(() => { ... })()` placed at the bottom of the card root, scoping queries to `root` (`document.currentScript.closest(".gf-card")`).
   - Store `{{OctaveNeighborsJson}}` inside `<script type="application/json" class="gf-neighbors">` (never inside HTML `data-*="..."` attributes) and read fields from hidden `<span data-k="...">` `.textContent`.
4. **AnkiMobile / AnkiDroid Touch Compatibility:**
   - All clickable SVG fret hitboxes carry `class="tappable fret-hitbox gf-hitbox"` and are rendered last on top (`fill="transparent"`, `pointer-events="all"`), while decorative SVG layers use `pointer-events="none"`.
   - Use `<button type="button">` for UI controls and note buttons.
5. **Audio Rules:**
   - Audio filenames use `_gtr_m{midi}.mp3` (`40..76`). `AudioController.playMidi(midi)` prepends `(window.__GF_AUDIO_BASE || "")`.
   - `{{AudioTag}}` sits on:
     - `neck_to_note_back.html` (auto-plays on flip; Front is silent on load, plays on click)
     - `note_to_neck_front.html` (auto-plays on load as an ear + note prompt; clicks also play sound)
     - `note_to_neck_back.html` (auto-plays on flip)
   - Back templates animate `board.pluck(target.s, target.f)` visually on load and rely on Anki's native `{{AudioTag}}` for flip playback; JS `playMidi()` fires strictly on user clicks.
   - Use `class="gf-audio-tag"` (never duplicate `id` attributes).
6. **Music Theory & Orientation:**
   - Standard strings: `6 = Low E (40)`, `5 = A (45)`, `4 = D (50)`, `3 = G (55)`, `2 = B (59)`, `1 = High e (64)`.
   - **Horizontal Mode (default):** High e (`1`) at **TOP**, Low E (`6`) at **BOTTOM**; Jackson headstock & Nut on **LEFT**, Frets `1–12` to **RIGHT**.
   - **Vertical Mode (mobile toggle):** Upright guitar matching Horizontal rotated 90° clockwise—Jackson headstock at **TOP**, Nut below it, Frets `1–12` going **DOWN**; Low E (`6`) on **LEFT**, High e (`1`) on **RIGHT**; fret numbers `0..12` on the **RIGHT** edge.
7. **Deterministic `genanki` Builds:**
   - Hardcode `model_id`, `deck_id`, and `genanki.guid_for(...)` keys; insert notes in exact `FretOrder` (`00..77`).
   - Run `pytest` after every code change.
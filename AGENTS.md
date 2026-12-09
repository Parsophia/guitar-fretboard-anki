# AGENTS.md — Electric Guitar Fretboard Anki Deck

## Project Context
Build a self-contained, offline-capable interactive Anki deck (`.apkg`) for learning the electric guitar fretboard (Standard Tuning `E2 A2 D3 G3 B3 E4`, Frets `0–12`, Right-Handed Player POV, Dual Accidentals `C# / D♭`).

## Already Completed (DO NOT OVERWRITE OR DELETE)
- `scripts/01_prepare_audio.py` is complete and working.
- `assets/processed_audio/` already contains the 37 normalized `.mp3` files (`_gtr_m40.mp3` through `_gtr_m76.mp3`). Do NOT delete, rename, or regenerate these files unless explicitly instructed.

## Hard Technical Constraints (CRITICAL)
1. **No Frontend Frameworks or Bundlers:** Card templates MUST use vanilla HTML5, CSS3, and ES6 JavaScript only. Never use React, Vue, Vite, Webpack, or Node/npm tools.
2. **Inline Everything into Anki Templates:** Edit `templates/styles.css` and `templates/shared_fretboard.js` modularly, then have `scripts/03_build_apkg.py` inline CSS into `genanki.Model(css=...)` and inline JS directly inside `<script>` tags in each template HTML. Never rely on `<script src="...">` inside Anki cards.
3. **Anki Card Lifecycle Rules:**
   - NEVER use `DOMContentLoaded` or `window.onload`. Anki swaps `#qa` DOM content without reloading the page. Wrap template code in an IIFE `(() => { ... })()` at the bottom of the HTML template.
   - Anki's Card Layout Previewer ("Show Both Sides") renders the Back template without running the Front first. Back-side JS MUST handle missing `sessionStorage` data gracefully.
4. **AnkiMobile (iOS) Touch Compatibility:**
   - Every interactive non-`<button>` element (such as clickable SVG fret hitboxes) MUST include `class="tappable"`.
   - Use standard `click` listeners cleanly so touch devices do not double-trigger.
5. **Anki Media & Audio Rules:**
   - Keep the existing `_gtr_m{midi}.mp3` naming (`_gtr_m40.mp3`..`_gtr_m76.mp3`). The leading `_` prevents Anki's "Check Media" from deleting audio triggered by JS fret clicks.
   - Place `{{AudioTag}}` (`[sound:_gtr_mXX.mp3]`) ONLY on the **Back** template so Anki Desktop/Mobile natively auto-plays on flip (and supports the `R` replay shortcut) without spoiling the Front. Do NOT call JS `audio.play()` automatically on Back load—that would double-play on top of Anki's native `[sound:...]` autoplay! Only call JS `audio.play()` on user clicks (Front 12-note pad clicks, Front fret clicks, or Back explorer clicks).
6. **Music Theory & Orientation Rules:**
   - String numbering: `6 = Low E (E2, MIDI 40)`, `5 = A (A2, 45)`, `4 = D (D3, 50)`, `3 = G (G3, 55)`, `2 = B (B3, 59)`, `1 = High e (E4, 64)`.
   - Default orientation matches the standard **fretboard note chart** (Right-Handed Player POV): String `1` (High e) at the **TOP**, String `6` (Low E) at the **BOTTOM**; Angled glossy black Jackson-style headstock + Nut (`Fret 0`) on the **LEFT**, Frets `1–12` extending to the **RIGHT**.
   - Dual accidentals ONLY: `C# / D♭`, `D# / E♭`, `F# / G♭`, `G# / A♭`, `A# / B♭`.
7. **Deterministic `genanki` Builds:**
   - Hardcode fixed `model_id`, `deck_id`, and `genanki.guid_for(...)` keys so re-importing updates cards cleanly without creating duplicates.
   - Order note insertion strictly by **Fret `0 → 12`**, then **String `6 → 1`** so Anki introduces 1–2 full frets (all 6 strings) per day.
8. **Verification:**
   - Run `pytest` after every Python/template/build change.
   - Update and check `preview/preview_harness.html` whenever changing templates or SVG visuals.
/* ============================================================================
   Electric Guitar Fretboard Anki — shared fretboard engine
   Inlined into every card template by scripts/03_build_apkg.py.
   Exposes the global `GF` namespace:
     GF.AudioController.playMidi(midi) -> user-click audio (never auto-play)
     GF.playNote(midi)                 -> alias to AudioController.playMidi
     GF.buildFretboard(opts)           -> interactive SVG neck instance
     GF.getAttempt / saveAttempt / resetAttempt  -> sessionStorage helpers
     GF.noteInfo(midi), GF.findPositionForMidi(midi), GF.nearestMidiForPitchClass(pc, ref)
   Vanilla ES6 only. No frameworks, no document-ready or window-load listeners.
   ========================================================================== */
((global) => {
  "use strict";

  // ------------------------------------------------------------ theory ----
  const OPEN_MIDI = { 6: 40, 5: 45, 4: 50, 3: 55, 2: 59, 1: 64 };
  const STRING_NAMES = { 6: "Low E", 5: "A", 4: "D", 3: "G", 2: "B", 1: "High e" };
  const STRING_ORDINALS = { 6: "6th", 5: "5th", 4: "4th", 3: "3rd", 2: "2nd", 1: "1st" };
  const SHARP = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
  const FLAT = ["C", "D♭", "D", "E♭", "E", "F", "G♭", "G", "A♭", "A", "B♭", "B"];
  const DUAL = {
    0: ["C", "C"], 1: ["C#", "D♭"], 2: ["D", "D"], 3: ["D#", "E♭"],
    4: ["E", "E"], 5: ["F", "F"], 6: ["F#", "G♭"], 7: ["G", "G"],
    8: ["G#", "A♭"], 9: ["A", "A"], 10: ["A#", "B♭"], 11: ["B", "B"],
  };
  const MIDI_MIN = 40, MIDI_MAX = 76;

  function noteInfo(midi) {
    const pc = ((midi % 12) + 12) % 12;
    const octave = Math.floor(midi / 12) - 1;
    const [sharp, flat] = DUAL[pc];
    const display = sharp === flat ? sharp : sharp + " / " + flat;
    const scientific = sharp === flat
      ? sharp + octave
      : sharp + octave + " / " + flat + octave;
    return { pc, octave, display, scientific };
  }

  function findPositionForMidi(midi, preferString) {
    const candidates = [];
    for (let s = 6; s >= 1; s--) {
      const f = midi - OPEN_MIDI[s];
      if (f >= 0 && f <= 12) candidates.push({ s, f });
    }
    if (!candidates.length) return null;
    if (preferString != null) {
      const hit = candidates.find((c) => c.s === preferString);
      if (hit) return hit;
    }
    return candidates[0];
  }

  function nearestMidiForPitchClass(pc, refMidi) {
    let best = null;
    for (let m = MIDI_MIN; m <= MIDI_MAX; m++) {
      if (m % 12 !== pc) continue;
      if (best === null || Math.abs(m - refMidi) < Math.abs(best - refMidi)) best = m;
    }
    return best;
  }

  // ------------------------------------------------------------- audio ----
  // In Anki, relative "_gtr_m45.mp3" resolves against the collection media
  // dir. The preview harness sets window.__GF_AUDIO_BASE to
  // "../assets/processed_audio/" before rendering Front or Back.
  const audioCache = Object.create(null);

  const AudioController = {
    playMidi(midi) {
      const m = Number(midi);
      if (!Number.isFinite(m)) return;
      const base = (global.__GF_AUDIO_BASE || "") + "";
      const url = base + "_gtr_m" + m + ".mp3";
      let a = audioCache[url];
      if (!a) {
        a = new Audio(url);
        a.preload = "auto";
        a.onerror = () => {
          console.warn("GF: audio load failed for " + url);
        };
        audioCache[url] = a;
      }
      try {
        if (a.readyState > 0) a.currentTime = 0;
        const p = a.play();
        if (p && typeof p.catch === "function") {
          p.catch((err) => { console.warn("GF: audio play blocked for " + url, err); });
        }
      } catch (e) {
        console.warn("GF: audio play threw for " + url, e);
      }
    }
  };

  function playNote(midi) {
    AudioController.playMidi(midi);
  }

  // ---------------------------------------------------------- storage ------
  // sessionStorage keyed by PositionId; AnkiMobile/Previewer may throw or
  // return null, so every access is guarded.
  function storageKey(pid) { return "gf_attempt::" + pid; }

  function getAttempt(pid) {
    try {
      const raw = sessionStorage.getItem(storageKey(pid));
      if (!raw) return null;
      const obj = JSON.parse(raw);
      if (obj && typeof obj === "object" && typeof obj.attempts === "number") return obj;
      return null;
    } catch (e) { return null; }
  }

  function saveAttempt(pid, state) {
    try { sessionStorage.setItem(storageKey(pid), JSON.stringify(state)); }
    catch (e) { /* private mode — keep state in memory only */ }
  }

  function resetAttempt(pid) {
    try { sessionStorage.removeItem(storageKey(pid)); } catch (e) {}
  }

  // ------------------------------------------------------- orientation ------
  // Persist "gf_orientation" ("horizontal" default / "vertical"); AnkiMobile
  // may throw on storage access, so every access is guarded.
  function getStoredOrientation() {
    try {
      const v = global.localStorage ? global.localStorage.getItem("gf_orientation") : null;
      return v === "vertical" ? "vertical" : "horizontal";
    } catch (e) { return "horizontal"; }
  }

  function setStoredOrientation(o) {
    try {
      if (global.localStorage) global.localStorage.setItem("gf_orientation", o);
    } catch (e) { /* private mode — keep orientation in memory only */ }
  }

  // ------------------------------------------------------- SVG geometry ----
  // ViewBox 1370x396: traced Jackson headstock (x = 18..490), Nut (490..498),
  // Tapered Neck (498..1340), centered vertically around y = 152.
  const VIEW_W = 1370, VIEW_H = 396;
  const NUT_X0 = 490, NUT_X1 = 498;
  const BOARD_X0 = 498, FRET12_X = 1332, BOARD_X1 = 1340;
  const NUT_TOP_Y = 94, NUT_BOT_Y = 210;
  const END_TOP_Y = 78, END_BOT_Y = 226;
  const BRIDGE_X = 1358;
  const NECK_SPAN_X = BOARD_X1 - NUT_X0;

  // Note-chart orientation: string 1 (high e) on TOP, string 6 (low E) on the
  // BOTTOM. This matches the standard nut-left/frets-right fretboard chart.
  const NUT_STRING_Y = { 1: 102.3, 2: 123.1, 3: 143.7, 4: 163.8, 5: 184.9, 6: 202.8 };
  const END_STRING_Y = { 1: 89, 2: 114, 3: 139, 4: 164, 5: 189, 6: 214 };
  const GAUGE = { 6: 3.6, 5: 2.9, 4: 2.3, 3: 1.8, 2: 1.4, 1: 1.1 };

  // Equal-temperament fret spacing from BOARD_X0 (498) to FRET12_X (1332).
  const FRET_X = [BOARD_X0];
  for (let n = 1; n <= 12; n++) {
    const ratio = (1 - Math.pow(2, -n / 12)) / 0.5;
    FRET_X[n] = BOARD_X0 + (FRET12_X - BOARD_X0) * ratio;
  }

  function neckT(x) {
    return (x - NUT_X0) / NECK_SPAN_X;
  }

  function neckTopY(x) {
    return NUT_TOP_Y + (END_TOP_Y - NUT_TOP_Y) * neckT(x);
  }

  function neckBotY(x) {
    return NUT_BOT_Y + (END_BOT_Y - NUT_BOT_Y) * neckT(x);
  }

  function stringYAtX(s, x) {
    return NUT_STRING_Y[s] + (END_STRING_Y[s] - NUT_STRING_Y[s]) * neckT(x);
  }

  function fretCenter(n) {
    return n === 0 ? (NUT_X0 + NUT_X1) / 2 : (FRET_X[n - 1] + FRET_X[n]) / 2;
  }

  function rowBandAtX(s, x) {
    // String 1 is the top row; string 6 is the bottom row. Each row spans
    // from the neck edge (or the midpoint to the string above) down to the
    // neck edge (or the midpoint to the string below).
    const top = s === 1
      ? neckTopY(x)
      : (stringYAtX(s - 1, x) + stringYAtX(s, x)) / 2;
    const bot = s === 6
      ? neckBotY(x)
      : (stringYAtX(s, x) + stringYAtX(s + 1, x)) / 2;
    return [top, bot];
  }

  // Vertical mode reuses the Horizontal geometry above verbatim inside a
  // 90-degree rotated <g> (see createVerticalBoard), so no separate
  // vertical constants are needed.

  // Traced Jackson headstock silhouette path (source viewBox 593x616),
  // transposed into horizontal Player POV via matrix(0, 0.8084, 0.8084, 0, 16.68, -27.59).
  const HEADSTOCK_D =
    "M150.6,604.1 C150.7,597.5 150.9,590.4 151.1,588.4 C151.4,583.7 151.4,582.2 151.0,576.8 C150.9,574.3 150.7,570.4 150.5,568.1 C150.0,558.8 149.1,553.2 147.7,549.4 C147.3,548.3 146.6,546.4 146.1,545.1 C142.4,534.9 138.5,526.3 135.6,521.4 C134.1,519.0 128.3,510.6 127.0,509.1 C126.7,508.7 125.6,507.3 124.6,506.1 C118.6,498.6 108.7,488.7 101.6,483.3 C100.1,482.1 98.3,480.6 97.6,480.0 C96.9,479.4 95.8,478.5 95.1,478.1 C94.4,477.6 93.2,476.8 92.5,476.2 C89.5,474.0 85.0,470.7 82.0,468.6 C80.7,467.7 78.9,466.3 78.0,465.5 C77.1,464.7 75.7,463.6 74.8,462.9 C72.0,460.8 70.1,458.2 69.8,456.0 C69.4,453.2 72.2,448.7 82.8,434.9 C83.9,433.4 86.2,430.4 87.8,428.2 C89.4,426.1 91.3,423.7 91.9,422.8 C92.6,422.0 94.1,420.0 95.4,418.4 C96.6,416.8 98.2,414.8 98.8,413.9 C101.4,410.7 101.5,410.5 101.5,409.4 C101.5,407.9 101.1,407.0 100.3,406.7 C99.9,406.6 98.7,405.8 97.6,405.1 C94.3,402.9 92.5,402.9 90.0,405.1 C89.2,405.9 88.4,406.5 88.2,406.5 C88.1,406.5 87.4,407.0 86.7,407.7 C85.5,408.8 79.3,413.6 77.8,414.6 C76.8,415.2 76.1,415.1 74.8,413.9 C74.1,413.4 72.8,412.3 71.9,411.6 C63.7,405.4 60.7,402.9 59.8,401.5 C58.7,399.8 59.2,389.6 60.6,384.0 C62.7,375.7 67.5,368.8 74.2,364.3 C83.0,358.5 90.5,355.8 95.0,356.7 C96.9,357.1 102.4,361.0 108.0,365.8 C108.8,366.4 110.0,367.5 110.9,368.1 C112.7,369.6 113.0,369.9 113.0,370.8 C113.0,371.5 110.4,377.3 107.7,382.8 C106.4,385.4 106.2,386.1 106.1,387.6 L105.9,389.3 L107.3,390.6 C109.8,393.0 111.7,394.3 112.9,394.2 C114.1,394.2 114.6,393.9 116.5,391.5 C117.0,390.8 118.0,389.5 118.9,388.5 C119.7,387.5 120.7,386.3 121.1,385.7 C122.4,384.1 124.1,382.0 124.8,381.1 C125.5,380.2 128.7,376.2 130.7,373.7 C131.5,372.7 132.4,371.6 132.8,371.1 C133.1,370.7 134.5,368.9 135.9,367.1 C137.2,365.4 139.3,362.8 140.4,361.4 C141.5,360.0 143.6,357.3 145.0,355.5 C147.5,352.3 148.3,351.3 151.2,347.6 C153.6,344.4 153.0,343.2 147.4,340.2 C145.8,339.3 144.2,339.7 142.1,341.5 C140.4,343.0 138.6,344.4 136.0,346.3 C134.9,347.2 132.9,348.6 131.7,349.6 C129.2,351.4 129.2,351.4 128.2,350.9 C127.6,350.6 126.8,350.0 121.4,345.4 C110.9,336.6 111.7,337.7 111.8,333.3 C111.8,318.9 115.8,309.2 124.1,303.0 C131.2,297.7 136.6,294.9 143.0,293.0 C147.5,291.7 147.4,291.7 152.7,296.0 C153.7,296.8 155.9,298.5 157.6,299.9 C163.1,304.2 165.0,305.7 165.1,306.3 C165.3,306.8 165.0,307.8 161.8,314.9 C157.3,325.0 157.3,324.8 160.9,328.0 C162.9,329.8 163.8,330.3 164.8,330.2 C165.6,330.1 165.9,329.8 170.8,323.6 C172.6,321.3 175.1,318.1 178.6,313.6 C179.4,312.7 181.1,310.4 182.5,308.6 C183.9,306.8 185.6,304.6 186.3,303.8 C187.0,302.9 188.2,301.4 188.8,300.5 C189.5,299.6 191.2,297.4 192.7,295.6 C194.1,293.8 195.9,291.5 196.7,290.5 C197.5,289.4 199.3,287.0 200.8,285.2 C203.7,281.4 204.0,281.0 204.0,280.2 C204.0,278.7 203.5,278.2 198.9,275.1 C197.0,273.8 195.0,273.9 193.1,275.5 C192.6,275.8 191.8,276.5 191.2,276.9 C190.0,277.8 187.0,280.3 184.6,282.3 C181.0,285.2 179.7,286.2 179.3,286.2 C178.7,286.2 177.6,285.5 175.8,284.0 C172.4,281.0 169.3,278.3 167.6,277.0 C165.1,275.0 161.9,272.0 161.6,271.4 C161.2,270.7 161.5,263.0 162.0,259.9 C163.2,252.2 165.4,246.4 169.1,241.5 C175.4,232.9 192.9,224.3 198.4,227.0 C198.9,227.3 200.4,228.3 201.6,229.4 C202.9,230.4 204.9,232.1 206.1,233.1 C208.9,235.4 213.4,239.3 214.2,240.2 C215.0,241.0 214.9,241.4 213.6,244.1 C211.5,248.5 208.4,255.4 208.0,256.8 C207.0,259.9 207.3,260.7 210.6,263.1 C213.9,265.6 215.1,265.9 216.6,264.4 C217.4,263.7 226.7,252.1 232.9,244.2 C234.0,242.8 235.4,241.0 236.1,240.2 C236.8,239.3 237.6,238.3 237.9,238.0 C238.2,237.6 239.7,235.6 241.4,233.5 C243.0,231.4 245.1,228.8 245.9,227.8 C246.7,226.7 248.3,224.6 249.5,223.1 C253.9,217.6 253.8,217.8 253.7,216.6 C253.7,215.5 253.9,215.6 250.0,212.5 C247.6,210.5 247.1,210.3 245.4,210.3 C244.2,210.3 243.9,210.4 243.2,210.9 C242.7,211.3 242.0,211.9 241.6,212.1 C241.2,212.4 239.6,213.7 238.1,215.0 C236.5,216.3 234.8,217.7 234.2,218.1 C233.6,218.5 232.3,219.5 231.4,220.2 C228.5,222.5 228.8,222.5 225.1,219.5 C214.3,210.8 211.4,208.4 211.0,207.6 C209.9,205.1 210.9,195.0 212.7,189.1 C213.9,185.3 216.0,181.2 217.9,178.7 C219.2,177.1 223.7,172.5 224.8,171.8 C225.1,171.6 226.1,170.9 226.9,170.3 C228.2,169.2 230.9,167.4 232.5,166.5 C235.4,164.7 241.2,162.8 243.6,162.8 C248.2,162.7 261.4,171.9 263.7,176.5 C264.5,178.1 264.4,178.2 262.5,182.2 C258.0,191.4 257.0,194.0 257.3,195.4 C257.8,197.3 263.6,201.7 265.6,201.7 C267.0,201.7 267.1,201.6 270.7,197.0 C272.6,194.6 275.1,191.4 276.4,189.8 C280.3,184.8 284.5,179.4 285.4,178.2 C286.0,177.5 287.3,175.8 288.5,174.3 C289.7,172.8 291.5,170.5 292.5,169.1 C293.5,167.8 295.7,165.0 297.2,163.0 C302.3,156.5 303.9,154.4 304.2,153.8 C304.9,152.5 304.3,151.2 302.3,150.1 C301.7,149.7 300.5,148.9 299.7,148.2 C298.0,146.8 297.4,146.5 295.5,146.5 C294.1,146.5 293.9,146.6 292.6,147.6 C289.3,150.0 289.5,149.9 284.2,154.6 C279.7,158.4 279.9,158.4 276.2,155.3 C274.9,154.2 273.2,152.8 272.4,152.2 C267.4,148.2 263.0,144.4 262.7,143.7 C261.2,140.5 261.9,129.7 264.0,123.9 C267.2,114.7 272.3,109.0 283.4,102.1 C286.0,100.5 289.3,99.3 292.7,98.6 C296.1,97.9 296.1,97.9 297.4,98.4 C298.7,98.8 301.3,100.4 303.1,101.9 C303.5,102.2 304.8,103.2 306.0,104.1 C313.1,109.2 315.2,111.0 315.2,112.2 C315.2,112.8 313.9,115.7 311.2,121.1 C306.2,131.3 306.3,130.6 310.0,134.4 C313.2,137.7 314.7,138.8 316.3,138.9 L317.5,139.1 L318.9,137.6 C319.7,136.8 320.9,135.3 321.7,134.3 C322.5,133.3 324.0,131.3 325.1,129.9 C326.2,128.5 327.8,126.4 328.7,125.2 C329.5,124.1 331.2,121.8 332.4,120.2 C333.7,118.7 336.6,114.8 339.0,111.6 C341.4,108.5 345.4,103.1 348.0,99.8 C350.5,96.4 353.1,92.9 353.8,92.0 C355.9,89.3 355.5,88.3 351.6,86.2 C350.2,85.5 348.9,84.7 348.5,84.5 C348.2,84.2 347.6,84.0 347.2,84.0 C346.5,84.0 343.9,85.3 343.6,85.8 C343.6,85.9 343.1,86.1 342.6,86.3 C342.0,86.4 341.3,86.9 341.0,87.3 C340.5,87.9 340.1,88.1 338.9,88.2 C337.2,88.4 336.3,89.0 334.9,90.5 C333.3,92.4 329.6,94.5 328.7,94.0 C327.8,93.5 324.8,91.2 322.3,88.9 C320.9,87.7 318.9,85.9 317.9,85.1 C316.9,84.3 315.3,82.7 314.2,81.7 L312.3,79.9 L312.1,75.5 C311.8,66.3 314.3,57.5 319.2,51.1 C320.8,48.9 325.6,44.8 328.7,42.9 C329.1,42.6 330.3,41.9 331.3,41.2 C338.4,36.8 345.9,35.4 350.6,37.8 C354.3,39.7 361.1,44.6 363.6,47.3 C366.1,50.0 366.1,49.5 363.8,54.7 C362.6,57.1 361.6,59.2 361.5,59.4 C360.9,60.2 358.5,66.1 358.5,66.8 C358.5,69.2 363.7,74.0 366.3,74.0 C367.6,74.0 368.6,73.3 370.4,70.8 C373.6,66.5 377.8,61.1 379.7,58.8 C381.0,57.2 382.8,55.1 383.6,54.2 C388.7,48.1 395.8,42.0 401.9,38.6 C407.0,35.8 430.3,27.0 441.9,23.6 C442.6,23.4 443.9,23.0 444.8,22.6 C447.0,21.8 463.1,16.5 467.2,15.3 C469.1,14.7 472.6,13.6 475.0,12.8 C477.4,12.1 480.8,11.0 482.6,10.5 C484.4,9.9 486.7,9.2 487.6,8.9 C488.6,8.6 490.6,8.0 492.1,7.5 C493.6,7.1 495.3,6.6 495.9,6.4 C496.4,6.2 498.5,5.6 500.5,5.0 C508.2,2.8 509.5,2.6 510.4,3.0 C511.4,3.4 511.6,4.1 510.9,5.3 C510.6,5.9 509.3,8.3 508.1,10.6 C506.9,13.0 505.8,15.2 505.5,15.6 C505.0,16.5 500.0,25.7 498.3,29.0 C496.8,31.8 492.3,40.2 492.0,40.8 C491.9,41.0 491.0,42.6 490.0,44.4 C489.1,46.2 487.3,49.4 486.1,51.6 C484.9,53.8 483.2,57.0 482.3,58.8 C481.4,60.5 480.2,62.8 479.6,63.9 C474.6,73.5 470.6,81.4 463.9,94.9 C454.9,113.0 450.2,122.4 450.2,122.6 C450.2,122.7 449.0,125.4 447.4,128.6 C445.8,131.8 444.5,134.5 444.5,134.6 C444.5,134.8 443.2,137.6 439.3,145.5 C437.9,148.4 436.8,150.8 436.7,150.9 C436.7,151.0 436.4,151.8 435.9,152.8 C432.4,160.3 429.0,167.5 428.0,169.8 C427.4,171.2 425.7,174.8 424.3,177.9 C420.9,185.5 417.9,192.0 415.4,197.9 C414.2,200.6 412.8,203.8 412.3,205.0 C411.7,206.2 410.2,209.7 408.9,212.9 C406.6,218.3 406.1,219.6 404.6,222.9 C403.5,225.6 402.0,229.2 401.4,230.8 C400.7,232.7 398.3,238.4 397.4,240.4 C397.0,241.2 396.0,243.5 395.3,245.5 C394.5,247.5 392.9,251.3 391.9,254.0 C387.1,266.0 383.0,276.6 382.4,278.2 C382.2,278.9 381.2,281.4 380.3,283.8 C379.3,286.2 378.5,288.3 378.5,288.4 C378.5,288.5 378.0,289.9 377.4,291.4 C376.4,293.9 375.4,296.5 373.1,302.6 C372.7,303.9 371.8,306.1 371.3,307.6 C370.7,309.1 369.7,312.0 369.0,314.0 C366.2,321.8 365.5,323.7 364.5,326.5 C363.9,328.1 363.3,330.0 363.0,330.8 C362.7,331.5 362.2,332.9 361.9,333.9 C360.5,337.5 357.8,345.4 357.8,345.8 C357.8,346.0 357.5,346.7 357.2,347.5 C356.8,348.2 356.3,349.6 356.0,350.5 C355.7,351.4 354.8,354.0 354.0,356.2 C352.0,362.0 352.0,362.0 350.0,368.2 C349.0,371.3 347.8,374.9 347.4,376.1 C346.9,377.4 345.7,381.1 344.6,384.4 C343.6,387.7 342.1,392.1 341.4,394.2 C340.7,396.4 339.2,400.8 338.1,404.1 C337.1,407.4 335.1,413.5 333.7,417.6 C332.4,421.8 330.9,426.5 330.4,428.2 C329.9,430.0 329.2,432.2 328.9,433.1 C328.1,435.5 326.5,440.5 325.4,444.1 C324.9,445.8 323.9,448.9 323.2,451.0 C322.0,454.8 321.3,457.3 319.7,462.6 C319.3,464.1 318.7,466.2 318.4,467.1 C318.1,468.1 317.4,470.2 317.0,471.9 C316.0,475.8 315.4,478.1 315.0,478.7 C314.9,479.0 314.6,479.8 314.5,480.4 C314.4,481.1 314.0,482.6 313.6,483.9 C313.3,485.1 312.8,486.9 312.6,487.8 C311.9,490.5 310.7,494.9 309.5,499.2 C308.8,501.5 308.0,504.6 307.7,506.0 C307.3,507.4 306.5,510.3 305.8,512.4 C305.1,514.4 304.2,517.3 303.9,518.8 C303.6,520.2 302.7,523.2 301.9,525.4 C301.2,527.6 299.9,531.4 299.0,534.0 C298.1,536.6 297.4,539.4 297.2,540.4 C297.0,542.5 295.8,548.2 295.6,548.6 C295.5,548.7 295.3,550.1 295.1,551.7 C294.9,553.3 294.6,556.1 294.4,558.0 C294.1,559.9 293.9,562.1 293.8,562.9 C293.6,564.1 293.4,564.8 292.8,565.6 C291.9,566.8 291.2,569.3 291.2,571.2 C291.2,571.9 291.1,572.9 290.9,573.5 C290.2,575.3 290.4,576.8 291.3,577.6 C291.7,578.0 292.1,578.2 292.3,578.2 C292.8,578.2 292.8,579.5 292.3,580.8 C292.0,581.5 291.8,582.4 291.8,582.6 C291.7,583.2 292.5,584.0 292.9,584.0 C293.9,584.0 294.0,588.5 293.7,606.0 C293.7,607.0 293.8,608.8 293.9,609.8 C294.0,610.9 294.0,612.7 293.9,613.9 L293.7,616.0 L277.4,616.0 L261.0,616.0 L261.0,615.3 C261.0,614.5 260.6,614.0 259.8,614.0 C259.2,614.0 258.5,614.8 258.5,615.6 C258.5,616.0 257.9,616.0 247.2,616.0 L235.9,616.0 L236.1,609.3 C236.2,605.6 236.4,601.6 236.5,600.4 C236.9,596.4 237.2,587.2 236.9,586.8 C236.6,586.4 235.6,586.4 235.3,586.8 C234.5,587.9 233.9,595.1 233.6,607.1 L233.4,616.0 L222.8,616.0 L212.1,616.0 L212.0,611.7 C211.9,607.2 211.8,606.8 210.9,606.8 C209.7,606.8 209.6,607.3 209.7,611.8 L209.7,616.0 L198.7,616.0 L187.8,616.0 L187.8,611.3 C187.8,606.2 187.6,605.8 186.4,605.8 C185.3,605.8 185.2,606.2 185.1,611.2 L184.9,616.0 L174.2,616.0 L163.6,616.0 L163.6,601.9 C163.6,588.3 163.3,578.6 162.8,575.2 C162.6,574.3 162.5,573.0 162.5,572.4 C162.5,571.8 162.3,570.0 162.1,568.3 C161.9,566.7 161.6,563.6 161.4,561.4 C161.2,559.2 160.8,556.0 160.6,554.2 C160.4,552.5 160.2,549.9 160.0,548.4 C159.9,546.9 159.7,545.0 159.6,544.2 C159.5,543.5 159.3,541.7 159.1,540.2 C158.7,537.2 158.4,534.1 158.0,529.9 C157.8,528.2 157.6,525.5 157.4,523.9 C157.2,522.2 156.9,519.8 156.8,518.5 C156.2,513.2 155.7,508.7 155.4,505.9 C155.1,504.2 154.9,501.8 154.7,500.4 C154.6,499.0 154.3,496.4 154.1,494.6 C153.9,492.8 153.6,490.1 153.5,488.4 C153.4,486.8 153.2,484.7 153.0,483.7 C152.9,482.7 152.5,479.6 152.2,476.9 C152.0,474.1 151.6,471.1 151.5,470.1 C151.4,469.2 151.1,467.1 151.0,465.5 C150.8,463.9 150.6,461.8 150.5,460.8 C149.7,454.4 149.5,451.5 149.9,450.8 C150.4,449.7 150.3,449.0 149.5,448.1 C148.9,447.4 148.8,447.2 148.7,444.2 C148.6,442.5 148.4,440.7 148.2,440.1 C148.1,439.6 148.0,438.6 148.0,437.9 C148.0,436.1 146.9,435.3 146.0,436.4 C145.5,437.0 145.6,453.2 146.1,453.9 C146.3,454.3 146.6,456.3 147.1,461.2 C147.4,463.2 147.6,465.8 147.8,467.0 C147.9,468.2 148.1,470.2 148.2,471.5 C148.4,472.8 148.7,475.5 148.9,477.5 C149.1,479.5 149.4,482.2 149.5,483.6 C150.1,490.4 150.3,491.9 150.6,494.8 C150.8,496.5 151.2,499.6 151.4,501.8 C151.6,503.9 151.9,506.5 152.0,507.5 C152.1,508.5 152.3,510.2 152.4,511.2 C152.5,512.3 152.7,514.6 152.9,516.4 C153.1,518.2 153.4,521.3 153.6,523.4 C153.8,525.4 154.1,527.9 154.2,528.8 C154.4,529.6 154.6,532.0 154.8,533.9 C154.9,535.8 155.1,538.2 155.3,539.2 C155.4,540.3 155.8,543.8 156.1,547.1 C157.0,555.2 157.5,559.4 157.6,560.6 C157.8,561.9 158.4,567.8 158.9,573.1 C159.1,575.3 159.4,578.2 159.5,579.5 C160.2,586.3 160.8,602.4 160.5,605.2 C160.4,606.4 160.3,609.3 160.3,611.7 L160.2,616.0 L155.3,616.0 L150.4,616.0 L150.6,604.1 Z";

  // ---------------------------------------------------- SVG builders ------
  function defsSvg() {
    return `
    <defs>
      <linearGradient id="gfJsFace" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#242021"/><stop offset="1" stop-color="#131112"/>
      </linearGradient>
      <clipPath id="gfJsClip"><path d="${HEADSTOCK_D}"/></clipPath>
      <clipPath id="gfHeadCut"><rect x="0" y="0" width="${NUT_X0}" height="${VIEW_H}"/></clipPath>
      <linearGradient id="gfWood" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#241c19"/>
        <stop offset="0.5" stop-color="#2f2521"/>
        <stop offset="1" stop-color="#1d1714"/>
      </linearGradient>
      <clipPath id="gfBoardClip">
        <polygon points="${BOARD_X0},${neckTopY(BOARD_X0).toFixed(2)} ${BOARD_X1},${END_TOP_Y} ${BOARD_X1},${END_BOT_Y} ${BOARD_X0},${neckBotY(BOARD_X0).toFixed(2)}"/>
      </clipPath>
      <linearGradient id="gfNut" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stop-color="#b8b1a3"/>
        <stop offset="0.5" stop-color="#d2ccbf"/>
        <stop offset="1" stop-color="#a29b8d"/>
      </linearGradient>
      <radialGradient id="gfInlay" cx="0.35" cy="0.3" r="0.9">
        <stop offset="0" stop-color="#f2ede0"/>
        <stop offset="0.7" stop-color="#cfc8b6"/>
        <stop offset="1" stop-color="#a09988"/>
      </radialGradient>
      <linearGradient id="gfStringWound" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#f4f7fa"/>
        <stop offset="0.45" stop-color="#e8eef5"/>
        <stop offset="0.62" stop-color="#98a2ad"/>
        <stop offset="1" stop-color="#5f6873"/>
      </linearGradient>
      <linearGradient id="gfStringPlain" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#fbfdff"/>
        <stop offset="0.45" stop-color="#e8eef5"/>
        <stop offset="0.68" stop-color="#aeb8c2"/>
        <stop offset="1" stop-color="#79838d"/>
      </linearGradient>
    </defs>`;
  }

  function headstockSvg() {
    const posts = [
      [388, 107], [337, 171.5], [286, 236],
      [235, 300.5], [184, 365], [133, 429.5],
    ];
    let postsSvg = "";
    for (const [px, py] of posts) {
      postsSvg += `
      <g transform="translate(${px},${py})">
        <circle cy="4" r="22" fill="#1f1c1e" stroke="#3b373a" stroke-width="2.5"/>
        <polygon points="11.7,6.7 0.0,13.5 -11.7,6.7 -11.7,-6.8 -0.0,-13.5 11.7,-6.8" fill="#322f33" stroke="#615d64" stroke-width="1.3"/>
        <circle r="7.5" fill="#111011" stroke="#a6a3a8" stroke-width="1.7"/>
        <circle r="4" fill="#0d0c0d"/>
        <path d="M-4.6,-2.2 A5.2,5.2 0 0 1 0.5,-5.2" fill="none" stroke="#f1efef" stroke-width="1.4" stroke-linecap="round" opacity=".9"/>
      </g>`;
    }

    return `
    <g class="gf-headstock" clip-path="url(#gfHeadCut)" pointer-events="none">
      <g transform="matrix(0, 0.8084, 0.8084, 0, 16.68, -27.59)">
        <path d="${HEADSTOCK_D}" fill="url(#gfJsFace)"/>
        <polyline points="510,3.5 468,82 426,169 392,248 362,327 322,448 305,511 296,536 293,560 292.5,584"
                  fill="none" stroke="#d9bcae" stroke-width="2.2" stroke-linejoin="round"/>
        <g clip-path="url(#gfJsClip)">
          <polygon points="206.5,437 240,436.5 282,586 165,586" fill="#2b292d" stroke="#f1eeee" stroke-width="1.7" stroke-linejoin="round"/>
          <g fill="#0a0a0b" stroke="#55535a" stroke-width="1">
            <circle cx="221.7" cy="451.7" r="3.6"/><circle cx="190" cy="570.7" r="3.6"/><circle cx="254" cy="568" r="3.6"/>
          </g>
        </g>
        <g>${postsSvg}</g>
        <g fill="none" stroke="#dcd3cc" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">
          <path d="M399,112 L285.5,578 L285,586"/>
          <path d="M348,176.5 L263.5,578 L262.8,586"/>
          <path d="M297,241 L237,578 L236.8,586"/>
          <path d="M246,305.5 L212,578 L211.9,586"/>
          <path d="M195,370 L186.5,578 L186.4,586"/>
          <path d="M144,434.5 L160.5,578 L160.7,586"/>
        </g>
      </g>
    </g>`;
  }

  function nutSvg() {
    const t0 = neckTopY(NUT_X0), b0 = neckBotY(NUT_X0);
    const t1 = neckTopY(NUT_X1), b1 = neckBotY(NUT_X1);
    let slots = "";
    for (let s = 6; s >= 1; s--) {
      const y = NUT_STRING_Y[s];
      slots += `<rect x="${NUT_X0 + 1.5}" y="${(y - GAUGE[s] / 2 - 0.5).toFixed(2)}" width="${NUT_X1 - NUT_X0 - 3}"
                     height="${(GAUGE[s] + 1).toFixed(1)}" rx="0.8" fill="#3a362e" opacity="0.85"/>`;
    }
    return `
    <g class="gf-nut" pointer-events="none">
      <polygon points="${NUT_X1},${t1.toFixed(2)} ${NUT_X1 + 2.5},${(t1 + 1).toFixed(2)} ${NUT_X1 + 2.5},${(b1 - 1).toFixed(2)} ${NUT_X1},${b1.toFixed(2)}"
               fill="#000000" opacity="0.35"/>
      <polygon points="${NUT_X0},${t0.toFixed(2)} ${NUT_X1},${t1.toFixed(2)} ${NUT_X1},${b1.toFixed(2)} ${NUT_X0},${b0.toFixed(2)}"
               fill="url(#gfNut)" stroke="#8d8676" stroke-width="0.8"/>
      ${slots}
    </g>`;
  }

  function boardSvg() {
    const t0 = neckTopY(BOARD_X0), b0 = neckBotY(BOARD_X0);

    // Tapered organic wood-grain streaks clipped to the fretboard trapezoid.
    const grains = [
      `M ${BOARD_X0} 108 Q 750 98, 1030 106 T ${BOARD_X1} 94`,
      `M ${BOARD_X0} 134 Q 780 142, 1050 128 T ${BOARD_X1} 130`,
      `M ${BOARD_X0} 156 Q 750 150, 1010 160 T ${BOARD_X1} 154`,
      `M ${BOARD_X0} 178 Q 790 186, 1060 174 T ${BOARD_X1} 186`,
      `M ${BOARD_X0} 198 Q 760 192, 1020 206 T ${BOARD_X1} 210`,
    ];
    let grainSvg = "";
    grains.forEach((d, i) => {
      grainSvg += `<path d="${d}" fill="none" stroke="${i % 2 ? "#42322b" : "#15100e"}"
                     stroke-width="${1 + (i % 3) * 0.45}" opacity="${0.24 + (i % 3) * 0.06}"/>`;
    });

    let frets = "";
    for (let n = 1; n <= 12; n++) {
      const x = FRET_X[n];
      const yt = neckTopY(x), yb = neckBotY(x);
      frets += `
      <line x1="${(x + 0.8).toFixed(2)}" y1="${yt.toFixed(2)}" x2="${(x + 0.8).toFixed(2)}" y2="${yb.toFixed(2)}"
            stroke="#59606a" stroke-width="1.5"/>
      <line x1="${(x - 0.4).toFixed(2)}" y1="${yt.toFixed(2)}" x2="${(x - 0.4).toFixed(2)}" y2="${yb.toFixed(2)}"
            stroke="#cfd6de" stroke-width="1.3"/>`;
    }

    let numbers = "";
    for (let n = 0; n <= 12; n++) {
      const cx = fretCenter(n);
      const yNum = neckTopY(cx) - 10;
      numbers += `<text x="${cx.toFixed(1)}" y="${yNum.toFixed(1)}" text-anchor="middle"
                     font-size="11" font-weight="${n === 0 ? 700 : 500}" fill="currentColor" opacity="0.72">${n}</text>`;
    }

    let inlays = "";
    for (const n of [3, 5, 7, 9]) {
      inlays += `<circle cx="${fretCenter(n).toFixed(1)}" cy="152" r="4.8" fill="url(#gfInlay)" opacity="0.9"/>`;
    }
    inlays += `<circle cx="${fretCenter(12).toFixed(1)}" cy="127" r="4.8" fill="url(#gfInlay)" opacity="0.9"/>`;
    inlays += `<circle cx="${fretCenter(12).toFixed(1)}" cy="177" r="4.8" fill="url(#gfInlay)" opacity="0.9"/>`;

    return `
    <g class="gf-board" pointer-events="none">
      <polygon points="${BOARD_X0},${t0.toFixed(2)} ${BOARD_X1},${END_TOP_Y} ${BOARD_X1},${END_BOT_Y} ${BOARD_X0},${b0.toFixed(2)}"
               fill="url(#gfWood)"/>
      <g clip-path="url(#gfBoardClip)">${grainSvg}</g>
      <line x1="${BOARD_X0}" y1="${(t0 + 1).toFixed(2)}" x2="${BOARD_X1}" y2="${END_TOP_Y + 1}"
            stroke="#d8cfc0" stroke-width="1" opacity="0.16"/>
      <line x1="${BOARD_X0}" y1="${(b0 - 1).toFixed(2)}" x2="${BOARD_X1}" y2="${END_BOT_Y - 1}"
            stroke="#d8cfc0" stroke-width="1" opacity="0.16"/>
      ${inlays}
      ${frets}
      ${numbers}
    </g>`;
  }

  function stringsSvg() {
    let out = `<g class="gf-strings" pointer-events="none">`;
    for (let s = 6; s >= 1; s--) {
      const yNut = NUT_STRING_Y[s];
      const yBridge = stringYAtX(s, BRIDGE_X);
      const g = GAUGE[s];
      const grad = s >= 4 ? "url(#gfStringWound)" : "url(#gfStringPlain)";
      const baseD = `M ${NUT_X0} ${yNut.toFixed(2)} L ${BRIDGE_X} ${yBridge.toFixed(2)}`;
      out += `
      <g class="gf-string" data-string="${s}" pointer-events="none">
        <path d="${baseD}" transform="translate(0,1.4)" stroke="#000000" stroke-opacity="0.4"
              stroke-width="${g}" fill="none"/>
        <path class="gf-string-main" data-string="${s}" d="${baseD}"
              stroke="${grad}" stroke-width="${g}" fill="none" stroke-linecap="round"/>
        <path d="${baseD}" transform="translate(0,${(-g * 0.28).toFixed(2)})"
              stroke="#ffffff" stroke-opacity="${s >= 4 ? 0.3 : 0.45}"
              stroke-width="${(g * 0.32).toFixed(2)}" fill="none"/>
        <path class="gf-string-env" data-string="${s}" d="" fill="none"
              stroke="#cfd6dd" stroke-opacity="0" stroke-width="${(g * 1.6).toFixed(2)}"/>
      </g>`;
    }
    out += `</g>`;
    return out;
  }

  function hitboxSvg() {
    let out = `<g class="gf-hitboxes">`;
    for (let s = 6; s >= 1; s--) {
      for (let f = 0; f <= 12; f++) {
        const x0 = f === 0 ? 466 : FRET_X[f - 1];
        const x1 = f === 0 ? BOARD_X0 : (f === 12 ? BOARD_X1 : FRET_X[f]);
        const cx = (x0 + x1) / 2;
        const [top, bot] = rowBandAtX(s, cx);
        out += `<rect class="tappable fret-hitbox gf-hitbox" data-string="${s}" data-fret="${f}"
                   x="${x0.toFixed(1)}" y="${top.toFixed(1)}" width="${(x1 - x0).toFixed(1)}" height="${(bot - top).toFixed(1)}"
                   rx="2" fill="transparent" pointer-events="all"/>`;
      }
    }
    out += `</g>`;
    return out;
  }

  // ---------------------------------------------- vertical board ----------
  // True 90-degree clockwise rotation of the Horizontal board: reuses the
  // exact Horizontal builders/geometry inside a rotated <g>, so proportions,
  // traced Jackson headstock, tuners, truss cover, inlays, string gauges,
  // hitboxes, overlays and pluck animation are identical — only axes swap.
  // translate(VIEW_H,0) rotate(90) maps (x,y) -> (VIEW_H-y, x): the box
  // becomes VIEW_H x VIEW_W, headstock/nut at TOP, frets 1..12 DOWN,
  // String 6 (bottom horizontally) at LEFT, String 1 at RIGHT, and fret
  // numbers (drawn above the neck horizontally) end up on the RIGHT edge.
  function createVerticalBoard() {
    return `
      <svg class="gf-neck-svg gf-neck-svg-vertical" viewBox="0 0 ${VIEW_H} ${VIEW_W}" ` +
      `xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Guitar fretboard vertical" ` +
      `style="color: var(--gf-text, #1f2328)">` +
      `<g transform="translate(${VIEW_H},0) rotate(90)">` +
      defsSvg() +
      headstockSvg() +
      nutSvg() +
      boardSvg() +
      `<g class="gf-overlay-rows" pointer-events="none"></g>` +
      stringsSvg() +
      `<g class="gf-overlay-anchors" pointer-events="none"></g>` +
      `<g class="gf-overlay-found" pointer-events="none"></g>` +
      `<g class="gf-overlay-beacon" pointer-events="none"></g>` +
      `<g class="gf-overlay-flash" pointer-events="none"></g>` +
      `<g class="gf-overlay-badges" pointer-events="none"></g>` +
      hitboxSvg() +
      `</g></svg>`;
  }

  // ------------------------------------------------- vibration engine ------
  // Damped pluck: amp = maxAmp * exp(-t*6.5) * sin(t*95), ~550 ms.
  // Nut -> frettedX stays still along the tapered string line;
  // frettedX -> bridge oscillates via Q Bézier around interpolated yMid.
  const VIB_MS = 550;

  function makePluck(svgEl) {
    const vibState = Object.create(null); // per-instance, per-string rAF handle
    return function pluck(stringNum, fretNum) {
      const s = Number(stringNum);
      const f = Number(fretNum);
      if (!(s >= 1 && s <= 6 && f >= 0 && f <= 12)) return;
      const yNut = NUT_STRING_Y[s];
      const frettedX = f === 0 ? NUT_X1 : FRET_X[f];
      const yFret = stringYAtX(s, frettedX);
      const yBridge = stringYAtX(s, BRIDGE_X);
      const midX = (frettedX + BRIDGE_X) / 2;
      const yMid = stringYAtX(s, midX);
      const maxAmp = 3.6 + GAUGE[s] * 0.75;
      const main = svgEl.querySelector(`.gf-string-main[data-string="${s}"]`);
      const env = svgEl.querySelector(`.gf-string-env[data-string="${s}"]`);
      if (!main) return;

      if (vibState[s]) cancelAnimationFrame(vibState[s]);
      const baseD = `M ${NUT_X0} ${yNut.toFixed(2)} L ${BRIDGE_X} ${yBridge.toFixed(2)}`;
      const start = performance.now();

      function tick(now) {
        const t = (now - start) / 1000;
        if (t * 1000 >= VIB_MS) {
          main.setAttribute("d", baseD);
          if (env) { env.setAttribute("d", ""); env.setAttribute("stroke-opacity", "0"); }
          delete vibState[s];
          return;
        }
        const amp = maxAmp * Math.exp(-t * 6.5) * Math.sin(t * 95);
        const live = `M ${NUT_X0} ${yNut.toFixed(2)} L ${frettedX.toFixed(2)} ${yFret.toFixed(2)} Q ${midX.toFixed(2)} ${(yMid + amp).toFixed(2)} ${BRIDGE_X} ${yBridge.toFixed(2)}`;
        main.setAttribute("d", live);
        if (env) {
          const eAmp = amp * 1.7;
          env.setAttribute("d",
            `M ${frettedX.toFixed(2)} ${yFret.toFixed(2)} Q ${midX.toFixed(2)} ${(yMid + eAmp).toFixed(2)} ${BRIDGE_X} ${yBridge.toFixed(2)}`);
          env.setAttribute("stroke-opacity", (0.25 * Math.exp(-t * 6.5)).toFixed(3));
        }
        vibState[s] = requestAnimationFrame(tick);
      }
      vibState[s] = requestAnimationFrame(tick);
    };
  }

  // ---------------------------------------------------- main builder -------
  /* opts: {
     mount: HTMLElement,
     interactive: boolean        (click hitboxes fire onFretClick)
     onFretClick: (s, f) => void
     beacon: {s, f} | null       glowing target dot
     anchors: [{s,f,relation}]   dashed unison/octave rings
     highlightString: number     target string badge glow + row tint
     badges: boolean             show string number badges near nut
     zoomToggle: boolean         show Fit / Zoom toolbar button
     orientation: "horizontal" | "vertical"  (default: stored gf_orientation)
   } */
  function buildFretboard(opts) {
    const mount = opts.mount;
    if (!mount) throw new Error("GF.buildFretboard: mount element required");

    const toolbar = document.createElement("div");
    toolbar.className = "gf-toolbar";
    const scroll = document.createElement("div");
    scroll.className = "gf-neck-scroll";

    // Orientation state survives re-renders so toggles preserve beacon /
    // anchors / found / highlight without any template-side changes.
    let orientation = (opts.orientation === "vertical" || opts.orientation === "horizontal")
      ? opts.orientation : getStoredOrientation();
    let lastBeacon = opts.beacon || null;
    let lastAnchors = opts.anchors || null;
    let lastFound = [];
    let lastHighlight = (opts.highlightString != null ? opts.highlightString : null);
    let currentSvg = null;
    let currentPluck = null;
    let rowsG = null, anchorsG = null, foundG = null, beaconG = null, flashG = null, badgesG = null;
    let zoomBtn = null;

    function cardRootEl() {
      return mount.closest(".gf-card") || mount.closest(".gf-stage") || mount;
    }

    function applyOrientationClasses() {
      const r = cardRootEl();
      const isV = orientation === "vertical";
      r.classList.toggle("gf-vertical", isV);
      r.classList.toggle("gf-horizontal", !isV);
      mount.classList.toggle("gf-vertical", isV);
      mount.classList.toggle("gf-horizontal", !isV);
    }

    // Overlay coordinates are in Horizontal space; in Vertical mode the
    // whole <g> is rotated, so the same mapping lands correctly upright.
    function posXY(s, f) {
      const x = fretCenter(f);
      return { x: x, y: stringYAtX(s, x) };
    }

    function svgMarkupFor(o) {
      if (o === "vertical") return createVerticalBoard();
      return `
      <svg class="gf-neck-svg" viewBox="0 0 ${VIEW_W} ${VIEW_H}" ` +
        `xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Guitar fretboard" ` +
        `style="color: var(--gf-text, #1f2328)">` +
        defsSvg() +
        headstockSvg() +
        nutSvg() +
        boardSvg() +
        `<g class="gf-overlay-rows" pointer-events="none"></g>` +
        stringsSvg() +
        `<g class="gf-overlay-anchors" pointer-events="none"></g>` +
        `<g class="gf-overlay-found" pointer-events="none"></g>` +
        `<g class="gf-overlay-beacon" pointer-events="none"></g>` +
        `<g class="gf-overlay-flash" pointer-events="none"></g>` +
        `<g class="gf-overlay-badges" pointer-events="none"></g>` +
        hitboxSvg() +
        `</svg>`;
    }

    function renderBoard() {
      scroll.innerHTML = svgMarkupFor(orientation);
      currentSvg = scroll.querySelector("svg");
      currentPluck = makePluck(currentSvg);
      rowsG = currentSvg.querySelector(".gf-overlay-rows");
      anchorsG = currentSvg.querySelector(".gf-overlay-anchors");
      foundG = currentSvg.querySelector(".gf-overlay-found");
      beaconG = currentSvg.querySelector(".gf-overlay-beacon");
      flashG = currentSvg.querySelector(".gf-overlay-flash");
      badgesG = currentSvg.querySelector(".gf-overlay-badges");
      if (orientation === "vertical") scroll.classList.remove("gf-zoomed");
      if (zoomBtn) {
        zoomBtn.textContent = scroll.classList.contains("gf-zoomed") ? "Zoom: On" : "Fit / Zoom";
      }
      // Replay preserved state onto the fresh SVG.
      if (opts.badges) {
        drawBadges(lastHighlight != null ? lastHighlight : 0);
      }
      if (lastHighlight != null) setHighlightString(lastHighlight);
      if (lastBeacon) setBeacon(lastBeacon);
      if (lastAnchors) setAnchors(lastAnchors);
      if (lastFound && lastFound.length) setFound(lastFound);
    }

    function setOrientation(o) {
      orientation = o === "vertical" ? "vertical" : "horizontal";
      setStoredOrientation(orientation);
      if (orientation === "vertical") scroll.classList.remove("gf-zoomed");
      applyOrientationClasses();
      orientBtn.textContent = orientation === "vertical" ? "\u27F3 Horizontal" : "\u27F3 Vertical";
      renderBoard();
    }

    mount.appendChild(toolbar);
    mount.appendChild(scroll);

    // ---- Orientation toggle (visible at all viewport widths) ----
    const orientBtn = document.createElement("button");
    orientBtn.type = "button";
    orientBtn.className = "gf-orient-btn gf-orientation-toggle tappable";
    orientBtn.textContent = orientation === "vertical" ? "\u27F3 Horizontal" : "\u27F3 Vertical";
    orientBtn.addEventListener("click", () => {
      setOrientation(orientation === "vertical" ? "horizontal" : "vertical");
    });
    toolbar.appendChild(orientBtn);

    // ---- Fit / Zoom toggle (comfortable scroll on narrow portrait) ----
    if (opts.zoomToggle) {
      zoomBtn = document.createElement("button");
      zoomBtn.type = "button";
      zoomBtn.className = "gf-zoom-btn gf-zoom-toggle tappable";
      zoomBtn.textContent = "Fit / Zoom";
      zoomBtn.addEventListener("click", () => {
        scroll.classList.toggle("gf-zoomed");
        zoomBtn.textContent = scroll.classList.contains("gf-zoomed") ? "Zoom: On" : "Fit / Zoom";
      });
      toolbar.appendChild(zoomBtn);
    }

    applyOrientationClasses();

    // ---- Overlays ----
    // Overlay <g> refs (rowsG..badgesG) are assigned by renderBoard() on
    // every (re-)render; these functions always draw into the current SVG.

    function setHighlightString(s) {
      lastHighlight = (s == null ? null : s);
      if (!rowsG) return;
      rowsG.innerHTML = "";
      badgesG.innerHTML = "";
      if (s == null) return;
      drawBadges(s);
    }

    function drawBadges(activeString) {
      if (!badgesG) return;
      badgesG.innerHTML = "";
      const bx = 514;
      for (let s = 6; s >= 1; s--) {
        const y = stringYAtX(s, bx);
        const active = s === activeString;
        const c = document.createElementNS("http://www.w3.org/2000/svg", "circle");
        c.setAttribute("class", "gf-string-badge" + (active ? " gf-badge-active" : ""));
        c.setAttribute("cx", bx); c.setAttribute("cy", y.toFixed(1)); c.setAttribute("r", 7.5);
        const t = document.createElementNS("http://www.w3.org/2000/svg", "text");
        t.setAttribute("class", "gf-string-badge-text");
        t.setAttribute("x", bx); t.setAttribute("y", (y + 3.5).toFixed(1));
        t.setAttribute("text-anchor", "middle");
        t.textContent = String(s);
        badgesG.appendChild(c);
        badgesG.appendChild(t);
      }
    }

    function setBeacon(pos) {
      lastBeacon = pos || null;
      if (!beaconG) return;
      beaconG.innerHTML = "";
      if (!pos) return;
      const p = posXY(pos.s, pos.f);
      const cx = p.x;
      const cy = p.y;
      beaconG.innerHTML =
        `<circle class="gf-beacon-halo" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="13"/>` +
        `<circle class="gf-beacon-dot" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="8.5"/>`;
    }

    function setAnchors(list) {
      lastAnchors = list || null;
      if (!anchorsG) return;
      anchorsG.innerHTML = "";
      if (!list || !list.length) return;
      for (const nb of list) {
        const p = posXY(nb.s, nb.f);
        const cx = p.x;
        const cy = p.y;
        const rel = nb.relation || "unison";
        const title = rel === "unison" ? "Unison"
          : rel === "octave_up" ? "Octave above" : "Octave below";
        anchorsG.innerHTML +=
          `<g><title>${title} — String ${nb.s}, Fret ${nb.f}</title>` +
          `<circle class="gf-anchor-ring gf-relation-${rel}" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="14"/>` +
          `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="3" fill="currentColor" opacity="0.5"/></g>`;
      }
    }

    function setFound(list) {
      lastFound = list || [];
      if (!foundG) return;
      foundG.innerHTML = "";
      if (!list || !list.length) return;
      for (const pos of list) {
        const p = posXY(pos.s, pos.f);
        const cx = p.x;
        const cy = p.y;
        foundG.innerHTML +=
          `<circle class="gf-found-dot" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="8.5"/>`;
      }
    }

    function cellFlash(s, f, correct) {
      if (!flashG) return;
      const poly = document.createElementNS("http://www.w3.org/2000/svg", "polygon");
      poly.setAttribute("class", correct ? "gf-cell-correct" : "gf-cell-wrong");
      const x0 = f === 0 ? 466 : FRET_X[f - 1];
      const x1 = f === 0 ? BOARD_X0 : (f === 12 ? BOARD_X1 : FRET_X[f]);
      const [t0, b0] = rowBandAtX(s, x0);
      const [t1, b1] = rowBandAtX(s, x1);
      poly.setAttribute("points",
        `${x0.toFixed(1)},${t0.toFixed(1)} ${x1.toFixed(1)},${t1.toFixed(1)} ${x1.toFixed(1)},${b1.toFixed(1)} ${x0.toFixed(1)},${b0.toFixed(1)}`);
      flashG.appendChild(poly);
      setTimeout(() => { if (poly.parentNode) poly.parentNode.removeChild(poly); }, correct ? 1300 : 1000);
    }

    // ---- Interaction ----
    // Delegated on the persistent scroll container so clicks keep working
    // after an orientation re-render replaces the SVG markup.
    if (opts.interactive && typeof opts.onFretClick === "function") {
      scroll.addEventListener("click", (ev) => {
        const hit = ev.target.closest ? ev.target.closest(".fret-hitbox") : null;
        if (!hit) return;
        opts.onFretClick(Number(hit.dataset.string), Number(hit.dataset.fret));
      });
    }

    // Initial render (replays beacon / anchors / badges from opts).
    renderBoard();

    return {
      root: mount,
      get svg() { return currentSvg; },
      scroll,
      pluck: (s, f) => { if (currentPluck) currentPluck(s, f); },
      setBeacon,
      clearBeacon: () => setBeacon(null),
      setAnchors,
      clearAnchors: () => setAnchors([]),
      setFound,
      clearFound: () => setFound([]),
      setHighlightString,
      cellFlash,
      setOrientation,
      getOrientation: () => orientation,
    };
  }

  // ------------------------------------------------------------ export ------
  global.GF = {
    OPEN_MIDI, STRING_NAMES, STRING_ORDINALS, SHARP, FLAT, DUAL,
    MIDI_MIN, MIDI_MAX,
    noteInfo, findPositionForMidi, nearestMidiForPitchClass,
    AudioController,
    playNote,
    getAttempt, saveAttempt, resetAttempt,
    buildFretboard,
  };
})(window);

import argparse
import re
import shutil
import struct
import subprocess
import tempfile
from pathlib import Path

MIDI_MIN = 40  # Low E2 (6th string open)
MIDI_MAX = 76  # High E5 (1st string 12th fret)

NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]


def midi_to_name(midi: int) -> str:
    return f"{NOTE_NAMES[midi % 12]}{(midi // 12) - 1}"


def parse_sf2_presets(sf2_path: Path) -> list[tuple[int, int, str]]:
    """Read (bank, program, name) presets from a SoundFont 2 RIFF phdr chunk."""
    with sf2_path.open("rb") as f:
        header = f.read(12)
        if len(header) < 12 or header[:4] != b"RIFF" or header[8:12] != b"sfbk":
            raise ValueError(f"Not a valid .sf2 file: {sf2_path}")
        file_size = struct.unpack_from("<I", header, 4)[0] + 8
        presets: list[tuple[int, int, str]] = []

        def walk(end_pos: int) -> None:
            while f.tell() + 8 <= end_pos:
                cid, csize = struct.unpack("<4sI", f.read(8))
                body_end = f.tell() + csize
                if cid == b"LIST":
                    if f.read(4) == b"pdta":
                        walk(body_end)
                elif cid == b"phdr":
                    data = f.read(csize)
                    for off in range(0, len(data), 38):
                        if off + 38 > len(data):
                            break
                        name_raw, preset, bank, *_ = struct.unpack_from("<20sHHHIII", data, off)
                        name = name_raw.split(b"\x00", 1)[0].decode("ascii", errors="replace").strip()
                        presets.append((bank, preset, name))
                f.seek(body_end + (csize & 1))

        walk(file_size)
        if presets and presets[-1][2] == "EOP":
            presets.pop()
        return presets


def vlq(value: int) -> bytes:
    buf = [value & 0x7F]
    value >>= 7
    while value:
        buf.append((value & 0x7F) | 0x80)
        value >>= 7
    return bytes(reversed(buf))


def write_single_note_midi(
    midi_path: Path,
    note: int,
    bank: int,
    program: int,
    velocity: int = 105,
    hold_sec: float = 1.9,
) -> None:
    ppq = 480
    tempo_us = 500_000  # 120 BPM -> 960 ticks/sec
    hold_ticks = int(round(hold_sec * 960))
    tail_ticks = 480  # 0.5s tail after Note Off

    events = bytearray()
    events += vlq(0) + b"\xFF\x51\x03" + tempo_us.to_bytes(3, "big")
    events += vlq(0) + bytes([0xB0, 0x00, (bank >> 7) & 0x7F])
    events += vlq(0) + bytes([0xB0, 0x20, bank & 0x7F])
    events += vlq(0) + bytes([0xC0, program & 0x7F])
    events += vlq(0) + bytes([0x90, note & 0x7F, velocity & 0x7F])
    events += vlq(hold_ticks) + bytes([0x80, note & 0x7F, 0])
    events += vlq(tail_ticks) + b"\xFF\x2F\x00"

    header = b"MThd" + struct.pack(">IHHH", 6, 0, 1, ppq)
    track = b"MTrk" + struct.pack(">I", len(events)) + bytes(events)
    midi_path.write_bytes(header + track)


def render_with_fluidsynth(sf2_path: Path, midi_path: Path, wav_path: Path) -> tuple[bool, Path]:
    """Render MIDI via fluidsynth. Falls back to raw PCM if build lacks libsndfile."""
    cmd_wav = [
        "fluidsynth", "-ni", "-R", "0", "-C", "0", "-r", "44100", "-g", "1.0",
        "-T", "wav", "-F", str(wav_path), str(sf2_path), str(midi_path),
    ]
    res = subprocess.run(cmd_wav, capture_output=True, text=True)
    if res.returncode == 0 and wav_path.exists() and wav_path.read_bytes()[:4] == b"RIFF":
        return False, wav_path

    raw_path = wav_path.with_suffix(".raw")
    cmd_raw = [
        "fluidsynth", "-ni", "-R", "0", "-C", "0", "-r", "44100", "-g", "1.0",
        "-T", "raw", "-E", "little", "-F", str(raw_path), str(sf2_path), str(midi_path),
    ]
    res2 = subprocess.run(cmd_raw, capture_output=True, text=True)
    if res2.returncode != 0 or not raw_path.exists():
        raise RuntimeError(f"fluidsynth failed:\n{res.stderr}\n{res2.stderr}")
    return True, raw_path


def process_with_ffmpeg(
    audio_in: Path,
    is_raw_pcm: bool,
    mp3_out: Path,
    duration_sec: float = 2.2,
    target_peak_db: float = -2.0,
) -> tuple[float, float]:
    input_flags = ["-f", "s16le", "-ar", "44100", "-ac", "2"] if is_raw_pcm else []
    fade_start = max(0.2, duration_sec - 0.25)
    trim_chain = (
        f"silenceremove=start_periods=1:start_threshold=-55dB:detection=peak,"
        f"atrim=0:{duration_sec},afade=t=out:st={fade_start:.2f}:d=0.25"
    )

    # Pass 1: Measure peak after trimming silence
    detect_cmd = [
        "ffmpeg", "-y", *input_flags, "-i", str(audio_in),
        "-af", f"{trim_chain},volumedetect", "-f", "null", "-",
    ]
    det = subprocess.run(detect_cmd, capture_output=True, text=True, check=True)
    m = re.search(r"max_volume:\s*(-?\d+(?:\.\d+)?)\s*dB", det.stderr)
    if not m:
        raise RuntimeError(f"Could not detect volume (possible silent render!):\n{det.stderr}")
    max_vol = float(m.group(1))
    if max_vol <= -80.0:
        raise RuntimeError(f"Rendered audio is silent (max_volume={max_vol} dB).")

    gain_db = min(18.0, target_peak_db - max_vol)

    # Pass 2: Normalize, downmix to mono 44.1 kHz, encode clean MP3
    encode_cmd = [
        "ffmpeg", "-y", *input_flags, "-i", str(audio_in),
        "-af", f"{trim_chain},volume={gain_db:.2f}dB",
        "-ac", "1", "-ar", "44100", "-c:a", "libmp3lame", "-b:a", "160k",
        "-map_metadata", "-1", str(mp3_out),
    ]
    subprocess.run(encode_cmd, capture_output=True, text=True, check=True)
    return max_vol, gain_db


def find_sf2(sf2_arg: str | None) -> Path:
    if sf2_arg:
        p = Path(sf2_arg)
        if not p.exists():
            raise FileNotFoundError(p)
        return p
    sf2s = sorted(Path("assets/raw_sf2").glob("*.sf2"))
    if not sf2s:
        raise FileNotFoundError("No .sf2 file found in assets/raw_sf2/")
    return sf2s[0]


def main() -> None:
    parser = argparse.ArgumentParser(description="Render & normalize 37 electric guitar MP3s.")
    parser.add_argument("--sf2", help="Path to .sf2 file (defaults to first in assets/raw_sf2/)")
    parser.add_argument("--inspect", action="store_true", help="Only print SF2 presets and exit")
    parser.add_argument("--test-note", type=int, help="Render only 1 MIDI note (e.g. 40 for E2)")
    parser.add_argument("--bank", type=int, help="Override MIDI bank")
    parser.add_argument("--program", type=int, help="Override MIDI program")
    parser.add_argument("--duration", type=float, default=2.2, help="Final clip duration in seconds")
    args = parser.parse_args()

    for tool in ("fluidsynth", "ffmpeg"):
        if not shutil.which(tool):
            raise SystemExit(f"ERROR: '{tool}' not found on PATH.")

    sf2_path = find_sf2(args.sf2)
    presets = parse_sf2_presets(sf2_path)
    print(f"SoundFont: {sf2_path.name}")
    print("Presets found:")
    for b, p, name in presets:
        print(f"  Bank {b:3d} | Program {p:3d} | {name}")

    if args.inspect:
        return

    if not presets:
        raise SystemExit("ERROR: No presets found inside .sf2")

    bank = args.bank if args.bank is not None else presets[0][0]
    program = args.program if args.program is not None else presets[0][1]
    print(f"\nUsing -> Bank {bank}, Program {program}")

    out_dir = Path("assets/processed_audio")
    out_dir.mkdir(parents=True, exist_ok=True)

    notes = [args.test_note] if args.test_note is not None else list(range(MIDI_MIN, MIDI_MAX + 1))

    with tempfile.TemporaryDirectory() as tmp:
        tmp_dir = Path(tmp)
        for midi in notes:
            mid_file = tmp_dir / f"m{midi}.mid"
            wav_file = tmp_dir / f"m{midi}.wav"
            mp3_file = out_dir / f"_gtr_m{midi}.mp3"

            write_single_note_midi(mid_file, note=midi, bank=bank, program=program)
            is_raw, audio_src = render_with_fluidsynth(sf2_path, mid_file, wav_file)
            raw_peak, applied_gain = process_with_ffmpeg(
                audio_src, is_raw, mp3_file, duration_sec=args.duration
            )
            size_kb = mp3_file.stat().st_size / 1024
            print(
                f"  [OK] MIDI {midi} ({midi_to_name(midi):>3s}) -> {mp3_file.name} "
                f"| raw peak: {raw_peak:+.1f} dB, gain: {applied_gain:+.1f} dB | {size_kb:.1f} KB"
            )

    print(f"\nDone! Rendered {len(notes)} file(s) to {out_dir}")


if __name__ == "__main__":
    main()
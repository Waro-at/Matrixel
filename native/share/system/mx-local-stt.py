#!/usr/bin/env python3
"""Matrixel Local Offline STT (faster-whisper small, int8 CPU, 0 VRAM, 0 Cloud)."""
import os
import subprocess
import sys
import wave
import numpy as np
from faster_whisper import WhisperModel

HALLUCINATION_PHRASES = (
    "amara.org",
    "untertitel",
    "vielen dank fürs zuschauen",
    "danke fürs zuschauen",
    "copyright wdr",
    "swr",
)


def load_pcm16k_mono(path: str) -> np.ndarray:
    try:
        with wave.open(path, "rb") as wf:
            ch = wf.getnchannels()
            sw = wf.getsampwidth()
            sr = wf.getframerate()
            raw = wf.readframes(wf.getnframes())
        if sw == 2 and sr == 16000 and ch == 1:
            return np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0
    except Exception:
        pass

    proc = subprocess.run(
        ["ffmpeg", "-nostdin", "-loglevel", "error", "-i", path, "-ar", "16000", "-ac", "1", "-f", "s16le", "-"],
        capture_output=True,
        check=True,
    )
    return np.frombuffer(proc.stdout, dtype=np.int16).astype(np.float32) / 32768.0


def main() -> int:
    if len(sys.argv) < 2 or not os.path.isfile(sys.argv[1]):
        return 1
    wav_path = sys.argv[1]
    lang = sys.argv[2].strip() if len(sys.argv) > 2 and sys.argv[2].strip() else "de"

    pcm = load_pcm16k_mono(wav_path)
    if pcm.size < 3200:  # < 0.2s
        return 0

    threads = min(8, max(2, os.cpu_count() or 4))
    try:
        model = WhisperModel("small", device="cpu", compute_type="int8", cpu_threads=threads, local_files_only=True)
    except Exception:
        model = WhisperModel("small", device="cpu", compute_type="int8", cpu_threads=threads, local_files_only=False)

    segments, _ = model.transcribe(pcm, language=lang, beam_size=2, vad_filter=True)
    text = " ".join(s.text.strip() for s in segments if s.text.strip()).strip()
    low = text.lower()
    if any(h in low for h in HALLUCINATION_PHRASES) and len(text) < 65:
        text = ""
    sys.stdout.write(text)
    sys.stdout.flush()
    return 0


if __name__ == "__main__":
    sys.exit(main())

#!/usr/bin/env python3
"""تفريغ بتوقيت كل كلمة باستخدام faster-whisper.

الاستخدام: python3 whisper_fw.py <audio_or_video> <out.json> [--model small] [--lang ar] [--device auto]
المخرج: {"language": "ar", "words": [{"w": "...", "start": 0.0, "end": 0.4}, ...]}
"""
import argparse
import json
import subprocess
import sys


def load_audio(path: str, sr: int = 16000):
    """يفك الصوت بـ ffmpeg مباشرة (أثبت من PyAV عبر الإصدارات) → numpy float32 أحادي 16kHz"""
    import numpy as np

    raw = subprocess.run(
        ["ffmpeg", "-nostdin", "-v", "error", "-i", path, "-f", "f32le", "-ac", "1", "-ar", str(sr), "-"],
        check=True,
        capture_output=True,
    ).stdout
    return np.frombuffer(raw, dtype=np.float32)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("input")
    ap.add_argument("output")
    ap.add_argument("--model", default="small")
    ap.add_argument("--lang", default="ar")
    ap.add_argument("--device", default="auto")
    ap.add_argument("--compute-type", default="default")
    args = ap.parse_args()

    try:
        from faster_whisper import WhisperModel
    except ImportError:
        sys.stderr.write("faster-whisper غير مثبّت. ثبّته بـ: pip install faster-whisper\n")
        sys.exit(3)

    model = WhisperModel(args.model, device=args.device, compute_type=args.compute_type)
    lang = None if args.lang in ("", "auto") else args.lang
    segments, info = model.transcribe(
        load_audio(args.input),
        language=lang,
        word_timestamps=True,
        vad_filter=True,
        beam_size=5,
    )

    words = []
    for seg in segments:
        for w in seg.words or []:
            text = w.word.strip()
            if not text:
                continue
            words.append({"w": text, "start": round(w.start, 3), "end": round(w.end, 3)})
            sys.stderr.write(f"\r{w.end:7.2f}s  {len(words)} كلمة")
            sys.stderr.flush()
    sys.stderr.write("\n")

    with open(args.output, "w", encoding="utf-8") as f:
        json.dump({"language": info.language, "words": words}, f, ensure_ascii=False, indent=2)


if __name__ == "__main__":
    main()

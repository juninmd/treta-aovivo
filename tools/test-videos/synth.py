# /// script
# requires-python = ">=3.10,<3.14"
# dependencies = ["sherpa-onnx<2", "numpy>=1.26", "soundfile>=0.12"]
# ///
"""Synthesize fictional debate videos with a ground truth, for homologating the voice engine.

Needs ffmpeg and the Piper pt voices from the sherpa-onnx `tts-models` release
(see README.md in this folder). sherpa-onnx 2.x dropped the espeak frontend
these voices use, hence the <2 pin.

  uv run tools/test-videos/synth.py vila-aurora out/vila-aurora --voices <dir>
  uv run tools/test-videos/synth.py vila-aurora out/cruzada --overlap 0.8 --noise-db -32
  uv run tools/test-videos/synth.py tres-vozes out/tv --tv
"""
import argparse, json, random, subprocess, sys
from pathlib import Path
import numpy as np
import sherpa_onnx
import soundfile as sf

sys.path.insert(0, str(Path(__file__).parent))
from scenarios import SCENARIOS  # noqa: E402

SR = 16000
VOICES = {
    "faber": "vits-piper-pt_BR-faber-medium/pt_BR-faber-medium.onnx",
    "jeff": "vits-piper-pt_BR-jeff-medium/pt_BR-jeff-medium.onnx",
    "cadu": "vits-piper-pt_BR-cadu-medium/pt_BR-cadu-medium.onnx",
    "edresson": "vits-piper-pt_BR-edresson-low/pt_BR-edresson-low.onnx",
    "tugao": "vits-piper-pt_PT-tugao-medium/pt_PT-tugao-medium.onnx",
}
_cache = {}


def tts(voices: Path, voice: str) -> sherpa_onnx.OfflineTts:
    if voice not in _cache:
        model = voices / VOICES[voice]
        d = model.parent
        cfg = sherpa_onnx.OfflineTtsConfig(
            model=sherpa_onnx.OfflineTtsModelConfig(
                vits=sherpa_onnx.OfflineTtsVitsModelConfig(
                    model=str(model), tokens=str(d / "tokens.txt"), data_dir=str(d / "espeak-ng-data")),
                num_threads=4),
        )
        _cache[voice] = sherpa_onnx.OfflineTts(cfg)
    return _cache[voice]


def resample(x: np.ndarray, sr: int) -> np.ndarray:
    if sr == SR:
        return x
    n = int(len(x) * SR / sr)
    return np.interp(np.linspace(0, len(x) - 1, n), np.arange(len(x)), x).astype(np.float32)


def interlude(n: int, rng: np.random.Generator) -> np.ndarray:
    """A jingle (chords with a beat) under applause: what a broadcast plays between blocks."""
    tt = np.arange(n) / SR
    chords = [(261.6, 329.6, 392.0), (220.0, 261.6, 329.6), (174.6, 220.0, 261.6), (196.0, 246.9, 293.7)]
    music = np.zeros(n, dtype=np.float32)
    for k in range(0, n, SR):
        seg = slice(k, min(n, k + SR))
        env = np.exp(-3 * (tt[seg] - tt[k]))
        music[seg] = sum(np.sin(2 * np.pi * f * tt[seg]) for f in chords[(k // SR) % 4]) * env / 3
    claps = rng.normal(0, 1, n) * (rng.random(n // 800 + 1).repeat(800)[:n] > 0.6)
    claps = np.convolve(claps, np.ones(8) / 8, mode="same")
    return (0.25 * music + 0.12 * claps).astype(np.float32)


FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"


def lower_thirds(truth: list[dict]) -> str:
    """A TV-style caption (name over a bar) shown while each person talks."""
    esc = lambda s: s.replace("\\", "\\\\").replace(":", "\\:").replace("'", "\\'")
    parts = []
    for t in truth:
        on = f"enable='between(t,{t['start']},{t['end']})'"
        parts.append(f"drawbox=x=30:y=270:w=380:h=50:color=0xf8fafc@0.95:t=fill:{on}")
        parts.append(f"drawtext=fontfile={FONT}:text='{esc(t['name'].upper())}':x=44:y=283:fontsize=24:fontcolor=0x0f172a:{on}")
    return ",".join(parts)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("scenario")
    ap.add_argument("out")
    ap.add_argument("--overlap", type=float, default=0.0, help="seconds a reply starts before the previous turn ends")
    ap.add_argument("--noise-db", type=float, default=0.0, help="background noise level in dBFS (0 = none)")
    ap.add_argument("--tv", action="store_true", help="broadcast-like audio: band-limited, echo and constant pink noise")
    ap.add_argument("--captions", action="store_true", help="lower-third name caption on screen while each person talks")
    ap.add_argument("--interlude", type=float, default=0.0, help="seconds of music and applause after the first turn (no speech)")
    ap.add_argument("--voices", default="tts-voices", help="folder with the extracted vits-piper-pt_* voices")
    a = ap.parse_args()
    sc = SCENARIOS[a.scenario]
    rng = random.Random(7)
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    clips, truth, t, interludes = [], [], 0.5, []
    for i, (who, text) in enumerate(sc["turns"]):
        g = tts(Path(a.voices), sc["speakers"][who]).generate(text, sid=0, speed=1.0)
        x = resample(np.asarray(g.samples, dtype=np.float32), g.sample_rate)
        x = x / (np.abs(x).max() + 1e-9) * 0.6
        if i and a.overlap and who != "mod" and sc["turns"][i - 1][0] != "mod":
            start = max(0.0, t - a.overlap)
        else:
            start = t + (rng.uniform(0.3, 0.8) if i else 0)
        clips.append((start, x))
        end = start + len(x) / SR
        truth.append({"start": round(start, 2), "end": round(end, 2), "speaker": who, "name": sc["names"][who], "text": text})
        t = end
        if i == 0 and a.interlude:
            interludes.append((t + 0.3, t + 0.3 + a.interlude))
            t += a.interlude + 0.3
    total = np.zeros(int((t + 1.0) * SR), dtype=np.float32)
    for start, x in clips:
        s = int(start * SR)
        total[s:s + len(x)] += x
    for start, end in interludes:
        s0, n = int(start * SR), int((end - start) * SR)
        total[s0:s0 + n] += interlude(n, np.random.default_rng(3))
    if a.noise_db:
        total += np.random.default_rng(1).normal(0, 10 ** (a.noise_db / 20), len(total)).astype(np.float32)
    total = np.clip(total, -1, 1)
    wav = out / "audio.wav"
    sf.write(wav, total, SR)
    if a.tv:
        clean = out / "clean.wav"
        wav.rename(clean)
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", str(clean), "-f", "lavfi", "-i", f"anoisesrc=c=pink:a=0.04:r={SR}",
                        "-filter_complex", "[0]highpass=f=200,lowpass=f=3800,aecho=0.8:0.6:40|70:0.3|0.2,volume=0.9[v];[v][1]amix=inputs=2:duration=first:normalize=0[a]",
                        "-map", "[a]", "-ar", str(SR), str(wav)], check=True)
        clean.unlink()
    (out / "truth.json").write_text(json.dumps({"title": sc["title"], "names": sc["names"], "duration": round(len(total) / SR, 2), "turns": truth, "interludes": [[round(x, 2), round(y, 2)] for x, y in interludes]}, ensure_ascii=False, indent=1))
    vf = ["-vf", lower_thirds(truth)] if a.captions else []
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-f", "lavfi", "-i", f"color=c=0x1e293b:s=640x360:r=10",
                    "-i", str(wav), *vf, "-shortest", "-c:v", "libx264", "-preset", "veryfast", "-tune", "stillimage",
                    "-c:a", "aac", "-b:a", "96k", str(out / "debate.mp4")], check=True)
    print(f"{out}/debate.mp4 {len(total) / SR:.1f}s {len(truth)} turnos")


main()

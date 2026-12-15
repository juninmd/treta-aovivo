# /// script
# requires-python = ">=3.10"
# dependencies = ["num2words>=0.5.13"]
# ///
"""Scores the transcript in treta-engine output (`--asr <model>`) against a synth.py ground truth.

  treta-engine --file out/x/debate.mp4 --speed 8 --no-audio --no-faces --asr parakeet-tdt-v3 > x.jsonl
  uv run tools/test-videos/eval_asr.py out/x/truth.json x.jsonl

wer: word error rate over the whole debate in time order (speaker labels ignored), after
lowercasing, dropping punctuation and spelling digits out ("200" -> "duzentos");
inventadas: words in segments that overlap no spoken turn (text made up from noise);
rtf: transcription time / audio time, from the TRETA_PROFILE line when a log is given.
"""
import json, re, sys, unicodedata
from num2words import num2words


def norm(text: str) -> list[str]:
    t = text.lower()
    t = re.sub(r"(\d+)[.,](\d+)", lambda m: f"{m[1]} vírgula {m[2]}", t)
    t = re.sub(r"\d+", lambda m: f" {num2words(int(m[0]), lang='pt_BR')} ", t)
    t = unicodedata.normalize("NFC", t)
    t = re.sub(r"[^\w\s]", " ", t)
    return t.replace(" e ", " ").split()  # "duzentos e dez" vs "duzentos dez": num2words joins with "e"


def edits(ref: list[str], hyp: list[str]) -> int:
    prev = list(range(len(hyp) + 1))
    for i, r in enumerate(ref, 1):
        cur = [i] + [0] * len(hyp)
        for j, h in enumerate(hyp, 1):
            cur[j] = min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (r != h))
        prev = cur
    return prev[-1]


def score(truth_path, jsonl_path, log_path=None):
    truth = json.load(open(truth_path))
    turns = truth["turns"]
    segs = [e for e in map(json.loads, open(jsonl_path)) if e["type"] == "segment"]
    ref = [w for t in turns for w in norm(t["text"])]
    hyp = [w for s in sorted(segs, key=lambda s: s["start"]) for w in norm(s.get("text") or "")]
    invented = sum(len(norm(s.get("text") or "")) for s in segs if not any(min(s["end"], t["end"]) > max(s["start"], t["start"]) for t in turns))
    out = {"wer": round(edits(ref, hyp) / len(ref), 3), "palavras": f"{len(hyp)}/{len(ref)}", "inventadas": invented}
    if log_path:
        m = re.search(r"asr \d+ calls ([\d.]+)s", open(log_path).read())
        if m:
            out["rtf"] = round(float(m[1]) / truth["duration"], 3)
    return out


if __name__ == "__main__":
    print(json.dumps(score(*sys.argv[1:4]), ensure_ascii=False))

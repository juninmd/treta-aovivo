"""Scores the speaker names of a `pnpm homologate` report against a synth.py ground truth.

  pnpm homologate --file out/gc/debate.mp4 --out homologation/gc
  python tools/test-videos/eval_names.py out/gc/truth.json homologation/gc/report.json

falas_ok: utterances whose voice carries the name (or part of it) of the person who said most of it;
vozes: the name each voice ended with. Run with READ_CAPTIONS=0 to compare without captions.
"""
import json, sys, unicodedata


def words(name):
    folded = unicodedata.normalize("NFD", name or "").encode("ascii", "ignore").decode().lower()
    return set(folded.split())


def same_person(got, truth):
    """The naming prompt asks for short names: "Rafael" for "Rafael Lima" counts."""
    return bool(words(got)) and words(got) <= words(truth)


def score(truth_path, report_path):
    truth = json.load(open(truth_path))["turns"]
    report = json.load(open(report_path))
    names = {s["id"]: s.get("name") for s in report["speakers"]}
    ok = 0
    utts = report["utterances"]
    for u in utts:
        overlap = lambda t: max(0.0, min(u["end"], t["end"]) - max(u["start"], t["start"]))
        who = max(truth, key=overlap, default=None)
        # Speech the script does not have (e.g. noise turned into text) has no right name.
        ok += bool(who and overlap(who) > 0 and same_person(names.get(u["speaker"]), who["name"]))
    return {"falas_ok": f"{ok}/{len(utts)}", "vozes": names}


if __name__ == "__main__":
    print(json.dumps(score(sys.argv[1], sys.argv[2]), ensure_ascii=False))

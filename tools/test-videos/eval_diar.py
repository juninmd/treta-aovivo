"""Scores treta-engine output against a synth.py ground truth.

  treta-engine --file out/x/debate.mp4 --speed 8 --no-audio --no-faces > x.jsonl
  python tools/test-videos/eval_diar.py out/x/truth.json x.jsonl

acc_tempo: share of speech time given to the right voice (each engine voice maps to
the person it overlaps most); turnos_ok: turns whose main voice is right;
vozes: voices found / people; fundidas: people with no voice of their own.
"""
import json, sys
from collections import Counter, defaultdict


def score(truth_path, jsonl_path):
    truth = json.load(open(truth_path))["turns"]
    segs = [e for e in map(json.loads, open(jsonl_path)) if e["type"] == "segment"]
    # overlap matrix cluster x true speaker (seconds)
    ov = defaultdict(Counter)
    for s in segs:
        for t in truth:
            o = min(s["end"], t["end"]) - max(s["start"], t["start"])
            if o > 0:
                ov[s["speaker"]][t["speaker"]] += o
    # map each cluster to its dominant true speaker
    cmap = {c: cnt.most_common(1)[0][0] for c, cnt in ov.items()}
    tot = sum(t["end"] - t["start"] for t in truth)
    correct = sum(cnt[cmap[c]] for c, cnt in ov.items())
    covered = sum(sum(cnt.values()) for cnt in ov.values())
    # turn accuracy: a truth turn is right if its majority cluster maps to it and that cluster is "its own"
    true_to_clusters = defaultdict(set)
    for c, sp in cmap.items():
        true_to_clusters[sp].add(c)
    turn_ok = 0
    for t in truth:
        best = Counter()
        for s in segs:
            o = min(s["end"], t["end"]) - max(s["start"], t["start"])
            if o > 0:
                best[s["speaker"]] += o
        if best and cmap[best.most_common(1)[0][0]] == t["speaker"]:
            turn_ok += 1
    n_true = len({t["speaker"] for t in truth})
    return {
        "acc_tempo": round(correct / tot, 3),
        "cobertura": round(covered / tot, 3),
        "turnos_ok": f"{turn_ok}/{len(truth)}",
        "vozes": f"{len(ov)}/{n_true}",
        "fundidas": sum(1 for sp in {t['speaker'] for t in truth} if sp not in true_to_clusters),
        "overlap_flag": sum(1 for s in segs if s.get("overlap")),
    }


if __name__ == "__main__":
    print(json.dumps(score(sys.argv[1], sys.argv[2]), ensure_ascii=False))

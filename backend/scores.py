"""Best result per level, kept in a small JSON file.

Mazes are random, so results are compared by steps above the shortest route.
"""
import json
from pathlib import Path

DEFAULT_PATH = Path(__file__).parent / "data" / "scores.json"


def load_scores(path=DEFAULT_PATH):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (FileNotFoundError, json.JSONDecodeError):
        return {}


def save_result(level, steps, shortest, path=DEFAULT_PATH):
    scores = load_scores(path)
    extra = max(0, steps - shortest)
    previous = scores.get(str(level))
    if previous is None or extra < previous:
        scores[str(level)] = extra
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(scores, indent=2), encoding="utf-8")
    return {
        "perfect": extra == 0,
        "improved": previous is not None and extra < previous,
    }
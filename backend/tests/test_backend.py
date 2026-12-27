import random
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent))

from maze import DIRECTIONS, LEVELS, OPPOSITE, create_maze
from scores import load_scores, save_result


class MazeTests(unittest.TestCase):
    def test_mazes_are_valid(self):
        for level, config in enumerate(LEVELS, start=1):
            for seed in range(200):
                maze = create_maze(level, random.Random(seed))
                size, cells, dist = maze["size"], maze["cells"], maze["distances"]
                start, goal = maze["start"], maze["goal"]
                low, high = config["path"]
                self.assertTrue(low <= dist[start["y"]][start["x"]] <= high)
                self.assertEqual(dist[goal["y"]][goal["x"]], 0)
                for y in range(size):
                    for x in range(size):
                        self.assertIsNotNone(dist[y][x])
                        for name in cells[y][x]:
                            dx, dy = DIRECTIONS[name]
                            self.assertTrue(0 <= x + dx < size and 0 <= y + dy < size)
                            self.assertIn(OPPOSITE[name], cells[y + dy][x + dx])
                            self.assertLessEqual(abs(dist[y][x] - dist[y + dy][x + dx]), 1)


class ScoreTests(unittest.TestCase):
    def test_best_result_is_kept(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "data" / "scores.json"
            self.assertEqual(save_result(1, 8, 4, path), {"perfect": False, "improved": False})
            self.assertEqual(save_result(1, 6, 4, path), {"perfect": False, "improved": True})
            self.assertEqual(save_result(1, 9, 4, path), {"perfect": False, "improved": False})
            self.assertEqual(save_result(1, 4, 4, path), {"perfect": True, "improved": True})
            self.assertEqual(load_scores(path), {"1": 0})


if __name__ == "__main__":
    unittest.main()
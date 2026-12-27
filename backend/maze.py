"""Random mazes for the sound game."""
import random
from collections import deque

DIRECTIONS = {"up": (0, -1), "down": (0, 1), "left": (-1, 0), "right": (1, 0)}
OPPOSITE = {"up": "down", "down": "up", "left": "right", "right": "left"}

# "path" is the allowed length of the shortest route, so early levels stay short.
LEVELS = [
    {"size": 3, "path": (2, 4), "target": "bell"},
    {"size": 4, "path": (4, 6), "target": "clock"},
    {"size": 5, "path": (5, 8), "target": "kitten"},
    {"size": 5, "path": (7, 10), "target": "phone"},
]
EXTRA_OPENING_CHANCE = 0.12


def neighbours(x, y, size):
    for name, (dx, dy) in DIRECTIONS.items():
        if 0 <= x + dx < size and 0 <= y + dy < size:
            yield name, x + dx, y + dy


def carve(size, rng):
    """Return cells[y][x] = set of open directions; every cell is reachable."""
    cells = [[set() for _ in range(size)] for _ in range(size)]

    def connect(x, y, name, nx, ny):
        cells[y][x].add(name)
        cells[ny][nx].add(OPPOSITE[name])

    start = (rng.randrange(size), rng.randrange(size))
    stack, seen = [start], {start}
    while stack:
        x, y = stack[-1]
        options = [n for n in neighbours(x, y, size) if n[1:] not in seen]
        if not options:
            stack.pop()
            continue
        name, nx, ny = rng.choice(options)
        connect(x, y, name, nx, ny)
        seen.add((nx, ny))
        stack.append((nx, ny))

    # A few extra openings mean fewer long dead ends.
    for y in range(size):
        for x in range(size):
            for name, nx, ny in neighbours(x, y, size):
                if name in ("right", "down") and name not in cells[y][x]:
                    if rng.random() < EXTRA_OPENING_CHANCE:
                        connect(x, y, name, nx, ny)
    return cells


def distances_from(cells, start):
    """Walking distance from start to every cell."""
    size = len(cells)
    result = [[None] * size for _ in range(size)]
    result[start[1]][start[0]] = 0
    queue = deque([start])
    while queue:
        x, y = queue.popleft()
        for name in cells[y][x]:
            dx, dy = DIRECTIONS[name]
            if result[y + dy][x + dx] is None:
                result[y + dy][x + dx] = result[y][x] + 1
                queue.append((x + dx, y + dy))
    return result


def create_maze(level, rng=None):
    rng = rng or random.Random()
    config = LEVELS[level - 1]
    size, (shortest, longest) = config["size"], config["path"]
    while True:
        cells = carve(size, rng)
        goal = (rng.randrange(size), rng.randrange(size))
        distances = distances_from(cells, goal)
        starts = [
            (x, y)
            for y in range(size)
            for x in range(size)
            if shortest <= distances[y][x] <= longest
        ]
        if starts:
            break
    start = rng.choice(starts)
    return {
        "level": level,
        "levels": len(LEVELS),
        "size": size,
        "target": config["target"],
        "cells": [[[d for d in DIRECTIONS if d in cell] for cell in row] for row in cells],
        "distances": distances,
        "start": {"x": start[0], "y": start[1]},
        "goal": {"x": goal[0], "y": goal[1]},
    }
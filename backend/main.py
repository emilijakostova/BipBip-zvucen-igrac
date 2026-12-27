"""Serves the mazes, the results and the built React app."""
from pathlib import Path

from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from maze import LEVELS, create_maze
from scores import save_result

DIST = Path(__file__).parent.parent / "frontend" / "dist"

app = FastAPI(title="Zvucni igri")


class Result(BaseModel):
    level: int = Field(ge=1, le=len(LEVELS))
    steps: int = Field(ge=1)
    shortest: int = Field(ge=1)


@app.get("/api/maze/{level}")
def get_maze(level: int):
    return create_maze(min(max(level, 1), len(LEVELS)))


@app.post("/api/results")
def post_result(result: Result):
    return save_result(result.level, result.steps, result.shortest)


if DIST.exists():
    app.mount("/", StaticFiles(directory=DIST, html=True), name="frontend")
# Mazorium (Node.js)

Maze generator, ported from the C# / .NET implementation in `../.NET`.

## Run

```powershell
npm install
npm start          # http://localhost:3000
npm run dev        # auto-reload
npm test           # node:test, no extra dependencies
```

## Routes

| Route | Description |
| --- | --- |
| `GET /` | Welcome page |
| `GET /maze?width=&height=&seed=` | ASCII maze page (UI capped at 40x40, seed 0 = random) |
| `GET /api/maze?width=&height=&seed=` | Maze as JSON, with the shortest solution (up to 100x100) |
| `GET /help` | How-to page |
| `POST /api/scores` | Anonymous result (maze, time, steps, hints); returns comparison with earlier players |
| `GET /healthz` | Health check |

## Layout

- `src/cell.js`, `src/maze.js`: maze logic (port of `Cell.cs` / `Maze.cs`)
- `src/rng.js`: seedable PRNG, so a seed reproduces a maze
- `src/render.js`: ASCII renderer (port of `AMaze.cshtml`)
- `server.js`: Express app; `views/`: EJS templates; `public/`: static files
- `test/`: ported unit tests plus parity checks (spanning tree, solvability, determinism)

## Differences from the C# version

- Seeds are reproducible within this port but do not match .NET's `System.Random` output.
- Paths are returned start to end (BFS in C# returned end to start).
- DFS is iterative; JSON is real JSON (the C# `ToJson` output was not valid JSON).
- If a generation walk gets boxed in, it restarts elsewhere instead of ending generation early. (Probing the original logic over 2,100 mazes showed this never actually happens: the early exit only fires after every cell is carved, so this is purely defensive.)

## Container

```powershell
docker build -t mazorium .
docker run -p 3000:3000 mazorium
```

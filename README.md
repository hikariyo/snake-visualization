# ICPC Snake Tour Visualizer

Snake game strategy visualization, based on an ICPC problem.

This project is a small static web app for visualizing snake movement on a configurable board. It shows the board, the snake, the current apple, the planned route, and live simulation stats.

## What It Shows

- Configurable board sizes from `2 x 2` to `20 x 20`
- A live snake simulation rendered on canvas
- The current route from the snake to the apple
- Simulation stats such as status, snake length, apples eaten, steps taken, and route length

## Controls

- `Width`, `Height`: board size, from `2` to `20`
- `Speed`: simulation speed, from `1x` to `12x`
- `Rebuild board`: create a new board with the current settings
- `Step`: advance the simulation by one move while paused
- `Pause` / `Resume`: toggle continuous playback
- `Roll apple`: spawn a new apple on a random unoccupied cell while paused
- `Force apple at (1,1)`: place the apple at the top-left cell when available
- `Space`: keyboard shortcut for pause/resume when focus is not inside a form control

The default board is `11 x 5`.

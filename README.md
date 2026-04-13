# ICPC Snake Tour Visualizer

This repo contains a small static web app that visualizes the snake strategy described in the prompt:

- If one of `n` or `m` is even, the snake follows one closed tour through every cell.
- If both are odd, the base tour skips `(1,1)` and uses a local splice when an apple appears in that corner.
- Apples are generated uniformly on unoccupied cells, and the overlay shows the exact route currently planned from the head to the apple.

## Run locally

Because the app is plain HTML, CSS, and JavaScript, you can open `index.html` directly in a browser or serve the directory with a lightweight static server:

```bash
python3 -m http.server 8000
```

Then open `http://localhost:8000`.

## Files

- `index.html`: layout and UI structure
- `styles.css`: visual design and animations
- `app.js`: snake simulation, tour construction, and SVG rendering

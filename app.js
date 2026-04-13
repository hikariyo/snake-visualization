const BOARD_UNIT = 100;
const TILE_INSET = 8;
const TILE_SIZE = BOARD_UNIT - TILE_INSET * 2;
const CORNER = { x: 0, y: 0 };

const dom = {
  setupForm: document.querySelector("#setup-form"),
  widthInput: document.querySelector("#width-input"),
  heightInput: document.querySelector("#height-input"),
  speedInput: document.querySelector("#speed-input"),
  speedOutput: document.querySelector("#speed-output"),
  playPauseButton: document.querySelector("#play-pause-button"),
  stepButton: document.querySelector("#step-button"),
  rerollAppleButton: document.querySelector("#reroll-apple-button"),
  forceCornerButton: document.querySelector("#force-corner-button"),
  boardSvg: document.querySelector("#board-svg"),
  boardTitle: document.querySelector("#board-title"),
  boardCaption: document.querySelector("#board-caption"),
  statusValue: document.querySelector("#status-value"),
  strategyValue: document.querySelector("#strategy-value"),
  lengthValue: document.querySelector("#length-value"),
  applesValue: document.querySelector("#apples-value"),
  stepsValue: document.querySelector("#steps-value"),
  routeStepsValue: document.querySelector("#route-steps-value"),
  strategyCopy: document.querySelector("#strategy-copy"),
  cornerCopy: document.querySelector("#corner-copy"),
  routePreview: document.querySelector("#route-preview"),
};

const state = {
  width: 7,
  height: 5,
  speed: 4,
  traversal: null,
  snake: [],
  apple: null,
  applesEaten: 0,
  stepsTaken: 0,
  running: false,
  status: "running",
  timerId: 0,
};

function keyOf(cell) {
  return `${cell.x},${cell.y}`;
}

function copyCell(cell) {
  return { x: cell.x, y: cell.y };
}

function sameCell(a, b) {
  return Boolean(a && b && a.x === b.x && a.y === b.y);
}

function toHuman(cell) {
  return `(${cell.x + 1},${cell.y + 1})`;
}

function centerPoint(cell) {
  return `${cell.x * BOARD_UNIT + BOARD_UNIT / 2},${cell.y * BOARD_UNIT + BOARD_UNIT / 2}`;
}

function clampNumber(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function buildEvenWidthCycle(width, height) {
  const order = [];

  for (let x = 0; x < width; x += 1) {
    order.push({ x, y: 0 });
  }

  for (let x = width - 1; x >= 0; x -= 1) {
    const sweepDown = (width - 1 - x) % 2 === 0;

    if (sweepDown) {
      for (let y = 1; y < height; y += 1) {
        order.push({ x, y });
      }
      continue;
    }

    for (let y = height - 1; y >= 1; y -= 1) {
      order.push({ x, y });
    }
  }

  return order;
}

function transposeOrder(order) {
  return order.map(({ x, y }) => ({ x: y, y: x }));
}

function makeTraversal(kind, order) {
  return {
    kind,
    order,
    orderIndex: new Map(order.map((cell, index) => [keyOf(cell), index])),
  };
}

function buildTraversal(width, height) {
  if (width % 2 === 0) {
    return makeTraversal("full-tour", buildEvenWidthCycle(width, height));
  }

  if (height % 2 === 0) {
    return makeTraversal("full-tour", transposeOrder(buildEvenWidthCycle(height, width)));
  }

  const shifted = buildEvenWidthCycle(width - 1, height).map(({ x, y }) => ({
    x: x + 1,
    y,
  }));
  const prefixLength = shifted.length - (height - 1);
  const tail = [{ x: 1, y: height - 1 }];

  for (let y = height - 1; y >= 2; y -= 2) {
    tail.push({ x: 0, y });
    tail.push({ x: 0, y: y - 1 });
    tail.push({ x: 1, y: y - 1 });

    if (y - 2 >= 1) {
      tail.push({ x: 1, y: y - 2 });
    }
  }

  return makeTraversal("corner-detour", shifted.slice(0, prefixLength).concat(tail));
}

function getNextCell(cell, apple, traversal) {
  if (traversal.kind === "corner-detour") {
    if (sameCell(cell, CORNER)) {
      return { x: 1, y: 0 };
    }

    if (sameCell(apple, CORNER) && cell.x === 0 && cell.y === 1) {
      return copyCell(CORNER);
    }
  }

  const index = traversal.orderIndex.get(keyOf(cell));
  if (index === undefined) {
    return copyCell(traversal.order[0]);
  }

  return copyCell(traversal.order[(index + 1) % traversal.order.length]);
}

function getAllCells(width, height) {
  const cells = [];

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      cells.push({ x, y });
    }
  }

  return cells;
}

function pickRandomCell(cells) {
  const choice = cells[Math.floor(Math.random() * cells.length)];
  return copyCell(choice);
}

function spawnApple(width, height, snake) {
  const occupied = new Set(snake.map(keyOf));
  const freeCells = getAllCells(width, height).filter((cell) => !occupied.has(keyOf(cell)));
  return freeCells.length > 0 ? pickRandomCell(freeCells) : null;
}

function computeRoute(head, apple, traversal, maxSteps) {
  if (!apple) {
    return head ? [copyCell(head)] : [];
  }

  const route = [copyCell(head)];
  let cursor = copyCell(head);

  for (let step = 0; step < maxSteps; step += 1) {
    if (sameCell(cursor, apple)) {
      break;
    }

    cursor = getNextCell(cursor, apple, traversal);
    route.push(copyCell(cursor));

    if (sameCell(cursor, apple)) {
      break;
    }
  }

  return route;
}

function clearTimer() {
  if (state.timerId) {
    window.clearTimeout(state.timerId);
    state.timerId = 0;
  }
}

function scheduleTick() {
  clearTimer();

  if (!state.running || state.status !== "running") {
    return;
  }

  state.timerId = window.setTimeout(() => {
    advanceOneStep();
    scheduleTick();
  }, 1000 / state.speed);
}

function setRunning(running) {
  state.running = running;
  updateControls();
  scheduleTick();
}

function rebuildGame() {
  clearTimer();

  state.width = clampNumber(Number.parseInt(dom.widthInput.value, 10) || 7, 2, 20);
  state.height = clampNumber(Number.parseInt(dom.heightInput.value, 10) || 5, 2, 20);
  state.speed = clampNumber(Number.parseFloat(dom.speedInput.value) || 4, 1, 12);
  state.traversal = buildTraversal(state.width, state.height);
  state.snake = [pickRandomCell(getAllCells(state.width, state.height))];
  state.apple = spawnApple(state.width, state.height, state.snake);
  state.applesEaten = 0;
  state.stepsTaken = 0;
  state.status = state.apple ? "running" : "cleared";
  state.running = state.status === "running";

  syncInputs();
  render();
  scheduleTick();
}

function advanceOneStep() {
  if (!state.apple || state.status !== "running") {
    return;
  }

  const head = state.snake[0];
  const nextHead = getNextCell(head, state.apple, state.traversal);
  const willGrow = sameCell(nextHead, state.apple);
  const bodyToCheck = willGrow ? state.snake : state.snake.slice(0, -1);
  const occupied = new Set(bodyToCheck.map(keyOf));

  if (occupied.has(keyOf(nextHead))) {
    state.running = false;
    state.status = "collision";
    clearTimer();
    render();
    return;
  }

  state.snake.unshift(nextHead);

  if (!willGrow) {
    state.snake.pop();
  }

  state.stepsTaken += 1;

  if (willGrow) {
    state.applesEaten += 1;
    state.apple = spawnApple(state.width, state.height, state.snake);

    if (!state.apple) {
      state.running = false;
      state.status = "cleared";
      clearTimer();
    }
  }

  render();
}

function rerollApple(preferCorner = false) {
  if (state.status !== "running") {
    return;
  }

  if (preferCorner && state.traversal.kind === "corner-detour" && !state.snake.some((cell) => sameCell(cell, CORNER))) {
    state.apple = copyCell(CORNER);
  } else {
    state.apple = spawnApple(state.width, state.height, state.snake);
  }

  render();
  scheduleTick();
}

function syncInputs() {
  dom.widthInput.value = String(state.width);
  dom.heightInput.value = String(state.height);
  dom.speedInput.value = String(state.speed);
  dom.speedOutput.value = `${state.speed.toFixed(1)}x`;
}

function buildStatusLabel() {
  if (state.status === "cleared") {
    return "Board filled";
  }

  if (state.status === "collision") {
    return "Collision";
  }

  return state.running ? "Running" : "Paused";
}

function buildStrategyLabel() {
  return state.traversal.kind === "full-tour" ? "Full tour" : "Corner detour";
}

function buildStrategyCopy() {
  if (state.traversal.kind === "full-tour") {
    return `Because ${state.width} x ${state.height} has an even dimension, the visualizer builds one closed tour across all ${state.width * state.height} cells.`;
  }

  return `Because ${state.width} x ${state.height} is odd x odd, the main tour uses ${state.width * state.height - 1} cells and keeps (1,1) as a reserved corner.`;
}

function buildCornerCopy() {
  if (state.traversal.kind === "full-tour") {
    return "There is no special corner case on this board shape.";
  }

  if (sameCell(state.apple, CORNER)) {
    return "Detour active now: the head will enter (1,1) instead of passing through (2,2), then rejoin the tour at (2,1).";
  }

  return "If the apple appears at (1,1), the route bends through that corner for one local segment and then rejoins the standing tour.";
}

function buildRoutePreview(route) {
  if (route.length === 0) {
    return "No route";
  }

  const preview = route
    .slice(0, 7)
    .map(toHuman)
    .join(" -> ");

  return route.length > 7 ? `${preview} -> ...` : preview;
}

function updateControls() {
  dom.speedOutput.value = `${state.speed.toFixed(1)}x`;
  dom.playPauseButton.textContent = state.running ? "Pause" : "Resume";
  dom.playPauseButton.disabled = state.status !== "running";
  dom.stepButton.disabled = state.status !== "running";
  dom.rerollAppleButton.disabled = state.status !== "running";
  dom.forceCornerButton.disabled =
    state.status !== "running" ||
    state.traversal.kind !== "corner-detour" ||
    state.snake.some((cell) => sameCell(cell, CORNER));
}

function renderBoard(route) {
  const widthPx = state.width * BOARD_UNIT;
  const heightPx = state.height * BOARD_UNIT;
  const routePoints = route.map(centerPoint).join(" ");
  const tourPoints = [...state.traversal.order, state.traversal.order[0]].map(centerPoint).join(" ");
  const snakeLine =
    state.snake.length > 1
      ? `<polyline class="snake-line" points="${state.snake.slice().reverse().map(centerPoint).join(" ")}"></polyline>`
      : "";

  const reservedCorner =
    state.traversal.kind === "corner-detour" &&
    !sameCell(state.apple, CORNER) &&
    !state.snake.some((cell) => sameCell(cell, CORNER));

  const cellsMarkup = getAllCells(state.width, state.height)
    .map((cell) => {
      const x = cell.x * BOARD_UNIT + TILE_INSET;
      const y = cell.y * BOARD_UNIT + TILE_INSET;
      const toneClass = (cell.x + cell.y) % 2 === 0 ? "tile-even" : "tile-odd";
      const reserveClass = reservedCorner && sameCell(cell, CORNER) ? " tile-reserve" : "";

      return `<rect class="${toneClass} tile-grid${reserveClass}" x="${x}" y="${y}" width="${TILE_SIZE}" height="${TILE_SIZE}" rx="18" ry="18"></rect>`;
    })
    .join("");

  const reserveLabel = reservedCorner
    ? `<text class="reserve-label" x="${BOARD_UNIT / 2}" y="${BOARD_UNIT / 2 + 8}" text-anchor="middle">reserve</text>`
    : "";

  const bodyMarkup = state.snake
    .slice(1)
    .map((cell) => {
      const x = cell.x * BOARD_UNIT + 18;
      const y = cell.y * BOARD_UNIT + 18;
      return `<rect class="snake-body" x="${x}" y="${y}" width="64" height="64" rx="22" ry="22"></rect>`;
    })
    .join("");

  const head = state.snake[0];
  const headCx = head.x * BOARD_UNIT + BOARD_UNIT / 2;
  const headCy = head.y * BOARD_UNIT + BOARD_UNIT / 2;
  const appleMarkup = state.apple
    ? [
        `<circle class="apple-glow" cx="${state.apple.x * BOARD_UNIT + BOARD_UNIT / 2}" cy="${state.apple.y * BOARD_UNIT + BOARD_UNIT / 2}" r="36"></circle>`,
        `<line class="apple-stem" x1="${state.apple.x * BOARD_UNIT + 50}" y1="${state.apple.y * BOARD_UNIT + 28}" x2="${state.apple.x * BOARD_UNIT + 56}" y2="${state.apple.y * BOARD_UNIT + 16}"></line>`,
        `<circle class="apple-core" cx="${state.apple.x * BOARD_UNIT + BOARD_UNIT / 2}" cy="${state.apple.y * BOARD_UNIT + BOARD_UNIT / 2}" r="24"></circle>`,
      ].join("")
    : "";

  dom.boardSvg.setAttribute("viewBox", `0 0 ${widthPx} ${heightPx}`);
  dom.boardSvg.innerHTML = [
    `<rect x="0" y="0" width="${widthPx}" height="${heightPx}" fill="transparent"></rect>`,
    cellsMarkup,
    `<polyline class="tour-line" points="${tourPoints}"></polyline>`,
    route.length > 1 ? `<polyline class="route-line" points="${routePoints}"></polyline>` : "",
    snakeLine,
    bodyMarkup,
    appleMarkup,
    `<circle class="snake-head" cx="${headCx}" cy="${headCy}" r="26"></circle>`,
    `<circle class="head-eye" cx="${headCx + 9}" cy="${headCy - 7}" r="4"></circle>`,
    reserveLabel,
  ].join("");
}

function render() {
  const route = computeRoute(state.snake[0], state.apple, state.traversal, state.width * state.height + 2);
  const routeSteps = route.length > 0 ? route.length - 1 : 0;
  const appleLabel = state.apple ? toHuman(state.apple) : "none";

  dom.boardTitle.textContent = `${state.width} x ${state.height} tour`;
  dom.boardCaption.textContent = `Apple ${appleLabel}. Planned route: ${routeSteps} step${routeSteps === 1 ? "" : "s"} under ${state.width * state.height}.`;
  dom.statusValue.textContent = buildStatusLabel();
  dom.strategyValue.textContent = buildStrategyLabel();
  dom.lengthValue.textContent = String(state.snake.length);
  dom.applesValue.textContent = String(state.applesEaten);
  dom.stepsValue.textContent = String(state.stepsTaken);
  dom.routeStepsValue.textContent = `${routeSteps} / < ${state.width * state.height}`;
  dom.strategyCopy.textContent = buildStrategyCopy();
  dom.cornerCopy.textContent = buildCornerCopy();
  dom.routePreview.textContent = buildRoutePreview(route);

  updateControls();
  renderBoard(route);
}

dom.setupForm.addEventListener("submit", (event) => {
  event.preventDefault();
  rebuildGame();
});

dom.playPauseButton.addEventListener("click", () => {
  if (state.status !== "running") {
    return;
  }

  setRunning(!state.running);
  render();
});

dom.stepButton.addEventListener("click", () => {
  if (state.status !== "running") {
    return;
  }

  setRunning(false);
  advanceOneStep();
});

dom.rerollAppleButton.addEventListener("click", () => {
  rerollApple(false);
});

dom.forceCornerButton.addEventListener("click", () => {
  rerollApple(true);
});

dom.speedInput.addEventListener("input", () => {
  state.speed = clampNumber(Number.parseFloat(dom.speedInput.value) || 4, 1, 12);
  dom.speedOutput.value = `${state.speed.toFixed(1)}x`;
  scheduleTick();
});

window.addEventListener("keydown", (event) => {
  if (event.code !== "Space") {
    return;
  }

  if (["INPUT", "BUTTON"].includes(document.activeElement?.tagName)) {
    return;
  }

  event.preventDefault();

  if (state.status === "running") {
    setRunning(!state.running);
    render();
  }
});

rebuildGame();

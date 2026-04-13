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
  boardFrame: document.querySelector("#board-frame"),
  boardCanvas: document.querySelector("#board-canvas"),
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
  motion: null,
  animationFrameId: 0,
  resizeObserver: null,
  context: dom.boardCanvas.getContext("2d", { alpha: true, desynchronized: true }),
  backgroundCanvas: document.createElement("canvas"),
  backgroundContext: null,
  canvasMetrics: null,
  hudSignature: "",
};

state.backgroundContext = state.backgroundCanvas.getContext("2d", { alpha: true, desynchronized: true });

function keyOf(cell) {
  return `${cell.x},${cell.y}`;
}

function copyCell(cell) {
  return { x: cell.x, y: cell.y };
}

function copyCells(cells) {
  return cells.map(copyCell);
}

function sameCell(a, b) {
  return Boolean(a && b && a.x === b.x && a.y === b.y);
}

function toHuman(cell) {
  return `(${cell.x + 1},${cell.y + 1})`;
}

function clampNumber(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function lerp(from, to, progress) {
  return from + (to - from) * progress;
}

function easeMotion(progress) {
  return 0.5 - Math.cos(Math.PI * progress) / 2;
}

function interpolateCell(from, to, progress) {
  return {
    x: lerp(from.x, to.x, progress),
    y: lerp(from.y, to.y, progress),
  };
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

function getMotionRawProgress(now) {
  if (!state.motion) {
    return 0;
  }

  if (state.motion.frozenProgress !== null) {
    return state.motion.frozenProgress;
  }

  return clampNumber((now - state.motion.startedAt) / state.motion.durationMs, 0, 1);
}

function getMotionProgress(now) {
  return easeMotion(getMotionRawProgress(now));
}

function getActiveApple() {
  return state.motion ? state.motion.targetApple : state.apple;
}

function getDisplayRoute() {
  if (state.motion) {
    return state.motion.routeBeforeStep;
  }

  return computeRoute(state.snake[0], state.apple, state.traversal, state.width * state.height + 2);
}

function getVisualSnake(now) {
  if (!state.motion) {
    return copyCells(state.snake);
  }

  const progress = getMotionProgress(now);
  const visualSnake = [];
  const maxLength = Math.max(state.motion.fromSnake.length, state.motion.toSnake.length);

  for (let index = 0; index < maxLength; index += 1) {
    const fromCell = state.motion.fromSnake[Math.min(index, state.motion.fromSnake.length - 1)];
    const toCell = state.motion.toSnake[Math.min(index, state.motion.toSnake.length - 1)];
    visualSnake.push(interpolateCell(fromCell, toCell, progress));
  }

  return visualSnake;
}

function getVisualRoute(now) {
  const activeApple = getActiveApple();

  if (!activeApple) {
    return [];
  }

  if (!state.motion) {
    return computeRoute(state.snake[0], activeApple, state.traversal, state.width * state.height + 2);
  }

  return [
    interpolateCell(state.motion.fromSnake[0], state.motion.toSnake[0], getMotionProgress(now)),
    ...state.motion.routeBeforeStep.slice(1),
  ];
}

function getSnakeSpine(now) {
  if (!state.motion) {
    return state.snake.slice().reverse().map(copyCell);
  }

  const progress = getMotionProgress(now);
  const fromSnake = state.motion.fromSnake;
  const headPoint = interpolateCell(fromSnake[0], state.motion.toSnake[0], progress);

  if (state.motion.willGrow) {
    return [...fromSnake.slice().reverse().map(copyCell), headPoint];
  }

  if (fromSnake.length === 1) {
    return [headPoint];
  }

  const tailPoint = interpolateCell(fromSnake[fromSnake.length - 1], fromSnake[fromSnake.length - 2], progress);
  return [tailPoint, ...fromSnake.slice(0, -1).reverse().map(copyCell), headPoint];
}

function getVisualApple(now) {
  const activeApple = getActiveApple();

  if (!activeApple) {
    return null;
  }

  const bob = 1 + Math.sin(now / 260) * 0.028;

  if (!state.motion || !state.motion.willGrow) {
    return {
      cell: activeApple,
      opacity: 1,
      scale: bob,
    };
  }

  const progress = getMotionProgress(now);
  return {
    cell: activeApple,
    opacity: 1 - progress * 0.92,
    scale: bob * (1 - progress * 0.18),
  };
}

function getHeadDirection(visualRoute, visualSnake) {
  const source = visualRoute.length > 1 ? visualRoute : visualSnake;

  if (source.length > 1) {
    const dx = source[1].x - source[0].x;
    const dy = source[1].y - source[0].y;
    const length = Math.hypot(dx, dy) || 1;
    return { x: dx / length, y: dy / length };
  }

  return { x: 1, y: 0 };
}

function computeStepOutcome() {
  if (!state.apple || state.status !== "running") {
    return null;
  }

  const head = state.snake[0];
  const nextHead = getNextCell(head, state.apple, state.traversal);
  const willGrow = sameCell(nextHead, state.apple);
  const bodyToCheck = willGrow ? state.snake : state.snake.slice(0, -1);
  const occupied = new Set(bodyToCheck.map(keyOf));

  if (occupied.has(keyOf(nextHead))) {
    return { nextStatus: "collision" };
  }

  const nextSnake = [nextHead, ...copyCells(state.snake)];

  if (!willGrow) {
    nextSnake.pop();
  }

  let nextApple = state.apple;
  let nextStatus = "running";

  if (willGrow) {
    nextApple = spawnApple(state.width, state.height, nextSnake);

    if (!nextApple) {
      nextStatus = "cleared";
    }
  }

  return {
    nextStatus,
    nextSnake,
    nextApple,
    applesGained: willGrow ? 1 : 0,
    willGrow,
  };
}

function stopAnimationLoop() {
  if (state.animationFrameId) {
    window.cancelAnimationFrame(state.animationFrameId);
    state.animationFrameId = 0;
  }
}

function ensureAnimationLoop() {
  if (!state.animationFrameId) {
    state.animationFrameId = window.requestAnimationFrame(animationFrame);
  }
}

function shouldRunAnimationLoop() {
  return (state.running && state.status === "running") || Boolean(state.motion && state.motion.frozenProgress === null);
}

function syncAnimationLoop() {
  if (shouldRunAnimationLoop()) {
    ensureAnimationLoop();
    return;
  }

  stopAnimationLoop();
}

function freezeMotion(now) {
  if (!state.motion || state.motion.frozenProgress !== null) {
    return;
  }

  state.motion.frozenProgress = getMotionRawProgress(now);
}

function resumeMotion(now) {
  if (!state.motion || state.motion.frozenProgress === null) {
    return;
  }

  state.motion.startedAt = now - state.motion.frozenProgress * state.motion.durationMs;
  state.motion.frozenProgress = null;
}

function startMotion(now) {
  if (state.motion || state.status !== "running" || !state.apple) {
    return false;
  }

  const outcome = computeStepOutcome();

  if (!outcome) {
    return false;
  }

  if (outcome.nextStatus === "collision") {
    state.running = false;
    state.status = "collision";
    render(now);
    return false;
  }

  state.motion = {
    startedAt: now,
    durationMs: 1000 / state.speed,
    frozenProgress: null,
    fromSnake: copyCells(state.snake),
    toSnake: copyCells(outcome.nextSnake),
    targetApple: copyCell(state.apple),
    nextApple: outcome.nextApple ? copyCell(outcome.nextApple) : null,
    routeBeforeStep: computeRoute(state.snake[0], state.apple, state.traversal, state.width * state.height + 2),
    applesGained: outcome.applesGained,
    nextStatus: outcome.nextStatus,
    willGrow: outcome.willGrow,
  };

  return true;
}

function completeMotion() {
  if (!state.motion) {
    return;
  }

  state.snake = copyCells(state.motion.toSnake);
  state.apple = state.motion.nextApple ? copyCell(state.motion.nextApple) : null;
  state.applesEaten += state.motion.applesGained;
  state.stepsTaken += 1;
  state.status = state.motion.nextStatus;
  state.motion = null;

  if (state.status !== "running") {
    state.running = false;
  }
}

function setRunning(running) {
  const now = performance.now();

  if (running) {
    if (state.status !== "running") {
      return;
    }

    state.running = true;
    updateControls();
    render(now);
    syncAnimationLoop();
    return;
  }

  state.running = false;

  if (state.motion) {
    completeMotion();
  }

  updateControls();
  render(now);
  syncAnimationLoop();
}

function syncInputs() {
  dom.widthInput.value = String(state.width);
  dom.heightInput.value = String(state.height);
  dom.speedInput.value = String(state.speed);
  dom.speedOutput.value = `${state.speed.toFixed(1)}x`;
}

function setBoardAspect() {
  dom.boardFrame.style.aspectRatio = `${state.width} / ${state.height}`;
}

function resizeCanvas() {
  const rect = dom.boardFrame.getBoundingClientRect();

  if (!rect.width || !rect.height) {
    return false;
  }

  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  const pixelWidth = Math.round(rect.width * dpr);
  const pixelHeight = Math.round(rect.height * dpr);

  if (dom.boardCanvas.width !== pixelWidth || dom.boardCanvas.height !== pixelHeight) {
    dom.boardCanvas.width = pixelWidth;
    dom.boardCanvas.height = pixelHeight;
  }

  if (state.backgroundCanvas.width !== pixelWidth || state.backgroundCanvas.height !== pixelHeight) {
    state.backgroundCanvas.width = pixelWidth;
    state.backgroundCanvas.height = pixelHeight;
  }

  const unit = Math.min(rect.width / state.width, rect.height / state.height);
  const boardWidth = unit * state.width;
  const boardHeight = unit * state.height;

  state.canvasMetrics = {
    dpr,
    width: rect.width,
    height: rect.height,
    unit,
    offsetX: (rect.width - boardWidth) / 2,
    offsetY: (rect.height - boardHeight) / 2,
    boardWidth,
    boardHeight,
    cellInset: unit * 0.08,
  };

  return true;
}

function pointFromCell(cell, metrics) {
  return {
    x: metrics.offsetX + (cell.x + 0.5) * metrics.unit,
    y: metrics.offsetY + (cell.y + 0.5) * metrics.unit,
  };
}

function configureScaledContext(ctx, metrics) {
  ctx.setTransform(metrics.dpr, 0, 0, metrics.dpr, 0, 0);
}

function traceRoundedRect(ctx, x, y, width, height, radius) {
  const limited = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + limited, y);
  ctx.arcTo(x + width, y, x + width, y + height, limited);
  ctx.arcTo(x + width, y + height, x, y + height, limited);
  ctx.arcTo(x, y + height, x, y, limited);
  ctx.arcTo(x, y, x + width, y, limited);
  ctx.closePath();
}

function tracePolyline(ctx, points) {
  if (points.length === 0) {
    return;
  }

  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);

  for (let index = 1; index < points.length; index += 1) {
    ctx.lineTo(points[index].x, points[index].y);
  }
}

function drawBoard(now) {
  if (!state.canvasMetrics) {
    return;
  }

  const ctx = state.context;
  const metrics = state.canvasMetrics;
  const visualSnake = getVisualSnake(now);
  const snakeSpine = getSnakeSpine(now);
  const visualRoute = getVisualRoute(now);
  const visualApple = getVisualApple(now);
  const activeApple = getActiveApple();
  const reservedCorner =
    state.traversal.kind === "corner-detour" &&
    !sameCell(activeApple, CORNER) &&
    !state.snake.some((cell) => sameCell(cell, CORNER));

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, dom.boardCanvas.width, dom.boardCanvas.height);
  ctx.drawImage(state.backgroundCanvas, 0, 0);
  configureScaledContext(ctx, metrics);

  if (reservedCorner) {
    const reserveX = metrics.offsetX + metrics.cellInset;
    const reserveY = metrics.offsetY + metrics.cellInset;
    const reserveSize = metrics.unit - metrics.cellInset * 2;
    traceRoundedRect(ctx, reserveX, reserveY, reserveSize, reserveSize, metrics.unit * 0.18);
    ctx.fillStyle = "rgba(215, 189, 132, 0.26)";
    ctx.fill();
    ctx.strokeStyle = "rgba(24, 33, 44, 0.1)";
    ctx.stroke();
    ctx.fillStyle = "rgba(24, 33, 44, 0.48)";
    ctx.font = `${Math.max(11, metrics.unit * 0.16)}px "Avenir Next", "Segoe UI", sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("reserve", metrics.offsetX + metrics.unit / 2, metrics.offsetY + metrics.unit / 2 + metrics.unit * 0.03);
  }

  if (visualRoute.length > 1) {
    const routePoints = visualRoute.map((cell) => pointFromCell(cell, metrics));
    ctx.save();
    tracePolyline(ctx, routePoints);
    ctx.strokeStyle = "rgba(225, 163, 60, 0.98)";
    ctx.lineWidth = metrics.unit * 0.22;
    ctx.lineCap = "round";
    ctx.lineJoin = "miter";
    ctx.miterLimit = 2;
    ctx.stroke();
    ctx.restore();
  }

  const snakePoints = snakeSpine.map((cell) => pointFromCell(cell, metrics));

  if (snakePoints.length > 1) {
    ctx.save();
    tracePolyline(ctx, snakePoints);
    ctx.strokeStyle = "rgba(29, 140, 105, 0.14)";
    ctx.lineWidth = metrics.unit * 0.54;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.stroke();
    ctx.restore();

    ctx.save();
    tracePolyline(ctx, snakePoints);
    ctx.strokeStyle = "rgba(29, 140, 105, 0.94)";
    ctx.lineWidth = metrics.unit * 0.42;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.stroke();
    ctx.restore();
  }

  if (visualApple) {
    const applePoint = pointFromCell(visualApple.cell, metrics);
    ctx.save();
    ctx.translate(applePoint.x, applePoint.y);
    ctx.scale(visualApple.scale, visualApple.scale);
    ctx.globalAlpha = visualApple.opacity;
    ctx.fillStyle = "rgba(223, 90, 72, 0.16)";
    ctx.beginPath();
    ctx.arc(0, 0, metrics.unit * 0.36, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#6d4027";
    ctx.lineWidth = metrics.unit * 0.08;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(0, -metrics.unit * 0.22);
    ctx.lineTo(metrics.unit * 0.07, -metrics.unit * 0.34);
    ctx.stroke();
    ctx.fillStyle = "#df5a48";
    ctx.beginPath();
    ctx.arc(0, 0, metrics.unit * 0.24, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const head = pointFromCell(visualSnake[0], metrics);
  const direction = getHeadDirection(visualRoute, visualSnake);
  const perpendicular = { x: -direction.y, y: direction.x };
  const eyeLead = metrics.unit * 0.1;
  const eyeSpread = metrics.unit * 0.06;

  ctx.fillStyle = "rgba(29, 140, 105, 0.16)";
  ctx.beginPath();
  ctx.arc(head.x, head.y, metrics.unit * 0.31, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#1d8c69";
  ctx.beginPath();
  ctx.arc(head.x, head.y, metrics.unit * 0.26, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "rgba(249, 246, 239, 0.92)";
  ctx.beginPath();
  ctx.arc(head.x + direction.x * eyeLead + perpendicular.x * eyeSpread, head.y + direction.y * eyeLead + perpendicular.y * eyeSpread, metrics.unit * 0.038, 0, Math.PI * 2);
  ctx.arc(head.x + direction.x * eyeLead - perpendicular.x * eyeSpread, head.y + direction.y * eyeLead - perpendicular.y * eyeSpread, metrics.unit * 0.038, 0, Math.PI * 2);
  ctx.fill();
}

function renderStaticBoard() {
  if (!state.canvasMetrics) {
    return;
  }

  const ctx = state.backgroundContext;
  const metrics = state.canvasMetrics;

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, state.backgroundCanvas.width, state.backgroundCanvas.height);
  configureScaledContext(ctx, metrics);

  for (let y = 0; y < state.height; y += 1) {
    for (let x = 0; x < state.width; x += 1) {
      const cellX = metrics.offsetX + x * metrics.unit + metrics.cellInset;
      const cellY = metrics.offsetY + y * metrics.unit + metrics.cellInset;
      const cellSize = metrics.unit - metrics.cellInset * 2;

      ctx.fillStyle = (x + y) % 2 === 0 ? "rgba(255, 255, 255, 0.65)" : "rgba(214, 225, 232, 0.56)";
      ctx.strokeStyle = "rgba(24, 33, 44, 0.1)";
      ctx.lineWidth = Math.max(1.5, metrics.unit * 0.02);
      traceRoundedRect(ctx, cellX, cellY, cellSize, cellSize, metrics.unit * 0.18);
      ctx.fill();
      ctx.stroke();
    }
  }

  const tourPoints = [...state.traversal.order, state.traversal.order[0]].map((cell) => pointFromCell(cell, metrics));
  tracePolyline(ctx, tourPoints);
  ctx.strokeStyle = "rgba(120, 146, 168, 0.92)";
  ctx.lineWidth = metrics.unit * 0.14;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.stroke();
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

function buildCornerCopy(activeApple) {
  if (state.traversal.kind === "full-tour") {
    return "There is no special corner case on this board shape.";
  }

  if (sameCell(activeApple, CORNER)) {
    return "Detour active now: the head enters (1,1) instead of passing through (2,2), then rejoins the tour at (2,1).";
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
  const boardAligned = !state.motion;
  const canInteractWithApple = state.status === "running" && boardAligned && !state.running;

  dom.speedOutput.value = `${state.speed.toFixed(1)}x`;
  dom.playPauseButton.textContent = state.running ? "Pause" : "Resume";
  dom.playPauseButton.disabled = state.status !== "running";
  dom.stepButton.disabled = state.status !== "running" || state.running || !boardAligned;
  dom.rerollAppleButton.disabled = !canInteractWithApple;
  dom.forceCornerButton.disabled =
    !canInteractWithApple ||
    state.traversal.kind !== "corner-detour" ||
    state.snake.some((cell) => sameCell(cell, CORNER));
}

function renderHud(activeApple, displayRoute) {
  const routeSteps = displayRoute.length > 0 ? displayRoute.length - 1 : 0;
  const appleLabel = activeApple ? toHuman(activeApple) : "none";
  const boardCaption = `Apple ${appleLabel}. Planned route: ${routeSteps} step${routeSteps === 1 ? "" : "s"} under ${state.width * state.height}.`;
  const signature = [
    state.width,
    state.height,
    appleLabel,
    routeSteps,
    state.status,
    state.running ? "run" : "pause",
    state.snake.length,
    state.applesEaten,
    state.stepsTaken,
    state.traversal.kind,
    Boolean(state.motion),
  ].join("|");

  if (signature === state.hudSignature) {
    return;
  }

  state.hudSignature = signature;

  dom.boardTitle.textContent = `${state.width} x ${state.height} tour`;
  dom.boardCaption.textContent = boardCaption;
  dom.statusValue.textContent = buildStatusLabel();
  dom.strategyValue.textContent = buildStrategyLabel();
  dom.lengthValue.textContent = String(state.snake.length);
  dom.applesValue.textContent = String(state.applesEaten);
  dom.stepsValue.textContent = String(state.stepsTaken);
  dom.routeStepsValue.textContent = `${routeSteps} / < ${state.width * state.height}`;
  dom.strategyCopy.textContent = buildStrategyCopy();
  dom.cornerCopy.textContent = buildCornerCopy(activeApple);
  dom.routePreview.textContent = buildRoutePreview(displayRoute);
  updateControls();
}

function render(now = performance.now()) {
  const activeApple = getActiveApple();
  const displayRoute = getDisplayRoute();
  renderHud(activeApple, displayRoute);
  drawBoard(now);
}

function animationFrame(now) {
  state.animationFrameId = 0;

  if (state.running && state.status === "running" && !state.motion) {
    startMotion(now);
  }

  if (state.motion && state.motion.frozenProgress === null && getMotionRawProgress(now) >= 1) {
    completeMotion();

    if (state.running && state.status === "running") {
      startMotion(now);
    }
  }

  render(now);

  if (shouldRunAnimationLoop()) {
    ensureAnimationLoop();
  }
}

function rebuildGame() {
  stopAnimationLoop();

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
  state.motion = null;
  state.hudSignature = "";

  syncInputs();
  setBoardAspect();
  resizeCanvas();
  renderStaticBoard();
  render();

  syncAnimationLoop();
}

function rerollApple(preferCorner = false) {
  if (state.status !== "running" || state.motion) {
    return;
  }

  if (preferCorner && state.traversal.kind === "corner-detour" && !state.snake.some((cell) => sameCell(cell, CORNER))) {
    state.apple = copyCell(CORNER);
  } else {
    state.apple = spawnApple(state.width, state.height, state.snake);
  }

  render();
}

function handleBoardResize() {
  if (resizeCanvas()) {
    renderStaticBoard();
    render();
  }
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
});

dom.stepButton.addEventListener("click", () => {
  if (state.status !== "running" || state.running || state.motion) {
    return;
  }

  startMotion(performance.now());
  render();
  syncAnimationLoop();
});

dom.rerollAppleButton.addEventListener("click", () => {
  rerollApple(false);
});

dom.forceCornerButton.addEventListener("click", () => {
  rerollApple(true);
});

dom.speedInput.addEventListener("input", () => {
  const now = performance.now();
  state.speed = clampNumber(Number.parseFloat(dom.speedInput.value) || 4, 1, 12);

  if (state.motion) {
    const rawProgress = getMotionRawProgress(now);
    state.motion.durationMs = 1000 / state.speed;

    if (state.motion.frozenProgress === null) {
      state.motion.startedAt = now - rawProgress * state.motion.durationMs;
    }
  }

  dom.speedOutput.value = `${state.speed.toFixed(1)}x`;
  render(now);
  syncAnimationLoop();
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
  }
});

window.addEventListener("resize", handleBoardResize);

window.addEventListener("beforeunload", () => {
  stopAnimationLoop();

  if (state.resizeObserver) {
    state.resizeObserver.disconnect();
  }
});

if ("ResizeObserver" in window) {
  state.resizeObserver = new ResizeObserver(() => {
    handleBoardResize();
  });
  state.resizeObserver.observe(dom.boardFrame);
}

setBoardAspect();
rebuildGame();

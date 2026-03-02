// static/uav_viz.js
// Визуальная симуляция БПЛА (Canvas) + управление baseline / NN через Flask API
// FIX: кнопка STOP + защита от async (await) в NN режиме

const canvas = document.getElementById("scene");
const ctx = canvas.getContext("2d");

const tel = document.getElementById("telemetry");

const goal = { x: 10, y: 6 };

let running = false;
let mode = "baseline"; // "baseline" | "nn"
let timer = null;

const dt = 0.1;           // шаг по времени
const stepsPerFrame = 2;  // сколько шагов за кадр (быстрее движение)

// состояние БПЛА
let state = { x: 0, y: 0, psi: 0, v: 1.6 };
let lastU = 0;

// траектория
let traj = [];

// токен, чтобы "убивать" старые async-циклы, если нажали Stop/Reset
let runToken = 0;

function normalizeAngle(a) {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}

function stepUAV(u) {
  const psi2 = state.psi + u * dt;
  const x2 = state.x + state.v * Math.cos(psi2) * dt;
  const y2 = state.y + state.v * Math.sin(psi2) * dt;
  state = { ...state, x: x2, y: y2, psi: psi2 };
}

function distToGoal() {
  const dx = goal.x - state.x;
  const dy = goal.y - state.y;
  return Math.sqrt(dx * dx + dy * dy);
}

// baseline контроллер (локально)
function teacherControlLocal() {
  const dx = goal.x - state.x;
  const dy = goal.y - state.y;
  const desired = Math.atan2(dy, dx);
  const err = normalizeAngle(desired - state.psi);
  let u = 1.5 * err;
  u = Math.max(-1.2, Math.min(1.2, u));
  return u;
}

function badControlLocal() {
  const u0 = teacherControlLocal();
  const noise = (Math.random() - 0.5) * 0.9;
  let u = 0.6 * u0 + noise;
  u = Math.max(-1.2, Math.min(1.2, u));
  return u;
}

// NN управление: берем u с сервера /api/predict_u
async function nnControlServer() {
  const res = await fetch("/api/predict_u", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ state: state, goal: goal })
  });
  const j = await res.json();
  return j.u;
}

function worldToScreen(p) {
  // масштаб и смещение
  const sx = 20, sy = 20;
  const ox = canvas.width * 0.5;
  const oy = canvas.height * 0.55;
  return { X: ox + p.x * sx, Y: oy - p.y * sy };
}

function drawGrid() {
  ctx.save();
  ctx.globalAlpha = 0.15;

  const step = 20; // 1 ед = 20px
  for (let x = 0; x <= canvas.width; x += step) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, canvas.height);
    ctx.stroke();
  }
  for (let y = 0; y <= canvas.height; y += step) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(canvas.width, y);
    ctx.stroke();
  }
  ctx.restore();
}

function drawGoal() {
  const g = worldToScreen(goal);
  ctx.beginPath();
  ctx.moveTo(g.X - 8, g.Y);
  ctx.lineTo(g.X + 8, g.Y);
  ctx.moveTo(g.X, g.Y - 8);
  ctx.lineTo(g.X, g.Y + 8);
  ctx.stroke();

  ctx.fillText("GOAL", g.X + 10, g.Y - 10);
}

function drawTrajectory() {
  if (traj.length < 2) return;
  ctx.beginPath();
  traj.forEach((p, i) => {
    const s = worldToScreen(p);
    if (i === 0) ctx.moveTo(s.X, s.Y);
    else ctx.lineTo(s.X, s.Y);
  });
  ctx.stroke();
}

function drawDrone() {
  // дрон как треугольник, направление = psi
  const p = worldToScreen({ x: state.x, y: state.y });

  const size = 10;
  const angle = -state.psi; // из-за перевернутой Y-оси canvas

  const pts = [
    { x: size, y: 0 },
    { x: -size, y: size * 0.6 },
    { x: -size, y: -size * 0.6 },
  ];

  const rot = pts.map(q => {
    const xr = q.x * Math.cos(angle) - q.y * Math.sin(angle);
    const yr = q.x * Math.sin(angle) + q.y * Math.cos(angle);
    return { X: p.X + xr, Y: p.Y + yr };
  });

  ctx.beginPath();
  ctx.moveTo(rot[0].X, rot[0].Y);
  ctx.lineTo(rot[1].X, rot[1].Y);
  ctx.lineTo(rot[2].X, rot[2].Y);
  ctx.closePath();
  ctx.stroke();

  ctx.fillText("UAV", p.X + 12, p.Y);
}

function drawHUD() {
  ctx.save();
  ctx.globalAlpha = 0.9;
  ctx.fillText(`mode: ${mode} | error: ${distToGoal().toFixed(2)}`, 12, 18);
  ctx.restore();
}

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  drawGrid();
  drawGoal();
  drawTrajectory();
  drawDrone();
  drawHUD();
}

function updateTelemetry() {
  tel.innerHTML =
    `x: ${state.x.toFixed(2)}<br>` +
    `y: ${state.y.toFixed(2)}<br>` +
    `ψ: ${state.psi.toFixed(2)} rad<br>` +
    `u: ${lastU.toFixed(2)}<br>` +
    `error: ${distToGoal().toFixed(2)}`;
}

function stopNow() {
  running = false;
  runToken++; // делает недействительными текущие async-тики
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}

function reset() {
  stopNow();
  state = { x: 0, y: 0, psi: 0, v: 1.6 };
  lastU = 0;
  traj = [];
  draw();
  updateTelemetry();
}

async function loopTick(localToken) {
  // localToken — "снимок" runToken на момент запуска tick
  if (!running) return;
  if (localToken !== runToken) return; // устаревший тик — выйти

  for (let k = 0; k < stepsPerFrame; k++) {
    if (!running) return;
    if (localToken !== runToken) return;

    let u;
    if (mode === "baseline") {
      u = badControlLocal();
    } else {
      // NN: async fetch
      u = await nnControlServer();

      // ВАЖНО: после await мог нажаться STOP/RESET
      if (!running) return;
      if (localToken !== runToken) return;
    }

    lastU = u;
    stepUAV(u);
    traj.push({ x: state.x, y: state.y });

    if (distToGoal() < 0.35) {
      stopNow();
      break;
    }
  }

  draw();
  updateTelemetry();
}

function startBaseline() {
  stopNow();
  mode = "baseline";
  running = true;
  const myToken = runToken;
  timer = setInterval(() => loopTick(myToken), 50);
}

async function startNN() {
  // проверка, есть ли модель на сервере
  const st = await fetch("/api/status");
  const j = await st.json();
  if (!j.model_loaded) {
    alert("Модель не загружена. Сначала обучи на странице 3 (Обучение MLP).");
    return;
  }

  stopNow();
  mode = "nn";
  running = true;
  const myToken = runToken;
  timer = setInterval(() => loopTick(myToken), 50);
}

// кнопки
document.getElementById("btnBase").onclick = () => startBaseline();
document.getElementById("btnNN").onclick = () => startNN();
document.getElementById("btnStop").onclick = () => stopNow();
document.getElementById("btnReset").onclick = () => reset();

// init
reset();
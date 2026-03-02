// static/report.js

function cacheBust(url) {
  return url + "?t=" + Date.now();
}

function setPill(id, text, ok) {
  const el = document.getElementById(id);
  if (!el) return;
  el.textContent = text;
  el.classList.toggle("pill-ok", !!ok);
  el.classList.toggle("pill-bad", !ok);
}

function setImg(imgId, linkId, url, shouldShow) {
  const img = document.getElementById(imgId);
  const a = document.getElementById(linkId);
  if (!img || !a) return;

  if (!shouldShow) {
    img.style.display = "none";
    a.style.display = "none";
    return;
  }

  img.style.display = "block";
  a.style.display = "inline-block";

  img.src = cacheBust(url);
  a.href = url;
  a.textContent = "Открыть";
}

async function refreshReport() {
  const noteEmpty = document.getElementById("noteEmpty");

  let j;
  try {
    const r = await fetch("/api/last_results");
    j = await r.json();
  } catch (e) {
    if (noteEmpty) {
      noteEmpty.style.display = "block";
      noteEmpty.textContent = "Ошибка: не удалось загрузить /api/last_results";
    }
    return;
  }

  setPill("pillModel", "MODEL: " + (j.model_loaded ? "LOADED" : "NOT LOADED"), j.model_loaded);

  if (!j.exists) {
    setPill("pillData", "RESULTS: NO (run compare)", false);
    if (noteEmpty) noteEmpty.style.display = "block";

    const mImprove = document.getElementById("mImprove");
    const mBaseErr = document.getElementById("mBaseErr");
    const mNNErr = document.getElementById("mNNErr");
    const mParams = document.getElementById("mParams");

    if (mImprove) mImprove.textContent = "—%";
    if (mBaseErr) mBaseErr.textContent = "—";
    if (mNNErr) mNNErr.textContent = "—";
    if (mParams) mParams.textContent = "—";

    // Покажем картинки, если они уже существуют (без 404)
    try {
      const ex = await fetch("/api/results_exists");
      const exj = await ex.json();

      setImg("imgLoss", "lnkLoss", "/results/train_loss.png", exj.loss);
      setImg("imgTraj", "lnkTraj", "/results/trajectories_compare.png", exj.traj);
      setImg("imgErr",  "lnkErr",  "/results/error_compare.png", exj.err);
    } catch (e) {
      setImg("imgLoss", "lnkLoss", "/results/train_loss.png", false);
      setImg("imgTraj", "lnkTraj", "/results/trajectories_compare.png", false);
      setImg("imgErr",  "lnkErr",  "/results/error_compare.png", false);
    }

    return;
  }

  if (noteEmpty) noteEmpty.style.display = "none";
  setPill("pillData", "RESULTS: OK", true);

  const d = j.data;

  document.getElementById("mImprove").textContent = d.improve_percent.toFixed(1) + "%";
  document.getElementById("mBaseErr").textContent = d.baseline_final_error.toFixed(3);
  document.getElementById("mNNErr").textContent = d.nn_final_error.toFixed(3);
  document.getElementById("mParams").textContent =
    `steps=${d.steps}, dt=${d.dt}, seed=${d.seed}, goal=(${d.goal.x}, ${d.goal.y})`;

  // Картинки
  setImg("imgLoss", "lnkLoss", j.plots.loss_png, true);
  setImg("imgTraj", "lnkTraj", j.plots.traj_png, true);
  setImg("imgErr",  "lnkErr",  j.plots.err_png,  true);
}

document.addEventListener("DOMContentLoaded", () => {
  const btn = document.getElementById("btnRefresh");
  if (btn) btn.onclick = () => refreshReport();
  refreshReport();
});
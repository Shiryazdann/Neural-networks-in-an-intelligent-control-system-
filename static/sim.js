function showImage(imgId, hintId, urlBase) {
  const img = document.getElementById(imgId);
  const hint = document.getElementById(hintId);

  img.src = urlBase + "?t=" + Date.now();
  img.style.display = "block";
  hint.style.display = "none";
}

async function tryShowExistingNo404() {
  try {
    const r = await fetch("/api/results_exists");
    const j = await r.json();

    if (j.traj) showImage("trajImg", "trajHint", "/results/trajectories_compare.png");
    if (j.err)  showImage("errImg", "errHint", "/results/error_compare.png");
  } catch (e) {
    // если что — просто молча ничего не показываем
  }
}

document.addEventListener("DOMContentLoaded", () => {
  tryShowExistingNo404();
});

document.getElementById("btnRun").onclick = async () => {
  const out = document.getElementById("out");
  out.innerText = "Считаю...";

  const res = await fetch("/api/simulate_compare", {
    method: "POST",
    headers: {"Content-Type":"application/json"},
    body: JSON.stringify({ goal:{x:10,y:6}, steps:250, dt:0.1, seed:42 })
  });

  const j = await res.json();

  out.innerHTML =
    `Финальная ошибка baseline: <b>${j.baseline.final_error.toFixed(3)}</b><br>` +
    `Финальная ошибка NN: <b>${j.nn.final_error.toFixed(3)}</b><br>` +
    `Повышение точности управления: <b>${j.improve_percent.toFixed(1)}%</b>`;

  showImage("trajImg", "trajHint", j.plots.traj_png);
  showImage("errImg", "errHint", j.plots.err_png);
};
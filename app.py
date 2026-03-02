import os
import numpy as np
import tensorflow as tf

import matplotlib
matplotlib.use("Agg")  # важно для Flask (без GUI)
import matplotlib.pyplot as plt

from flask import Flask, render_template, request, jsonify, send_from_directory
from uav_sim import simulate, bad_control, normalize_angle

MODEL_PATH = "models/mlp_u_controller.keras"

app = Flask(__name__)

# ------------------ MODEL ------------------
def load_model_if_exists():
    if os.path.exists(MODEL_PATH):
        return tf.keras.models.load_model(MODEL_PATH)
    return None

MODEL = load_model_if_exists()

# тут будет храниться последнее сравнение для 5-й страницы
LAST_COMPARE = None


def nn_control(state, goal, rng=None):
    global MODEL
    if MODEL is None:
        return bad_control(state, goal, rng)

    dx = (goal["x"] - state["x"]) / 20.0
    dy = (goal["y"] - state["y"]) / 20.0
    psi = normalize_angle(state["psi"]) / np.pi

    x = np.array([[dx, dy, psi]], dtype=np.float32)
    u = float(MODEL.predict(x, verbose=0)[0, 0])
    return float(np.clip(u, -1.2, 1.2))


# ------------------ RESULTS PATHS ------------------
def results_dir_abs() -> str:
    return os.path.join(app.root_path, "results")

def abs_results_path(filename: str) -> str:
    return os.path.join(results_dir_abs(), filename)


# ------------------ PLOTS ------------------
def save_compare_plot(traj_base, traj_nn, goal, out_png_abs):
    os.makedirs(os.path.dirname(out_png_abs), exist_ok=True)

    bx, by = zip(*traj_base)
    nx, ny = zip(*traj_nn)

    fig = plt.figure()
    plt.plot(bx, by, label="baseline")
    plt.plot(nx, ny, label="NN")
    plt.scatter([goal["x"]], [goal["y"]], marker="x", label="GOAL")
    plt.title("UAV Trajectory: baseline vs NN")
    plt.xlabel("x")
    plt.ylabel("y")
    plt.grid(True)
    plt.legend()
    plt.tight_layout()
    fig.savefig(out_png_abs, dpi=150)
    plt.close(fig)

    if not os.path.exists(out_png_abs):
        raise RuntimeError(f"Plot not saved: {out_png_abs}")

def save_error_plot(err_base, err_nn, out_png_abs):
    os.makedirs(os.path.dirname(out_png_abs), exist_ok=True)

    fig = plt.figure()
    plt.plot(err_base, label="baseline error")
    plt.plot(err_nn, label="NN error")
    plt.title("Distance-to-goal error over time")
    plt.xlabel("step")
    plt.ylabel("distance")
    plt.grid(True)
    plt.legend()
    plt.tight_layout()
    fig.savefig(out_png_abs, dpi=150)
    plt.close(fig)

    if not os.path.exists(out_png_abs):
        raise RuntimeError(f"Plot not saved: {out_png_abs}")


# ------------------ API (helpers) ------------------
@app.route("/api/results_exists")
def api_results_exists():
    return jsonify({
        "traj": os.path.exists(abs_results_path("trajectories_compare.png")),
        "err":  os.path.exists(abs_results_path("error_compare.png")),
        "loss": os.path.exists(abs_results_path("train_loss.png"))
    })

@app.route("/api/last_results")
def api_last_results():
    # это нужно для 5-й страницы
    global LAST_COMPARE
    if LAST_COMPARE is None:
        return jsonify({"exists": False, "model_loaded": (MODEL is not None)})

    return jsonify({
        "exists": True,
        "model_loaded": (MODEL is not None),
        "data": LAST_COMPARE,
        "plots": {
            "loss_png": "/results/train_loss.png",
            "traj_png": "/results/trajectories_compare.png",
            "err_png": "/results/error_compare.png"
        }
    })

@app.route("/api/status")
def api_status():
    return jsonify({"model_loaded": MODEL is not None})


# ------------------ ROUTES (6 pages) ------------------
@app.route("/")
def index():
    return render_template("index.html", model_loaded=(MODEL is not None))

@app.route("/page1_map")
def page1_map():
    return render_template("page1_map.html")

@app.route("/page2_uav")
def page2_uav():
    return render_template("page2_uav.html")

@app.route("/page3_train")
def page3_train():
    return render_template("page3_train.html", model_loaded=(MODEL is not None))

@app.route("/page4_compare")
def page4_compare():
    return render_template("page4_compare.html", model_loaded=(MODEL is not None))

@app.route("/page5_report")
def page5_report():
    return render_template("page5_report.html")


# ------------------ API (main) ------------------
@app.route("/api/predict_u", methods=["POST"])
def api_predict_u():
    data = request.get_json(force=True)
    state = data["state"]
    goal  = data["goal"]
    u = nn_control(state, goal, rng=None)
    return jsonify({"u": u})

@app.route("/api/simulate_compare", methods=["POST"])
def api_simulate_compare():
    data = request.get_json(force=True)
    goal = data.get("goal", {"x": 10.0, "y": 6.0})
    steps = int(data.get("steps", 250))
    dt    = float(data.get("dt", 0.1))
    seed  = int(data.get("seed", 42))

    base = simulate(lambda s,g,r: bad_control(s,g,r), goal, steps=steps, dt=dt, seed=seed)
    nn   = simulate(lambda s,g,r: nn_control(s,g,r),  goal, steps=steps, dt=dt, seed=seed)

    e0 = float(base["final_error"])
    e1 = float(nn["final_error"])
    improve = ((e0 - e1) / e0) * 100.0 if e0 > 1e-9 else 0.0

    # сохранить картинки
    traj_png_abs = abs_results_path("trajectories_compare.png")
    err_png_abs  = abs_results_path("error_compare.png")

    save_compare_plot(base["traj"], nn["traj"], goal, traj_png_abs)
    save_error_plot(base["err"], nn["err"], err_png_abs)

    global LAST_COMPARE
    LAST_COMPARE = {
        "goal": goal,
        "baseline_final_error": e0,
        "nn_final_error": e1,
        "improve_percent": float(improve),
        "steps": steps,
        "dt": dt,
        "seed": seed
    }

    return jsonify({
        "goal": goal,
        "baseline": {"final_error": e0},
        "nn": {"final_error": e1},
        "improve_percent": improve,
        "plots": {
            "traj_png": "/results/trajectories_compare.png",
            "err_png": "/results/error_compare.png"
        }
    })

@app.route("/api/train_mlp", methods=["POST"])
def api_train_mlp():
    import train_mlp

    train_mlp.main()

    global MODEL
    MODEL = load_model_if_exists()

    return jsonify({"ok": True, "model_loaded": MODEL is not None})


# ------------------ serve results ------------------
@app.route("/results/<path:filename>")
def results_file(filename):
    return send_from_directory(results_dir_abs(), filename)


if __name__ == "__main__":
    os.makedirs(os.path.join(app.root_path, "models"), exist_ok=True)
    os.makedirs(os.path.join(app.root_path, "results"), exist_ok=True)
    app.run(host="127.0.0.1", port=5001, debug=True)
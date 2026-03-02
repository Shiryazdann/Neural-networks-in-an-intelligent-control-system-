import os
import numpy as np
import matplotlib.pyplot as plt
import tensorflow as tf

from uav_sim import teacher_control, normalize_angle

MODEL_PATH = "models/mlp_u_controller.keras"
LOSS_PNG   = "results/train_loss.png"

def make_dataset(N=4000, seed=42):
    rng = np.random.default_rng(seed)
    goal = {"x": 10.0, "y": 6.0}

    X = np.zeros((N, 3), dtype=np.float32)  # [dx, dy, psi]
    y = np.zeros((N, 1), dtype=np.float32)  # u

    for i in range(N):
        state = {
            "x": float(rng.uniform(-10, 10)),
            "y": float(rng.uniform(-10, 10)),
            "psi": float(rng.uniform(-np.pi, np.pi)),
            "v": 1.6
        }
        dx = goal["x"] - state["x"]
        dy = goal["y"] - state["y"]
        u  = teacher_control(state, goal)

        # простая нормировка, чтобы было стабильнее
        X[i, 0] = dx / 20.0
        X[i, 1] = dy / 20.0
        X[i, 2] = normalize_angle(state["psi"]) / np.pi

        y[i, 0] = u

    return X, y, goal

def build_mlp():
    model = tf.keras.Sequential([
        tf.keras.layers.Dense(16, activation="relu", input_shape=(3,)),
        tf.keras.layers.Dense(16, activation="relu"),
        tf.keras.layers.Dense(1)  # регрессия u
    ])
    model.compile(optimizer=tf.keras.optimizers.Adam(0.01),
                  loss="mse")
    return model

def main():
    os.makedirs("models", exist_ok=True)
    os.makedirs("results", exist_ok=True)

    X, y, _ = make_dataset(N=4000, seed=42)

    model = build_mlp()
    hist = model.fit(X, y, epochs=20, batch_size=64, shuffle=True, verbose=1)

    model.save(MODEL_PATH)
    print(f"\nSaved model -> {MODEL_PATH}")

    # график обучения (loss)
    plt.figure()
    plt.plot(hist.history["loss"])
    plt.title("MLP Training Loss (MSE)")
    plt.xlabel("Epoch")
    plt.ylabel("Loss")
    plt.grid(True)
    plt.tight_layout()
    plt.savefig(LOSS_PNG, dpi=150)
    print(f"Saved loss plot -> {LOSS_PNG}")

if __name__ == "__main__":
    main()
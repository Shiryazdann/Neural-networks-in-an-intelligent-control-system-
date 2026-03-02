import numpy as np

# Простая динамика:
# x_{t+1} = x_t + v*cos(psi)*dt
# y_{t+1} = y_t + v*sin(psi)*dt
# psi_{t+1} = psi_t + u*dt

def normalize_angle(a: float) -> float:
    while a > np.pi:
        a -= 2*np.pi
    while a < -np.pi:
        a += 2*np.pi
    return a

def step_uav(state, u, dt):
    x, y, psi, v = state["x"], state["y"], state["psi"], state["v"]
    psi2 = psi + u*dt
    x2 = x + v*np.cos(psi2)*dt
    y2 = y + v*np.sin(psi2)*dt
    return {"x": x2, "y": y2, "psi": psi2, "v": v}

def teacher_control(state, goal):
    dx = goal["x"] - state["x"]
    dy = goal["y"] - state["y"]
    desired = np.arctan2(dy, dx)
    err = normalize_angle(desired - state["psi"])
    u = 1.5 * err
    return float(np.clip(u, -1.2, 1.2))

def bad_control(state, goal, rng=None):
    if rng is None:
        rng = np.random.default_rng()
    u0 = teacher_control(state, goal)
    noise = (rng.random() - 0.5) * 0.9
    u = 0.6*u0 + noise
    return float(np.clip(u, -1.2, 1.2))

def simulate(controller_fn, goal, steps=250, dt=0.1, seed=42):
    rng = np.random.default_rng(seed)
    state = {"x": 0.0, "y": 0.0, "psi": 0.0, "v": 1.6}

    traj = []
    err_arr = []

    for _ in range(steps):
        u = controller_fn(state, goal, rng)  # controller_fn(state, goal, rng)
        state = step_uav(state, u, dt)
        traj.append((state["x"], state["y"]))

        dx = goal["x"] - state["x"]
        dy = goal["y"] - state["y"]
        err_arr.append(float(np.sqrt(dx*dx + dy*dy)))

    return {
        "traj": traj,
        "err": err_arr,
        "final_error": err_arr[-1]
    }
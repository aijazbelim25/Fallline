"""Independent planar (sagittal 2D) contact simulator cross-check for FALLLINE.

Simulation evidence only; not physical hardware validation.
Compares preselected successful, unsuccessful, and borderline cases from
fallline-rom-1.0.1 against an independent 4th-order Runge-Kutta (dt = 0.0005 s)
planar rigid-body + swing-reaction contact checker.
"""
from __future__ import annotations

import json
import math
import subprocess
import sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
G = 9.81
DT_RK4 = 0.0005

# Pre-declared comparison criteria (defined before running cases)
COMPARISON_CRITERIA = {
    "rk4_time_step_s": DT_RK4,
    "uncoupled_touchdown_x_tol_m": 0.015,
    "uncoupled_touchdown_v_tol_mps": 0.05,
    "actuator_utilization_limit": 1.0 + 1e-6,
    "friction_margin_limit": 0.0,
    "zmp_half_foot_margin_limit_m": 0.0,
    "coupled_swing_reaction_fraction": 0.25,  # fraction of swing torque reacting into stance ZMP
}

PRESELECTED_CASES = [
    {"name": "baseline_12_70ms", "category": "unsuccessful", "overrides": {"impulse": 23.2, "gearRatio": 12, "latency": 0.070}},
    {"name": "undergeared_8_70ms", "category": "unsuccessful", "overrides": {"impulse": 23.2, "gearRatio": 8, "latency": 0.070}},
    {"name": "repair_15_70ms", "category": "successful_borderline", "overrides": {"impulse": 23.2, "gearRatio": 15, "latency": 0.070}},
    {"name": "borderline_15_80ms", "category": "borderline_unsuccessful", "overrides": {"impulse": 23.2, "gearRatio": 15, "latency": 0.080}},
    {"name": "gentle_12_70ms", "category": "successful", "overrides": {"impulse": 10.5, "gearRatio": 12, "latency": 0.070}},
]


def fetch_fallline_runs() -> list[dict[str, Any]]:
    script = (
        "import { DEFAULT_CONFIG, MODEL_VERSION, solve } from './src/core/model.mjs';"
        "const cases = JSON.parse(process.argv[1]);"
        "const out = cases.map(c => ({ name: c.name, category: c.category, run: solve({ ...DEFAULT_CONFIG, ...c.overrides }) }));"
        "console.log(JSON.stringify({ modelVersion: MODEL_VERSION, cases: out }));"
    )
    proc = subprocess.run(
        ["node", "--input-type=module", "-e", script, json.dumps(PRESELECTED_CASES)],
        cwd=ROOT,
        capture_output=True,
        text=True,
        check=True,
    )
    return json.loads(proc.stdout)["cases"]


def motor_available(cfg: dict[str, Any], qd: float) -> float:
    return (
        cfg["efficiency"]
        * cfg["gearRatio"]
        * cfg["motorStall"]
        * max(0.0, 1.0 - cfg["gearRatio"] * abs(qd) / cfg["motorNoLoad"])
    )


def swing_demand(cfg: dict[str, Any], position: float, duration: float, elapsed: float) -> tuple[float, float, float]:
    r = max(0.0, min(1.0, elapsed / duration))
    s = 10.0 * r**3 - 15.0 * r**4 + 6.0 * r**5
    sd = 30.0 * r**2 - 60.0 * r**3 + 30.0 * r**4
    sdd = 60.0 * r - 180.0 * r**2 + 120.0 * r**3
    q = (position / cfg["swingRadius"]) * s
    qd = (position / cfg["swingRadius"]) * sd / duration
    qdd = (position / cfg["swingRadius"]) * sdd / (duration * duration)
    demand = (
        (cfg["swingInertia"] + cfg["gearRatio"] ** 2 * cfg["rotorInertia"]) * qdd
        + cfg["swingDamping"] * qd
        + cfg["swingGravity"] * math.sin(q)
    )
    avail = motor_available(cfg, qd)
    util = abs(demand) / avail if avail > 1e-12 else (0.0 if abs(demand) < 1e-12 else float("inf"))
    return demand, avail, util


def rk4_step_lipm(x: float, v: float, cop: float, omega: float, dt: float) -> tuple[float, float]:
    def deriv(px: float, pv: float) -> tuple[float, float]:
        return pv, (omega**2) * (px - cop)

    k1x, k1v = deriv(x, v)
    k2x, k2v = deriv(x + 0.5 * dt * k1x, v + 0.5 * dt * k1v)
    k3x, k3v = deriv(x + 0.5 * dt * k2x, v + 0.5 * dt * k2v)
    k4x, k4v = deriv(x + dt * k3x, v + dt * k3v)
    return (
        x + (dt / 6.0) * (k1x + 2.0 * k2x + 2.0 * k3x + k4x),
        v + (dt / 6.0) * (k1v + 2.0 * k2v + 2.0 * k3v + k4v),
    )


def simulate_planar_contact(cfg: dict[str, Any], plan: dict[str, Any], coupled: bool) -> dict[str, Any]:
    omega = math.sqrt(G / cfg["height"])
    b = min(cfg["footHalf"], cfg["ankleTorque"] / (cfg["mass"] * G))
    reach_max = math.sqrt(cfg["legLength"] ** 2 - cfg["height"] ** 2)
    x = 0.0
    v = cfg["impulse"] / cfg["mass"]
    t = 0.0
    horizon = cfg["horizon"]
    latency = cfg["latency"]
    touchdown = plan["touchdown"] if plan["kind"] == "step" else float("inf")
    step_pos = plan["position"] if plan["kind"] == "step" else 0.0
    step_dur = plan["duration"] if plan["kind"] == "step" else 0.0

    min_friction = float("inf")
    min_reach = float("inf")
    min_zmp_margin = float("inf")
    max_motor_util = 0.0
    td_state = None
    first_violation = None

    sign = 1.0 if cfg["impulse"] >= 0 else -1.0
    ankle_cp = None
    steps = int(round(horizon / DT_RK4))
    for _ in range(steps):
        if plan["kind"] == "step" and t >= touchdown - 1e-12 and td_state is None:
            td_state = {"t": round(t, 6), "x": x, "v": v, "xi": x + v / omega}

        stance = step_pos if (plan["kind"] == "step" and t >= touchdown - 1e-12) else 0.0
        if t < latency - 1e-12:
            cop_cmd = 0.0
            swing_tau = 0.0
        elif plan["kind"] == "step" and t < touchdown - 1e-12:
            cop_cmd = sign * b
            swing_tau, _, util = swing_demand(cfg, step_pos, step_dur, t - latency)
            max_motor_util = max(max_motor_util, util)
        elif plan["kind"] == "step":
            # Post-touchdown capture CoP
            xi_td = td_state["xi"] if td_state else (x + v / omega)
            cop_cmd = max(stance - b, min(stance + b, xi_td))
            swing_tau = 0.0
        else:
            # Ankle-only
            if ankle_cp is None:
                ankle_cp = x + v / omega
            cop_cmd = max(-b, min(b, ankle_cp))
            swing_tau = 0.0

        # In coupled planar contact mode, swing-hip reaction torque perturbs stance ZMP
        cop_eff = cop_cmd
        if coupled and abs(swing_tau) > 0.0:
            cop_eff = cop_cmd - COMPARISON_CRITERIA["coupled_swing_reaction_fraction"] * swing_tau / (cfg["mass"] * G)

        zmp_margin = cfg["footHalf"] - abs(cop_eff - stance)
        friction_margin = cfg["friction"] - abs(x - cop_eff) / cfg["height"]
        reach_margin = reach_max - abs(x - stance)

        min_zmp_margin = min(min_zmp_margin, zmp_margin)
        min_friction = min(min_friction, friction_margin)
        min_reach = min(min_reach, reach_margin)

        if first_violation is None:
            if friction_margin < -1e-9:
                first_violation = {"t": round(t, 6), "constraint": "friction", "margin": friction_margin}
            elif reach_margin < -1e-9:
                first_violation = {"t": round(t, 6), "constraint": "reach", "margin": reach_margin}
            elif coupled and zmp_margin < -1e-9:
                first_violation = {"t": round(t, 6), "constraint": "zmp_foot_tip", "margin": zmp_margin}

        x, v = rk4_step_lipm(x, v, cop_eff, omega, DT_RK4)
        t += DT_RK4

    capture_margin = None
    if plan["kind"] == "step" and td_state is not None:
        capture_margin = b - abs(td_state["xi"] - step_pos) - cfg["terminalMargin"]
    else:
        capture_margin = b - abs(x + v / omega - stance)

    captured = (
        first_violation is None
        and capture_margin >= -1e-6
        and max_motor_util <= COMPARISON_CRITERIA["actuator_utilization_limit"]
    )
    return {
        "mode": "coupled_planar_contact" if coupled else "uncoupled_planar_rk4",
        "captured": captured,
        "captureMargin": capture_margin,
        "minFrictionMargin": min_friction,
        "minReachMargin": min_reach,
        "minZmpMargin": min_zmp_margin,
        "maxMotorUtilization": max_motor_util,
        "touchdownState": td_state,
        "firstViolation": first_violation,
    }


def main() -> None:
    cases = fetch_fallline_runs()
    results = []
    for item in cases:
        run = item["run"]
        cfg = run["config"]
        plan = run["plan"]
        uncoupled = simulate_planar_contact(cfg, plan, coupled=False)
        coupled = simulate_planar_contact(cfg, plan, coupled=True)

        # Compare touchdown state if available
        td_sample = None
        if plan["kind"] == "step":
            for s in run["samples"]:
                if abs(s["t"] - plan["touchdown"]) < 1e-6:
                    td_sample = s
                    break
        td_dx = abs(uncoupled["touchdownState"]["x"] - td_sample["x"]) if (td_sample and uncoupled["touchdownState"]) else None
        td_dv = abs(uncoupled["touchdownState"]["v"] - td_sample["v"]) if (td_sample and uncoupled["touchdownState"]) else None

        disagreements = []
        if uncoupled["captured"] != bool(run["certificate"]):
            disagreements.append(f"uncoupled outcome ({uncoupled['captured']}) != ROM certificate ({run['certificate']})")
        if coupled["captured"] != bool(run["certificate"]):
            disagreements.append(
                f"coupled swing-reaction check ({coupled['captured']}, violation={coupled['firstViolation']}) != ROM ({run['certificate']})"
            )
        if td_dx is not None and td_dx > COMPARISON_CRITERIA["uncoupled_touchdown_x_tol_m"]:
            disagreements.append(f"touchdown dx {td_dx:.5f} m > tol")
        if td_dv is not None and td_dv > COMPARISON_CRITERIA["uncoupled_touchdown_v_tol_mps"]:
            disagreements.append(f"touchdown dv {td_dv:.5f} m/s > tol")

        results.append({
            "name": item["name"],
            "category": item["category"],
            "evidenceLabel": "simulation-evidence-only",
            "config": {k: cfg[k] for k in ("impulse", "gearRatio", "latency", "friction", "footHalf", "ankleTorque")},
            "rom": {
                "id": run["id"],
                "status": run["status"],
                "certificate": run["certificate"],
                "plan": plan,
                "summary": run["summary"],
            },
            "uncoupledRk4": uncoupled,
            "coupledPlanar": coupled,
            "touchdownDiff": {"dx_m": td_dx, "dv_mps": td_dv},
            "disagreements": disagreements,
        })

    report = {
        "title": "FALLLINE Independent Planar Contact Cross-Check",
        "evidenceType": "simulation evidence (not hardware validation)",
        "criteria": COMPARISON_CRITERIA,
        "unmatchedAssumptions": [
            "FALLLINE ROM uses constant-height LIPM and decouples swing-leg reaction torque from stance CoP during swing.",
            "Coupled planar check applies 25% of swing-hip torque to stance ZMP, which can trigger foot-tipping (ZMP) or friction violations absent in the ROM.",
            "Neither model simulates full 3D out-of-plane roll, knee-impact restitution, or motor thermal limits.",
        ],
        "cases": results,
    }
    out_path = ROOT / "reports" / "planar-crosscheck.json"
    out_path.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    summary = [
        {
            "name": r["name"],
            "romCert": r["rom"]["certificate"],
            "uncoupledCert": r["uncoupledRk4"]["captured"],
            "coupledCert": r["coupledPlanar"]["captured"],
            "td_dx_m": r["touchdownDiff"]["dx_m"],
            "disagreements": r["disagreements"],
        }
        for r in results
    ]
    print(json.dumps({"report": str(out_path), "summary": summary}, indent=2))


if __name__ == "__main__":
    main()

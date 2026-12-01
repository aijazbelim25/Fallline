# Case Study: How Sensitive Is the 15:1 Result to Reaction Delay and Model Assumptions?

**Model:** `fallline-rom-1.0.1` · **Scope:** Simulation evidence only (not hardware validation)

## 1. Baseline vs. Counterfactual Repair (23.2 N·s Push)

Under the default FALLLINE reduced-order configuration (`mass = 32 kg`, `height = 0.72 m`, `legLength = 0.94 m`, `footHalf = 0.09 m`, `ankleTorque = 22 N·m`, `friction = 0.65`, `maxStep = 0.65 m`, `latency = 0.070 s`, `impulse = 23.2 N·s`, `dt = 0.005 s`, `horizon = 3.5 s`):

| Configuration | Run ID | Status | Certificate | Step Plan (`duration`, `position`, `touchdown`) | Plan Capacity | Capture Margin | Limiting Constraint |
|---|---|---|---|---|---|---|---|
| **Baseline (12:1, 70 ms)** | `fallline-286c33f1e2e74a4d` | `model-invalid` | `false` | `0.36 s`, `0.65 m`, `0.43 s` | `21.97 N·s` | `-0.0508 m` | `actuator+capture->friction` (guard stop at `1.257 s`) |
| **Repair (15:1, 70 ms)** | `fallline-008994598ffc4eb6` | `captured` | `true` | `0.33 s`, `0.63 m`, `0.40 s` | `23.20 N·s` | `+0.00213 m` | None (settled at `2.105 s`) |

Both runs share the identical `23.2 N·s` impulse at `t = 0 s` and diverge at `t = 0.070 s` when the reaction delay ends: at `12:1`, the swing motor's speed-dependent torque envelope (`efficiency = 0.85`, `motorStall = 2 N·m`, `motorNoLoad = 220 rad/s`) only certifies up to `21.97 N·s`, leaving a `-0.0508 m` capture deficit at touchdown and triggering a reduced-order friction guard stop at `1.257 s`. Increasing the gear ratio to `15:1` trades no-load speed for enough mid-swing torque to complete a faster `0.33 s` (`0.63 m`) step and capture the CoM with `+0.00213 m` margin.

## 2. Gear Ratio × Reaction Delay Heatmap (23.2 N·s)

Sweeping 11 gear ratios (`8:1`–`24:1`) × 9 reaction delays (`30 ms`–`110 ms`) at the nominal `23.2 N·s` push (`46 / 99` certified):

| Gear \ Delay | 30 ms | 40 ms | 50 ms | 60 ms | 70 ms | 80 ms | 90 ms | 100 ms | 110 ms |
|---|---|---|---|---|---|---|---|---|---|
| **24:1** | OK | OK | OK | OK | OK | OK | NO | NO | NO |
| **22:1** | OK | OK | OK | OK | OK | OK | NO | NO | NO |
| **20:1** | OK | OK | OK | OK | OK | OK | NO | NO | NO |
| **18:1** | OK | OK | OK | OK | OK | OK | NO | NO | NO |
| **16:1** | OK | OK | OK | OK | OK | NO | NO | NO | NO |
| **15:1** | OK | OK | OK | OK | **OK (B)** | NO | NO | NO | NO |
| **14:1** | OK | OK | OK | OK | NO | NO | NO | NO | NO |
| **13:1** | OK | OK | OK | OK | NO | NO | NO | NO | NO |
| **12:1** | OK | OK | OK | NO | **NO (A)** | NO | NO | NO | NO |
| **10:1** | OK | NO | NO | NO | NO | NO | NO | NO | NO |
| **8:1** | NO | NO | NO | NO | NO | NO | NO | NO | NO |

**Key takeaway:** The `15:1, 70 ms` repair **(B)** sits **immediately on the reaction-delay cliff**. Adding just `+10 ms` of reaction delay (`80 ms`) causes `15:1` to lose its recovery certificate.

## 3. Finer-Grid Boundary Recheck & Informative Boundary Case

To test whether the boundary is a discretization artifact, all **24 boundary cells** (plus baseline `12:1` and repair `15:1`) were re-evaluated with a finer planning grid (`timeStep = 0.0025 s`, `positionStep = 0.0025 m`, `actuatorSamples = 451`) vs. the base grid (`0.005 s`, `0.005 m`, `401`):

- **Outcome stability:** `0 / 24` boundary cells changed certification status on the finer grid.
- **Informative boundary case (`15:1, 80 ms` vs. `15:1, 70 ms`):** At `15:1, 80 ms`, the extra `10 ms` of uncompensated fall increases CoM velocity before swing begins. Even on the finer `0.0025 s` grid, the `15:1` swing actuator's speed-dependent torque cannot place the foot far enough fast enough (`plan.capacity` drops below `23.2 N·s`, `captureMargin < 0`), leading to a post-touchdown friction guard stop (`actuator+capture->friction`).

## 4. Independent Planar Contact Cross-Check (Simulation Evidence Only)

Five preselected cases (successful, unsuccessful, borderline) were cross-checked in an independent Python 4th-order Runge-Kutta (`dt = 0.0005 s`) planar contact simulator (`scripts/planar_crosscheck.py`), run in both **uncoupled LIPM** mode and **coupled swing-reaction** mode (where 25% of swing-hip torque reacts into the stance-foot ZMP):

| Case | ROM (`fallline-rom-1.0.1`) | Uncoupled RK4 (`dt = 0.5 ms`) | Coupled Planar Contact | Touchdown `Δx` | Notes |
|---|---|---|---|---|---|
| `baseline_12_70ms` | `false` | `false` | `false` | `6.1e-14 m` | Full agreement |
| `undergeared_8_70ms` | `false` | `false` | `false` | `8.4e-14 m` | Full agreement |
| `repair_15_70ms` | `true` | `true` | **`false`** | `5.2e-14 m` | Coupled mode hits `-0.00028` friction crossing at `1.7945 s` |
| `borderline_15_80ms` | `false` | `false` | `false` | `5.7e-14 m` | Full agreement |
| `gentle_12_70ms` (`10.5 N·s`) | `true` | `true` | `true` | `6.1e-15 m` | Full agreement |

**Answer:** The `15:1` recovery at `23.2 N·s, 70 ms` is **numerically robust** in the reduced-order model (`0` flips under 2× grid refinement, `5.2e-14 m` agreement with independent RK4), **but fragile to both latency and unmodeled swing-reaction coupling**: `+10 ms` of extra delay (`80 ms`) or a `25%` swing-torque ZMP perturbation pushes the `+0.00213 m` capture margin across the boundary. Moving to `18:1` provides a `10 ms` delay buffer (`80 ms` certified), though hardware validation would still require full coupled rigid-body and contact testing.

## 5. Reproducible Commands

```bash
npm test
npm run build
node scripts/verify_numerics.mjs
node scripts/analyze_boundary.mjs
python scripts/planar_crosscheck.py
```

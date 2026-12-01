"""Disposable FALLLINE feasibility spike; stdlib only, NOT a production plant.

Constant-height sagittal LIPM + finite foot + a defined one-DOF equivalent
swing actuator. Swing mechanics are a sizing surrogate, not a two-link leg.
All paths are constrained to sibling 02-* files. Run with python3.
"""
from __future__ import annotations

import csv
import json
import math
import platform
import random
import sys
import time
from dataclasses import asdict, dataclass, replace
from pathlib import Path

G = 9.81
OUT = Path(__file__).resolve().parent


@dataclass(frozen=True)
class Design:
    mass: float = 32.0
    height: float = 0.72
    leg_length: float = 0.94
    foot_half: float = 0.09
    ankle_peak: float = 22.0
    friction: float = 0.65
    max_step: float = 0.65
    latency: float = 0.070
    ratio: float = 12.0
    efficiency: float = 0.85
    motor_stall: float = 2.0
    motor_no_load: float = 220.0
    rotor_inertia: float = 0.00012
    swing_inertia: float = 0.35
    swing_radius: float = 0.65
    swing_gravity: float = 7.3575
    swing_damping: float = 0.10
    terminal_margin: float = 0.005

    @property
    def omega(self):
        return math.sqrt(G / self.height)

    @property
    def cop_half(self):
        return min(self.foot_half, self.ankle_peak / (self.mass * G))

    @property
    def reach(self):
        return math.sqrt(max(0.0, self.leg_length**2 - self.height**2))


def flow(x, v, u, t, w):
    c, s = math.cosh(w*t), math.sinh(w*t)
    return u + (x-u)*c + v*s/w, w*(x-u)*s + v*c


def xi(x, v, w):
    return x + v/w


def shape(r):
    return 10*r**3 - 15*r**4 + 6*r**5


def shape_d(r):
    return 30*r**2 - 60*r**3 + 30*r**4


def shape_dd(r):
    return 60*r - 180*r**2 + 120*r**3


def swing_utilization(d, p, duration, samples=81):
    """Equivalent joint q=p/radius * quintic; symmetric torque-speed limit.

    Reflected rotor inertia changes with gear ratio. Torque-speed limit applies
    conservatively to acceleration AND braking; no thermal/life claim is made.
    """
    delta = p / d.swing_radius
    inertia = d.swing_inertia + d.ratio*d.ratio*d.rotor_inertia
    peak = 0.0
    peak_torque = 0.0
    peak_speed = 0.0
    torque_sq = 0.0
    for i in range(samples):
        r = i / (samples-1)
        q = delta * shape(r)
        qd = delta * shape_d(r) / duration
        qdd = delta * shape_dd(r) / (duration*duration)
        required = inertia*qdd + d.swing_damping*qd + d.swing_gravity*math.sin(q)
        available = (d.efficiency*d.ratio*d.motor_stall *
                     max(0.0, 1.0 - d.ratio*abs(qd)/d.motor_no_load))
        util = abs(required)/available if available > 1e-12 else (0.0 if abs(required)<1e-12 else float('inf'))
        peak = max(peak, util)
        peak_torque = max(peak_torque, abs(required))
        peak_speed = max(peak_speed, abs(qd))
        torque_sq += required*required
        if peak > 1.0000001 and samples == 81:
            # Infeasible points need no exact maximum during the grid search.
            return {'utilization': peak}
    return {'utilization': peak, 'peak_joint_torque': peak_torque,
            'peak_joint_speed': peak_speed, 'rms_joint_torque': math.sqrt(torque_sq/samples)}


def extrema(x, v, u, duration, w):
    values = [x, flow(x,v,u,duration,w)[0]]
    denominator = w*(x-u)
    if abs(denominator) > 1e-15:
        r = -v/denominator
        if 0.0 < r < 1.0:
            t = math.atanh(r)/w
            if 0.0 < t < duration:
                values.append(flow(x,v,u,t,w)[0])
    return values


def touchdown(d, impulse, duration):
    xd, vd = flow(0.0, impulse/d.mass, 0.0, d.latency, d.omega)
    xt, vt = flow(xd, vd, d.cop_half, duration, d.omega)
    return xd, vd, xt, vt, xi(xt, vt, d.omega)


def constraint_margins(d, impulse, duration, p):
    xd, vd, xt, vt, cp = touchdown(d, impulse, duration)
    phase0 = extrema(0.0, impulse/d.mass, 0.0, d.latency, d.omega)
    phase1 = extrema(xd, vd, d.cop_half, duration, d.omega)
    friction = min(d.friction - abs(x)/d.height for x in phase0)
    friction = min(friction, *(d.friction-abs(x-d.cop_half)/d.height for x in phase1))
    friction = min(friction, d.friction-abs(xt-cp)/d.height)
    reach = min(d.reach-abs(x) for x in phase0+phase1)
    reach = min(reach, d.reach-abs(xt-p), d.reach-abs(cp-p))
    capture = d.cop_half-abs(cp-p)-d.terminal_margin
    return {'friction_coefficient_margin': friction, 'leg_reach_margin_m': reach,
            'capture_margin_m': capture, 'touchdown_cp': cp,
            'touchdown_x': xt, 'touchdown_v': vt}


def boundary_impulse(d, duration, p):
    # xi(T)=b+(xi(0)*exp(w*latency)-b)*exp(w*T), final xi=p+b-margin.
    return d.mass*d.omega*math.exp(-d.omega*d.latency) * (
        d.cop_half + (p-d.terminal_margin)*math.exp(-d.omega*duration))


def feasible_frontier(d, time_step=0.005, position_step=0.005, samples=81):
    frontier = []
    durations = [0.12 + i*time_step for i in range(round((0.65-0.12)/time_step)+1)]
    positions = [i*position_step for i in range(1, round(d.max_step/position_step)+1)]
    for duration in durations:
        best = None
        for p in reversed(positions):
            util = swing_utilization(d,p,duration,samples)
            if util['utilization'] > 1.0+1e-10:
                continue
            impulse = boundary_impulse(d,duration,p)
            margins = constraint_margins(d,impulse,duration,p)
            if min(margins[k] for k in ('friction_coefficient_margin','leg_reach_margin_m')) < -1e-10:
                continue
            best = {'duration_s': duration, 'position_m': p, 'impulse_Ns': impulse,
                    **util, **margins}
            break
        if best:
            frontier.append(best)
    return frontier


def best_capacity(frontier):
    return max(frontier, key=lambda x:x['impulse_Ns'])


def plan(d, impulse, frontier, fixed_duration=None):
    candidates = []
    for item in frontier:
        duration = item['duration_s']
        if fixed_duration is not None and abs(duration-fixed_duration)>1e-8:
            continue
        if impulse > item['impulse_Ns']+1e-9:
            continue
        _,_,_,_,cp = touchdown(d,impulse,duration)
        # Landing the centre near xi gives margin; cap at motor-feasible reach.
        p = min(item['position_m'], max(0.0,cp))
        util = swing_utilization(d,p,duration,161)
        margins = constraint_margins(d,impulse,duration,p)
        if util['utilization'] <= 1.0+1e-9 and all(margins[k]>=-1e-9 for k in
            ('friction_coefficient_margin','leg_reach_margin_m','capture_margin_m')):
            candidates.append({'duration_s':duration,'position_m':p,**util,**margins})
    return min(candidates,key=lambda z:(z['duration_s'],z['position_m'])) if candidates else None


def trace(d, impulse, chosen, label):
    duration,p = chosen['duration_s'],chosen['position_m']
    _,_,xt,vt,cp = touchdown(d,impulse,duration)
    hold_cop = min(p+d.cop_half, max(p-d.cop_half, cp))
    failed_capture = abs(cp-p) > d.cop_half-d.terminal_margin+1e-10
    rows = []
    first_invalid = None
    end = d.latency+duration+3.0
    for k in range(math.ceil(end/0.005)+1):
        t=min(k*0.005,end)
        if t < d.latency:
            x,v=flow(0.0,impulse/d.mass,0.0,t,d.omega)
            u,foot,phase=0.0,0.0,'latency'
        elif t < d.latency+duration:
            xd,vd=flow(0.0,impulse/d.mass,0.0,d.latency,d.omega)
            x,v=flow(xd,vd,d.cop_half,t-d.latency,d.omega)
            u,foot,phase=d.cop_half,0.0,'swing'
        else:
            x,v=flow(xt,vt,hold_cop,t-d.latency-duration,d.omega)
            u,foot,phase=hold_cop,p,('saturated_hold' if failed_capture else 'capture_hold')
        rows.append({'label':label,'t_s':t,'phase':phase,'x_m':x,'v_m_s':v,
                     'xi_m':xi(x,v,d.omega),'u_m':u,'stance_foot_m':foot,
                     'friction_margin':d.friction-abs(x-u)/d.height,
                     'reach_margin_m':d.reach-abs(x-foot)})
        if rows[-1]['friction_margin'] < 0 or rows[-1]['reach_margin_m'] < 0:
            first_invalid={'time_s':t,'constraint':('friction' if rows[-1]['friction_margin']<0 else 'leg_reach'),
                           'event_resolution_s':0.005,'physical_fall_simulated':False}
            break
    path=OUT/f'02-trace-{label}.csv'
    with path.open('w',newline='',encoding='utf-8') as f:
        writer=csv.DictWriter(f,fieldnames=list(rows[0])); writer.writeheader();writer.writerows(rows)
    return {'path':str(path),'rows':len(rows),'final_speed_m_s':abs(rows[-1]['v_m_s']),
            'final_distance_to_hold_cop_m':abs(rows[-1]['x_m']-hold_cop),
            'touchdown_capture_failed':failed_capture,
            'touchdown_capture_gap_m':max(0.0,abs(cp-p)-d.cop_half),
            'first_model_invalid_event':first_invalid}


def reference_checks():
    w=math.sqrt(G/0.72); x0,v0,u,T=0.031,0.42,0.047,0.73
    x,v=x0,v0; steps=1000; dt=T/steps
    for _ in range(steps):
        def f(a,b): return b,w*w*(a-u)
        a,b=f(x,v); c,d=f(x+a*dt/2,v+b*dt/2)
        e,fv=f(x+c*dt/2,v+d*dt/2); h,j=f(x+e*dt,v+fv*dt)
        x+=dt*(a+2*c+2*e+h)/6;v+=dt*(b+2*d+2*fv+j)/6
    exact=flow(x0,v0,u,T,w)
    rk_error=max(abs(x-exact[0]),abs(v-exact[1]))
    cp_error=max(abs(xi(*flow(x0,v0,u,t,w),w) -
                     (u+(xi(x0,v0,w)-u)*math.exp(w*t))) for t in [i*.01 for i in range(101)])
    energy0=0.5*v0*v0-0.5*w*w*(x0-u)**2
    energy_error=max(abs(0.5*vt*vt-0.5*w*w*(xt-u)**2-energy0)
                     for xt,vt in [flow(x0,v0,u,i*.01,w) for i in range(101)])
    mirror=max(abs(a+b) for a,b in zip(flow(x0,v0,u,T,w),flow(-x0,-v0,-u,T,w)))
    zero=flow(0.0,0.0,0.0,2.0,w)
    assert rk_error<1e-9 and cp_error<1e-12 and energy_error<1e-11 and mirror==0 and zero==(0.,0.)
    assert shape(0)==0 and shape(1)==1 and shape_d(0)==shape_d(1)==0
    assert shape_dd(0)==shape_dd(1)==0
    return {'rk4_vs_exact_max_abs_error':rk_error,'dcm_identity_max_abs_error':cp_error,
            'orbital_energy_max_abs_error':energy_error,'mirror_error':mirror,
            'zero_input':list(zero),'assertions_passed':True}


def main():
    started=time.perf_counter(); base=Design()
    checks=reference_checks()
    by_ratio={}
    ratios=[8,12,16,20,24,32,40,48]
    frontiers={}
    for ratio in ratios:
        d=replace(base,ratio=float(ratio));front=feasible_frontier(d)
        frontiers[ratio]=front;by_ratio[ratio]=best_capacity(front)
    winner=max(ratios,key=lambda r:by_ratio[r]['impulse_Ns'])
    basecap=by_ratio[int(base.ratio)]['impulse_Ns']
    bestcap=by_ratio[winner]['impulse_Ns']
    challenge=round((basecap+bestcap)/2.0,1)
    # Exhaust the integer gear interventions nearer than the successful sampled winner.
    alternatives=[]
    for ratio in sorted(range(4,49),key=lambda r:(abs(r-base.ratio),r)):
        if ratio not in frontiers:
            frontiers[ratio]=feasible_frontier(replace(base,ratio=float(ratio)))
        candidate=plan(replace(base,ratio=float(ratio)),challenge,frontiers[ratio])
        if candidate:
            alternatives.append({'ratio':ratio,'delta_ratio':ratio-base.ratio,'plan':candidate})
            break
    counterfactual=alternatives[0] if alternatives else None
    delay_needed=base.latency+math.log(basecap/challenge)/base.omega
    fixed=best_capacity([x for x in frontiers[int(base.ratio)] if abs(x['duration_s']-.4)<1e-8])
    # An unconstrained swing is an explicitly optimistic reference, not a real controller.
    instant_bound=base.mass*base.omega*math.exp(-base.omega*base.latency)*(
        base.cop_half+base.max_step-base.terminal_margin)
    ankle_only=base.mass*base.omega*base.cop_half*math.exp(-base.omega*base.latency)
    testJ=.98*basecap
    chosen=plan(base,testJ,frontiers[int(base.ratio)])
    assert chosen is not None
    above=plan(base,1.01*basecap,frontiers[int(base.ratio)])
    assert above is None
    traces=[trace(base,testJ,chosen,'nominal-success')]
    traces.append(trace(base,challenge,by_ratio[int(base.ratio)],'baseline-challenge-failure'))
    if counterfactual:
        altered=replace(base,ratio=float(counterfactual['ratio']))
        traces.append(trace(altered,challenge,counterfactual['plan'],'gear-counterfactual'))
    # Finite sampling and planning-grid convergence, not continuous optimality.
    coarse=by_ratio[int(base.ratio)]
    refined=best_capacity(feasible_frontier(base,time_step=.0025,position_step=.0025,samples=161))
    dense_util=swing_utilization(base,refined['position_m'],refined['duration_s'],2001)
    checks['coarse_vs_refined_capacity_change_Ns']=refined['impulse_Ns']-coarse['impulse_Ns']
    checks['refined_plan_dense_actuator_utilization']=dense_util['utilization']
    assert dense_util['utilization'] <= 1.001
    delay_counterfactual=None
    if 0.0<=delay_needed<=base.latency:
        d=replace(base,latency=delay_needed-0.0001)
        delay_front=feasible_frontier(d)
        delay_plan=plan(d,challenge,delay_front)
        assert delay_plan is not None
        delay_counterfactual={'verified_latency_s':d.latency,'reduction_s':base.latency-d.latency,
                              'plan':delay_plan}
        traces.append(trace(d,challenge,delay_plan,'delay-counterfactual'))
    # Fixed nominal foot/time under independent parameter perturbations; perfect
    # state feedback at landing, so this checks a capture certificate, not sensors.
    rng=random.Random(202611);robust_trials=[]
    for i in range(256):
        d=replace(base,mass=base.mass*rng.uniform(.95,1.05),
                  height=base.height*rng.uniform(.95,1.05),
                  latency=base.latency+rng.uniform(-.020,.020),
                  motor_stall=base.motor_stall*rng.uniform(.9,1.1),
                  ankle_peak=base.ankle_peak*rng.uniform(.9,1.1),
                  friction=rng.uniform(.45,.75))
        mar=constraint_margins(d,testJ,chosen['duration_s'],chosen['position_m'])
        act=swing_utilization(d,chosen['position_m'],chosen['duration_s'],161)['utilization']
        valid=act<=1.0 and min(mar[k] for k in ('capture_margin_m','friction_coefficient_margin','leg_reach_margin_m'))>=0
        robust_trials.append({'trial':i,'valid':valid,'motor_utilization':act,**mar})
    sensitivity=[]
    for delay in [0.,.04,.07,.10,.14]:
        d=replace(base,latency=delay)
        cap=best_capacity(feasible_frontier(d))
        sensitivity.append({'latency_s':delay,**cap})
    result={
        'status':'PARTIAL: feasible in the specified reduced model; no full-body or hardware validation',
        'python':sys.version,'platform':platform.platform(),'runtime_s':time.perf_counter()-started,
        'design':asdict(base),'omega_rad_s':base.omega,'cop_half_m':base.cop_half,'leg_reach_m':base.reach,
        'search_domain':{'time_s':[.12,.65],'time_step_s':.005,'position_step_m':.005,
                         'actuator_samples':81,'refined_time_step_s':.0025,'refined_position_step_m':.0025},
        'reference_checks':checks,
        'baselines':{'ankle_only_capacity_Ns':ankle_only,'fixed_400ms_capacity':fixed,
                     'optimized_capacity':coarse,'instant_foot_relocation_optimistic_bound_Ns':instant_bound},
        'ratio_sweep':{str(k):v for k,v in by_ratio.items()},
        'sampled_best_ratio':winner,'challenge_impulse_Ns':challenge,
        'smallest_integer_gear_change_in_4_to_48':counterfactual,
        'delay_only_required_latency_s':delay_needed,
        'delay_counterfactual':delay_counterfactual,
        'boundary_tests':{'success_impulse_Ns':testJ,'success_plan':chosen,
                          'above_grid_capacity_impulse_Ns':1.01*basecap,'above_grid_capacity_has_plan':above is not None},
        'refined_capacity':refined,
        'latency_sensitivity':sensitivity,
        'uncertainty':{'seed':202611,'trials':len(robust_trials),
                       'valid_certificates':sum(z['valid'] for z in robust_trials),
                       'fixed_plan_impulse_Ns':testJ,
                       'interpretation':'fixed time/foot; per-plant available CoP and exact touchdown state; not noisy-state closed-loop robustness',
                       'trials_data':robust_trials},
        'traces':traces,
        'limitations':['massless leg / no impact reset',
                       'infinite CoP bandwidth except the explicit initial latency',
                       'one-DOF equivalent swing actuator, not two-link dynamics',
                       'no thermal, structural, backlash or compliance model',
                       'sampled motor utilization and discrete planning grid',
                       'only sagittal one-step standing recovery, not walking or physical falling']}
    path=OUT/'02-results.json';path.write_text(json.dumps(result,indent=2,allow_nan=False),encoding='utf-8')
    summary={k:result[k] for k in ('status','runtime_s','omega_rad_s','cop_half_m','reference_checks','baselines',
                                  'sampled_best_ratio','challenge_impulse_Ns','smallest_integer_gear_change_in_4_to_48',
                                  'delay_only_required_latency_s','traces')}
    summary['ratio_capacity_Ns']={k:v['impulse_Ns'] for k,v in result['ratio_sweep'].items()}
    summary['uncertainty']={k:v for k,v in result['uncertainty'].items() if k!='trials_data'}
    summary['result_path']=str(path)
    print(json.dumps(summary,indent=2))


if __name__=='__main__':
    main()

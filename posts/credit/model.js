// core.js: the numbers behind the essay "How far back should credit reach?"
//
// Both pages load this file. It holds no DOM code. It gives:
//   Core.world      the corridor (tiles, payments, slip chance, the agent's habit, the critic)
//   Core.episode    the one recorded episode the essay works by hand
//   Core.state      the live values the reader can change (gamma, lambda, ...)
//   Core.set / on   change the state and hear about changes
//   Core.calc       pure functions (returns, surprises, k-step answers, GAE, exact truth)
//   Core.cell(id)   one displayed number: its value, its text, and how it was worked out
//   Core.sim        a seeded simulator for the experiment figures
//
// Everything a page shows must come from here, so the two pages can never disagree.
// Tests: node essay/core.test.mjs
(function (root) {
  "use strict";

  // ------------------------------------------------------------------ world
  const world = {
    tiles: 6, // tiles 0..5; tile 5 is the door and ends the episode
    jar: [0, 1, 2, 3, 4], // coins behind the door, each equally likely
    pay: [0, 0, 0, 1, 0, 2], // average paid on arriving at a tile: the key is on 3, the door is 5
    payVar: [0, 0, 0, 0, 0, 2], // how much that payment varies (variance); only the jar varies
    grip: 0.8, // a step forward works this often; otherwise the agent slips and stays
    pForward: 0.75, // the agent's current habit: it tries to step this often, else it waits
    roughCritic: [0.1, 0.7, 1.3, 0.8, 1.7, 0.0], // the critic's guess for each tile, early in training
  };

  // The episode worked by hand: five steps forward, every one landed, two coins in the jar.
  const episode = {
    states: [0, 1, 2, 3, 4, 5],
    actions: ["F", "F", "F", "F", "F"],
    outcomes: ["step", "step", "step", "step", "step"],
    rewards: [0, 0, 1, 0, 2],
  };

  const LIMITS = {
    gamma: { min: 0.8, max: 0.95, step: 0.01 },
    lambda: { min: 0, max: 1, step: 0.01 },
    q: { min: 0, max: 1, step: 0.01 },
  };
  const BATCH_SIZES = [50, 100, 200, 400]; // episodes in one measurement of the gap

  // ------------------------------------------------------------------ calc
  const calc = {};

  // Discounted return from each step: G_t = r_t + gamma * G_{t+1}.
  calc.returns = function (ep, gamma) {
    const n = ep.rewards.length;
    const G = new Array(n);
    let run = 0;
    for (let t = n - 1; t >= 0; t--) {
      run = ep.rewards[t] + gamma * run;
      G[t] = run;
    }
    return G;
  };

  // The critic's guess for every state the episode visited (one more than the steps).
  calc.guesses = function (ep, critic) {
    return ep.states.map((s) => critic[s]);
  };

  // Surprise at each step: delta_t = r_t + gamma * V(s_{t+1}) - V(s_t).
  calc.deltas = function (ep, gamma, critic) {
    const V = calc.guesses(ep, critic);
    return ep.rewards.map((r, t) => r + gamma * V[t + 1] - V[t]);
  };

  // Credit for every step, one sweep from the end: A_t = delta_t + gamma*lambda*A_{t+1}.
  calc.gae = function (ep, gamma, lambda, critic) {
    const d = calc.deltas(ep, gamma, critic);
    const A = new Array(d.length);
    let run = 0;
    for (let t = d.length - 1; t >= 0; t--) {
      run = d[t] + gamma * lambda * run;
      A[t] = run;
    }
    return A;
  };

  // Look ahead k steps from step t, then trust the critic.
  // k runs from 1 to (steps - t); the last one uses every real payment.
  calc.kstep = function (ep, gamma, critic, t, k) {
    const V = calc.guesses(ep, critic);
    let sum = 0;
    for (let l = 0; l < k; l++) sum += Math.pow(gamma, l) * ep.rewards[t + l];
    return sum + Math.pow(gamma, k) * V[t + k] - V[t];
  };

  // Every rung of the ladder for step t.
  calc.ladder = function (ep, gamma, critic, t) {
    const n = ep.rewards.length - t;
    return Array.from({ length: n }, (_, i) => calc.kstep(ep, gamma, critic, t, i + 1));
  };

  // Weights the blend puts on rungs 1..n. The last rung takes what is left.
  calc.rungWeights = function (lambda, n) {
    const w = [];
    for (let k = 1; k < n; k++) w.push((1 - lambda) * Math.pow(lambda, k - 1));
    w.push(Math.pow(lambda, n - 1));
    return w;
  };

  // Weight on the surprise l steps ahead.
  calc.weights = function (gamma, lambda, n) {
    return Array.from({ length: n }, (_, l) => Math.pow(gamma * lambda, l));
  };

  // The critic at quality q: 0 is the rough critic, 1 is a critic that is exactly right.
  calc.critic = function (q, gamma, w) {
    w = w || world;
    const truth = calc.trueValues(gamma, w);
    return w.roughCritic.map((v, s) => (1 - q) * v + q * truth[s]);
  };

  // What each tile is really worth under the agent's habit, solved exactly.
  // V(s) = pa*(pay + gamma*V(s+1)) + (1-pa)*gamma*V(s), with pa = pForward*grip.
  calc.trueValues = function (gamma, w) {
    w = w || world;
    const pa = w.pForward * w.grip;
    const V = new Array(w.tiles).fill(0);
    for (let s = w.tiles - 2; s >= 0; s--) {
      V[s] = (pa * (w.pay[s + 1] + gamma * V[s + 1])) / (1 - (1 - pa) * gamma);
    }
    return V;
  };

  // What each first move is really worth from tile s.
  calc.trueQ = function (gamma, s, w) {
    w = w || world;
    const V = calc.trueValues(gamma, w);
    const F = w.grip * (w.pay[s + 1] + gamma * V[s + 1]) + (1 - w.grip) * gamma * V[s];
    const W = gamma * V[s];
    return { F, W, gap: F - W, V: V[s], advF: F - V[s], advW: W - V[s] };
  };

  // Exact mean and spread of the credit estimate for the first move from tile s,
  // over every way the rest of the episode can go. No sampling.
  calc.exact = function (gamma, lambda, critic, s, w) {
    w = w || world;
    s = s || 0;
    const c = gamma * lambda;
    const pa = w.pForward * w.grip;
    const n = w.tiles;
    const m1 = new Array(n).fill(0); // mean of the estimate, starting from each tile
    const m2 = new Array(n).fill(0); // mean of its square
    const dAdv = new Array(n).fill(0); // average surprise when the agent advances
    const vAdv = new Array(n).fill(0); // how much that surprise varies (only the jar)
    const dStay = new Array(n).fill(0); // surprise when it stays put
    for (let i = n - 2; i >= 0; i--) {
      dAdv[i] = w.pay[i + 1] + gamma * critic[i + 1] - critic[i];
      vAdv[i] = w.payVar[i + 1];
      dStay[i] = gamma * critic[i] - critic[i];
      m1[i] = (pa * (dAdv[i] + c * m1[i + 1]) + (1 - pa) * dStay[i]) / (1 - (1 - pa) * c);
      m2[i] =
        (pa * (dAdv[i] * dAdv[i] + vAdv[i] + 2 * c * dAdv[i] * m1[i + 1] + c * c * m2[i + 1]) +
          (1 - pa) * (dStay[i] * dStay[i] + 2 * c * dStay[i] * m1[i])) /
        (1 - (1 - pa) * c * c);
    }
    const advMean = dAdv[s] + c * m1[s + 1];
    const advSq = dAdv[s] * dAdv[s] + vAdv[s] + 2 * c * dAdv[s] * m1[s + 1] + c * c * m2[s + 1];
    const stayMean = dStay[s] + c * m1[s];
    const staySq = dStay[s] * dStay[s] + 2 * c * dStay[s] * m1[s] + c * c * m2[s];
    const meanF = w.grip * advMean + (1 - w.grip) * stayMean;
    const sqF = w.grip * advSq + (1 - w.grip) * staySq;
    const meanW = stayMean;
    const varF = Math.max(0, sqF - meanF * meanF);
    const varW = Math.max(0, staySq - meanW * meanW);
    const truth = calc.trueQ(gamma, s, w);
    const gap = meanF - meanW;
    return {
      meanF, meanW, sdF: Math.sqrt(varF), sdW: Math.sqrt(varW), varF, varW,
      gap, trueGap: truth.gap, bias: gap - truth.gap,
    };
  };

  // Typical error of one measurement of the gap made from `batch` episodes,
  // half of them starting with a step and half with a wait.
  calc.gapError = function (ex, batch) {
    const perArm = batch / 2;
    const noise = Math.sqrt((ex.varF + ex.varW) / perArm);
    return { noise, bias: ex.bias, total: Math.sqrt(ex.bias * ex.bias + noise * noise) };
  };

  // The dial setting with the smallest total error, searched on the dial's own grid.
  calc.bestLambda = function (gamma, critic, batch, s, w) {
    let best = { lambda: 0, total: Infinity };
    for (let i = 0; i <= 100; i++) {
      const L = i / 100;
      const e = calc.gapError(calc.exact(gamma, L, critic, s, w), batch);
      if (e.total < best.total - 1e-12) best = { lambda: L, total: e.total };
    }
    return best;
  };

  // The dial setting (on the dial's own grid) whose credit for step t comes closest to a target.
  calc.dialFor = function (target, t, gamma, critic) {
    let best = { lambda: 0, miss: Infinity };
    for (let i = 0; i <= 100; i++) {
      const L = i / 100;
      const miss = Math.abs(calc.gae(episode, gamma, L, critic || world.roughCritic)[t] - target);
      if (miss < best.miss - 1e-12) best = { lambda: L, miss };
    }
    return best.lambda;
  };

  // How many moves away a surprise has to be before it is heard at less than half volume.
  calc.halfDistance = function (gamma, lambda) {
    const c = gamma * lambda;
    if (c <= 0) return 1;
    if (c >= 1) return Infinity;
    return Math.floor(Math.log(0.5) / Math.log(c)) + 1;
  };

  // ------------------------------------------------------------------ sim
  // A small seeded random source, so every reader sees the same first batch.
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const sim = {};
  sim.rng = mulberry32;

  // Play one episode. opts.first may be "F" or "W" to force the first move;
  // later moves follow the agent's habit.
  sim.play = function (rand, opts) {
    opts = opts || {};
    const w = opts.world || world;
    let s = opts.start || 0;
    const ep = { states: [s], actions: [], outcomes: [], rewards: [] };
    let guard = 0;
    while (s < w.tiles - 1 && guard++ < 400) {
      let a;
      if (ep.actions.length === 0 && opts.first) a = opts.first;
      else a = rand() < w.pForward ? "F" : "W";
      let outcome = "wait";
      let r = 0;
      if (a === "F") {
        if (rand() < w.grip) {
          s += 1;
          outcome = "step";
          if (s === w.tiles - 1) r = w.jar[Math.floor(rand() * w.jar.length)];
          else r = w.pay[s];
        } else outcome = "slip";
      }
      ep.actions.push(a);
      ep.outcomes.push(outcome);
      ep.rewards.push(r);
      ep.states.push(s);
    }
    return ep;
  };

  // Credit for the first move of an episode, at one dial setting.
  sim.firstCredit = function (ep, gamma, lambda, critic) {
    const c = gamma * lambda;
    let run = 0;
    for (let t = ep.rewards.length - 1; t >= 0; t--) {
      const d = ep.rewards[t] + gamma * critic[ep.states[t + 1]] - critic[ep.states[t]];
      run = d + c * run;
    }
    return run;
  };

  // One measurement: `batch` episodes, half forced to start with a step, half with a wait.
  // The episodes are kept, so they can be scored again when the dial moves.
  sim.batch = function (rand, batch) {
    const half = Math.floor(batch / 2);
    const F = [], W = [];
    for (let i = 0; i < half; i++) F.push(sim.play(rand, { first: "F" }));
    for (let i = 0; i < half; i++) W.push(sim.play(rand, { first: "W" }));
    return { F, W };
  };

  // Score a stored batch at one dial setting.
  sim.score = function (b, gamma, lambda, critic) {
    const f = b.F.map((ep) => sim.firstCredit(ep, gamma, lambda, critic));
    const w = b.W.map((ep) => sim.firstCredit(ep, gamma, lambda, critic));
    const mean = (xs) => xs.reduce((a, x) => a + x, 0) / xs.length;
    const meanF = mean(f), meanW = mean(w);
    return { f, w, meanF, meanW, gap: meanF - meanW };
  };

  // ------------------------------------------------------------------ format
  function fixed(v, dp) {
    const p = Math.pow(10, dp);
    let r = Math.round((v + Number.EPSILON * Math.sign(v)) * p) / p;
    if (Object.is(r, -0)) r = 0;
    const s = Math.abs(r).toFixed(dp);
    return (r < 0 ? "−" : "") + s; // a real minus sign
  }
  // Between 2 and 3 decimals: 0.5 -> 0.50, 0.957 -> 0.957, 0.72 -> 0.72.
  function trimmed(v) {
    const s3 = fixed(v, 3);
    return s3.endsWith("0") ? s3.slice(0, -1) : s3;
  }
  function percent(v) {
    return Math.round(v * 100) + "%";
  }
  // "almost four", "about three and a half": a ratio said in words, for prose.
  function timesWords(v) {
    const names = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
    const whole = Math.floor(v);
    const frac = v - whole;
    if (v >= 10.5) return "about " + Math.round(v);
    if (frac < 0.15) return (frac < 0.04 ? "" : "just over ") + names[whole];
    if (frac > 0.85) return "almost " + names[whole + 1];
    if (frac > 0.35 && frac < 0.65) return "about " + names[whole] + " and a half";
    return frac <= 0.35 ? "more than " + names[whole] : "nearly " + names[whole + 1];
  }
  const fmt = {
    f1: (v) => fixed(v, 1), f2: (v) => fixed(v, 2), f3: (v) => fixed(v, 3),
    t: trimmed, pct: percent, fixed, timesWords,
  };

  // ------------------------------------------------------------------ state
  const state = {
    gamma: 0.9,
    lambda: 0.8,
    t: 0, // the step whose credit is being examined
    k: 2, // how many steps the ladder looks ahead
    q: 0, // critic quality in the experiment: 0 rough, 1 exactly right
    batch: 100, // episodes in one measurement of the gap
  };
  const defaults = Object.assign({}, state);
  const listeners = new Set();
  let version = 0;
  let memo = { version: -1, value: null };

  function clamp(key, v) {
    const lim = LIMITS[key];
    if (!lim) return v;
    const stepped = Math.round(v / lim.step) * lim.step;
    return Math.min(lim.max, Math.max(lim.min, Math.round(stepped * 1e6) / 1e6));
  }

  // Change one or more live values. `source` is passed through to listeners,
  // so a control can tell its own change from someone else's.
  function set(patch, source) {
    const changed = [];
    for (const key of Object.keys(patch)) {
      if (!(key in state)) continue;
      let v = patch[key];
      if (key in LIMITS) v = clamp(key, v);
      if (key === "t") v = Math.min(episode.rewards.length - 1, Math.max(0, Math.round(v)));
      if (key === "k") v = Math.max(1, Math.round(v));
      if (key === "batch" && !BATCH_SIZES.includes(v)) continue;
      if (state[key] !== v) {
        state[key] = v;
        changed.push(key);
      }
    }
    // The ladder cannot look further than the episode goes.
    const maxK = episode.rewards.length - state.t;
    if (state.k > maxK) {
      state.k = maxK;
      if (!changed.includes("k")) changed.push("k");
    }
    if (changed.length) {
      version++;
      listeners.forEach((fn) => fn(changed, source));
    }
    return changed;
  }
  function on(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }
  function reset(source) {
    return set(Object.assign({}, defaults), source);
  }

  // Everything that follows from the current state, worked out once per change.
  function now() {
    if (memo.version === version) return memo.value;
    const g = state.gamma, L = state.lambda;
    const critic = world.roughCritic;
    const V = calc.guesses(episode, critic);
    const G = calc.returns(episode, g);
    const d = calc.deltas(episode, g, critic);
    const A = calc.gae(episode, g, L, critic);
    const n = episode.rewards.length;
    const criticQ = calc.critic(state.q, g);
    const value = {
      gamma: g, lambda: L, c: g * L, n, t: state.t, k: state.k, q: state.q, batch: state.batch,
      r: episode.rewards.slice(), V, G, d, A,
      mc: G.map((x, t) => x - V[t]), // whole-future answer for every step
      w: calc.weights(g, L, n),
      ladder: calc.ladder(episode, g, critic, state.t),
      rungW: calc.rungWeights(L, n - state.t),
      truth: calc.trueValues(g), // what each tile is really worth
      q0: calc.trueQ(g, 0), // the two first moves on tile 0
      criticQ, // the critic at the experiment's quality setting
      ex: calc.exact(g, L, criticQ, 0), // exact mean and spread at the current dial
      ex0: calc.exact(g, 0, critic, 0), // one-step answer, rough critic
      ex1: calc.exact(g, 1, critic, 0), // whole-future answer, rough critic
    };
    memo = { version, value };
    return value;
  }

  // ------------------------------------------------------------------ cells
  // A cell is one number the page shows. cell(id) returns
  //   { id, value, text, input, sym, label, why }
  // sym is the symbol to typeset (LaTeX, may be empty), label a few plain words,
  // and why() gives the working, line by line.
  // A line is a list of tokens:
  //   { k: "tex", s }           a piece of maths to typeset (LaTeX)
  //   { k: "num", s, cell }     a number; cell (if present) names the cell it came from
  //   { k: "op", s }            an operator: = + − × ÷ ≈
  //   { k: "txt", s }           a few plain words
  //
  // Cell ids
  //   gamma, lambda, c                 the two inputs and their product
  //   batch                            episodes in one measurement of the gap
  //   r.T  V.S                         payment on move T; critic's guess for tile S
  //   gp.N                             gamma to the power N
  //   G.T  mc.T  d.T                   return, whole-future answer, surprise at step T
  //   A.T  A.T@L                       credit at the current dial; at a fixed setting L
  //   w.L                              weight on the surprise L steps ahead
  //   ks.T.K  rw.T.K                   rung K of step T's ladder; the blend's weight on it
  //   times                            whole-future answer for step 0 over its one-step answer
  //   tv.S  tvStep  vStep              true value of tile S; true and guessed gain from tile 0 to 1
  //   qF  qW  gapT                     true worth of each first move on tile 0, and their gap
  //   gap@L  noise@L  sdF@L            exact measured gap, its noise, one episode's spread, rough critic
  //   gr.K.L  grr.K  grc.L             the grid for move 0: rung K's weight times its piece from the surprise
  //                                    L moves ahead; the sum along row K; the sum down column L
  //   bias@L                           how far that measured gap is from the true one
  //   over                             one-step gap over the true gap
  //   swing                            how far move 0's return moves when the jar holds 2 coins more
  //   reach                            total volume 1/(1 - gamma*lambda): roughly how many moves hear a surprise
  //   mid                              half way between the quick and the patient answer for move 0
  //   best  best@Q                     best dial at the current critic quality; at quality Q
  const T = {
    tex: (s) => ({ k: "tex", s }),
    num: (s, cell) => (cell ? { k: "num", s, cell } : { k: "num", s }),
    op: (s) => ({ k: "op", s }),
    txt: (s) => ({ k: "txt", s }),
  };
  // "=" if the shown operands really give the shown result, otherwise "≈".
  function rel(resultShown, fromShown, dp) {
    return T.op(fixed(fromShown, dp) === resultShown ? "=" : "≈");
  }
  const R = (s) => parseFloat(String(s).replace("−", "-")); // read a shown number back

  // What a cell is called: a symbol to typeset (may be empty) and a few plain words.
  function nameOf(id) {
    const at = id.split("@");
    const p = at[0].split(".");
    const a = p[1], b = p[2];
    const dial = at.length > 1 ? ", with the dial at " + at[1] : "";
    const moves = (n) => n + (String(n) === "1" ? " move" : " moves");
    switch (p[0]) {
      case "gamma": return ["\\gamma", "the discount"];
      case "lambda": return ["\\lambda", "the dial"];
      case "c": return ["\\gamma\\lambda", "how much fainter a surprise gets for each move it travels"];
      case "batch": return ["", "episodes in one measurement"];
      case "r": return ["r_{" + a + "}", "the payment on move " + a];
      case "V": return ["V(s_{" + a + "})", "the critic's guess for tile " + a];
      case "gp": return ["\\gamma^{" + a + "}", "the discount over " + moves(a)];
      case "G": return ["G_{" + a + "}", "the return from move " + a];
      case "mc": return ["G_{" + a + "} - V(s_{" + a + "})", "the patient answer for move " + a];
      case "d": return ["\\delta_{" + a + "}", "the surprise of move " + a];
      case "w": return [a === "0" ? "1" : a === "1" ? "\\gamma\\lambda" : "(\\gamma\\lambda)^{" + a + "}", "the volume of a surprise " + moves(a) + " ahead"];
      case "A": return ["\\hat{A}_{" + a + "}", "the credit for move " + a + dial];
      case "ks": return ["\\hat{A}_{" + a + "}^{(" + b + ")}", "rung " + b + " of the ladder for move " + a];
      case "rw": return ["", "the weight on rung " + b];
      case "gr": return ["", "rung " + a + "'s piece of the surprise " + moves(b) + " ahead"];
      case "grr": return ["", "rung " + a + "'s share of the blend"];
      case "grc": return ["", "the share of the surprise " + moves(a) + " ahead"];
      case "times": return ["", "the patient answer divided by the quick one"];
      case "tv": return ["", "what tile " + a + " is really worth"];
      case "tvStep": return ["", "how much more tile 1 is really worth than tile 0"];
      case "vStep": return ["", "how much more the critic thinks tile 1 is worth than tile 0"];
      case "qF": return ["", "the true worth of stepping first"];
      case "qW": return ["", "the true worth of waiting first"];
      case "gapT": return ["", "the true gap between stepping first and waiting first"];
      case "gap": return ["", "the gap reported on average" + dial];
      case "noise": return ["", "the noise in one batch's measured gap" + dial];
      case "sdF": return ["", "the spread of one episode's credit for a first step" + dial];
      case "bias": return ["", "the bias of the measured gap" + dial];
      case "over": return ["", "the quick answer's gap divided by the true gap"];
      case "best": return ["", "the dial setting with the lowest total error" + (at.length > 1 ? ", critic quality " + at[1] : "")];
      case "swing": return ["", "how far move 0's return moves with two more coins in the jar"];
      case "reach": return ["\\dfrac{1}{1-\\gamma\\lambda}", "all the volumes added up"];
      case "mid": return ["", "halfway between the quick answer and the patient one"];
      default: return ["", ""];
    }
  }

  function cell(id) {
    const S = now();
    const at = id.split("@");
    const parts = at[0].split(".");
    const head = parts[0];
    const i = parts.length > 1 ? parseInt(parts[1], 10) : 0;
    const fixedDial = at.length > 1 ? parseFloat(at[1]) : null;
    const named = nameOf(id);
    const out = { id, value: NaN, text: "", input: false, sym: named[0], label: named[1], why: () => [] };
    const done = (value, text, why) => {
      out.value = value;
      out.text = text;
      if (why) out.why = why;
      return out;
    };
    const g2 = fmt.f2(S.gamma);

    switch (head) {
      case "gamma":
        out.input = true;
        return done(S.gamma, g2, () => [[T.tex("\\gamma"), T.txt("is the discount. Drag it, or use the arrow keys.")]]);
      case "lambda":
        out.input = true;
        return done(S.lambda, fmt.f2(S.lambda), () => [[T.tex("\\lambda"), T.txt("is the dial. Drag it, or use the arrow keys.")]]);
      case "batch":
        return done(S.batch, String(S.batch), () => [[T.txt("How many episodes go into one measurement of the gap: half start with a step, half with a wait. Change it in the figure of section 7.")]]);
      case "c": {
        const text = fmt.t(S.c);
        return done(S.c, text, () => {
          const b = fmt.f2(S.lambda);
          return [[T.tex("\\gamma\\lambda"), T.op("="), T.num(g2, "gamma"), T.op("×"), T.num(b, "lambda"), rel(fixed(S.c, 3), R(g2) * R(b), 3), T.num(text)]];
        });
      }
      case "r":
        return done(S.r[i], String(S.r[i]), () => [[T.tex("r_{" + i + "}"), T.txt("is the payment that arrived on move " + i + ". It was recorded, not worked out.")]]);
      case "V":
        return done(world.roughCritic[i], fmt.f2(world.roughCritic[i]), () => [[T.tex("V(s_{" + i + "})"), T.txt("is the critic's current guess for tile " + i + ". It is given.")]]);
      case "gp": {
        const v = Math.pow(S.gamma, i);
        const text = fmt.f3(v);
        return done(v, text, () => [[T.tex(g2 + "^{" + i + "}"), rel(text, Math.pow(R(g2), i), 3), T.num(text)]]);
      }
      case "G": {
        const v = S.G[i];
        const text = fmt.f3(v);
        return done(v, text, () => {
          const terms = [], values = [];
          for (let l = 0; i + l < S.n; l++) {
            const r = S.r[i + l];
            if (r === 0) continue;
            values.push(Math.pow(S.gamma, l) * r);
            if (l === 0) terms.push([T.num(String(r), "r." + (i + l))]);
            else terms.push([T.tex(g2 + (l === 1 ? "" : "^{" + l + "}")), T.op("×"), T.num(String(r), "r." + (i + l))]);
          }
          const line1 = [T.tex("G_{" + i + "}"), T.op("=")];
          terms.forEach((term, j) => {
            if (j) line1.push(T.op("+"));
            term.forEach((tok) => line1.push(tok));
          });
          if (values.length < 2) return [line1.concat([T.op("="), T.num(text)])];
          const line2 = [T.op("=")];
          let shownSum = 0;
          values.forEach((val, j) => {
            if (j) line2.push(T.op("+"));
            line2.push(T.num(fmt.f3(val)));
            shownSum += R(fmt.f3(val));
          });
          return [line1, line2, [rel(text, shownSum, 3), T.num(text)]];
        });
      }
      case "mc": {
        const v = S.mc[i];
        const text = fmt.f3(v);
        return done(v, text, () => {
          const g = fmt.f3(S.G[i]), vv = fmt.f2(S.V[i]);
          return [
            [T.tex("G_{" + i + "} - V(s_{" + i + "})")],
            [T.op("="), T.num(g, "G." + i), T.op("−"), T.num(vv, "V." + i)],
            [rel(text, R(g) - R(vv), 3), T.num(text)],
          ];
        });
      }
      case "d": {
        const v = S.d[i];
        const text = fmt.t(v);
        return done(v, text, () => {
          const r = String(S.r[i]), v1 = fmt.f2(S.V[i + 1]), v0 = fmt.f2(S.V[i]);
          const from = R(r) + R(g2) * R(v1) - R(v0);
          return [
            [T.tex("\\delta_{" + i + "}"), T.op("="), T.tex("r_{" + i + "} + \\gamma V(s_{" + (i + 1) + "}) - V(s_{" + i + "})")],
            [T.op("="), T.num(r, "r." + i), T.op("+"), T.num(g2, "gamma"), T.op("×"), T.num(v1, "V." + (i + 1)), T.op("−"), T.num(v0, "V." + i)],
            [rel(fixed(v, 3), from, 3), T.num(text)],
          ];
        });
      }
      case "w": {
        const v = S.w[i];
        const text = fmt.t(v);
        return done(v, text, () => {
          if (i === 0) return [[T.txt("A move always hears its own surprise in full.")]];
          const c = fmt.t(S.c);
          if (i === 1) return [[T.tex("\\gamma\\lambda"), T.op("="), T.num(c, "c")]];
          return [[T.tex("(\\gamma\\lambda)^{" + i + "}"), T.op("="), T.tex(c + "^{" + i + "}"), rel(fixed(v, 3), Math.pow(R(c), i), 3), T.num(text)]];
        });
      }
      case "A": {
        const t = i;
        const L = fixedDial === null ? S.lambda : fixedDial;
        const all = fixedDial === null ? S.A : calc.gae(episode, S.gamma, L, world.roughCritic);
        const v = all[t];
        const text = fmt.f3(v);
        return done(v, text, () => {
          const d = fmt.t(S.d[t]);
          if (t === S.n - 1) {
            return [
              [T.tex("\\hat{A}_{" + t + "}"), T.op("="), T.tex("\\delta_{" + t + "}"), T.op("="), T.num(d, "d." + t)],
              [T.txt("Nothing comes after the last move, so there is nothing to add.")],
            ];
          }
          const cc = fmt.t(S.gamma * L);
          const next = fmt.f3(all[t + 1]);
          const nextId = "A." + (t + 1) + (fixedDial === null ? "" : "@" + at[1]);
          const from = R(d) + R(cc) * R(next);
          const head1 = [T.tex("\\hat{A}_{" + t + "}"), T.op("="), T.tex("\\delta_{" + t + "} + \\gamma\\lambda\\,\\hat{A}_{" + (t + 1) + "}")];
          if (fixedDial !== null) head1.push(T.txt("with the dial at " + at[1]));
          return [
            head1,
            [T.op("="), T.num(d, "d." + t), T.op("+"), T.num(cc, fixedDial === null ? "c" : undefined), T.op("×"), T.num(next, nextId)],
            [rel(text, from, 3), T.num(text)],
          ];
        });
      }
      case "ks": {
        const t = i;
        const k = parseInt(parts[2], 10);
        const v = calc.kstep(episode, S.gamma, world.roughCritic, t, k);
        const text = fmt.f3(v);
        return done(v, text, () => {
          const line = [T.op("=")];
          const symbolic = [];
          let from = 0;
          for (let l = 0; l < k; l++) {
            const dl = fmt.t(S.d[t + l]);
            if (l) line.push(T.op("+"));
            if (l === 0) {
              line.push(T.num(dl, "d." + (t + l)));
              from += R(dl);
              symbolic.push("\\delta_{" + t + "}");
            } else {
              const p = fmt.f3(Math.pow(S.gamma, l));
              line.push(T.num(p, "gp." + l), T.op("×"), T.num(dl, "d." + (t + l)));
              from += R(p) * R(dl);
              symbolic.push((l === 1 ? "\\gamma" : "\\gamma^{" + l + "}") + "\\delta_{" + (t + l) + "}");
            }
          }
          return [
            [T.txt(k === 1 ? "One real move, then the critic:" : k + " real moves, then the critic:")],
            [T.tex(symbolic.join(" + "))],
            line,
            [rel(text, from, 3), T.num(text)],
          ];
        });
      }
      case "rw": {
        const t = i;
        const k = parseInt(parts[2], 10);
        const n = S.n - t;
        const v = calc.rungWeights(S.lambda, n)[k - 1];
        const text = fmt.f3(v);
        return done(v, text, () => {
          const L = fmt.f2(S.lambda);
          if (k === n) {
            if (n === 1) return [[T.txt("There is only one rung, so it takes all the weight.")]];
            return [
              [T.txt("The last rung takes what is left:")],
              [T.tex("\\lambda^{" + (n - 1) + "}"), T.op("="), T.tex(L + "^{" + (n - 1) + "}"), rel(text, Math.pow(R(L), n - 1), 3), T.num(text)],
            ];
          }
          const one = fmt.f2(1 - S.lambda);
          if (k === 1) return [[T.tex("1-\\lambda"), T.op("="), T.tex("1 - " + L), T.op("="), T.num(text)]];
          const texPow = k === 2 ? "\\lambda" : "\\lambda^{" + (k - 1) + "}";
          const numPow = k === 2 ? " \\times " + L : " \\times " + L + "^{" + (k - 1) + "}";
          return [[T.tex("(1-\\lambda)" + texPow), T.op("="), T.tex(one + numPow), rel(text, R(one) * Math.pow(R(L), k - 1), 3), T.num(text)]];
        });
      }
      case "gr": {
        // one cell of the grid for move 0: (weight of rung K) x (discounted surprise L moves ahead)
        const k = i, l = parseInt(parts[2], 10);
        const wk = calc.rungWeights(S.lambda, S.n)[k - 1];
        const v = l < k ? wk * Math.pow(S.gamma, l) * S.d[l] : 0;
        const text = fmt.f3(v);
        return done(v, text, () => {
          if (l >= k) return [[T.txt("Rung " + k + " stops watching before this surprise, so it holds none of it.")]];
          const a = fmt.f3(wk), d = fmt.t(S.d[l]);
          if (l === 0) return [[T.txt("Rung " + k + "'s weight times the first surprise:")], [T.num(a, "rw.0." + k), T.op("\u00d7"), T.num(d, "d.0"), rel(text, R(a) * R(d), 3), T.num(text)]];
          const p = fmt.f3(Math.pow(S.gamma, l));
          return [
            [T.txt("Rung " + k + "'s weight, times the discount, times the surprise " + l + (l === 1 ? " move" : " moves") + " ahead:")],
            [T.num(a, "rw.0." + k), T.op("\u00d7"), T.num(p, "gp." + l), T.op("\u00d7"), T.num(d, "d." + l), rel(text, R(a) * R(p) * R(d), 3), T.num(text)],
          ];
        });
      }
      case "grr": {
        // a row of the grid: rung K's share of the blend
        const k = i;
        const wk = calc.rungWeights(S.lambda, S.n)[k - 1];
        const rung = calc.kstep(episode, S.gamma, world.roughCritic, 0, k);
        const v = wk * rung;
        const text = fmt.f3(v);
        return done(v, text, () => {
          const a = fmt.f3(wk), b = fmt.f3(rung);
          return [[T.txt("Rung " + k + "'s weight times rung " + k + ":")], [T.num(a, "rw.0." + k), T.op("\u00d7"), T.num(b, "ks.0." + k), rel(text, R(a) * R(b), 3), T.num(text)]];
        });
      }
      case "grc": {
        // a column of the grid: the share of the surprise L moves ahead
        const l = i;
        const v = S.w[l] * S.d[l];
        const text = fmt.f3(v);
        return done(v, text, () => {
          const a = fmt.t(S.w[l]), d = fmt.t(S.d[l]);
          if (l === 0) return [[T.txt("The first surprise is in every rung, and the weights add up to 1:")], [T.num("1"), T.op("\u00d7"), T.num(d, "d.0"), T.op("="), T.num(text)]];
          return [[T.txt("Its volume times the surprise:")], [T.num(a, "w." + l), T.op("\u00d7"), T.num(d, "d." + l), rel(text, R(a) * R(d), 3), T.num(text)]];
        });
      }
      case "times": {
        const v = S.mc[0] / S.d[0];
        return done(v, fmt.timesWords(v), () => {
          const a = fmt.f3(S.mc[0]), b = fmt.t(S.d[0]);
          return [[T.num(a, "mc.0"), T.op("÷"), T.num(b, "d.0"), T.op("≈"), T.num(fixed(R(a) / R(b), 1))]];
        });
      }
      case "tv":
        return done(S.truth[i], fmt.f2(S.truth[i]), () => {
          if (i === world.tiles - 1) return [[T.txt("The door ends the episode. Nothing can arrive after it.")]];
          const pa = world.pForward * world.grip;
          const pay = world.pay[i + 1];
          const next = fmt.f2(S.truth[i + 1]);
          return [
            [T.txt("Solved exactly. From tile " + i + " the agent advances with chance " + fmt.f2(pa) + " a turn (" + fmt.f2(world.pForward) + " × " + fmt.f2(world.grip) + ") and otherwise stays.")],
            [T.tex("V = " + fmt.f2(pa) + "\\,(" + pay + " + " + g2 + " \\times " + next + ") + " + fmt.f2(1 - pa) + " \\times " + g2 + "\\,V")],
            [T.txt("which gives"), T.tex("V"), T.op("="), T.num(fmt.f2(S.truth[i]))],
          ];
        });
      case "tvStep": {
        const v = S.truth[1] - S.truth[0];
        const text = fmt.f2(v);
        return done(v, text, () => {
          const a = fmt.f2(S.truth[1]), b = fmt.f2(S.truth[0]);
          return [[T.num(a, "tv.1"), T.op("−"), T.num(b, "tv.0"), rel(text, R(a) - R(b), 2), T.num(text)]];
        });
      }
      case "vStep": {
        const v = world.roughCritic[1] - world.roughCritic[0];
        const text = fmt.f2(v);
        return done(v, text, () => [[T.num(fmt.f2(world.roughCritic[1]), "V.1"), T.op("−"), T.num(fmt.f2(world.roughCritic[0]), "V.0"), T.op("="), T.num(text)]]);
      }
      case "qF": {
        const text = fmt.f3(S.q0.F);
        return done(S.q0.F, text, () => {
          const gr = fmt.f1(world.grip), sl = fmt.f1(1 - world.grip), v1 = fmt.f2(S.truth[1]), v0 = fmt.f2(S.truth[0]);
          return [
            [T.txt("A step lands " + gr + " of the time and slips " + sl + " of the time:")],
            [T.tex(gr + " \\times " + g2 + " \\times"), T.num(v1, "tv.1"), T.op("+"), T.tex(sl + " \\times " + g2 + " \\times"), T.num(v0, "tv.0")],
            [rel(text, R(gr) * R(g2) * R(v1) + R(sl) * R(g2) * R(v0), 3), T.num(text)],
          ];
        });
      }
      case "qW": {
        const text = fmt.f3(S.q0.W);
        return done(S.q0.W, text, () => {
          const v0 = fmt.f2(S.truth[0]);
          return [
            [T.txt("A wait leaves the agent on tile 0, one turn later:")],
            [T.num(g2, "gamma"), T.op("×"), T.num(v0, "tv.0"), rel(text, R(g2) * R(v0), 3), T.num(text)],
          ];
        });
      }
      case "gapT": {
        const text = fmt.f3(S.q0.gap);
        return done(S.q0.gap, text, () => {
          const f = fmt.f3(S.q0.F), w = fmt.f3(S.q0.W);
          return [
            [T.txt("True worth of a step minus true worth of a wait, on tile 0:")],
            [T.num(f, "qF"), T.op("−"), T.num(w, "qW"), rel(text, R(f) - R(w), 3), T.num(text)],
          ];
        });
      }
      case "gap": {
        // exact gap the method reports on average, with the rough critic
        const L = fixedDial === null ? S.lambda : fixedDial;
        const ex = calc.exact(S.gamma, L, world.roughCritic, 0);
        const text = fmt.f3(ex.gap);
        return done(ex.gap, text, () => {
          if (L === 0) {
            const gr = fmt.f1(world.grip), step = fmt.f2(world.roughCritic[1] - world.roughCritic[0]);
            return [
              [T.txt("With the dial at 0 the two credits differ only when the step lands, and then by the critic's guess of the gain, discounted once:")],
              [T.tex(gr + " \\times " + g2 + " \\times"), T.num(step, "vStep"), rel(text, R(gr) * R(g2) * R(step), 3), T.num(text)],
            ];
          }
          return [[T.txt("Worked out exactly over every way the rest of the episode can go, with the dial at " + fmt.f2(L) + ".")]];
        });
      }
      case "noise": {
        const L = fixedDial === null ? S.lambda : fixedDial;
        const ex = calc.exact(S.gamma, L, world.roughCritic, 0);
        const e = calc.gapError(ex, S.batch);
        const text = fmt.f3(e.noise);
        return done(e.noise, text, () => {
          const half = S.batch / 2;
          const a = fmt.f3(ex.sdF), b = fmt.f3(ex.sdW);
          return [
            [T.txt("One episode's credit is spread by " + a + " after a step and " + b + " after a wait. Averaging " + half + " of each:")],
            [T.tex("\\sqrt{(" + a + "^{2} + " + b + "^{2}) / " + half + "}"), rel(text, Math.sqrt((R(a) * R(a) + R(b) * R(b)) / half), 3), T.num(text)],
          ];
        });
      }
      case "sdF": {
        const L = fixedDial === null ? S.lambda : fixedDial;
        const ex = calc.exact(S.gamma, L, world.roughCritic, 0);
        return done(ex.sdF, fmt.f2(ex.sdF), () => [[T.txt("The spread (standard deviation) of one episode's credit for a first step, worked out exactly.")]]);
      }
      case "bias": {
        const L = fixedDial === null ? S.lambda : fixedDial;
        const ex = calc.exact(S.gamma, L, world.roughCritic, 0);
        const text = fmt.f3(ex.bias);
        return done(ex.bias, text, () => {
          const a = fmt.f3(ex.gap), b = fmt.f3(ex.trueGap);
          return [
            [T.txt("The gap this setting reports on average, minus the true gap:")],
            [T.num(a, fixedDial === null ? "gap" : "gap@" + at[1]), T.op("\u2212"), T.num(b, "gapT"), rel(text, R(a) - R(b), 3), T.num(text)],
          ];
        });
      }
      case "swing": {
        const v = Math.pow(S.gamma, 4) * 2;
        const text = fmt.f2(v);
        return done(v, text, () => {
          const p = fmt.f3(Math.pow(S.gamma, 4));
          return [
            [T.txt("The jar is paid four moves after move 0, so two more coins in it count for")],
            [T.tex("\\gamma^{4} \\times 2"), T.op("="), T.num(p, "gp.4"), T.op("\u00d7"), T.num("2"), rel(text, R(p) * 2, 2), T.num(text)],
          ];
        });
      }
      case "reach": {
        const v = 1 / (1 - S.c);
        const text = fmt.f1(v);
        return done(v, text, () => {
          const c = fmt.t(S.c);
          return [
            [T.tex("1 + \\gamma\\lambda + (\\gamma\\lambda)^{2} + \\cdots"), T.op("="), T.tex("\\dfrac{1}{1-\\gamma\\lambda}")],
            [T.op("="), T.txt("1 \u00f7 (1 \u2212"), T.num(c, "c"), T.txt(")"), rel(text, 1 / (1 - R(c)), 1), T.num(text)],
          ];
        });
      }
      case "mid": {
        const v = (S.d[0] + S.mc[0]) / 2;
        const text = fmt.f3(v);
        return done(v, text, () => {
          const a = fmt.t(S.d[0]), b = fmt.f3(S.mc[0]);
          return [
            [T.txt("Half way between the quick answer and the patient one:")],
            [T.txt("("), T.num(a, "d.0"), T.op("+"), T.num(b, "mc.0"), T.txt(") \u00f7 2"), rel(text, (R(a) + R(b)) / 2, 3), T.num(text)],
          ];
        });
      }
      case "over": {
        const v = S.ex0.gap / S.q0.gap;
        return done(v, fmt.timesWords(v), () => {
          const a = fmt.f3(S.ex0.gap), b = fmt.f3(S.q0.gap);
          return [[T.num(a, "gap@0"), T.op("÷"), T.num(b, "gapT"), T.op("≈"), T.num(fixed(R(a) / R(b), 2))]];
        });
      }
      case "best": {
        const q = fixedDial === null ? S.q : fixedDial;
        const b = calc.bestLambda(S.gamma, calc.critic(q, S.gamma), S.batch, 0);
        return done(b.lambda, fmt.f2(b.lambda), () => [
          [T.txt("The setting where bias and noise together are smallest, found by trying every setting from 0 to 1 in steps of 0.01.")],
        ]);
      }
      default:
        return out;
    }
  }

  root.Core = { world, episode, LIMITS, BATCH_SIZES, state, defaults, set, on, reset, now, calc, sim, fmt, cell };
})(typeof window !== "undefined" ? window : globalThis);

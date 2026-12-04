// F6, what the dial buys: across the dial, the bias of the measured gap (an ochre line over a light
// ochre field, the critic's mistake), its noise (a blue line, the luck of the payments) and the two
// together (ink). Below, a strip where each measured batch drops a dot. A second slider makes the
// critic better.
(function (root) {
  "use strict";
  const doc = root.document;
  const f = Core.fmt;

  Byrne.figure("F6", (el) => {
    const host = el.querySelector(".body");
    let batches = [], seed = 301;
    const plot = doc.createElement("div");
    host.appendChild(plot);

    const plotH = 240, stripH = 140;
    const cv = B.canvas(plot, () => plotH + stripH + 56, (g, W) => {
      const S = Core.now();
      const crit = S.criticQ;
      const pl = 44, pr = 16, top = 20;
      const X = (L) => pl + L * (W - pl - pr);
      const curve = [];
      for (let i = 0; i <= 100; i++) {
        const e = Core.calc.gapError(Core.calc.exact(S.gamma, i / 100, crit, 0), S.batch);
        curve.push({ L: i / 100, bias: Math.abs(e.bias), noise: e.noise, total: e.total });
      }
      const ymax = Math.max(0.12, Math.max.apply(null, curve.map((c) => Math.max(c.bias, c.total)))) * 1.12;
      const Y = (v) => top + plotH - 20 - (v / ymax) * (plotH - 40);
      const base = Y(0);
      B.line(X(0), base + 0.5, X(1), base + 0.5, "axis", g);
      // bias, as a light ochre field under an ochre line: it is the critic's mistake
      let d = "M" + X(0) + "," + base;
      let db = "";
      curve.forEach((c, i) => {
        d += " L" + X(c.L) + "," + Y(c.bias);
        db += (i ? " L" : "M") + X(c.L) + "," + Y(c.bias);
      });
      d += " L" + X(1) + "," + base + " Z";
      B.el("path", { d, class: "t-yellow" }, g);
      B.el("path", { d: db, class: "s-yellow" }, g);
      // noise, as a blue line: it is the luck of the payments
      let dn = "";
      curve.forEach((c, i) => (dn += (i ? " L" : "M") + X(c.L) + "," + Y(c.noise)));
      B.el("path", { d: dn, class: "s-blue" }, g);
      let dt = "";
      curve.forEach((c, i) => (dt += (i ? " L" : "M") + X(c.L) + "," + Y(c.total)));
      B.el("path", { d: dt, class: "s-ink" }, g);
      // words on the curves
      const c10 = curve[8];
      B.text(X(0.08) + 6, Math.min(base - 8, Y(c10.bias) + 22), "bias", "lab c-yellow", g, "start");
      const c3 = curve[30];
      B.text(X(0.3), Y(c3.noise) + 22, "noise", "lab c-blue", g, "middle");
      const c5 = curve[45];
      B.text(X(0.45), Y(c5.total) - 10, "the two together", "lab ink", g, "start");
      // ticks along the dial
      [0, 0.25, 0.5, 0.75, 1].forEach((L) => B.text(X(L), base + 22, String(L), "lab", g));
      // the best setting
      const best = Core.calc.bestLambda(S.gamma, crit, S.batch, 0);
      const by = Y(best.total);
      B.line(X(best.lambda), by - 6, X(best.lambda), top + 2, "guide", g);
      B.text(X(best.lambda), top - 4, "lowest total, " + f.f2(best.lambda), "lab", g, best.lambda > 0.75 ? "end" : best.lambda < 0.2 ? "start" : "middle");
      // the reader's setting
      const xl = X(S.lambda);
      B.line(xl, base, xl, top + 18, "s-ink s-thin", g);
      const here = curve[Math.round(S.lambda * 100)];
      B.el("circle", { cx: xl, cy: Y(here.total), r: 4, class: "k-black" }, g);

      // the strip: measured gaps as dots, piled
      const sy = plotH + stripH - 10;
      const lo = -0.3, hi = 0.8;
      const SX = (v) => pl + ((Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo)) * (W - pl - pr);
      B.line(SX(lo), sy + 0.5, SX(hi), sy + 0.5, "axis", g);
      const gT = Core.cell("gapT").value;
      B.line(SX(gT), sy - 74, SX(gT), sy + 6, "s-soft", g);
      B.text(SX(gT) + 6, sy - 60, "the true gap", "lab", g, "start");
      [0, 0.2, 0.4, 0.6].forEach((v) => B.text(SX(v), sy + 22, f.f1(v), "lab", g));
      B.text(pl, sy + 44, W < 520 ? "one dot per batch of " + S.batch : batches.length ? "Each dot is one batch of " + S.batch + " episodes, scored at your setting" : "Press measure, and each batch of " + S.batch + " episodes drops a dot here", "lab", g, "start");
      const piles = {};
      batches.forEach((b) => {
        const gap = Core.sim.score(b, S.gamma, S.lambda, crit).gap;
        const bin = Math.round(SX(gap) / 8);
        piles[bin] = (piles[bin] || 0) + 1;
        B.el("circle", { cx: bin * 8, cy: sy - 5 - (piles[bin] - 1) * 8, r: 3.2, class: "k-black" }, g);
      });
    });
    const svg = cv.svg;
    svg.setAttribute("tabindex", "0");
    svg.setAttribute("role", "slider");
    svg.setAttribute("aria-label", "lambda, along the dial");
    svg.style.touchAction = "pan-y";
    const fromX = (pt) => {
      const p = B.toSvg(svg, pt);
      const W = cv.width();
      if (p.y > plotH + 10) return;
      Core.set({ lambda: (p.x - 44) / (W - 60) }, svg);
    };
    B.drag(svg, { start: fromX, move: fromX, axis: "x", key: (dx, dy) => Core.set({ lambda: Core.state.lambda + (dx - dy) * 0.01 }, svg) });
    svg.addEventListener("keydown", (e) => {
      const to = { Home: 0, End: 1 }[e.key];
      if (to === undefined) return;
      e.preventDefault();
      Core.set({ lambda: to }, svg);
    });
    const dial = B.slider(host, {
      label: B.q("s7"),
      get: () => Core.state.lambda,
      set: (v) => Core.set({ lambda: v }, "F6"),
      step: Core.LIMITS.lambda.step,
      reset: Core.defaults.lambda,
    });

    const out = doc.createElement("p");
    out.className = "readout";
    host.appendChild(out);
    function words() {
      const S = Core.now();
      const e = Core.calc.gapError(S.ex, S.batch);
      const best = Core.calc.bestLambda(S.gamma, S.criticQ, S.batch, 0).lambda;
      out.innerHTML = "At " + B.q("s7") + " = " + f.f2(S.lambda) + " the bias is " + f.f3(e.bias) + ", the noise " + f.f3(e.noise) + ", the two together " + f.f3(e.total) + ". The lowest total is at " + f.f2(best) + ".";
      ctl.n.forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.n) === S.batch)));
    }

    // the critic's quality, from rough to exact
    const critic = B.slider(host, {
      label: '<span class="say">critic</span>',
      get: () => Core.state.q,
      set: (v) => Core.set({ q: v }, "F6"),
      step: 0.05,
      ends: ["rough", "exact"],
      format: () => "",
      valueText: (q) => (q === 0 ? "rough" : q === 1 ? "exact" : Math.round(q * 100) + " percent of the way to exact"),
    });

    const ctl = B.controls(host, [{ say: "episodes per batch" }].concat(Core.BATCH_SIZES.map((n) => ({ id: "b" + n, label: String(n), pressed: n === 100, on: () => { batches = []; Core.set({ batch: n }, "F6"); measure(20); } }))));
    ctl.n = Core.BATCH_SIZES.map((n) => { ctl["b" + n].dataset.n = n; return ctl["b" + n]; });
    const measure = (k) => {
      for (let i = 0; i < k; i++) batches.push(Core.sim.batch(Core.sim.rng(seed++), Core.state.batch));
      cv.redraw();
    };
    B.controls(host, [
      { label: "measure", on: () => measure(1) },
      { label: "measure 20", on: () => measure(20) },
      { label: "clear the dots", on: () => { batches = []; cv.redraw(); } },
    ]);
    measure(20);
    words();
    Live.onChange(() => { dial.paint(); critic.paint(); words(); cv.redraw(); });
  });
})(window);

// F3, two answers tested: each episode drops one counter onto a pile at the credit it gave its first
// move. The quick answer's counters are red, because it is a surprise; the patient answer's are blue,
// because it is made of payments. Black marks the averages and the gap between them.
(function (root) {
  "use strict";
  const doc = root.document;
  const f = Core.fmt;

  Byrne.figure("F3", (el) => {
    const host = el.querySelector(".body");
    let seed = 11;
    let batches = [Core.sim.batch(Core.sim.rng(seed++), 100)];
    const lo = -0.5, hi = 3.6;
    const pileH = 64;

    const cv = B.canvas(host, () => 2 * 262 + 66, (g, W) => {
      const S = Core.now();
      const crit = Core.world.roughCritic;
      const narrow = W < 520;
      const pl = 12, pr = 12;
      const X = (v) => pl + ((Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo)) * (W - pl - pr);
      const panels = [
        { L: 0, name: "The quick answer", ink: "k-red" },
        { L: 1, name: "The patient answer", ink: "k-blue" },
      ];
      const ph = 262;
      const r = narrow ? 2.2 : 2.8, bin = 2 * r + 1;
      const gT = Core.cell("gapT").value;
      panels.forEach((P, pi) => {
        const y0 = 22 + pi * ph;
        B.text(pl, y0, P.name + (narrow ? "" : ", with the dial at " + P.L), "lab ink", g, "start");
        const F = [], Wt = [];
        batches.forEach((b) => {
          const s = Core.sim.score(b, S.gamma, P.L, crit);
          F.push.apply(F, s.f);
          Wt.push.apply(Wt, s.w);
        });
        const rows = [
          { name: "stepped first", xs: F, y: y0 + 22 + pileH },
          { name: "waited first", xs: Wt, y: y0 + 44 + 2 * pileH },
        ];
        const means = [];
        rows.forEach((R) => {
          const piles = {};
          R.xs.forEach((v) => {
            const k = Math.round((X(v) - pl) / bin);
            piles[k] = (piles[k] || 0) + 1;
          });
          let tall = 1;
          for (const k in piles) tall = Math.max(tall, piles[k]);
          const step = Math.min(bin, (pileH - 2 * r) / Math.max(1, tall - 1));
          for (const k in piles) {
            const cx = pl + k * bin;
            for (let i = 0; i < piles[k]; i++) B.el("circle", { cx, cy: R.y - r - i * step, r, class: P.ink }, g);
          }
          B.line(X(lo), R.y + 0.5, X(hi), R.y + 0.5, "axis", g);
          B.text(pl, R.y + 18, R.name, "lab", g, "start");
          const m = R.xs.reduce((a, b) => a + b, 0) / Math.max(1, R.xs.length);
          means.push(m);
          B.line(X(m), R.y - pileH - 4, X(m), R.y + 6, "s-ink", g);
        });
        // the gap between the two averages, in ink, and the true gap under it, as a light tint
        const gy = rows[1].y + 32;
        const a = Math.min(means[0], means[1]), b = Math.max(means[0], means[1]);
        B.bar(X(a), gy, X(b) - X(a), 5, g, null, "k-black");
        B.bar(X(means[1]), gy + 9, X(means[1] + gT) - X(means[1]), 5, g, null, "t-ink");
        const lx = Math.max(X(b), X(means[1] + gT)) + 10;
        B.text(lx, gy + 6, "gap " + f.f2(means[0] - means[1]), "num", g, "start");
        B.text(lx, gy + 24, "true " + f.f2(gT), "lab", g, "start");
      });
      // a scale of credit underneath
      const ay = 22 + 2 * ph - 4;
      B.line(X(lo), ay + 0.5, X(hi), ay + 0.5, "axis", g);
      for (let v = 0; v <= 3; v++) {
        B.line(X(v) + 0.5, ay, X(v) + 0.5, ay + 5, "axis", g);
        B.text(X(v), ay + 22, String(v), "lab", g);
      }
      B.text(X(hi), ay + 44, "credit given to the first move", "lab", g, "end");
    });

    const out = doc.createElement("p");
    out.className = "readout";
    host.appendChild(out);
    function words() {
      const n = batches.length * 100;
      out.innerHTML = n + " episodes so far. Exactly, over every way an episode can go: the quick answer's gap is " +
        '<span data-cell="gap@0" data-quiet></span>, the patient answer\'s <span data-cell="gap@1" data-quiet></span>, the true one ' +
        '<span data-cell="gapT" data-quiet></span>. One episode\'s score is off by about <span data-cell="sdF@0" data-quiet></span> for the quick answer and <span data-cell="sdF@1" data-quiet></span> for the patient one.';
      Live.bind(out);
    }
    B.controls(host, [
      { label: "run 100 more", on: () => { batches.push(Core.sim.batch(Core.sim.rng(seed++), 100)); words(); cv.redraw(); } },
      { label: "start again", on: () => { seed = 11; batches = [Core.sim.batch(Core.sim.rng(seed++), 100)]; words(); cv.redraw(); } },
    ]);
    words();
    Live.onChange(cv.redraw);
  });
})(window);

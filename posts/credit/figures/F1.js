// F1, the frontispiece: five moves, their surprises, and the credit each one receives at the dial.
// Symbols: s1 surprise (red), s3 payment (blue), s5 credit (ink), s6 and s7 the discount and the dial.
// Each payment is a blue coin as big as it is; each surprise a red bar as tall as it is; each credit
// an ink bar hanging from a rule. The chosen move's credit is a stack of pieces, one for each
// surprise from it to the end, and a thin red line runs from each surprise to its piece.
(function (root) {
  "use strict";
  const f = Core.fmt;

  Byrne.figure("F1", (el) => {
    const host = el.querySelector(".body");
    const plot = root.document.createElement("div");
    host.appendChild(plot);

    // tall enough for the largest credit the two dials allow, 2.43 at their tops
    const cv = B.canvas(plot, (W) => (W < 520 ? 428 : 446), (g, W) => {
      const S = Core.now();
      const narrow = W < 520;
      const lead = narrow ? 26 : 40;
      const C = B.cols(W - (narrow ? 0 : 60), 5, 8, lead); // room on the right for the last move's words
      const t0 = S.t;
      const yLab = 14, yPay = 50, yTri = 150, yBar = 252;
      const sc = narrow ? 58 : 64;
      const bw = Math.min(30, C.w * 0.36);
      const dw = Math.min(22, C.w * 0.28);
      const dh = (v) => Math.max(0, v) * (narrow ? 80 : 90);
      const xb = C.x(t0);

      // the rows are named by their symbols, in the gutter, level with their marks
      const xName = lead - 6;
      B.symAt(g, xName, yPay, "s3", null, "end");
      B.symAt(g, xName, yTri - dh(0.25), "s1", null, "end");
      B.symAt(g, xName, yBar + 22, "s5", null, "end");

      B.line(lead, yTri + 0.5, W - 4, yTri + 0.5, "axis", g);
      B.line(lead, yBar + 0.5, W - 4, yBar + 0.5, "axis", g);

      // The chosen move's credit, piece by piece: the surprise l moves on, heard at c^(l - t0).
      const pieces = [];
      let y = yBar + 1;
      for (let l = t0; l < 5; l++) {
        const v = Math.pow(S.c, l - t0);
        const h = Math.max(0, v * S.d[l]) * sc;
        pieces.push({ l, v, y0: y, y1: y + h });
        y += h;
      }
      // a thin red line from each surprise down to its piece, darker the louder it is heard
      const yFrom = yTri + (narrow ? 26 : 6);
      pieces.forEach((P) => {
        if (P.y1 - P.y0 < 0.6) return;
        const x = C.x(P.l);
        const ym = (P.y0 + P.y1) / 2;
        let d;
        if (P.l === t0) d = "M" + x + "," + yFrom + " L" + x + "," + (yBar - 3);
        else {
          const xr = xb + bw / 2 + 3;
          d = "M" + x + "," + yFrom + " C" + x + "," + (ym - 10) + " " + (xr + Math.min(60, (x - xr) * 0.5)) + "," + ym + " " + xr + "," + ym;
        }
        B.el("path", { d, class: "s-red tw", "stroke-opacity": 0.3 + 0.7 * P.v, "data-tw": "s1:" + P.l }, g);
      });

      for (let t = 0; t < 5; t++) {
        const x = C.x(t);
        B.text(x, yLab, narrow ? String(t) : "move " + t, "lab", g);
        if (S.r[t] > 0) {
          const rad = 5 + 4 * Math.sqrt(S.r[t]);
          B.disc(x, yPay, rad, g, "s3:" + t);
          B.text(x + rad + 6, yPay + 5, String(S.r[t]), "num", g, "start");
        } else {
          B.el("circle", { cx: x, cy: yPay, r: 2, class: "t-grid" }, g);
        }
        // the surprise
        B.bar(x - dw / 2, yTri - dh(S.d[t]), dw, dh(S.d[t]), g, "s1:" + t);
        if (narrow) B.text(x, yTri + 18, f.f2(S.d[t]), "num", g);
        else {
          B.text(x + dw / 2 + 7, yTri - dh(S.d[t]) + 12, f.f2(S.d[t]), "num", g, "start");
          if (t >= t0) B.text(x + dw / 2 + 7, yTri - dh(S.d[t]) + 30, t === t0 ? "heard in full" : "heard × " + f.t(Math.pow(S.c, t - t0)), "lab", g, "start");
        }
        // the credit
        const h = Math.max(0, S.A[t]) * sc;
        if (t === t0) pieces.forEach((P) => B.bar(x - bw / 2, P.y0, bw, Math.max(0, P.y1 - P.y0 - 1.5), g, "s5:" + t));
        else B.bar(x - bw / 2, yBar + 1, bw, h, g, "s5:" + t, t < t0 ? "t-ink" : null);
        B.text(x, yBar + h + 22, f.f3(S.A[t]), (t === t0 ? "num big" : t < t0 ? "lab" : "num"), g);
        B.hit(g, x - C.w / 2, 0, C.w, yBar + h + 32, "m" + t, "Show where move " + t + " gets its credit", () => Core.set({ t }, "F1"));
      }
      g.ownerSVGElement.setAttribute("aria-label", "Five moves, their surprises, and their credit; move " + t0 + " is chosen.");
    });

    const dial = B.slider(host, {
      label: B.q("s7"),
      get: () => Core.state.lambda,
      set: (v) => Core.set({ lambda: v }, "F1"),
      step: Core.LIMITS.lambda.step,
      reset: Core.defaults.lambda,
      after: B.q("s6") + B.q("s7", { c: "c" }),
    });
    Live.onChange(() => { dial.paint(); cv.redraw(); });
  });
})(window);

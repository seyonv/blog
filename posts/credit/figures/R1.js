// R1, returns: each payment pours a shrinking copy of itself into the return of every move before it.
// A return is the stack of those copies, nearest payment on top. Thin lines run from each payment to
// its copy in one move's return at a time; choose a move to see where its return comes from.
// Symbols: s3 payment (blue coins), s4 return (blue bars).
(function () {
  "use strict";
  const f = Core.fmt;

  Byrne.figure("R1", (el) => {
    const sc = 46, yBar = 120;
    let chosen = 0;
    const cv = B.canvas(el.querySelector(".body"), () => yBar + 2.7 * sc + 34, (g, W) => {
      const S = Core.now();
      const narrow = W < 520;
      const lead = narrow ? 26 : 40;
      const C = B.cols(W, 5, 8, lead);
      const bw = Math.min(30, C.w * 0.36);
      const yPay = 50;
      const pays = [];
      for (let l = 0; l < 5; l++) if (S.r[l] > 0) pays.push(l);
      const bars = [];
      for (let t = 0; t < 5; t++) {
        let y = yBar + 1;
        const pieces = [];
        pays.forEach((l) => {
          if (l < t) return;
          const v = Math.pow(S.gamma, l - t);
          pieces.push({ l, v, y0: y, y1: y + v * S.r[l] * sc });
          y += v * S.r[l] * sc;
        });
        bars.push(pieces);
      }
      B.line(lead, yBar + 0.5, W - 4, yBar + 0.5, "axis", g);
      // the chosen move's lines first, so the bars sit on top of them
      const xb = C.x(chosen);
      bars[chosen].forEach((P) => {
        const x = C.x(P.l);
        const yt = yPay + 6 + 4 * Math.sqrt(S.r[P.l]);
        const ym = (P.y0 + P.y1) / 2;
        let d;
        if (P.l === chosen) d = "M" + x + "," + yt + " L" + x + "," + (yBar - 3);
        else {
          const xr = xb + bw / 2 + 3;
          d = "M" + x + "," + yt + " C" + x + "," + (ym - 10) + " " + (xr + Math.min(60, (x - xr) * 0.5)) + "," + ym + " " + xr + "," + ym;
        }
        B.el("path", { d, class: "s-blue tw", "stroke-opacity": 0.3 + 0.7 * P.v, "data-tw": "s3:" + P.l }, g);
      });
      B.symAt(g, lead - 6, yPay, "s3", null, "end");
      B.symAt(g, lead - 6, yBar + 22, "s4", null, "end");
      for (let t = 0; t < 5; t++) {
        const x = C.x(t);
        B.text(x, 14, narrow ? String(t) : "move " + t, "lab", g);
        if (S.r[t] > 0) {
          const rad = 5 + 4 * Math.sqrt(S.r[t]);
          B.disc(x, yPay, rad, g, "s3:" + t);
          B.text(x + rad + 6, yPay + 5, String(S.r[t]), "num", g, "start");
        } else {
          B.el("circle", { cx: x, cy: yPay, r: 2, class: "t-grid" }, g);
        }
        const pieces = bars[t];
        pieces.forEach((P) => B.bar(x - bw / 2, P.y0, bw, Math.max(0, P.y1 - P.y0 - 1.5), g, "s4:" + t));
        const bottom = pieces.length ? pieces[pieces.length - 1].y1 : yBar;
        B.text(x, bottom + 22, f.f3(S.G[t]), t === chosen ? "num big" : "num", g);
        B.hit(g, x - C.w / 2, 0, C.w, bottom + 30, "g" + t, "Show where the return of move " + t + " comes from", () => { chosen = t; cv.redraw(); });
      }
    });
    Live.onChange(cv.redraw);
  });
})();

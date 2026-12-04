// V1, the critic: the corridor's six tiles, each with the critic's guess as an ochre bar as tall as
// the guess. A thin ink outline beside each bar's top shows what the tile is really worth, so "too
// low" can be seen. Symbols: s2 the critic's guess (ochre).
(function () {
  "use strict";
  const f = Core.fmt;

  Byrne.figure("V1", (el) => {
    const cv = B.canvas(el.querySelector(".body"), (W) => (W < 520 ? 210 : 244), (g, W) => {
      const V = Core.world.roughCritic;
      const T = Core.now().truth;
      const narrow = W < 520;
      const tw = Math.min(104, (W - 16) / 6);
      const x0 = (W - tw * 6) / 2;
      const top = 52, full = narrow ? 84 : 116, base = top + full;
      const big = Math.max.apply(null, V.concat(T));
      const bw = Math.min(28, tw * 0.34);
      const h = (v) => (full * Math.max(0, v)) / big;
      // a key: the guess, and the outline of the true worth
      const ky = 14;
      B.bar(x0 + 6, ky - 6, 10, 12, g, "s2");
      B.symAt(g, x0 + 22, ky, "s2", null, "start");
      B.el("rect", { x: x0 + 56.5, y: ky - 5.5, width: 10, height: 11, class: "s-ink s-thin" }, g);
      B.text(x0 + 72, ky + 5, "true worth", "lab", g, "start");
      B.line(x0, base + 0.5, x0 + tw * 6, base + 0.5, "axis", g);
      for (let s = 0; s < 6; s++) {
        const x = x0 + tw * (s + 0.5);
        if (h(V[s]) > 0.5) B.bar(x - bw / 2, base - h(V[s]), bw, h(V[s]), g, "s2:" + s);
        if (h(T[s]) > 0.5) B.el("rect", { x: x - bw / 2 - 4.5, y: base - h(T[s]) + 0.5, width: bw + 9, height: h(T[s]), class: "s-ink s-thin" }, g);
        B.text(x, base + 24, f.f2(V[s]), "num", g);
        B.text(x, base + 44, s === 5 ? "door" : narrow ? String(s) : "tile " + s, "lab", g);
      }
    });
    Live.onChange(cv.redraw);
  });
})();

// F5, one grid added two ways: rows are ladder rungs, columns are surprises (s1, red squares, each
// as large as its share of the credit, a light tint when another row or column is picked out).
// Adding along the rows gives the blend of rungs; adding down the columns gives the fading sum of
// surprises. Both totals are the same credit (s5, black bars).
(function (root) {
  "use strict";
  const f = Core.fmt;

  Byrne.figure("F5", (el) => {
    const host = el.querySelector(".body");
    let m = 0, focusRow = null, stopTween = null;
    // Where things go at width W, with the morph m running from 0 (by rung) to 1 (by surprise).
    // The column sums need a band under the grid; it opens only as the columns come in, so the
    // total always sits just under whatever is drawn above it.
    function geom(W) {
      const narrow = W < 520;
      const cs = Math.min(56, (W - 110) / 9);
      const colStep = cs * (0.95 + 0.5 * m), rowStep = cs * (1.12 - 0.22 * m);
      const x0 = narrow ? 44 : 70, y0 = 34;
      const X = (l) => x0 + l * colStep + cs / 2;
      const Y = (k) => y0 + (k - 1) * rowStep + cs * 0.82; // the foot of row k
      const band = 104 * m;
      const ty = Y(5) + 42 + band;
      return { narrow, cs, colStep, rowStep, x0, X, Y, ty, H: ty + 24 };
    }
    const cv = B.canvas(host, (W) => geom(W).H, (g, W) => {
      const S = Core.now();
      const rw = Core.calc.rungWeights(S.lambda, 5);
      const { narrow, cs, colStep, rowStep, x0, X, Y, ty } = geom(W);
      const mid = (k) => Y(k) - cs * 0.45; // the middle of row k
      for (let l = 0; l < 5; l++) B.text(X(l), 16, l === 0 ? (narrow ? "0" : "own") : "+" + l, "lab", g);
      for (let k = 1; k <= 5; k++) B.text(x0 - 10, mid(k) + 5, (narrow ? "" : "rung ") + k, "lab", g, "end");
      for (let k = 1; k <= 5; k++) {
        for (let l = 0; l < k; l++) {
          const v = rw[k - 1] * Math.pow(S.gamma, l) * S.d[l];
          const side = Math.min(cs * 0.9 * Math.sqrt(Math.max(0, v) / 0.26), cs * 1.1);
          const dim = focusRow && ((focusRow.kind === "row" && focusRow.i !== k) || (focusRow.kind === "col" && focusRow.i !== l));
          B.bar(X(l) - side / 2, mid(k) - side / 2, side, side, g, "s1:" + l, dim ? "t-red" : null);
        }
      }
      const xr = x0 + 4 * cs * 0.95 + cs * 1.4;
      let rowMax = 0;
      for (let k = 1; k <= 5; k++) rowMax = Math.max(rowMax, Core.cell("grr." + k).value);
      // one scale for the row bars and the total, so the pieces of the total match the bars
      const sx = Math.min((W - xr - 60) / Math.max(rowMax, 0.01), (W - x0 - 80) / Math.max(S.A[0], 0.01));
      if (m < 0.5) {
        for (let k = 1; k <= 5; k++) {
          const v = Core.cell("grr." + k).value;
          const on = !focusRow || focusRow.i === k;
          B.bar(xr, mid(k) - 4, v * sx, 8, g, null, on ? "k-black" : "t-ink").setAttribute("opacity", 1 - 2 * m);
          B.text(xr + v * sx + 8, mid(k) + 5, f.f3(v), on ? "num" : "lab", g, "start").setAttribute("opacity", 1 - 2 * m);
          B.hit(g, 0, mid(k) - rowStep / 2, W, rowStep, "r" + k, "Rung " + k + " adds " + f.f3(v), () => pick("row", k));
        }
      } else {
        const yb = Y(5) + 14;
        const sy = 66 / 0.6;
        for (let l = 0; l < 5; l++) {
          const v = Core.cell("grc." + l).value;
          const on = !focusRow || focusRow.i === l;
          B.bar(X(l) - 5, yb, 10, v * sy, g, null, on ? "k-black" : "t-ink").setAttribute("opacity", 2 * m - 1);
          B.text(X(l), yb + v * sy + 18, f.f3(v), on ? "num" : "lab", g).setAttribute("opacity", 2 * m - 1);
          B.hit(g, X(l) - colStep / 2, 24, colStep, yb + 96 - 24, "c" + l, "The surprise " + l + " ahead adds " + f.f3(v), () => pick("col", l));
        }
      }
      // the total, the same both ways: one bar laid end to end from the five pieces of whichever way you add
      const byRow = m < 0.5;
      B.text(x0, ty - 10, byRow ? "together, rung by rung" : "together, surprise by surprise", "lab", g, "start");
      let tx = x0;
      for (let i = 0; i < 5; i++) {
        const v = Core.cell(byRow ? "grr." + (i + 1) : "grc." + i).value;
        const on = !focusRow || focusRow.i === (byRow ? i + 1 : i);
        B.bar(tx, ty, Math.max(0, v * sx - 1.5), 8, g, null, on ? "k-black" : "t-ink");
        tx += v * sx;
      }
      B.text(tx + 10, ty + 9, f.f3(S.A[0]), "num big", g, "start").setAttribute("data-tw", "s5:0");
    });
    function pick(kind, i) {
      if (focusRow && focusRow.kind === kind && focusRow.i === i) return;
      focusRow = { kind, i };
      cv.redraw();
    }
    cv.svg.addEventListener("pointerleave", () => { focusRow = null; cv.redraw(); });
    cv.svg.addEventListener("pointermove", (e) => {
      const h = e.target.closest && e.target.closest(".hit");
      if (h) h.dispatchEvent(new root.MouseEvent("click"));
    });
    // A click morphs the grid; a key press (a click with no detail) changes it at once.
    function to(next, e) {
      if (stopTween) stopTween();
      focusRow = null;
      const from = m, dest = next === "rung" ? 0 : 1;
      stopTween = Live.tween(e && e.detail === 0 ? 0 : 240, (u) => { m = from + (dest - from) * u; cv.redraw(); });
      ctl.rung.setAttribute("aria-pressed", String(next === "rung"));
      ctl.surp.setAttribute("aria-pressed", String(next !== "rung"));
    }
    const ctl = B.controls(host, [
      { id: "rung", label: "add along the rungs", pressed: true, on: (e) => to("rung", e) },
      { id: "surp", label: "add down the surprises", pressed: false, on: (e) => to("surprise", e) },
    ]);
    Live.onChange(cv.redraw);
  });
})(window);

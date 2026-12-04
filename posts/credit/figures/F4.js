// F4, the ladder: for a chosen move, rung k watches k real moves and then takes the critic's word.
// Each rung is drawn as a row of discounted surprises (s1, red pieces), so each rung is plainly
// the one below it plus one more piece, the pieces it shares with the rung below as a light tint.
// The chosen rung is underlined in ink (s5, credit).
(function (root) {
  "use strict";
  const doc = root.document;
  const f = Core.fmt;

  Byrne.figure("F4", (el) => {
    const host = el.querySelector(".body");
    const rowH = 46;
    const cv = B.canvas(host, () => 40 + 5 * rowH + 20, (g, W) => {
      const S = Core.now();
      const t = S.t, n = 5 - t, k = S.k;
      const pl = W < 520 ? 58 : 80, pr = 70;
      const sx = (W - pl - pr) / 2.5;
      B.text(pl, 18, "for move " + t, "lab", g, "start");
      for (let kk = 1; kk <= n; kk++) {
        const y = 40 + (5 - kk) * rowH + 30;
        const on = kk === k;
        B.text(pl - 12, y - 4, (W < 520 ? "" : "rung ") + kk, on ? "lab ink" : "lab", g, "end");
        let x = pl;
        for (let l = 0; l < kk; l++) {
          const p = Math.pow(S.gamma, l) * S.d[t + l];
          const w = Math.max(0, p * sx);
          const cls = on || l === kk - 1 ? "k-red" : "t-red";
          B.bar(x, y - 18, Math.max(0, w - 1.5), 18, g, "s1:" + (t + l), cls);
          x += w;
        }
        if (on) B.line(pl, y + 5, x - 1.5, y + 5, "s-ink", g);
        const v = S.ladder[kk - 1];
        B.text(x + 8, y - 4, f.f3(v), on ? "num" : "lab", g, "start");
        B.hit(g, 0, y - 32, W, rowH - 2, "k" + kk, "Rung " + kk + ", watching " + kk + " moves", () => Core.set({ k: kk }, "F4"));
      }
    });
    const say = doc.createElement("p");
    say.className = "arith";
    host.appendChild(say);
    const pressed = [];
    const ctl = B.controls(host, [{ say: "move" }].concat([0, 1, 2, 3, 4].map((t) => ({ id: "m" + t, label: String(t), pressed: t === 0, on: () => Core.set({ t }, "F4") }))));
    for (let t = 0; t < 5; t++) pressed.push(ctl["m" + t]);
    function words() {
      const S = Core.now();
      const t = S.t, k = S.k;
      const V = Core.world.roughCritic;
      let h = "Rung " + k + " takes " + (k === 1 ? "the payment " : "the payments ");
      for (let l = 0; l < k; l++) h += '<span class="nw">' + B.q("s3", { i: t + l, s: t + l }) + " = " + S.r[t + l] + "</span>" + (l < k - 2 ? ", " : l === k - 2 ? " and " : "");
      h += " for real, then takes the critic's " + '<span class="nw">' + B.q("s2", { i: t + k, s: t + k }) + " = " + f.f2(V[t + k]) + "</span> for the rest.";
      say.innerHTML = h;
      pressed.forEach((b, i) => b.setAttribute("aria-pressed", String(i === t)));
    }
    words();
    Live.onChange(() => { cv.redraw(); words(); });
  });
})(window);

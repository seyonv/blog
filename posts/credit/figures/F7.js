// F7, the sweep: equation (3) run backwards from the last move. Each move's credit (s5, an ink bar)
// is its own surprise (s1, red) on top of a faded copy of the next move's credit.
(function (root) {
  "use strict";
  const doc = root.document;
  const f = Core.fmt;

  Byrne.figure("F7", (el) => {
    const host = el.querySelector(".body");
    let stage = 5, timer = null;
    const cv = B.canvas(host, () => 310, (g, W) => {
      const S = Core.now();
      const C = B.cols(W, 5);
      const dw = Math.min(24, C.w * 0.28);
      const yTri = 86, yBar = 132, sc = 64, bw = Math.min(30, C.w * 0.36);
      const cur = 5 - stage; // the move just worked out (5 means none yet)
      for (let t = 0; t < 5; t++) {
        const x = C.x(t);
        B.text(x, 18, W < 480 ? String(t) : "move " + t, "lab", g);
        const dh = Math.max(0, S.d[t]) * 70;
        B.bar(x - dw / 2, yTri - dh, dw, dh, g, "s1:" + t, t < cur ? "t-red" : null);
        B.text(x, yTri + 20, f.f2(S.d[t]), t < cur ? "lab" : "num", g);
        if (t > cur) {
          const h = S.A[t] * sc;
          B.bar(x - bw / 2, yBar + 12, bw, h, g, "s5:" + t);
          B.text(x, yBar + 12 + h + 20, f.f3(S.A[t]), "num", g);
        } else if (t === cur) {
          // its own surprise, in red, on top of a shrunken copy of the next move's credit.
          // A pale funnel pours the whole of the next bar into that smaller copy.
          const yB = yBar + 12;
          const hd = Math.max(0, S.d[t]) * sc;
          const hc = t < 4 ? S.c * S.A[t + 1] * sc : 0;
          if (t < 4) {
            const xn = C.x(t + 1), hn = S.A[t + 1] * sc;
            const xa = x + bw / 2, xz = xn - bw / 2, mid = (xa + xz) / 2;
            const c0 = yB + hd + 2, c1 = yB + hd + hc;
            B.el("path", { d: "M" + xz + "," + yB + " C" + mid + "," + yB + " " + mid + "," + c0 + " " + xa + "," + c0 +
              " L" + xa + "," + c1 + " C" + mid + "," + c1 + " " + mid + "," + (yB + hn) + " " + xz + "," + (yB + hn) + " Z", class: "t-ink" }, g);
            B.text(mid, yB - 8, "× " + f.f2(S.c), "lab", g);
          }
          B.bar(x - bw / 2, yB, bw, hd, g, "s1:" + t, "k-red");
          if (hc > 0) B.bar(x - bw / 2, yB + hd + 2, bw, hc - 2, g, null, "k-black");
          B.text(x, yB + hd + hc + 22, f.f3(S.A[t]), "num big", g);
        } else {
          B.line(x - bw / 2, yBar + 18.5, x + bw / 2, yBar + 18.5, "guide", g);
        }
      }
      B.line(8, yBar + 11.5, W - 8, yBar + 11.5, "axis", g);
    });
    const say = doc.createElement("p");
    say.className = "arith";
    say.setAttribute("aria-live", "polite");
    host.appendChild(say);
    function words() {
      const S = Core.now();
      const t = 5 - stage;
      if (stage === 0) {
        say.innerHTML = "<span class=\"quiet\">Nothing yet. The sweep starts at the last move.</span>";
      } else if (t === 4) {
        say.innerHTML = B.q("s5", { s: 4, i: 4 }) + " = " + B.q("s1", { s: 4, i: 4 }) + " = " + f.f2(S.d[4]) + ", <span class=\"quiet\">nothing comes after it.</span>";
      } else {
        // the rule in symbols, then the same sum in numbers, as a worked line in a book is set
        say.innerHTML = B.q("s5", { s: t, i: t }) + " = " + B.q("s1", { s: t, i: t }) + " + " + B.q("s6") + B.q("s7") + B.q("s5", { s: t + 1, i: t + 1 }) +
          ' <span class="nw">= ' + f.f2(S.d[t]) + " + " + f.f2(S.c) + " × " + f.f3(S.A[t + 1]) + "</span> " + '<span class="nw">= ' + f.f3(S.A[t]) + "</span>";
      }
      ctl.play.textContent = timer ? "pause" : "play";
      ctl.back.disabled = stage === 0;
      ctl.fwd.disabled = stage === 5;
    }
    function set(s) {
      stage = Math.max(0, Math.min(5, s));
      words();
      cv.redraw();
    }
    function stop() {
      if (timer) root.clearInterval(timer);
      timer = null;
      words();
    }
    const ctl = B.controls(host, [
      { id: "play", label: "play", on: () => {
        if (timer) return stop();
        if (stage === 5) set(0);
        timer = root.setInterval(() => { set(stage + 1); if (stage === 5) stop(); }, 1100);
        words();
      } },
      { id: "back", label: "one back", on: () => { stop(); set(stage - 1); } },
      { id: "fwd", label: "one on", on: () => { stop(); set(stage + 1); } },
      { label: "from the start", on: () => { stop(); set(0); } },
    ]);
    words();
    Live.onChange(() => { words(); cv.redraw(); });
  });
})(window);

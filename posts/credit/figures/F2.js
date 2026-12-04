// F2, the corridor: the recorded episode played move by move, or a fresh random one.
// Symbols: s3 payment (blue), drawn as a coin with its amount on it.
(function (root) {
  "use strict";
  const doc = root.document;

  Byrne.figure("F2", (el) => {
    const host = el.querySelector(".body");
    const rec = Core.episode;
    const recorded = { states: rec.states.slice(), actions: rec.actions.slice(), outcomes: rec.outcomes.slice(), rewards: rec.rewards.slice() };
    let ep = recorded, isRec = true, step = 0, timer = null, seed = 1, agentX = 0, shake = 0;
    const cellW = 50, rowH = 64;

    function perRow(W) {
      return Math.max(5, Math.floor((W - 16) / cellW));
    }
    const cv = B.canvas(host, (W) => 160 + Math.ceil(ep.rewards.length / perRow(W)) * rowH, (g, W) => {
      const tw = Math.min(88, (W - 24) / 6);
      const x0 = (W - tw * 6) / 2;
      const tileX = (s) => x0 + tw * (s + 0.5);
      const floor = 100;
      const reached = ep.states[step];
      const keyTaken = ep.states.slice(0, step + 1).some((s) => s >= 3);
      // the floor: a light rule, cut into six tiles by short ticks, each tile numbered under it
      B.line(x0, floor + 0.5, x0 + tw * 6, floor + 0.5, "axis", g);
      for (let s = 0; s <= 6; s++) B.line(x0 + tw * s + 0.5, floor - 5, x0 + tw * s + 0.5, floor + 5, "axis", g);
      for (let s = 0; s < 6; s++) B.text(tileX(s), floor + 22, String(s), "lab", g);
      // the key, a blue coin until it is picked up
      if (!keyTaken) {
        B.disc(tileX(3), 62, 7, g, null, "k-blue");
        B.text(tileX(3), 88, "key", "lab", g);
      }
      // the door, drawn in outline, and its jar
      B.el("path", { d: "M" + (tileX(5) - 13) + "," + floor + " V" + 40 + " H" + (tileX(5) + 13) + " V" + floor, class: "s-ink" }, g);
      B.el("circle", { cx: tileX(5) + 7, cy: 72, r: 1.6, class: "k-ink" }, g);
      B.text(tileX(5), floor + 42, "jar 0 to 4", "lab", g);
      // the agent: a small ink figure
      const ax = x0 + tw * (agentX + 0.5) + shake;
      if (reached < 5 || step < ep.rewards.length) {
        B.el("circle", { cx: ax, cy: 63, r: 6, class: "k-ink" }, g);
        B.el("polygon", { points: (ax - 8) + "," + floor + " " + (ax + 8) + "," + floor + " " + ax + ",67", class: "k-ink" }, g);
      }
      // the record, one column a move: its number, what happened, and any payment as a blue coin
      const per = perRow(W);
      const rx0 = (W - Math.min(per, ep.rewards.length) * cellW) / 2;
      for (let t = 0; t < ep.rewards.length; t++) {
        const cx = rx0 + cellW * ((t % per) + 0.5);
        const cy = 168 + Math.floor(t / per) * rowH;
        const shown = t < step;
        B.text(cx, cy, String(t), "lab", g);
        if (!shown) {
          B.line(cx - 10, cy + 16.5, cx + 10, cy + 16.5, "axis", g);
          continue;
        }
        const word = ep.actions[t] === "W" ? "wait" : ep.outcomes[t] === "slip" ? "slip" : "step";
        B.text(cx, cy + 21, word, "num", g);
        if (ep.rewards[t] > 0) {
          B.disc(cx, cy + 40, 10, g, isRec ? "s3:" + t : null);
          B.text(cx, cy + 45, String(ep.rewards[t]), "num", g).setAttribute("style", "fill: var(--paper); stroke: none");
        }
        if (t === step - 1) B.line(cx - 14, cy + 56, cx + 14, cy + 56, "s-ink", g);
      }
      g.ownerSVGElement.setAttribute("aria-label", "The corridor, after " + step + " of " + ep.rewards.length + " moves.");
    });

    const say = doc.createElement("p");
    say.className = "readout";
    say.setAttribute("aria-live", "polite");
    host.appendChild(say);
    function words() {
      const n = ep.rewards.length;
      const paid = ep.rewards.slice(0, step).reduce((a, b) => a + b, 0);
      if (step === 0) say.innerHTML = isRec ? "<span class=\"quiet\">The recorded episode, before its first move.</span>" : "<span class=\"quiet\">A fresh episode, number " + (seed - 1) + ", before its first move.</span>";
      else if (step < n) say.innerHTML = "After move " + (step - 1) + ", the agent is on tile " + ep.states[step] + ", and has been paid " + paid + ".";
      else say.innerHTML = "Through the door in " + n + " moves, paid " + paid + " in all" + (isRec ? ". This is the episode the rest of the essay uses." : ".");
    }

    function go(to, animate) {
      to = Math.max(0, Math.min(ep.rewards.length, to));
      const from = ep.states[step];
      const dest = ep.states[to];
      const slipped = to === step + 1 && ep.outcomes[step] === "slip";
      step = to;
      words();
      ctl.play.textContent = timer ? "pause" : step >= ep.rewards.length ? "play again" : "play";
      if (!animate || Live.reduced()) {
        agentX = dest;
        shake = 0;
        cv.redraw();
        return;
      }
      Live.tween(260, (u) => {
        agentX = from + (dest - from) * u;
        shake = slipped ? Math.sin(u * Math.PI * 4) * 5 * (1 - u) : 0;
        cv.redraw();
      });
    }
    function stop() {
      if (timer) root.clearInterval(timer);
      timer = null;
      ctl.play.textContent = step >= ep.rewards.length ? "play again" : "play";
    }
    function play() {
      if (timer) return stop();
      if (step >= ep.rewards.length) go(0, false);
      timer = root.setInterval(() => {
        if (step >= ep.rewards.length) return stop();
        go(step + 1, true);
        if (step >= ep.rewards.length) stop();
      }, Live.reduced() ? 700 : 560);
      ctl.play.textContent = "pause";
    }
    function load(next, rec2) {
      stop();
      ep = next;
      isRec = rec2;
      ctl.rec.disabled = rec2;
      go(0, false);
      cv.redraw();
    }
    const ctl = B.controls(host, [
      { id: "play", label: "play", on: play },
      { label: "one back", on: () => { stop(); go(step - 1, false); } },
      { label: "one on", on: (e) => { stop(); go(step + 1, e.detail !== 0); } },
      { label: "from the start", on: () => { stop(); go(0, false); } },
      { say: "or" },
      { label: "a fresh episode", on: () => load(Core.sim.play(Core.sim.rng(seed++)), false) },
      { id: "rec", label: "the recorded one", on: () => load(recorded, true) },
    ]);
    ctl.rec.disabled = true;
    words();
    cv.redraw();
  });
})(window);

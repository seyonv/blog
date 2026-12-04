// kit.js: the helpers a post's figures draw with, added to B (byrne.js comes first).
// Marks are plain svg rectangles, circles and thin lines; a mark given a twin key ("s1:3") takes the
// colour of that symbol in the post's notation, and lights with its twins in the text. B.symAt sets
// a symbol's letter, as KaTeX set it, inside a figure. B.slider is the dial a reader drags.
(function (root) {
  "use strict";
  const doc = root.document;
  const SVGNS = "http://www.w3.org/2000/svg";
  const B = root.B;

  // The ink class for a mark: the one asked for, else its twin's colour in the notation, else the fallback.
  function ink(tw, cls, fallback) {
    if (cls) return cls;
    const s = tw && B.symbol(String(tw).split(":")[0]);
    return s ? "k-" + s.colour : fallback;
  }

  // ------------------------------------------------------------------ svg helpers
  B.el = function (tag, attrs, parent) {
    const el = doc.createElementNS(SVGNS, tag);
    if (attrs) for (const k in attrs) if (attrs[k] !== undefined && attrs[k] !== null) el.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(el);
    return el;
  };
  B.text = function (x, y, str, cls, parent, anchor) {
    const t = B.el("text", { x, y, class: cls || "", "text-anchor": anchor || "middle" }, parent);
    t.textContent = str;
    return t;
  };
  // A disc: a plain circle, as a dot or a payment's coin.
  B.disc = function (cx, cy, r, parent, tw, cls) {
    return B.el("circle", { cx, cy, r, class: ink(tw, cls, "k-ink") + (tw ? " tw" : ""), "data-tw": tw }, parent);
  };
  B.bar = function (x, y, w, h, parent, tw, cls) {
    return B.el("rect", { x, y, width: Math.max(0, w), height: Math.max(0, h), class: ink(tw, cls, "k-black") + (tw ? " tw" : ""), "data-tw": tw }, parent);
  };
  // A symbol's letter, set by KaTeX, at (x, y) in a figure: anchor "start", "middle" or "end" as for
  // text, y the middle of the letter. o is { s, p, i, n } as for B.q; with i it lights with its twins.
  B.symAt = function (g, x, y, id, o, anchor) {
    o = o || {};
    const w = 160, h = 40;
    anchor = anchor || "middle";
    const left = anchor === "start" ? x : anchor === "end" ? x - w : x - w / 2;
    const fo = B.el("foreignObject", { x: left, y: y - h / 2, width: w, height: h }, g);
    const div = doc.createElement("div");
    div.className = "fsym at-" + anchor;
    div.innerHTML = B.q(id, Object.assign({}, o, { i: undefined }));
    const q = div.firstChild;
    q.removeAttribute("tabindex");
    if (o.i !== undefined && o.i !== null) q.setAttribute("data-tw", id + ":" + o.i);
    fo.appendChild(div);
    return fo;
  };
  // A thin line; cls is "axis" for a light grey rule, or a stroke class such as "s-red".
  B.line = function (x1, y1, x2, y2, cls, parent) {
    return B.el("line", { x1, y1, x2, y2, class: cls || "axis" }, parent);
  };
  B.clear = function (g) {
    while (g.firstChild) g.removeChild(g.firstChild);
  };

  // An svg sized in real pixels to its container, redrawn when the container's width changes.
  B.canvas = function (host, heightFor, draw) {
    const svg = B.el("svg", { role: "img" }, host);
    const g = B.el("g", null, svg);
    let W = 0;
    function size() {
      W = Math.max(300, Math.min(1100, Math.round(host.clientWidth || 600)));
      const H = heightFor(W);
      svg.setAttribute("viewBox", "0 0 " + W + " " + H);
      svg.setAttribute("width", W);
      svg.setAttribute("height", H);
    }
    // Redrawing replaces every element, so remember which one had the keyboard and give it back.
    function redraw() {
      size();
      const a = doc.activeElement;
      const key = a && svg.contains(a) ? a.getAttribute("data-key") : null;
      B.clear(g);
      draw(g, W);
      if (key) {
        const again = g.querySelector('[data-key="' + key + '"]');
        if (again) again.focus({ preventScroll: true });
      }
      B.relight();
    }
    let lastW = -1;
    if (root.ResizeObserver) {
      new root.ResizeObserver(() => {
        if (host.clientWidth === lastW) return;
        lastW = host.clientWidth;
        redraw();
      }).observe(host);
    }
    redraw();
    return { svg, g, redraw, width: () => W };
  };

  // A row of word buttons under a figure.
  B.controls = function (host, items) {
    const row = doc.createElement("div");
    row.className = "ctl";
    const out = {};
    items.forEach((it) => {
      if (it.say) {
        const s = doc.createElement("span");
        s.className = "say";
        s.textContent = it.say;
        row.appendChild(s);
        return;
      }
      const b = doc.createElement("button");
      b.type = "button";
      b.textContent = it.label;
      if (it.pressed !== undefined) b.setAttribute("aria-pressed", String(!!it.pressed));
      b.addEventListener("click", it.on);
      row.appendChild(b);
      if (it.id) out[it.id] = b;
    });
    host.appendChild(row);
    out.row = row;
    return out;
  };

  // ------------------------------------------------------------------ dragging
  // B.drag(el, { start, move, end, key, axis }) and B.toSvg(svg, event) are Live.drag and
  // Live.toSvg when live.js is on the page, and the same small helpers here when it is not.
  // pt is { x, y } in client pixels, plus dx and dy from where the drag began; key gets -1, 0 or 1
  // for each direction (times 10 with Shift) so a handle works without a mouse.
  function drag(el, h) {
    el.style.touchAction = h.axis === "x" ? "pan-y" : h.axis === "y" ? "pan-x" : "none";
    let from = null;
    const point = (e) => ({ x: e.clientX, y: e.clientY, dx: from ? e.clientX - from.x : 0, dy: from ? e.clientY - from.y : 0 });
    el.addEventListener("pointerdown", (e) => {
      if (e.button) return;
      e.preventDefault();
      if (el.focus) el.focus({ preventScroll: true });
      from = { x: e.clientX, y: e.clientY };
      // a pointer that is already gone cannot be captured; the drag then ends where it is
      try { el.setPointerCapture(e.pointerId); } catch (err) { /* nothing to hold on to */ }
      el.classList.add("is-dragging");
      if (h.start) h.start(point(e), e);
    });
    el.addEventListener("pointermove", (e) => {
      if (from && h.move) h.move(point(e), e);
    });
    const release = (e) => {
      if (!from) return;
      const pt = point(e);
      from = null;
      el.classList.remove("is-dragging");
      if (h.end) h.end(pt, e);
    };
    el.addEventListener("pointerup", release);
    el.addEventListener("pointercancel", release);
    el.addEventListener("lostpointercapture", release);
    if (h.key) {
      if (!el.hasAttribute("tabindex")) el.setAttribute("tabindex", "0");
      el.addEventListener("keydown", (e) => {
        const n = e.shiftKey ? 10 : 1;
        const by = { ArrowLeft: [-n, 0], ArrowRight: [n, 0], ArrowUp: [0, -n], ArrowDown: [0, n] }[e.key];
        if (!by) return;
        e.preventDefault();
        h.key(by[0], by[1], e);
      });
    }
  }
  function toSvg(svg, e) {
    const pt = svg.createSVGPoint();
    pt.x = e.clientX !== undefined ? e.clientX : e.x;
    pt.y = e.clientY !== undefined ? e.clientY : e.y;
    return pt.matrixTransform(svg.getScreenCTM().inverse());
  }
  B.drag = (el, h) => (root.Live ? root.Live.drag(el, h) : drag(el, h));
  B.toSvg = (svg, e) => (root.Live ? root.Live.toSvg(svg, e) : toSvg(svg, e));

  // The dial: a thin track with a small round thumb, its value set beside it as a number.
  // Drag along it, or use the keys: arrows step, Shift and an arrow (or Page Up and Down) take
  // ten steps, Home and End go to the ends. opts: { get, set, label, min, max, step, ends, after,
  // reset, format }. get() reads the value, set(v) stores it; label is HTML naming it (a symbol);
  // ends are the words at the two ends of the track; after is HTML set after the track; a double
  // click sets reset, when given. The dial repaints itself after each set; when the value changes
  // from elsewhere, call the paint() it returns. Changes follow the finger, with no tweening.
  let dials = 0;
  B.slider = function (host, opts) {
    const min = opts.min === undefined ? 0 : opts.min, max = opts.max === undefined ? 1 : opts.max;
    const step = opts.step || (max - min) / 100;
    const fmt = opts.format || B.f.f2;
    const ends = opts.ends || [String(min), String(max)];
    const wrap = doc.createElement("div");
    wrap.className = "slider";
    const id = "slider-" + ++dials;
    wrap.innerHTML =
      '<span class="slider-name" id="' + id + '">' + (opts.label || "") + '<span class="slider-val"></span></span>' +
      '<span class="slider-end">' + ends[0] + "</span>" +
      '<span class="slider-track" tabindex="0" role="slider" aria-labelledby="' + id + '" aria-valuemin="' + min + '" aria-valuemax="' + max + '">' +
      '<span class="slider-rail"></span><span class="slider-fill"></span><span class="slider-thumb"></span></span>' +
      '<span class="slider-end">' + ends[1] + "</span>" + (opts.after ? '<span class="slider-after">' + opts.after + "</span>" : "");
    host.appendChild(wrap);
    const track = wrap.querySelector(".slider-track");
    const val = wrap.querySelector(".slider-val");
    const fill = wrap.querySelector(".slider-fill");
    const thumb = wrap.querySelector(".slider-thumb");
    function paint() {
      const v = opts.get();
      const u = Math.max(0, Math.min(1, (v - min) / (max - min)));
      fill.style.width = u * 100 + "%";
      thumb.style.left = u * 100 + "%";
      val.textContent = fmt(v);
      track.setAttribute("aria-valuenow", String(v));
      track.setAttribute("aria-valuetext", opts.valueText ? opts.valueText(v) : fmt(v));
    }
    function set(v) {
      opts.set(Math.max(min, Math.min(max, v)));
      paint();
    }
    function fromPoint(pt) {
      const r = track.getBoundingClientRect();
      set(min + ((pt.x - r.left) / Math.max(1, r.width)) * (max - min));
    }
    B.drag(track, { start: fromPoint, move: fromPoint, axis: "x" });
    track.addEventListener("keydown", (e) => {
      const big = e.shiftKey ? 10 : 1;
      const v = opts.get();
      const to = {
        ArrowRight: v + step * big, ArrowUp: v + step * big, ArrowLeft: v - step * big, ArrowDown: v - step * big,
        PageUp: v + step * 10, PageDown: v - step * 10, Home: min, End: max,
      }[e.key];
      if (to === undefined) return;
      e.preventDefault();
      set(to);
    });
    if (opts.reset !== undefined) track.addEventListener("dblclick", () => set(opts.reset));
    paint();
    return { el: wrap, paint };
  };
  B.dial = B.slider;

  // ------------------------------------------------------------------ layout helpers
  // n columns across a width W, after a gutter of lead on the left for row labels.
  B.cols = function (W, n, pad, lead) {
    pad = pad === undefined ? 12 : pad;
    lead = lead || 0;
    const w = (W - lead - pad * 2) / n;
    return { w, x: (t) => lead + pad + w * (t + 0.5) };
  };
  // A transparent rectangle over part of a figure that a click, Enter or Space acts on.
  B.hit = function (g, x, y, w, h, key, label, on) {
    const r = B.el("rect", { x, y, width: w, height: h, class: "hit", tabindex: "0", role: "button", "aria-label": label, "data-key": key }, g);
    r.addEventListener("click", on);
    r.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        on();
      }
    });
    return r;
  };
})(window);

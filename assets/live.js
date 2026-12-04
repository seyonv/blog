// live.js: the small DOM layer both pages share. It needs core.js loaded first.
//
// It knows nothing about how a page looks. It only makes numbers live:
//
//   Live.bind(scope)        wire every [data-cell] under scope (call again after adding nodes)
//   Live.onChange(fn)       fn(changedKeys) at most once a frame after the state changes
//   Live.drag(el, handlers) pointer and keyboard dragging for a handle in a figure
//   Live.toSvg(svg, event)  an event's position in the svg's own units
//   Live.tween(ms, fn, done) a short eased animation; instant when motion is reduced
//   Live.onVisible(el, fn)  run fn once, the first time el scrolls into view
//   Live.figure(id, fn)     register a figure; Live.mount(scope, ctx) builds each [data-figure]
//   Live.fromUrl()          apply ?gamma=&lambda=&t=&k=&q=&batch= and return all the parameters
//   Live.reduced()          true when the reader asked for less motion
//   Live.askable            false unless a page sets it: then other cells answer clicks with cell:ask
//
// A cell is any element with data-cell="<id>" (see the id list in core.js). It may be an
// HTML element or a MathML one inside a formula. Live keeps its text right and sets:
//
//   class "cell"            on every cell
//   class "is-input"        on gamma and lambda, which the reader can drag or step with arrow keys
//   class "is-askable"      on every other cell, when the page sets Live.askable = true (it then
//                           listens for cell:ask) and the cell does not carry data-quiet
//   class "is-scrubbing"    on an input while it is being dragged (also on <html>)
//
// and sends these events, which bubble:
//
//   cell:change     detail { id, text, prev }       its text changed
//   cell:ask        detail { id, el }               the reader clicked it or pressed Enter on it
//   cell:scrubstart / cell:scrub / cell:scrubend    detail { id, value }
(function (root) {
  "use strict";
  const Core = root.Core;
  const doc = root.document;
  const MATHML = "http://www.w3.org/1998/Math/MathML";
  const motion = root.matchMedia ? root.matchMedia("(prefers-reduced-motion: reduce)") : { matches: false };
  const Live = {};

  Live.reduced = () => motion.matches;
  // A number is only a button when the page has something to say about it.
  Live.askable = false;

  // ---------------------------------------------------------------- change, once a frame
  const changeListeners = new Set();
  let pending = null; // keys changed since the last frame
  let lastSource;
  Core.on((changed, source) => {
    lastSource = source;
    if (!pending) {
      pending = new Set();
      root.requestAnimationFrame(flush);
    }
    changed.forEach((key) => pending.add(key));
  });
  function flush() {
    const keys = Array.from(pending);
    pending = null;
    repaint();
    changeListeners.forEach((fn) => fn(keys, lastSource));
  }
  Live.onChange = function (fn) {
    changeListeners.add(fn);
    return () => changeListeners.delete(fn);
  };

  // ---------------------------------------------------------------- cells
  const cells = new Set();
  const wired = new WeakSet();

  function setText(el, text) {
    if (el.namespaceURI !== MATHML) {
      el.textContent = text;
      return;
    }
    // Inside a formula the text has to sit in a token element, never loose in a row.
    const name = el.localName;
    if (name === "mn" || name === "mtext" || name === "mi") {
      el.textContent = text;
      return;
    }
    const tag = /[A-Za-z]/.test(text) ? "mtext" : "mn";
    let leaf = el.childElementCount === 1 ? el.firstElementChild : null;
    if (!leaf || leaf.localName !== tag) {
      leaf = doc.createElementNS(MATHML, tag);
      el.replaceChildren(leaf);
    }
    leaf.textContent = text;
  }

  // Keep receiving the pointer while it is held, even outside the element.
  // A pointer that is already gone cannot be captured; the drag then simply ends where it is.
  function capture(el, e) {
    try {
      el.setPointerCapture(e.pointerId);
    } catch (err) {
      /* nothing to hold on to */
    }
  }

  function send(el, type, detail) {
    el.dispatchEvent(new root.CustomEvent(type, { bubbles: true, detail }));
  }

  function paint(el, first) {
    const id = el.getAttribute("data-cell");
    const c = Core.cell(id);
    const prev = el.getAttribute("data-text");
    if (c.input) el.setAttribute("aria-valuenow", String(c.value));
    if (prev === c.text) return;
    el.setAttribute("data-text", c.text);
    setText(el, c.text);
    if (first) return;
    send(el, "cell:change", { id, text: c.text, prev });
  }

  function repaint() {
    cells.forEach((el) => {
      if (!el.isConnected) cells.delete(el);
      else paint(el, false);
    });
  }

  function makeAskable(el, id) {
    el.classList.add("is-askable");
    el.setAttribute("tabindex", "0");
    el.setAttribute("role", "button");
    const ask = () => send(el, "cell:ask", { id, el });
    el.addEventListener("click", ask);
    el.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      e.preventDefault();
      ask();
    });
  }

  function makeInput(el, id) {
    const lim = Core.LIMITS[id];
    const name = Core.cell(id).label;
    el.classList.add("is-input");
    el.setAttribute("tabindex", "0");
    el.setAttribute("role", "slider");
    el.setAttribute("aria-label", (id === "gamma" ? "gamma, " : "lambda, ") + name);
    el.setAttribute("aria-valuemin", String(lim.min));
    el.setAttribute("aria-valuemax", String(lim.max));
    el.style.touchAction = "none";
    el.style.userSelect = "none";

    let grip = null;
    el.addEventListener("pointerdown", (e) => {
      if (e.button) return;
      e.preventDefault();
      el.focus({ preventScroll: true });
      grip = { x: e.clientX, value: Core.state[id] };
      capture(el, e);
      el.classList.add("is-scrubbing");
      doc.documentElement.classList.add("is-scrubbing");
      send(el, "cell:scrubstart", { id, value: Core.state[id] });
    });
    el.addEventListener("pointermove", (e) => {
      if (!grip) return;
      // the whole range in 240 pixels, or in 960 with Shift held for fine work
      const perPixel = (lim.max - lim.min) / (e.shiftKey ? 960 : 240);
      Core.set({ [id]: grip.value + (e.clientX - grip.x) * perPixel }, el);
      send(el, "cell:scrub", { id, value: Core.state[id] });
    });
    const release = () => {
      if (!grip) return;
      grip = null;
      el.classList.remove("is-scrubbing");
      doc.documentElement.classList.remove("is-scrubbing");
      send(el, "cell:scrubend", { id, value: Core.state[id] });
    };
    el.addEventListener("pointerup", release);
    el.addEventListener("pointercancel", release);
    el.addEventListener("lostpointercapture", release);
    el.addEventListener("dblclick", () => Core.set({ [id]: Core.defaults[id] }, el));
    el.addEventListener("keydown", (e) => {
      const big = e.shiftKey ? 10 : 1;
      let to = null;
      if (e.key === "ArrowRight" || e.key === "ArrowUp") to = Core.state[id] + lim.step * big;
      else if (e.key === "ArrowLeft" || e.key === "ArrowDown") to = Core.state[id] - lim.step * big;
      else if (e.key === "PageUp") to = Core.state[id] + lim.step * 10;
      else if (e.key === "PageDown") to = Core.state[id] - lim.step * 10;
      else if (e.key === "Home") to = lim.min;
      else if (e.key === "End") to = lim.max;
      if (to === null) return;
      e.preventDefault();
      Core.set({ [id]: to }, el);
    });
  }

  Live.bind = function (scope) {
    (scope || doc).querySelectorAll("[data-cell]").forEach((el) => {
      if (wired.has(el)) return;
      wired.add(el);
      cells.add(el);
      const id = el.getAttribute("data-cell");
      el.classList.add("cell");
      if (Core.cell(id).input) makeInput(el, id);
      else if (Live.askable && !el.hasAttribute("data-quiet")) makeAskable(el, id);
      paint(el, true);
    });
  };

  // ---------------------------------------------------------------- dragging a handle
  // handlers: { start(pt, e), move(pt, e), end(pt, e), key(dx, dy, e), axis: "x" | "y" | undefined }
  // pt is { x, y } in client pixels, plus dx and dy from where the drag began.
  // key gets -1, 0 or 1 for each direction (times 10 with Shift) so a handle works without a mouse.
  Live.drag = function (el, h) {
    el.style.touchAction = h.axis === "x" ? "pan-y" : h.axis === "y" ? "pan-x" : "none";
    let from = null;
    const point = (e) => ({ x: e.clientX, y: e.clientY, dx: from ? e.clientX - from.x : 0, dy: from ? e.clientY - from.y : 0 });
    el.addEventListener("pointerdown", (e) => {
      if (e.button) return;
      e.preventDefault();
      if (el.focus) el.focus({ preventScroll: true });
      from = { x: e.clientX, y: e.clientY };
      capture(el, e);
      el.classList.add("is-dragging");
      doc.documentElement.classList.add("is-dragging");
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
      doc.documentElement.classList.remove("is-dragging");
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
  };

  Live.toSvg = function (svg, e) {
    const pt = svg.createSVGPoint();
    pt.x = e.clientX !== undefined ? e.clientX : e.x;
    pt.y = e.clientY !== undefined ? e.clientY : e.y;
    return pt.matrixTransform(svg.getScreenCTM().inverse());
  };

  // ---------------------------------------------------------------- motion
  const easeOut = (u) => 1 - Math.pow(1 - u, 3);
  // fn(u) is called with u running from 0 to 1. Returns a function that stops it.
  Live.tween = function (ms, fn, done, ease) {
    if (motion.matches || ms <= 0) {
      fn(1);
      if (done) done();
      return () => {};
    }
    const curve = ease || easeOut;
    const t0 = root.performance.now();
    let frame = root.requestAnimationFrame(function tick(now) {
      const u = Math.min(1, (now - t0) / ms);
      fn(curve(u));
      if (u < 1) frame = root.requestAnimationFrame(tick);
      else if (done) done();
    });
    return () => root.cancelAnimationFrame(frame);
  };

  Live.onVisible = function (el, fn, margin) {
    if (!root.IntersectionObserver) {
      fn();
      return;
    }
    const io = new root.IntersectionObserver(
      (entries) => {
        if (!entries.some((en) => en.isIntersecting)) return;
        io.disconnect();
        fn();
      },
      { rootMargin: margin || "0px 0px -15% 0px" }
    );
    io.observe(el);
  };

  // ---------------------------------------------------------------- figures
  // One broken figure must not take the rest of the page down with it, so each is built on its own.
  const figures = {};
  Live.figure = function (id, build) {
    figures[id] = build;
  };
  Live.mount = function (scope, ctx) {
    (scope || doc).querySelectorAll("[data-figure]").forEach((el) => {
      const id = el.getAttribute("data-figure");
      if (el.hasAttribute("data-mounted") || !figures[id]) return;
      el.setAttribute("data-mounted", "");
      try {
        figures[id](el, ctx);
      } catch (err) {
        el.setAttribute("data-figure-error", String((err && err.message) || err));
        root.console.error("figure " + id + " failed", err);
      }
    });
    Live.bind(scope);
  };

  // ---------------------------------------------------------------- deep links
  // ?lambda=0.3&gamma=0.85 opens the page in that state. Other parameters (theme, debug, ...)
  // are returned for the page to use.
  Live.fromUrl = function () {
    const params = new root.URLSearchParams(root.location.search);
    const patch = {};
    ["gamma", "lambda", "q", "t", "k", "batch"].forEach((key) => {
      if (params.has(key) && params.get(key) !== "" && !Number.isNaN(Number(params.get(key)))) patch[key] = Number(params.get(key));
    });
    if (Object.keys(patch).length) Core.set(patch, "url");
    return params;
  };

  root.Live = Live;
})(window);

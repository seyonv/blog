// byrne.js: the run-time layer every post shares. It needs no model.
// It gives the post's coloured symbols to the figures, lights twins, lets a try's answer come up
// gently when a pointer opens it, and mounts the figures.
// kit.js adds the drawing helpers to B; a post's figures register with Byrne.figure(id, fn).
(function (root) {
  "use strict";
  const doc = root.document;
  const B = {};

  // The post's keyed symbols, written by the build: [{ tex, id, colour, name, html }], where html
  // is the symbol as KaTeX set it, in its colour.
  const table = doc.getElementById("symbols");
  const SYMBOLS = table ? JSON.parse(table.textContent) : [];
  const byId = {};
  SYMBOLS.forEach((s) => (byId[s.id] = s));
  B.symbols = SYMBOLS;
  B.symbol = (id) => byId[id];
  B.sym = (id) => (byId[id] ? byId[id].html : "");

  B.f = window.Core ? Core.fmt : { f2: (x) => x.toFixed(2), f3: (x) => x.toFixed(3) };

  // ------------------------------------------------------------------ symbols in words
  const twOf = (id, o) => (o.i !== undefined && o.i !== null ? id + ":" + o.i : id);
  const has = (v) => v !== undefined && v !== null && v !== "";

  // HTML for one symbol in a sentence, a label or a table, keyed by id ("s1").
  // o is { s, p, i, c, n }: a subscript, a superscript, a twin index, a live cell id, a number.
  B.q = function (id, o) {
    o = o || {};
    let h = B.sym(id);
    if (has(o.s)) h += "<sub>" + o.s + "</sub>";
    if (has(o.p)) h += "<sup>" + o.p + "</sup>";
    if (o.c) h += '<span class="n" data-cell="' + o.c + '" data-quiet></span>';
    if (has(o.n)) h += '<span class="n">' + o.n + "</span>";
    const focus = o.i !== undefined && o.i !== null ? ' tabindex="0"' : "";
    return '<span class="q" data-tw="' + twOf(id, o) + '"' + focus + ">" + h + "</span>";
  };

  // The build marks each keyed symbol in the maths with data-q, and data-i when it is a twin.
  // Here each takes the twin key the lighting uses: "s1", or "s1:3" for the twin at index 3.
  function markTwins(scope) {
    scope.querySelectorAll(".katex [data-q]").forEach((el) => {
      if (el.closest(".q, .notation")) return; // B.q lights as a whole; the notation is a list, not a twin
      const i = el.getAttribute("data-i");
      el.setAttribute("data-tw", twOf(el.getAttribute("data-q"), { i }));
      if (i !== null) el.setAttribute("tabindex", "0");
    });
  }

  // ------------------------------------------------------------------ twins
  // A symbol in the text and its counterpart in a figure share data-tw ("s1:3" is symbol s1 at index 3).
  // A bare id ("s1") stands for every symbol of that id. Lighting is kept to one section, plus,
  // for an element marked data-twins="F2", the figure F2 wherever it is (and the other way round).
  // A figure is found by its id, fig-F2, so a table set as a figure (fig-T1) can be a twin too.
  let lit = null; // { key, scopes }
  function scopesOf(el) {
    const scopes = [el.closest("section.prop") || el.closest("section") || doc.body];
    const marked = el.closest("[data-twins]");
    if (marked) {
      const fig = doc.getElementById("fig-" + marked.getAttribute("data-twins"));
      if (fig) scopes.push(fig);
    }
    const fig = el.closest('figure[id^="fig-"]');
    if (fig) doc.querySelectorAll('[data-twins="' + fig.id.slice(4) + '"]').forEach((m) => scopes.push(m));
    return scopes;
  }
  function matches(key, tw) {
    if (!tw) return false;
    if (key === tw) return true;
    return key.indexOf(":") < 0 && tw.split(":")[0] === key;
  }
  function paintLit() {
    doc.querySelectorAll(".is-lit").forEach((el) => el.classList.remove("is-lit"));
    doc.querySelectorAll("svg.lit-some").forEach((el) => el.classList.remove("lit-some"));
    if (!lit) return;
    lit.scopes.forEach((scope) => {
      scope.querySelectorAll("[data-tw]").forEach((el) => {
        if (!matches(lit.key, el.getAttribute("data-tw"))) return;
        el.classList.add("is-lit");
        const svg = el.ownerSVGElement;
        if (svg) svg.classList.add("lit-some");
      });
    });
  }
  B.relight = paintLit;
  function light(el) {
    lit = { key: el.getAttribute("data-tw"), scopes: scopesOf(el) };
    paintLit();
  }
  function unlight() {
    lit = null;
    paintLit();
  }
  const twin = (t) => t && t.closest && t.closest("[data-tw]");
  // Pointing lights twins only with a pointer that hovers; a tap on a phone does not.
  const hover = root.matchMedia ? root.matchMedia("(hover: hover) and (pointer: fine)") : { matches: true };
  doc.addEventListener("pointerover", (e) => {
    const el = hover.matches && twin(e.target);
    if (el) light(el);
  });
  doc.addEventListener("pointerout", (e) => {
    if (twin(e.target) && !twin(e.relatedTarget)) unlight();
  });
  doc.addEventListener("focusin", (e) => {
    const el = twin(e.target);
    if (el) light(el);
  });
  doc.addEventListener("focusout", unlight);

  // ------------------------------------------------------------------ try answers
  // An answer opened with the pointer fades up; opened from the keyboard it is simply there.
  const summaryOf = (e) => e.target.closest && e.target.closest(".try summary");
  doc.addEventListener("pointerdown", (e) => {
    const s = summaryOf(e);
    if (s) s.parentNode.classList.add("by-pointer");
  });
  doc.addEventListener("keydown", (e) => {
    const s = summaryOf(e);
    if (s) s.parentNode.classList.remove("by-pointer");
  });

  // ------------------------------------------------------------------ figures
  // With live.js on the page (a post with a model) figures go through Live. Without it each
  // figure is built the first time it comes near the screen. One broken figure must not take
  // the rest of the page down with it, so each is built on its own.
  const figures = {};
  function build(el) {
    const id = el.getAttribute("data-figure");
    if (el.hasAttribute("data-mounted") || !figures[id]) return;
    el.setAttribute("data-mounted", "");
    try {
      figures[id](el, {});
    } catch (err) {
      el.setAttribute("data-figure-error", String((err && err.message) || err));
      root.console.error("figure " + id + " failed", err);
    }
  }
  const Byrne = {
    figure(id, fn) {
      if (root.Live) root.Live.figure(id, fn);
      else figures[id] = fn;
    },
    mount() {
      if (root.Live) return root.Live.mount(doc, {});
      const els = doc.querySelectorAll("[data-figure]");
      if (!root.IntersectionObserver) return els.forEach(build);
      const io = new root.IntersectionObserver(
        (entries) => entries.forEach((en) => {
          if (!en.isIntersecting) return;
          io.unobserve(en.target);
          build(en.target);
        }),
        { rootMargin: "200px 0px" }
      );
      els.forEach((el) => io.observe(el));
    },
  };

  // ------------------------------------------------------------------ the contents
  // The build writes the contents as a tree of links. Here the list follows the reader: the entry
  // for the deepest heading being read goes to full ink, and so do the sections it sits in; a mark
  // on the rail slides beside it, and the rail fills as the page goes by. Only the section being
  // read shows its subsections, and only the subsection being read shows its own. On a narrow
  // screen a bar at the top names the heading and opens the whole tree in a panel. A heading is
  // being read once it passes a line a quarter of the way down the screen.
  const media = (q, fallback) => (root.matchMedia ? root.matchMedia(q) : { matches: fallback });
  const reduce = media("(prefers-reduced-motion: reduce)", false);
  const wide = media("(min-width: 1280px)", true);

  function contents() {
    const toc = doc.querySelector(".toc");
    const article = doc.querySelector(".article");
    if (!toc || !article) return;
    const list = toc.querySelector(".toc-list");
    const tocIn = toc.querySelector(".toc-in");
    const mark = toc.querySelector(".rail .mark");
    const fill = toc.querySelector(".rail .fill");
    const bar = doc.querySelector(".bar");
    const button = bar.querySelector(".bar-btn");
    const panel = bar.querySelector(".bar-panel");
    const now = bar.querySelector(".bar-now");
    list.querySelectorAll(":scope > ol, :scope > ul").forEach((l) => panel.appendChild(l.cloneNode(true)));
    const panelLinks = Array.prototype.slice.call(panel.querySelectorAll("a"));
    const title = doc.querySelector(".title-page h1");

    // One entry per heading: its link in the margin, its twin in the panel, and the entry it sits under.
    const entries = [];
    toc.querySelectorAll("a").forEach((a, k) => {
      const target = doc.getElementById(a.getAttribute("href").slice(1));
      const head = target && (target.matches("h2, h3, h4") ? target : target.querySelector(":scope > h2, :scope > h3, :scope > h4"));
      if (!head) return;
      head.setAttribute("tabindex", "-1");
      entries.push({ a, p: panelLinks[k], head, li: a.parentNode, up: null });
    });
    if (!entries.length) return;
    entries.forEach((e) => {
      const li = e.li.parentNode.closest("li");
      e.up = entries.find((x) => x.li === li) || null;
    });
    // In the order they come on the page, which the list's order need not be.
    entries.sort((x, y) => (x.head.compareDocumentPosition(y.head) & root.Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
    toc.classList.add("is-live");
    bar.hidden = false;

    // The entries that are open: the one being read and the ones above it. While the pointer is on
    // the list nothing closes, so no entry moves out from under it; it closes when the pointer leaves.
    let pointerIn = false;
    function openTo(chain, first) {
      entries.forEach((e) => {
        const on = chain.indexOf(e) >= 0;
        const was = e.li.classList.contains("is-open");
        e.li.classList.toggle("is-fresh", on && !was && !first);
        if (on || !pointerIn) e.li.classList.toggle("is-open", on);
      });
    }
    function place() {
      const e = entries[active];
      if (!e) return;
      mark.style.height = e.a.offsetHeight + "px";
      mark.style.transform = "translateY(" + (e.a.offsetTop - mark.parentNode.offsetTop) + "px)";
    }

    // Until the observer first reports, the page is still being laid out: nothing animates.
    let active = null, ready = !root.IntersectionObserver;
    function setActive(i) {
      if (i === active) return;
      const first = active === null || !ready;
      active = i;
      const chain = [];
      for (let e = entries[i]; e; e = e.up) chain.push(e);
      entries.forEach((e, j) => {
        [e.a, e.p].forEach((a) => {
          if (j === i) a.setAttribute("aria-current", "true");
          else a.removeAttribute("aria-current");
          a.classList.toggle("is-parent", j !== i && chain.indexOf(e) >= 0);
        });
      });
      openTo(chain, first);
      now.innerHTML = i >= 0 ? entries[i].a.innerHTML : title ? title.textContent : "";
      if (i < 0) return (mark.style.height = "0");
      // The first placing is not animated: the mark is simply there.
      if (first) mark.style.transition = "none";
      place();
      if (first) root.requestAnimationFrame(() => (mark.style.transition = ""));
    }
    tocIn.addEventListener("pointerenter", (e) => {
      if (e.pointerType === "mouse" && hover.matches) pointerIn = true;
    });
    tocIn.addEventListener("pointerleave", () => {
      if (!pointerIn) return;
      pointerIn = false;
      const chain = [];
      for (let e = entries[active]; e; e = e.up) chain.push(e);
      openTo(chain, false);
      place();
    });
    // Each heading is watched against a band that runs from far above the screen down to the line,
    // so a heading is in the band exactly when it has gone above the line, however fast the jump.
    const above = entries.map(() => false);
    function current() {
      let i = above.lastIndexOf(true);
      // At the foot of the page the last headings never reach the line; the lowest one in view counts.
      if (root.innerHeight + root.scrollY >= doc.documentElement.scrollHeight - 2) {
        entries.forEach((e, j) => {
          if (e.head.getBoundingClientRect().top < root.innerHeight) i = j;
        });
      }
      setActive(i);
    }

    // The rail fills from the first section to the end of the page; the contents step aside while
    // a figure wider than the column passes under them.
    let queued = false;
    function onScroll() {
      if (queued) return;
      queued = true;
      root.requestAnimationFrame(() => {
        queued = false;
        const r = article.getBoundingClientRect();
        const from = root.innerHeight * 0.25;
        const p = Math.min(1, Math.max(0, (from - r.top) / Math.max(1, r.height - root.innerHeight + from)));
        fill.style.transform = "scaleY(" + p.toFixed(4) + ")";
        if (root.innerHeight + root.scrollY >= doc.documentElement.scrollHeight - 2) current();
        if (!wide.matches) return;
        const t = tocIn.getBoundingClientRect();
        let covered = false;
        article.querySelectorAll("figure").forEach((f) => {
          const b = f.getBoundingClientRect();
          if (b.left < t.right + 12 && b.bottom > t.top && b.top < t.bottom) covered = true;
        });
        toc.classList.toggle("is-covered", covered);
      });
    }
    root.addEventListener("scroll", onScroll, { passive: true });
    root.addEventListener("resize", () => {
      const i = active;
      active = null;
      setActive(i === null ? -1 : i);
      onScroll();
      showBar();
    });

    if (root.IntersectionObserver) {
      const heads = entries.map((e) => e.head);
      const io = new root.IntersectionObserver((es) => {
        es.forEach((en) => (above[heads.indexOf(en.target)] = en.isIntersecting));
        current();
        ready = true;
      }, { rootMargin: "100000px 0px -75% 0px" });
      heads.forEach((h) => io.observe(h));
    }

    // ---- the bar: shown on a narrow screen once the title has gone by
    let titleInView = true;
    function showBar() {
      const on = !titleInView && !wide.matches;
      bar.classList.toggle("on", on);
      if (!on && !panel.hidden) close(false);
    }
    if (root.IntersectionObserver && title) {
      new root.IntersectionObserver((es) => {
        titleInView = es[es.length - 1].isIntersecting;
        showBar();
      }).observe(doc.querySelector(".title-page"));
    }

    let closing;
    function open() {
      clearTimeout(closing);
      panel.hidden = false;
      button.setAttribute("aria-expanded", "true");
      root.requestAnimationFrame(() => panel.classList.add("on"));
      (entries[active] ? entries[active].p : panelLinks[0]).focus({ preventScroll: true });
    }
    function close(returnFocus) {
      if (panel.hidden) return;
      panel.classList.remove("on");
      button.setAttribute("aria-expanded", "false");
      if (returnFocus) button.focus();
      closing = setTimeout(() => (panel.hidden = true), reduce.matches ? 0 : 180);
    }
    button.addEventListener("click", () => (button.getAttribute("aria-expanded") === "true" ? close(true) : open()));
    doc.addEventListener("keydown", (e) => {
      if (button.getAttribute("aria-expanded") !== "true") return;
      if (e.key === "Escape") return close(true);
      if (e.key !== "Tab") return;
      // While the panel is open, Tab goes round the button and the panel's links.
      const ring = [button].concat(panelLinks);
      const at = ring.indexOf(doc.activeElement);
      const next = at < 0 ? 0 : (at + (e.shiftKey ? -1 : 1) + ring.length) % ring.length;
      e.preventDefault();
      ring[next].focus();
    });
    doc.addEventListener("pointerdown", (e) => {
      if (button.getAttribute("aria-expanded") === "true" && !bar.contains(e.target)) close(bar.contains(doc.activeElement));
    });

    // ---- going to a section: scroll to its heading, put it in the address, and give it focus
    function go(e, j) {
      e.preventDefault();
      close(false);
      const head = entries[j].head;
      head.scrollIntoView({ behavior: reduce.matches ? "auto" : "smooth", block: "start" });
      if (root.history && root.history.replaceState) root.history.replaceState(null, "", entries[j].a.getAttribute("href"));
      head.focus({ preventScroll: true });
    }
    entries.forEach((en, j) => {
      en.a.addEventListener("click", (e) => go(e, j));
      en.p.addEventListener("click", (e) => go(e, j));
    });

    current();
    onScroll();
  }

  // ------------------------------------------------------------------ previews
  // Pointing at a side note's number, a reference or an equation link shows what it points to in
  // a small card: the first after a short wait, the next at once while one is open. Reached by
  // Tab it shows at once. If what it points to is already on the screen, that is marked instead.
  // A tap on a touch screen follows the link as before.
  function previews() {
    const card = doc.createElement("div");
    card.className = "peek";
    card.setAttribute("aria-hidden", "true");
    doc.body.appendChild(card);
    let showing = null, pointed = null, wait, leave, closedAt = 0;

    const targetOf = (a) => {
      const href = a.getAttribute("href") || "";
      return /^#(fn|ref|eq)-/.test(href) ? doc.getElementById(href.slice(1)) : null;
    };
    const triggerOf = (t) => {
      const a = t && t.closest && t.closest('a[href^="#"]');
      return a && !a.closest(".peek, .toc, .bar") && targetOf(a) ? a : null;
    };
    function fillWith(target) {
      const c = target.cloneNode(true);
      [c].concat(Array.prototype.slice.call(c.querySelectorAll("*"))).forEach((el) => {
        el.removeAttribute("id");
        el.removeAttribute("data-tw");
        el.removeAttribute("tabindex");
        if (el.tagName === "A") el.setAttribute("tabindex", "-1");
      });
      const no = c.querySelector(".sn-no");
      if (no) no.remove();
      card.innerHTML = "";
      card.classList.toggle("is-eq", target.classList.contains("eq"));
      if (target.classList.contains("eq")) card.appendChild(c);
      else while (c.firstChild) card.appendChild(c.firstChild);
    }
    function inView(el) {
      const r = el.getBoundingClientRect();
      return r.height > 0 && r.top >= 0 && r.bottom <= root.innerHeight;
    }
    function unpoint() {
      if (pointed) pointed.classList.remove("is-pointed");
      pointed = null;
    }
    function hide() {
      clearTimeout(wait);
      unpoint();
      if (showing === null) return;
      showing = null;
      closedAt = Date.now();
      card.classList.remove("instant");
      card.classList.remove("on");
    }
    function show(a) {
      clearTimeout(wait);
      clearTimeout(leave);
      const target = targetOf(a);
      unpoint();
      if (inView(target)) {
        hide();
        pointed = target;
        target.classList.add("is-pointed");
        return;
      }
      const instant = showing !== null || Date.now() - closedAt < 300;
      showing = a;
      fillWith(target);
      card.classList.toggle("instant", instant);
      card.classList.remove("on");
      card.style.left = "0px";
      card.style.top = "0px";
      const r = a.getBoundingClientRect();
      const w = card.offsetWidth, h = card.offsetHeight;
      const mid = r.left + r.width / 2;
      const left = Math.min(Math.max(16, mid - w / 2), root.innerWidth - w - 16);
      const below = r.bottom + 8 + h <= root.innerHeight || r.top - 8 - h < 0;
      const top = below ? r.bottom + 8 : r.top - 8 - h;
      card.style.left = left + root.scrollX + "px";
      card.style.top = top + root.scrollY + "px";
      card.style.transformOrigin = mid - left + "px " + (below ? "0" : h + "px");
      if (instant) card.classList.add("on");
      else root.requestAnimationFrame(() => root.requestAnimationFrame(() => showing === a && card.classList.add("on")));
    }

    doc.addEventListener("pointerover", (e) => {
      if (e.pointerType !== "mouse" || !hover.matches) return;
      if (card.contains(e.target)) return clearTimeout(leave);
      const a = triggerOf(e.target);
      if (!a) return;
      clearTimeout(leave);
      if (a === showing) return;
      clearTimeout(wait);
      if (showing !== null || Date.now() - closedAt < 300) show(a);
      else wait = setTimeout(() => show(a), 300);
    });
    doc.addEventListener("pointerout", (e) => {
      if (e.pointerType !== "mouse") return;
      if (!triggerOf(e.target) && !card.contains(e.target)) return;
      const to = e.relatedTarget;
      if (to && (card.contains(to) || (showing && showing.contains(to)))) return;
      clearTimeout(wait);
      clearTimeout(leave);
      leave = setTimeout(hide, 120);
    });
    doc.addEventListener("focusin", (e) => {
      const a = triggerOf(e.target);
      if (a && a.matches(":focus-visible")) show(a);
    });
    doc.addEventListener("focusout", (e) => triggerOf(e.target) && hide());
    doc.addEventListener("keydown", (e) => e.key === "Escape" && hide());
    doc.addEventListener("click", (e) => triggerOf(e.target) && hide());
  }

  // ------------------------------------------------------------------ copying
  // A short note above what was clicked, for a moment: "Link copied", "TeX copied".
  let note, noteTimer;
  function say(el, words) {
    if (!note) {
      note = doc.createElement("span");
      note.className = "copied";
      note.setAttribute("role", "status");
      doc.body.appendChild(note);
    }
    note.textContent = words;
    const r = el.getBoundingClientRect();
    note.style.left = r.left + root.scrollX + "px";
    note.style.top = r.top + root.scrollY - note.offsetHeight - 6 + "px";
    note.classList.add("on");
    clearTimeout(noteTimer);
    noteTimer = setTimeout(() => note.classList.remove("on"), 1200);
  }

  // ------------------------------------------------------------------ heading links
  // The "#" beside a heading copies the section's address and says so for a moment. Where the
  // clipboard is refused, the address is still put in the address bar, and it says that instead.
  function headingLinks() {
    doc.addEventListener("click", (e) => {
      const a = e.target.closest && e.target.closest("a.anchor");
      if (!a) return;
      e.preventDefault();
      const hash = a.getAttribute("href");
      if (root.history && root.history.replaceState) root.history.replaceState(null, "", hash);
      const url = root.location.href.split("#")[0] + hash;
      const fail = () => say(a, "The link is in the address bar");
      if (!root.navigator.clipboard) return fail();
      root.navigator.clipboard.writeText(url).then(() => say(a, "Link copied"), fail);
    });
  }

  // ------------------------------------------------------------------ equations as TeX
  // Each display equation in the text gets a small "TeX" in the gutter beside it, shown while the
  // equation is pointed at or the button has the keyboard's focus. It copies the equation's TeX,
  // which the build kept, with each live number as the page shows it now.
  function equationTex() {
    doc.querySelectorAll(".col > .eq[data-tex]").forEach((eq) => {
      const button = doc.createElement("button");
      button.type = "button";
      button.className = "tex-copy";
      button.textContent = "TeX";
      button.setAttribute("aria-label", "Copy this equation as TeX");
      eq.parentNode.insertBefore(button, eq);
      button.addEventListener("click", () => {
        const tex = eq.getAttribute("data-tex").replace(/\\cell\{([^{}]*)\}/g, (whole, id) => {
          const cell = eq.querySelector('[data-cell="' + id + '"]');
          return cell && cell.textContent.trim() ? cell.textContent.trim() : id;
        });
        const fail = () => say(button, "Could not copy");
        if (!root.navigator.clipboard) return fail();
        root.navigator.clipboard.writeText(tex).then(() => say(button, "TeX copied"), fail);
      });
    });
  }

  root.B = B;
  root.Byrne = Byrne;

  doc.addEventListener("DOMContentLoaded", () => {
    markTwins(doc);
    Byrne.mount();
    contents();
    previews();
    headingLinks();
    equationTex();
  });
})(window);

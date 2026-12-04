// post.js: the parts of the credit essay that only this essay has. It fills the two tables from the
// model, keeps the listing's output true, watches the exercises and adds the dock with the two dials.
//
// It runs as soon as it loads, at the foot of the page, before live.js wires the numbers, so what it
// adds here is wired with the rest.
// Symbols: s1 surprise, s2 critic's guess, s3 payment, s5 credit, s6 discount, s7 dial.
(function (root) {
  "use strict";
  const doc = root.document;

  // ------------------------------------------------------------------ tables
  // The markdown gives each table its head and the paragraph after it its caption; the rows come
  // from the model. Each table and its caption are set as a figure.
  function asFigure(table, id) {
    const caption = table.nextElementSibling;
    const fig = doc.createElement("figure");
    fig.className = "fig";
    fig.id = "fig-" + id;
    const wrap = doc.createElement("div");
    wrap.className = "tabwrap";
    table.replaceWith(fig);
    fig.appendChild(wrap);
    wrap.appendChild(table);
    table.id = id;
    table.className = "tab";
    const cap = doc.createElement("figcaption");
    while (caption.firstChild) cap.appendChild(caption.firstChild);
    const lead = cap.firstChild;
    if (lead && lead.nodeName === "EM") lead.className = "lbl";
    caption.remove();
    fig.appendChild(cap);
    const body = doc.createElement("tbody");
    table.appendChild(body);
    return body;
  }
  function tables() {
    const ep = Core.episode;
    let h1 = "";
    for (let t = 0; t < 5; t++) {
      const s = ep.states[t], s1 = ep.states[t + 1];
      h1 += "<tr><td>" + t + "</td><td>" + s + " to " + s1 + "</td>" +
        '<td><span class="q" data-tw="s3:' + t + '"><span data-cell="r.' + t + '" data-quiet></span></span></td>' +
        '<td><span class="q" data-tw="s2:' + s + '"><span data-cell="V.' + s + '" data-quiet></span></span></td>' +
        '<td><span class="q" data-tw="s2:' + s1 + '">' + (s1 === 5 ? "0" : '<span data-cell="V.' + s1 + '" data-quiet></span>') + "</span></td>" +
        '<td><span class="q" data-tw="s1:' + t + '"><span data-cell="d.' + t + '" data-quiet></span></span></td></tr>';
    }
    asFigure(doc.querySelector("#s3 table"), "T1").innerHTML = h1;

    let h2 = "";
    [0, 0.5, 0.8, 0.95, 1].forEach((L) => {
      h2 += "<tr><th>" + L + "</th>";
      for (let t = 0; t < 5; t++) h2 += '<td><span data-cell="A.' + t + "@" + L + '" data-quiet></span></td>';
      h2 += "</tr>";
    });
    h2 += '<tr class="you"><th>yours, ' + B.q("s7", { c: "lambda" }) + "</th>";
    for (let t = 0; t < 5; t++) h2 += '<td><span class="q" data-tw="s5:' + t + '"><span data-cell="A.' + t + '" data-quiet></span></span></td>';
    h2 += "</tr>";
    asFigure(doc.querySelector("#s6 table"), "T2").innerHTML = h2;
  }

  // ------------------------------------------------------------------ the listing
  // The code block is coloured by the symbols' inks, its call takes the live dials, its output line
  // is worked out by the model, and each line hangs under its own indent when a phone wraps it.
  function listing() {
    const code = doc.querySelector("#s8 pre > code");
    const pre = code.parentNode;
    const box = doc.createElement("div");
    box.className = "listing";
    box.id = "listing";
    pre.replaceWith(box);
    box.appendChild(pre);

    const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const INK = { rewards: "v-r", values: "v-V", surprise: "v-d", credit: "v-A", carry: "v-A" };
    let inDoc = false;
    const lines = code.textContent.replace(/\n$/, "").split("\n").map((line) => {
      const lead = line.match(/^ */)[0].length;
      const text = line.slice(lead);
      let html;
      const edge = text.startsWith('"""');
      if (inDoc || edge) {
        html = text ? '<span class="c">' + esc(text) + "</span>" : "";
        if (edge) inDoc = !inDoc;
      } else if (text.startsWith("#")) {
        html = '<span class="c"># </span><span class="out v-A" id="listing-out"></span><span class="c">   (rounded)</span>';
      } else {
        html = esc(text)
          .replace(/\b(rewards|values|surprise|credit|carry)\b/g, (w) => '<span class="' + INK[w] + '">' + w + "</span>")
          .replace("[0, 0, 1, 0, 2]", '<span class="v-r">[0, 0, 1, 0, 2]</span>')
          .replace("[0.1, 0.7, 1.3, 0.8, 1.7, 0.0]", '<span class="v-V">[0.1, 0.7, 1.3, 0.8, 1.7, 0.0]</span>')
          .replace("gamma=0.9, lam=0.8)", 'gamma=<span data-cell="gamma"></span>, lam=<span data-cell="lambda"></span>)');
      }
      return '<span class="ln" style="--i:' + lead + '">' + (html || "​") + "</span>";
    });
    code.innerHTML = lines.join("");

    const out = doc.getElementById("listing-out");
    const pyRound = (v) => {
      const s = String(Math.round(v * 1000) / 1000);
      return s.indexOf(".") < 0 ? s + ".0" : s;
    };
    const paint = () => {
      out.textContent = "[" + Core.now().A.map(pyRound).join(", ") + "]";
    };
    paint();
    Live.onChange(paint);
  }

  // ------------------------------------------------------------------ exercises
  function exercises() {
    const ol = doc.querySelector("#exercises ol");
    ol.classList.add("ex");
    Array.from(ol.children).forEach((li, i) => li.setAttribute("data-ex", String(i + 1)));
    const li = (n) => ol.querySelector('[data-ex="' + n + '"]');
    const done = (n) => li(n).classList.add("is-done");
    li(3).querySelector(".done").insertAdjacentHTML("beforebegin",
      '<label>Your answer <input type="text" inputmode="numeric" aria-label="Moves away" maxlength="3"></label><span class="say-no" aria-live="polite"></span> ');
    li(5).querySelector(".done").insertAdjacentHTML("beforebegin", '<button type="button">Show the answer</button> ');

    const check = () => {
      const S = Core.state;
      if (S.lambda === 0) done(1);
      const at = Core.calc.dialFor(Core.cell("mid").value, 0, S.gamma);
      if (Math.abs(S.lambda - at) < 1e-9) {
        li(2).querySelector(".ex2-at").textContent = Core.fmt.f2(at);
        done(2);
      }
      if (S.q === 1) done(4);
    };
    Live.onChange(check);
    const input = li(3).querySelector("input");
    const say = li(3).querySelector(".say-no");
    input.addEventListener("input", () => {
      const v = input.value.trim();
      if (!v) { say.textContent = ""; return; }
      if (Number(v) === Core.calc.halfDistance(0.9, 0.8)) { say.textContent = ""; done(3); }
      else say.textContent = Number(v) < 3 ? "Not yet. Multiply 0.72 by itself and look again." : "Fewer than that.";
    });
    li(5).querySelector("button").addEventListener("click", (e) => {
      done(5);
      e.target.remove();
    });
  }

  // ------------------------------------------------------------------ the dock
  // A small strip at the foot of the window, with the two dials, shown once the title has gone by.
  function dock() {
    const el = doc.createElement("div");
    el.className = "dock";
    el.id = "dock";
    el.setAttribute("aria-label", "The two dials");
    el.innerHTML = B.q("s6", { c: "gamma" }) + B.q("s7", { c: "lambda" }) +
      '<button type="button" id="reset" hidden>put them back</button>';
    doc.body.appendChild(el);
    const reset = el.querySelector("#reset");
    const title = doc.querySelector(".title-page");
    const show = () => el.classList.toggle("on", title.getBoundingClientRect().bottom < 0);
    root.addEventListener("scroll", show, { passive: true });
    show();
    const moved = () => {
      const S = Core.state, D = Core.defaults;
      reset.hidden = S.gamma === D.gamma && S.lambda === D.lambda;
    };
    reset.addEventListener("click", () => Core.set({ gamma: Core.defaults.gamma, lambda: Core.defaults.lambda }, "reset"));
    Live.onChange(moved);
    moved();
  }

  tables();
  listing();
  exercises();
  dock();
  Live.fromUrl();
})(window);

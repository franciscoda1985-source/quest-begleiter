/* Quest companion. Deliberately has no game logic: it only looks up entries
   by the codes printed in the book. All text goes in via textContent. */
(function () {
  "use strict";

  var quests = [];
  var chapters = [];  // story text that belongs to no quest
  var entries = new Map();
  var problems = [];
  var builtIn = [];   // data shipped with the app (the invented test quest)
  var packs = [];     // [{name, data}] imported on this device
  var audioUrls = [];
  var HEROES = ["Na'ra", "Tharos", "Seigen", "Anari", "Chanra", "Tomoe"];
  // The same buttons on every quest, so they tell nothing about its content.
  var ENCOUNTERS = ["I", "II", "III", "IV", "V"];
  var INTRIGUES = ["I", "II", "III"];
  var ARCS = ["I", "II", "III"];
  var FATE = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
  // Fate tokens differ by letter and colour; "D:rot". A bare letter is an old
  // save from before colours were tracked.
  var FATE_COLOURS = ["lila", "grün", "rot"];
  var FATE_TOKEN = /^[A-Z](:(lila|grün|rot))?$/;
  var LAST_DAY = 13;
  var SECRET_KINDS = { secret: true, ending: true, event: true };
  var path = null;    // the campaign path from an imported pack (or the test data)
  var REF = /\[\[([^\]]+)\]\]/;
  var showEnglish = false;
  var revealed = null; // entry confirmed or navigated to in this page session

  window.QuestData = {
    add: function (data) { builtIn.push(data); }
  };

  /* The invented test data shows only while nothing is imported: once the real
     book is in, the test quest and its test path would only be in the way. */
  function sources() {
    return packs.length ? packs.map(function (p) { return p.data; }) : builtIn;
  }

  function rebuild() {
    quests = []; chapters = []; entries = new Map(); problems = []; path = null;
    sources().forEach(function (data) {
      if (data.path) path = data.path;
      [[quests, data.quests, "Quest"], [chapters, data.chapters, "Kapitel"]].forEach(function (set) {
        (set[1] || []).forEach(function (item) {
          if (set[0].some(function (x) { return x.id === item.id; })) problems.push("Doppelt: " + set[2] + " " + item.id);
          else set[0].push(item);
        });
      });
      Object.keys(data.entries || {}).forEach(function (id) {
        var key = id.toLowerCase();
        if (entries.has(key)) problems.push("Doppelter Eintrag: " + id);
        else entries.set(key, Object.assign({ id: id }, data.entries[id]));
      });
    });
    // packs load in file name order; "order" puts them in book order
    var byOrder = function (a, b) { return (a.order || 9999) - (b.order || 9999); };
    quests.sort(byOrder); chapters.sort(byOrder);
    var errors = document.getElementById("errors");
    errors.textContent = "";
    if (!quests.length) problems.push("Keine Daten geladen.");
    problems.forEach(function (p) { errors.append(el("p", { textContent: p })); });
  }

  function load(key, fallback) {
    try { var v = localStorage.getItem("quest." + key); return v ? JSON.parse(v) : fallback; }
    catch (e) { return fallback; }
  }
  function save(key, value) {
    try { localStorage.setItem("quest." + key, JSON.stringify(value)); } catch (e) { /* private mode */ }
  }

  /* Campaign sheet. Everything is entered by hand; the physical game stays the
     source of truth. Unknown or damaged values fall back to the empty sheet. */
  function cleanCampaign(c) {
    c = c && typeof c === "object" ? c : {};
    var text = function (v) { return typeof v === "string" ? v : ""; };
    var number = function (v, max) { return Number.isInteger(v) && v >= 1 && v <= max ? v : 1; };
    var texts = function (v) { return Array.isArray(v) ? v.filter(function (x) { return typeof x === "string"; }) : []; };
    var items = {};
    HEROES.forEach(function (h) { if (c.items && text(c.items[h])) items[h] = c.items[h]; });
    return { level: number(c.level, 99), day: number(c.day, LAST_DAY), arc: text(c.arc), path: text(c.path),
      current: text(c.current), done: texts(c.done), notes: text(c.notes), items: items,
      fate: texts(c.fate).filter(function (f) { return FATE_TOKEN.test(f); }) };
  }
  function campaign() { return cleanCampaign(load("campaign", {})); }
  function change(edit) { var c = campaign(); edit(c); save("campaign", c); }
  function toggle(list, value, on) {
    var rest = list.filter(function (x) { return x !== value; });
    if (on) rest.push(value);
    return rest;
  }

  function el(tag, props, kids) {
    var node = document.createElement(tag);
    Object.assign(node, props || {});
    (kids || []).forEach(function (k) { if (k) node.append(k); });
    return node;
  }
  /* A tap right after the screen changed was aimed at the old screen (a fast
     double tap lands on whatever button the new card put there): ignore it. */
  var calmUntil = 0;
  function settle() { calmUntil = Date.now() + 450; }
  function button(label, onclick, cls) {
    return el("button", { type: "button", textContent: label, className: cls || "",
      onclick: function (ev) { if (Date.now() < calmUntil) return; if (onclick) onclick(ev); } });
  }
  function heading(text) { return el("h2", { textContent: text }); }
  function row(kids, cls) { return el("div", { className: "row" + (cls ? " " + cls : "") }, kids); }

  function dialog(text, buttons) {
    var d = el("dialog");
    var close = function () { d.close(); d.remove(); };
    d.append(el("p", { textContent: text }), row(buttons.map(function (b) {
      return button(b[0], function () { close(); if (b[1]) b[1](); });
    })));
    d.addEventListener("cancel", function () { d.remove(); });
    document.body.append(d);
    d.showModal();
    settle();
  }
  function ask(text, yesLabel, yes) { dialog(text, [[yesLabel, yes], ["Abbrechen"]]); }
  function tell(text) { dialog(text, [["OK"]]); }

  /* A hidden file input behind an ordinary button. */
  function filePicker(label, accept, onFile) {
    var input = el("input", { type: "file", hidden: true });
    if (accept) input.accept = accept;
    input.onchange = function () {
      var file = input.files[0];
      input.value = "";
      if (file) onFile(file);
    };
    return el("span", {}, [button(label, function () { input.click(); }), input]);
  }

  /* Open an entry. Unknown ids answer the same way everywhere, so a button
     never tells whether something exists before it is pressed. */
  function open(id) {
    var entry = entries.get(id.toLowerCase());
    if (!entry) { tell("Kein Eintrag."); return; }
    var go = function () { revealed = entry.id; location.hash = "e/" + encodeURIComponent(entry.id); };
    if (SECRET_KINDS[entry.kind]) ask("Wirklich aufdecken?", "Ja, anzeigen", go);
    else go();
  }
  function entryButton(label, id) {
    var read = load("read", {})[id.toLowerCase()];
    return button(label, function () { open(id); }, read ? "read" : "");
  }
  function openQuest(id) { location.hash = "q/" + encodeURIComponent(id); }
  function questButton(q, label) {
    // with a path, progress lives only on the path
    var finished = path ? !!playedQuests(pathState())[q.id] : campaign().done.indexOf(q.id) >= 0;
    return button(label || q.label, function () { openQuest(q.id); }, finished ? "read" : "");
  }

  function codeForm() {
    var input = el("input", { type: "text", placeholder: "z. B. A01 oder E02-2", ariaLabel: "Code" });
    var form = el("form", { className: "row" }, [input, el("button", { type: "submit", textContent: "Öffnen" })]);
    form.onsubmit = function (ev) {
      ev.preventDefault();
      var code = input.value.replace(/\s+/g, "");
      if (code) open("sl-" + code);
    };
    return form;
  }

  /* ---- Campaign path ----------------------------------------------------
     The pack's path holds the book's printed choices. The app only offers
     them; the players choose. Steps are stored in order, so undo is exact and
     "played" follows from the steps, never from a second list. */
  var MAX_EVENTS = 20;
  /* which path the loaded content carries; a saved state remembers it */
  function pathKey() { return path ? String(path.id || path.start) : ""; }
  /* A stored or imported path state, cleaned; null when it is not one. */
  function cleanPath(s) {
    if (!s || typeof s !== "object" || !Array.isArray(s.steps)) return null;
    var count = function (v, max) { return Number.isInteger(v) && v >= 0 ? Math.min(v, max) : 0; };
    var steps = [];
    for (var i = 0; i < s.steps.length; i++) {
      var x = s.steps[i];
      if (!x || typeof x.node !== "string" || !x.node) return null;
      var events = count(x.events, MAX_EVENTS);
      var step = { node: x.node, events: events, ticks: count(x.ticks, events), at: typeof x.at === "string" ? x.at : "" };
      ["revisit", "manual", "skipped", "prevDone", "leftOpen"].forEach(function (k) { if (x[k] === true) step[k] = true; });
      steps.push(step);
    }
    var out = { steps: steps, done: s.done === true && steps.length > 0 };
    if (typeof s.pathId === "string" && steps.length) out.pathId = s.pathId;
    return out;
  }
  function pathState() { return cleanPath(load("path", null)) || { steps: [], done: false }; }
  function savePath(s) {
    if (!s.steps.length) delete s.pathId;
    else if (!s.pathId) s.pathId = pathKey();
    save("path", s);
  }
  /* the saved steps belong to another path: the test path, or a pack that was removed */
  function foreign(s) { return s.steps.length > 0 && !!s.pathId && s.pathId !== pathKey(); }
  function pnode(id) { return path && Object.prototype.hasOwnProperty.call(path.nodes, id) ? path.nodes[id] : null; }
  function current(s) { return s.steps.length ? s.steps[s.steps.length - 1] : null; }

  /* quests finished on the path: every step left behind, and the current one
     once done; not a quest left for the deadline, left open by a manual set,
     or passed through on a return */
  function played(s) {
    var out = {};
    s.steps.forEach(function (step, i) {
      var n = pnode(step.node);
      if (!n || n.kind !== "quest" || step.skipped || step.leftOpen) return;
      if (step.revisit && !(n.revisit && n.revisit.replay)) return;
      if (i < s.steps.length - 1 || s.done) out[step.node] = true;
    });
    return out;
  }
  function playedQuests(s) {
    var out = {};
    if (!foreign(s)) Object.keys(played(s)).forEach(function (id) { out[pnode(id).quest] = true; });
    return out;
  }
  function visited(s) {
    var out = {};
    s.steps.forEach(function (step) { out[step.node] = true; });
    return out;
  }
  function nodeTitle(id) {
    var n = pnode(id) || {};
    if (n.title) return n.title;
    var q = quests.find(function (x) { return x.id === n.quest; });
    if (q) return q.label;
    var c = chapters.find(function (x) { return x.id === (n.entry || id); });
    if (c) return c.label;
    var e = entries.get(String(n.entry || id).toLowerCase());
    if (e && e.title) return e.title;
    return n.kind === "end" ? "Ende" : "S. " + (n.page || "?");
  }
  function pageNote(id) { var n = pnode(id); return n && n.page ? "S. " + n.page : ""; }

  /* the printed choices still open from a node */
  function options(id, s) {
    var n = pnode(id), done = played(s), seen = visited(s);
    return (n.next || []).filter(function (c) {
      return (!c.if || seen[c.if]) && (!c.unless || !seen[c.unless]);
    }).map(function (c) {
      var t = pnode(c.to);
      var closed = t && t.kind === "quest" && done[c.to] && !t.repeat;
      return { c: c, closed: !!closed };
    });
  }
  function choiceLabel(c, pool) {
    var bits = [c.label || (pool ? pageNote(c.to) : nodeTitle(c.to))];
    if (!c.label && !pool && pageNote(c.to) && bits[0] !== pageNote(c.to)) bits.push(pageNote(c.to));
    if (c.events) bits.push(c.events + (c.events === 1 ? " Ereignis" : " Ereignisse"));
    return bits.join(" · ");
  }
  function go(s, c, extra) {
    s.steps.push(Object.assign({ node: c.to, events: c.events || 0, ticks: 0, at: new Date().toISOString() }, extra || {}));
    s.done = false;
    savePath(s);
    render();
  }
  /* routes travelled, for chapters that depend on them (p89) */
  function routeKey(s) {
    var r = {};
    s.steps.slice(0, -1).forEach(function (step) { var n = pnode(step.node); if (n && n.route) r[n.route] = true; });
    return Object.keys(r).sort().join("+");
  }

  function pathCard(view) {
    var s = pathState();
    if (!s.steps.length) {
      view.append(heading("Kampagne"), el("p", { className: "meta", textContent: "Der Weg führt Schritt für Schritt durch das Buch." }),
        row([button("Kampagne beginnen", function () {
          go(s, { to: path.start, events: 0 });
        }, "on")]));
      return;
    }
    if (foreign(s)) {
      // never offer undo here: it would delete steps that belong to the other content
      view.append(heading("Kampagne"),
        el("p", { textContent: "Der gespeicherte Weg gehört zu anderen Inhalten als den geladenen (zum Beispiel zum Test-Weg oder zu einer entfernten Inhaltsdatei). Nichts wurde verändert." }),
        el("p", { className: "meta", textContent: "Die passende Inhaltsdatei wieder importieren, dann geht es dort weiter. Oder den Spielstand sichern und hier neu beginnen." }),
        row([button("Spielstand exportieren", exportSave), button("Hier neu beginnen", function () {
          ask("Den gespeicherten Weg löschen und neu beginnen? Vorher exportieren, falls er noch gebraucht wird.", "Löschen", function () {
            savePath({ steps: [], done: false }); render();
          });
        }, "small")]));
      return;
    }
    var step = current(s), n = pnode(step.node);
    if (!n) {
      view.append(heading("Kampagne"),
        el("p", { textContent: "Der aktuelle Schritt fehlt in den geladenen Inhalten (vielleicht wurde die Inhaltsdatei ersetzt)." }),
        el("p", { className: "meta", textContent: "Unter Kampagne → Weg lässt sich die Position von Hand setzen; die bisherigen Schritte bleiben." }),
        row([button("Position setzen", function () { location.hash = "campaign"; }, "on"), button("Spielstand exportieren", exportSave)]),
        row([button("Letzten Schritt zurücknehmen", undoStep, "small")]));
      return;
    }
    var box = el("section", { className: "path" });
    view.append(box);
    box.append(el("p", { className: "meta", textContent: "Jetzt" + (pageNote(step.node) ? " · " + pageNote(step.node) : "") }),
      el("h1", { textContent: nodeTitle(step.node) }));

    if (step.events && !s.done) {
      var ticks = el("div", { className: "row ticks" });
      for (var i = 1; i <= step.events; i++) {
        (function (i) {
          ticks.append(button("Ereignis " + i, function () {
            step.ticks = step.ticks >= i ? i - 1 : i;
            savePath(s); render();
          }, step.ticks >= i ? "on" : ""));
        })(i);
      }
      box.append(heading("Unterwegs"), el("p", { className: "meta",
        textContent: "Je Ereignis eine Ereigniskarte ziehen und die Zeit um 1 vorstellen. Antippen, wenn erledigt." }), ticks);
    }
    if (step.revisit) {
      var rv = n.revisit;
      var note = el("div", { className: "block hint" });
      addText(note, rv ? rv.note : "Hier wurde schon gespielt: nur durchreisen.");
      box.append(note);
    }
    if (n.note) { var nn = el("div", { className: "block hint" }); addText(nn, n.note); box.append(nn); }
    if (n.routes) {
      var key = routeKey(s);
      if (n.routes[key]) box.append(el("div", { className: "block hint", textContent: "Euer bisheriger Weg laut App: " + n.routes[key] + "." }));
    }

    var replay = !step.revisit || (n.revisit && n.revisit.replay);
    if (n.kind === "end") {
      box.append(el("p", { textContent: "Die Kampagne ist abgeschlossen." }));
    } else if (!s.done) {
      if (n.before && !step.skipped) {
        // only the label and page: the target's title could give the ending away
        n.before.forEach(function (b) {
          var where = pageNote(b.to);
          box.append(row([button(b.label + (where ? " → " + where : ""), function () {
            ask(b.label + "?" + (where ? " Dann geht es auf " + where + " weiter." : ""), "Ja", function () {
              step.skipped = true;
              go(s, { to: b.to, events: b.events || 0 });
            });
          })]));
        });
      }
      var main = [];
      if (n.kind === "quest" && replay) {
        var q = quests.find(function (x) { return x.id === n.quest; });
        main.push(q ? questButton(q, "Quest öffnen") : button("Quest öffnen", function () { tell("Kein Eintrag."); }));
      }
      if ((n.kind === "read" || n.kind === "pool") && n.entry) main.push(entryButton(n.kind === "pool" ? "Ablauf lesen" : "Lesen", n.entry));
      var doneLabel = n.kind === "quest" && replay ? "Quest beendet" : n.kind === "pool" ? "Karte gezogen" : "Weiter";
      main.push(button(doneLabel, function () { s.done = true; savePath(s); render(); }, "on"));
      box.append(row(main));
    } else {
      choices(box, s, step, n);
    }
    box.append(row([button("Letzten Schritt zurücknehmen", undoStep, "small")]));
  }

  function choices(box, s, step, n) {
    var list = options(step.node, s);
    var pool = n.kind === "pool";
    if (n.choose) { var ch = el("p"); addText(ch, n.choose); box.append(ch); }
    else box.append(el("p", { textContent: list.length === 1 ? "Weiter:" : "Wohin geht es weiter?" }));
    var open = list.filter(function (o) { return !o.closed; });
    box.append(el("div", { className: "choices" }, list.map(function (o) {
      var label = choiceLabel(o.c, pool);
      var b = button(label + (o.closed ? " (gespielt)" : ""), function () {
        if (open.length === 1) { go(s, o.c); return; }
        ask("Festlegen: " + label + "?", "Festlegen", function () { go(s, o.c); });
      });
      b.disabled = o.closed;
      if (o.c.note) return el("div", {}, [b, el("p", { className: "meta", textContent: o.c.note })]);
      return b;
    })));
    if (!open.length && list.length) box.append(el("p", { className: "meta",
      textContent: "Alle angebotenen Orte sind gespielt. Andere Wege auf der Karte stehen unten." }));
    // a printed place that was played can still be travelled to (only passing through)
    var others = (n.other || []).slice();
    list.forEach(function (o) {
      if (o.closed && !others.some(function (c) { return c.to === o.c.to; })) others.push(o.c);
    });
    if (others.length) {
      var more = el("details", { className: "other" }, [el("summary", { textContent: "Andere Wege auf der Karte" })]);
      more.append(el("p", { className: "meta", textContent: "Gespielte Orte (nur durchreisen) und Wege, die das Buch hier nicht anbietet. Das Regelbuch (S. 9) erlaubt weiterzureisen oder umzukehren; die Ereignisse auf dem Weg gelten trotzdem." }));
      var done = played(s);
      others.forEach(function (c) {
        var t = pnode(c.to);
        var again = !!done[c.to] && !(t && t.repeat);
        var label = choiceLabel(c, false) + (again ? " (gespielt)" : "");
        more.append(row([button(label, function () {
          ask("Abweichen: " + label + "?", "Reisen", function () { go(s, c, again ? { revisit: true } : {}); });
        })]));
      });
      box.append(more);
    }
  }

  /* First tap reopens the current step, the next removes it. A removed step
     restores what it changed: a deadline skip, or a manual set's open quest. */
  function undoStep() {
    var s = pathState();
    if (!s.steps.length || foreign(s)) return;
    var step = current(s);
    var what = s.done ? "„" + nodeTitle(step.node) + "“ wieder als offen markieren?" :
      "Zurück vor „" + nodeTitle(step.node) + "“? Der Schritt wird entfernt.";
    ask(what, "Zurücknehmen", function () {
      if (s.done) s.done = false;
      else {
        var gone = s.steps.pop(), prev = current(s);
        if (gone.manual) {
          s.done = !!gone.prevDone && !!prev;
          if (prev) delete prev.leftOpen;
        } else if (prev && prev.skipped) {
          delete prev.skipped;
          s.done = false;
        } else s.done = !!prev;
      }
      savePath(s);
      render();
    });
  }

  function home(view) {
    if (path) pathCard(view);
    view.append(heading("Geheimes Logbuch / Ereignis"), codeForm());
    var all = el("details", { className: "contents" }, [el("summary", { textContent: "Alle Inhalte (Buchreihenfolge)" })]);
    view.append(all);
    contents(all);
  }

  function contents(view) {
    var acts = [];
    chapters.concat(quests).slice()
      .sort(function (a, b) { return (a.order || 9999) - (b.order || 9999); })
      .forEach(function (item) { if (acts.indexOf(item.act) < 0) acts.push(item.act); });
    var inAct = function (act) { return function (x) { return x.act === act; }; };
    acts.forEach(function (act) {
      view.append(heading(act));
      var story = chapters.filter(inAct(act)).map(function (c) { return entryButton(c.label, c.id); });
      if (story.length) view.append(row(story, "story"));
      var list = quests.filter(inAct(act)).map(function (q) { return questButton(q); });
      if (list.length) view.append(row(list));
    });
  }

  function questScreen(view, id) {
    var q = quests.find(function (x) { return x.id === id; });
    if (!q) { view.append(el("p", { textContent: "Unbekannte Quest." })); return; }
    var p = q.id + "-";
    view.append(el("h1", { textContent: q.label }), el("p", { className: "meta", textContent: q.act }));

    // progress lives on the path: the quest that is the current step can be finished here
    if (path) {
      var s = pathState(), step = current(s), sn = step && !foreign(s) ? pnode(step.node) : null;
      var playingNow = sn && sn.kind === "quest" && sn.quest === q.id && !s.done &&
        (!step.revisit || (sn.revisit && sn.revisit.replay));
      if (playingNow) {
        view.append(row([button("Quest beendet → Weg", function () {
          s.done = true; savePath(s); location.hash = "";
        }, "on")], "marks"));
      } else if (playedQuests(s)[q.id]) {
        view.append(el("p", { className: "meta", textContent: "Auf dem Weg schon gespielt." }));
      }
    }

    view.append(row([
      entryButton("Einleitung", p + "intro"),
      entryButton("Aufbau & Regeln", p + "setup"),
      entryButton("Questende (Bedingungen)", p + "end")
    ]));
    view.append(heading("Begegnung"), row(
      ENCOUNTERS.map(function (n) { return entryButton(n, p + "enc-" + n); }), "tokens"));
    view.append(heading("Intrige"), row(
      INTRIGUES.map(function (n) { return entryButton(n, p + "int-" + n); }), "tokens"));
    view.append(heading("Geheimes Logbuch / Ereignis"), codeForm());
    view.append(heading("Abschluss"), row([entryButton("Quest beendet: Ende", p + "ending")]));
  }

  /* [[A01]] inside a text becomes a button to that Secret Log code,
     [[q:quest-id|Label]] a button to that quest's screen. */
  function addText(node, text) {
    String(text || "").split(new RegExp(REF.source)).forEach(function (piece, i) {
      if (!(i % 2)) { node.append(piece); return; }
      var quest = piece.match(/^q:([^|]+)\|(.+)$/);
      if (!quest) node.append(button(piece, function () { open("sl-" + piece); }, "ref"));
      else node.append(button(quest[2], function () {
        if (quests.some(function (q) { return q.id === quest[1]; })) openQuest(quest[1]);
        else tell("Kein Eintrag.");
      }, "ref"));
    });
  }

  function textOf(block) { return (showEnglish ? block.en : block.de) || ""; }
  function inParty(block) {
    var party = load("party", HEROES);
    return !block.hero || party.indexOf(block.hero) >= 0;
  }

  var BLOCK_LABELS = { condition: "Bedingung", result: "Ergebnis", hint: "Hinweis" };

  function renderBlocks(container, blocks) {
    (blocks || []).filter(inParty).forEach(function (b) {
      var type = b.type || "lore";
      var node = el("div", { className: "block " + type });
      var who = b.hero || b.speaker || BLOCK_LABELS[type];
      if (who) node.append(el("span", { className: "who", textContent: who }));
      addText(node, textOf(b));
      /* "flag": our note on a doubtful printed rule; the text stays as printed */
      if (typeof b.flag === "string" && b.flag) {
        node.classList.add("flagged");
        node.append(el("span", { className: "flag-mark", textContent: " *" }));
        node.append(el("span", { className: "flag", textContent: "* " + b.flag }));
      }
      container.append(node);
    });
  }

  function plain(blocks) {
    return (blocks || []).filter(inParty).map(function (b) {
      return textOf(b).replace(new RegExp(REF.source, "g"), function (all, ref) {
        return ref.replace(/^q:[^|]+\|/, "");
      }) + (typeof b.flag === "string" && b.flag ? " *\n* " + b.flag : "");
    }).join("\n\n");
  }

  function copyRow(getBlocks) {
    var status = el("span", { className: "meta" });
    return row([
      button("Text kopieren", function () {
        var fail = function () { status.textContent = "Kopieren nicht möglich."; };
        if (!navigator.clipboard) { fail(); return; }
        navigator.clipboard.writeText(plain(getBlocks())).then(function () { status.textContent = "Kopiert."; }, fail);
      }),
      status
    ]);
  }

  /* One mp3 per slot: an entry's id, or "entry#part". The file is copied into
     the app, so moving or deleting the original changes nothing. */
  function audioSlot(slot) {
    var box = el("div", { className: "row audio" });
    function attach(file) {
      if (!/^audio\//.test(file.type) && !/\.(mp3|m4a|wav|ogg)$/i.test(file.name)) {
        tell("Das ist keine Audiodatei.");
        return;
      }
      file.arrayBuffer().then(function (bytes) {
        var blob = new Blob([bytes], { type: file.type || "audio/mpeg" });
        return Store.put("audio", slot, { blob: blob, name: file.name });
      }).then(show, function () { tell("Die Datei konnte nicht gespeichert werden."); });
    }
    function show() {
      Store.get("audio", slot).then(function (saved) {
        box.textContent = "";
        if (!saved) { box.append(filePicker("MP3 anhängen", "audio/*,.mp3", attach)); return; }
        var url = URL.createObjectURL(saved.blob);
        audioUrls.push(url);
        box.append(
          el("audio", { controls: true, preload: "metadata", src: url }),
          el("span", { className: "meta", textContent: saved.name }),
          filePicker("Ersetzen", "audio/*,.mp3", attach),
          button("Entfernen", function () {
            ask("MP3 entfernen?", "Entfernen", function () { Store.remove("audio", slot).then(show); });
          })
        );
      }, function () { box.textContent = "Audio ist hier nicht verfügbar."; });
    }
    show();
    return box;
  }

  function entryScreen(view, id) {
    var entry = entries.get(id.toLowerCase());
    if (!entry) { view.append(el("p", { textContent: "Kein Eintrag." })); return; }
    // A reload or a typed address must not reveal a secret by itself.
    if (SECRET_KINDS[entry.kind] && revealed !== entry.id) {
      view.append(el("p", { textContent: "Verdeckter Eintrag." }), button("Aufdecken", function () {
        revealed = entry.id; render();
      }));
      return;
    }
    var read = load("read", {});
    read[entry.id.toLowerCase()] = true;
    save("read", read);

    view.append(el("h1", { textContent: entry.title || entry.id }));
    view.append(row([
      el("span", { className: "meta", textContent: "Buch S. " + entry.page }),
      button(showEnglish ? "Deutsch" : "English original", function () { showEnglish = !showEnglish; render(); })
    ]));
    renderBlocks(view, entry.blocks);
    view.append(copyRow(function () { return entry.blocks; }), audioSlot(entry.id.toLowerCase()));

    (entry.parts || []).forEach(function (part, i) {
      var box = el("div", { className: "part" });
      var label = part.label || "Ergebnis " + (i + 1);
      box.append(button(label + " anzeigen", function () {
        box.textContent = "";
        box.append(heading(label));
        renderBlocks(box, part.blocks);
        box.append(copyRow(function () { return part.blocks; }),
          audioSlot(entry.id.toLowerCase() + "#" + (part.id || i + 1)));
      }));
      view.append(box);
    });
  }

  function field(label, control) {
    return el("label", { className: "field" }, [el("span", { textContent: label }), control]);
  }
  function select(options, value, onpick) {
    var node = el("select", {}, options.map(function (o) { return el("option", { value: o[0], textContent: o[1] }); }));
    node.value = value;
    node.onchange = function () { onpick(node.value); };
    return node;
  }
  function numberInput(value, max, onpick) {
    var node = el("input", { type: "number", min: 1, max: max, value: value, inputMode: "numeric" });
    node.onchange = function () {
      var n = Math.min(max, Math.max(1, Math.round(Number(node.value)) || 1));
      node.value = n;
      onpick(n);
    };
    return node;
  }
  function textArea(value, label, oninput) {
    var node = el("textarea", { value: value, rows: 3, ariaLabel: label, placeholder: label });
    node.oninput = function () { oninput(node.value); };
    return node;
  }

  /* Fate tokens held, as "D:rot". Tap a token to give it back; add one by
     picking the colour, then the letter. */
  function fateSheet(view, c) {
    var held = row([], "fate held");
    if (!c.fate.length) held.append(el("span", { className: "meta", textContent: "Keine." }));
    c.fate.slice().sort().forEach(function (token) {
      var parts = token.split(":"), colour = parts[1] || "";
      var label = parts[0] + (colour ? " " + colour : " (Farbe?)");
      held.append(button(label, function () {
        ask("Schicksal " + label + " abgeben?", "Abgeben", function () {
          change(function (x) { x.fate = x.fate.filter(function (f) { return f !== token; }); });
          render();
        });
      }, "token " + (colour ? "c-" + colour.replace("ü", "ue") : "c-none")));
    });
    var pick = el("div");
    var colours = row(FATE_COLOURS.map(function (colour) {
      return button("+ " + colour, function () {
        pick.textContent = "";
        pick.append(el("p", { className: "meta", textContent: "Buchstabe für " + colour + ":" }), row(FATE.map(function (letter) {
          var token = letter + ":" + colour;
          var b = button(letter, function () {
            change(function (x) { if (x.fate.indexOf(token) < 0) x.fate.push(token); });
            render();
          }, "c-" + colour.replace("ü", "ue"));
          b.disabled = c.fate.indexOf(token) >= 0;
          return b;
        }), "fate"));
      }, "c-" + colour.replace("ü", "ue"));
    }), "fate");
    view.append(held, colours, pick);
  }

  /* The path's history and the way out of a wrong state: undo, or set the
     position by hand (the book stays the source of truth). */
  function pathSheet(view) {
    var s = pathState();
    view.append(heading("Weg"));
    var reset = row([button("Weg ganz zurücksetzen", function () {
      ask("Den ganzen Weg löschen? Schicksalsmarker, Gruppe und Notizen bleiben.", "Löschen", function () {
        savePath({ steps: [], done: false }); render();
      });
    }, "small")]);
    if (foreign(s)) {
      view.append(el("p", { className: "meta", textContent: "Der gespeicherte Weg gehört zu anderen Inhalten als den geladenen." }),
        row([button("Spielstand exportieren", exportSave)]), reset);
      return;
    }
    if (!s.steps.length) view.append(el("p", { className: "meta", textContent: "Noch nicht begonnen." }));
    var list = el("ol", { className: "history" });
    s.steps.forEach(function (step, i) {
      var last = i === s.steps.length - 1;
      var bits = [nodeTitle(step.node), pageNote(step.node)];
      if (step.revisit) bits.push("Rückkehr");
      if (step.manual) bits.push("von Hand gesetzt");
      if (last) bits.push(s.done ? "erledigt" : "jetzt");
      list.append(el("li", { textContent: bits.filter(Boolean).join(" · ") }));
    });
    view.append(list);
    var ids = Object.keys(path.nodes).sort(function (a, b) {
      return (path.nodes[a].page || 0) - (path.nodes[b].page || 0);
    });
    var target = select([["", "Schritt wählen…"]].concat(ids.map(function (id) {
      return [id, pageNote(id) + " · " + nodeTitle(id)];
    })), "", function () {});
    var manual = el("details", {}, [el("summary", { textContent: "Notfall: Position von Hand setzen" })]);
    view.append(row([button("Letzten Schritt zurücknehmen", undoStep)]), manual);
    // the list names every step of the book, so it stays folded away
    manual.append(
      el("p", { className: "meta", textContent: "Falls App und Spiel auseinanderlaufen. Die bisherigen Schritte bleiben." }),
      row([target, button("Hierhin setzen", function () {
        if (!target.value) return;
        ask("Position auf „" + nodeTitle(target.value) + "“ setzen?", "Setzen", function () {
          var st = pathState(), cur = current(st);
          var step = { node: target.value, events: 0, ticks: 0, manual: true, at: new Date().toISOString() };
          // undo restores the step left behind exactly; an unfinished quest stays open
          if (st.done) step.prevDone = true;
          else if (cur) cur.leftOpen = true;
          st.steps.push(step);
          st.done = false;
          savePath(st);
          location.hash = "";
        });
      })]),
      reset);
  }

  function campaignScreen(view) {
    var c = campaign();
    var set = function (key) { return function (v) { change(function (x) { x[key] = v; }); }; };
    var pathField = el("input", { type: "text", value: c.path });
    pathField.oninput = function () { set("path")(pathField.value); };

    view.append(el("h1", { textContent: "Kampagne" }));
    // without a path (old data) the sheet keeps its hand-entered fields
    if (!path) {
      view.append(
        field("Akt", select([["", "–"]].concat(ARCS.map(function (a) { return [a, "Akt " + a]; })), c.arc, set("arc"))),
        field("Weg", pathField),
        field("Aktuelle Quest", select([["", "–"]].concat(quests.map(function (q) {
          return [q.id, q.act + ", " + q.label];
        })), c.current, set("current"))));
    }
    view.append(
      field("Mondtag (1–" + LAST_DAY + ")", numberInput(c.day, LAST_DAY, set("day"))),
      field("Heldenstufe", numberInput(c.level, 99, set("level"))));

    view.append(heading("Schicksalsmarker der Gruppe"));
    fateSheet(view, c);

    view.append(heading("Helden in der Gruppe"),
      el("p", { className: "meta", textContent: "Textzeilen anderer Helden werden ausgeblendet." }));
    var party = load("party", HEROES).slice();
    HEROES.forEach(function (hero) {
      var cb = el("input", { type: "checkbox", checked: party.indexOf(hero) >= 0 });
      var items = textArea(c.items[hero] || "", hero + ": Gegenstände & Upgrades", function (v) {
        change(function (x) { x.items[hero] = v; });
      });
      items.hidden = !cb.checked;
      cb.onchange = function () {
        party = toggle(party, hero, cb.checked);
        items.hidden = !cb.checked;
        save("party", party);
      };
      view.append(el("label", { className: "hero" }, [cb, " " + hero]), items);
    });

    view.append(heading("Notizen"), textArea(c.notes, "Notizen", set("notes")));

    if (path) pathSheet(view);
    else {
      view.append(heading("Beendete Quests"));
      quests.forEach(function (q) {
        var cb = el("input", { type: "checkbox", checked: c.done.indexOf(q.id) >= 0 });
        cb.onchange = function () { change(function (x) { x.done = toggle(x.done, q.id, cb.checked); }); };
        view.append(el("label", { className: "hero" }, [cb, " " + q.act + ", " + q.label]));
      });
    }

    view.append(heading("Gelesen-Markierungen"),
      button("Alle zurücksetzen", function () { save("read", {}); render(); }));
  }

  /* Accepts a .json pack, or the same wrapped in QuestData.add(...); as the
     app's own data file is. Nothing from the file is ever executed. */
  function parsePack(text) {
    var body = text.replace(/^﻿/, "").trim();
    if (body.indexOf("QuestData.add(") === 0) body = body.slice(body.indexOf("(") + 1, body.lastIndexOf(")"));
    var data = JSON.parse(body);
    var isText = function (v) { return typeof v === "string" && v !== ""; };
    var okBlocks = function (list) {
      return Array.isArray(list) && list.every(function (b) { return b && isText(b.de); });
    };
    var okList = function (list) {
      return Array.isArray(list) && list.every(function (x) { return x && isText(x.id) && isText(x.act) && isText(x.label); });
    };
    var okPath = function (p) {
      var own = function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); };
      if (!p || typeof p !== "object" || !p.nodes || typeof p.nodes !== "object" || !isText(p.start) || !own(p.nodes, p.start)) return false;
      var kinds = { read: true, quest: true, pool: true, end: true };
      var opt = function (v) { return v === undefined || typeof v === "string"; };
      var okMoves = function (list) {
        return list === undefined || (Array.isArray(list) && list.every(function (c) {
          return c && isText(c.to) && own(p.nodes, c.to) && opt(c.label) && opt(c.note) && opt(c.if) && opt(c.unless) &&
            (c.events === undefined || (Number.isInteger(c.events) && c.events >= 0 && c.events <= MAX_EVENTS));
        }));
      };
      var okRoutes = function (r) {
        return r === undefined || (r && typeof r === "object" && Object.keys(r).every(function (k) { return typeof r[k] === "string"; }));
      };
      return opt(p.id) && Object.keys(p.nodes).every(function (id) {
        var n = p.nodes[id];
        return n && kinds[n.kind] && Array.isArray(n.next) && okMoves(n.next) && okMoves(n.before) && okMoves(n.other) &&
          (n.kind !== "quest" || isText(n.quest)) && opt(n.quest) && opt(n.entry) && opt(n.title) && opt(n.note) &&
          opt(n.choose) && opt(n.route) && okRoutes(n.routes) && (n.page === undefined || Number.isInteger(n.page)) &&
          (n.revisit === undefined || (n.revisit && typeof n.revisit === "object" && opt(n.revisit.note)));
      });
    };
    var ok = data && okList(data.quests) && (data.chapters === undefined || okList(data.chapters)) &&
      (data.path === undefined || okPath(data.path)) &&
      data.entries && typeof data.entries === "object" &&
      Object.keys(data.entries).every(function (id) {
        var e = data.entries[id];
        return e && isText(e.kind) && okBlocks(e.blocks || []) &&
          (e.parts === undefined || (Array.isArray(e.parts) && e.parts.every(function (p) { return p && okBlocks(p.blocks); })));
      });
    if (!ok) throw new Error("format");
    return data;
  }

  /* Ids already used by the other imported packs (the test data steps aside
     once anything is imported). Several packs may add to the same act, but not
     repeat a quest, chapter, entry or the campaign path. */
  function clashes(name, data) {
    var ids = function (d) {
      return (d.quests || []).map(function (q) { return "q:" + q.id; })
        .concat((d.chapters || []).map(function (c) { return "c:" + c.id; }))
        .concat(Object.keys(d.entries || {}).map(function (id) { return "e:" + id.toLowerCase(); }))
        .concat(d.path ? ["path"] : []);
    };
    var used = new Set();
    packs.filter(function (p) { return p.name !== name; }).map(function (p) { return p.data; })
      .forEach(function (d) { ids(d).forEach(function (id) { used.add(id); }); });
    return ids(data).filter(function (id) { return used.has(id); }).length;
  }

  function importPack(file) {
    file.text().then(function (text) {
      var data;
      try { data = parsePack(text); }
      catch (e) { tell("Keine gültige Inhaltsdatei. Nichts geändert."); return; }
      var count = clashes(file.name, data);
      if (count) { tell(count + " Kennungen sind schon vergeben. Nichts geändert."); return; }
      return Store.put("packs", file.name, data).then(loadPacks).then(function () {
        render();
        tell("Importiert: " + data.quests.length + " Quests, " + Object.keys(data.entries).length + " Einträge" +
          (data.path ? ", Kampagnenweg." : "."));
      });
    }).catch(function () { tell("Die Datei konnte nicht gespeichert werden."); });
  }

  function loadPacks() {
    return Store.keys("packs").then(function (names) {
      return Promise.all(names.map(function (name) {
        return Store.get("packs", name).then(function (data) { return { name: name, data: data }; });
      }));
    }).then(function (found) { packs = found; rebuild(); });
  }

  function exportSave() {
    var state = { app: "quest-companion", version: 3, exported: new Date().toISOString(),
      party: load("party", HEROES), read: load("read", {}), campaign: campaign(), path: pathState() };
    var url = URL.createObjectURL(new Blob([JSON.stringify(state, null, 1)], { type: "application/json" }));
    var link = el("a", { href: url, download: "spielstand-" + state.exported.slice(0, 10) + ".json" });
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 10000);
  }

  function importSave(file) {
    file.text().then(function (text) {
      var s;
      try { s = JSON.parse(text); } catch (e) { s = null; }
      // a version 3 file must carry a sound path, or nothing is taken from it
      var newPath = s && s.version >= 3 ? cleanPath(s.path) : null;
      if (!s || s.app !== "quest-companion" || [1, 2, 3].indexOf(s.version) < 0 || !Array.isArray(s.party) ||
          !s.read || typeof s.read !== "object" || Array.isArray(s.read) || (s.version >= 3 && !newPath)) {
        tell("Kein gültiger Spielstand. Nichts geändert.");
        return;
      }
      ask("Aktuellen Spielstand mit dem vom " + String(s.exported).slice(0, 10) + " überschreiben?",
        "Überschreiben", function () {
          save("party", s.party.filter(function (h) { return HEROES.indexOf(h) >= 0; }));
          save("read", s.read);
          // a version 1 file has no campaign sheet: keep the one on this device
          if (s.version >= 2) save("campaign", cleanCampaign(s.campaign));
          // only version 3 carries the path; an older file keeps this device's path
          if (newPath) save("path", newPath);
          render();
          tell("Spielstand geladen.");
        });
    }).catch(function () { tell("Die Datei konnte nicht gelesen werden. Nichts geändert."); });
  }

  function dataScreen(view) {
    view.append(el("h1", { textContent: "Daten" }), heading("Inhalte"));
    view.append(el("p", { className: "meta", textContent: packs.length ?
      "Die Test-Quest ist ausgeblendet, solange Inhalte importiert sind." : "Nur die Test-Quest. Noch nichts importiert." }));
    packs.forEach(function (pack) {
      view.append(row([
        el("span", { textContent: pack.name + " (" + Object.keys(pack.data.entries).length + " Einträge)" }),
        button("Entfernen", function () {
          ask("Inhalt " + pack.name + " entfernen?", "Entfernen", function () {
            Store.remove("packs", pack.name).then(loadPacks).then(render);
          });
        })
      ]));
    });
    var actions = [filePicker("Inhaltsdatei importieren", "", importPack)];
    // a bundle repeats ids of single packs, so it needs a clean slate
    if (packs.length > 1) actions.push(button("Alle Inhalte entfernen", function () {
      ask("Alle " + packs.length + " Inhaltsdateien entfernen? Spielstand und MP3s bleiben.", "Entfernen", function () {
        Promise.all(packs.map(function (p) { return Store.remove("packs", p.name); })).then(loadPacks).then(render);
      });
    }));
    view.append(row(actions));

    view.append(heading("Spielstand"), row([
      button("Exportieren", exportSave),
      filePicker("Importieren", "", importSave)
    ]));

    var audio = el("p", { className: "meta" });
    var storage = el("p", { className: "meta" });
    view.append(heading("Speicher"), audio, storage);
    Store.keys("audio").then(function (keys) {
      audio.textContent = keys.length + " MP3s angehängt. Sie sind nicht im Spielstand enthalten: Originale aufbewahren.";
    }, function () { audio.textContent = "Speicher ist hier nicht verfügbar."; });
    if (navigator.storage && navigator.storage.persisted) {
      navigator.storage.persisted().then(function (yes) {
        storage.textContent = yes ? "Dauerhafter Speicher: ja." :
          "Dauerhafter Speicher: nicht zugesagt. App zum Startbildschirm hinzufügen und Spielstand exportieren.";
      });
    }
  }

  function render() {
    settle();
    var view = document.getElementById("view");
    view.textContent = "";
    audioUrls.forEach(function (url) { URL.revokeObjectURL(url); });
    audioUrls = [];
    var m = location.hash.slice(1).match(/^([^/]*)\/?(.*)$/);
    var arg = decodeURIComponent(m[2]);
    if (m[1] === "q") questScreen(view, arg);
    else if (m[1] === "e") entryScreen(view, arg);
    else if (m[1] === "campaign") campaignScreen(view);
    else if (m[1] === "data") dataScreen(view);
    else home(view);
    window.scrollTo(0, 0);
  }

  window.QuestApp = {
    start: function () {
      document.getElementById("back").onclick = function () { history.back(); };
      window.addEventListener("hashchange", function () { showEnglish = false; render(); });
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
      loadPacks().catch(function () {
        rebuild();
        document.getElementById("errors").append(
          el("p", { textContent: "Speicher nicht verfügbar: importierte Inhalte fehlen." }));
      }).then(render);
      if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) {
        navigator.serviceWorker.register("sw.js");
      }
    }
  };
})();

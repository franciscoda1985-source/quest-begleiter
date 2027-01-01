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
  var FATE_COLOURS = ["lila", "grün", "rot"];   // stored names, kept for old saves
  var COLOUR_NAMES = { lila: "purple", "grün": "green", rot: "red" };
  function colourName(c) { return COLOUR_NAMES[c] || c; }
  var FATE_TOKEN = /^[A-Z](:(lila|grün|rot))?$/;
  var LAST_DAY = 13;
  /* Moon Dial: one counter of Time Periods. 0 = not set yet (the book sets
     it to Day 1 at Dawn after the first arc); then Midnight, Dawn, Daylight,
     Dusk, and the day counts up on reaching Midnight. Room for one day past
     the deadline. */
  var PERIODS = ["Midnight", "Dawn", "Daylight", "Dusk"];
  var LAST_TICK = (LAST_DAY + 1) * 4 - 1;
  function dial(tick) {
    return tick ? { day: Math.floor(tick / 4) + 1, period: PERIODS[tick % 4] } : null;
  }
  function dialText(tick) {
    var d = dial(tick);
    return d ? "Day " + d.day + " · " + d.period : "not set yet";
  }
  var SECRET_KINDS = { secret: true, ending: true, event: true };
  var path = null;    // the campaign path from an imported pack (or the test data)
  var REF = /\[\[([^\]]+)\]\]/;
  /* The app itself (menus, labels, buttons) is English. The book's text,
     story, rules, setup and hints alike, and the Rules tab follow one
     language switch: German by default, kept across entries and visits. */
  var revealed = null; // entry confirmed or navigated to in this page session
  /* The rules base (Rules tab): from the imported content file, searched in
     both languages by rules.js; shown in the language of the switch. */
  var rules = null, rulesIdx = null, rulesQuery = "", rulesLinks = {};

  window.QuestData = {
    add: function (data) { builtIn.push(data); }
  };

  /* The invented test data shows only while nothing is imported: once the real
     book is in, the test quest and its test path would only be in the way. */
  function sources() {
    return packs.length ? packs.map(function (p) { return p.data; }) : builtIn;
  }

  function rebuild() {
    quests = []; chapters = []; entries = new Map(); problems = []; path = null; rules = null;
    sources().forEach(function (data) {
      if (data.path) path = data.path;
      if (data.rules) rules = data.rules;
      [[quests, data.quests, "Quest"], [chapters, data.chapters, "Chapter"]].forEach(function (set) {
        (set[1] || []).forEach(function (item) {
          if (set[0].some(function (x) { return x.id === item.id; })) problems.push("Twice: " + set[2] + " " + item.id);
          else set[0].push(item);
        });
      });
      Object.keys(data.entries || {}).forEach(function (id) {
        var key = id.toLowerCase();
        if (entries.has(key)) problems.push("Entry twice: " + id);
        else entries.set(key, Object.assign({ id: id }, data.entries[id]));
      });
    });
    // packs load in file name order; "order" puts them in book order
    var byOrder = function (a, b) { return (a.order || 9999) - (b.order || 9999); };
    quests.sort(byOrder); chapters.sort(byOrder);
    findReveals();
    rulesIdx = rules && window.QuestRules ? QuestRules.index(rules) : null;
    rulesLinks = {};
    var errors = document.getElementById("errors");
    errors.textContent = "";
    if (!quests.length) problems.push("No data loaded.");
    problems.forEach(function (p) { errors.append(el("p", { textContent: p })); });
  }

  /* ---- Which encounters and intrigues the table knows of ----------------
     A quest shows the Encounter and Intrigue tokens of its setup checklist.
     A later one appears once a text that names it has been read: an
     encounter, an intrigue, a Secret Log entry reached from the quest, or a
     result that was opened. Never a count of what is still to come. Without a
     checklist (older content) every existing one shows. */
  var reveals = {};   // quest id -> { start: {tok: true}, by: {tok: [read keys]} } or null
  var TOKEN_RE = /\b(Encounter|Intrigue)s?\s+((?:IV|V|I{1,3})\b(?:\s*(?:,|and|or|&)\s*(?:IV|V|I{1,3})\b)*)/g;
  function tokensIn(text) {
    var out = [];
    String(text || "").replace(TOKEN_RE, function (all, kind, nums) {
      nums.replace(/IV|V|I{1,3}/g, function (n) { out.push((kind === "Encounter" ? "enc-" : "int-") + n); });
    });
    return out;
  }
  function linksOf(entry) {
    var out = [];
    var scan = function (blocks) { (blocks || []).forEach(function (b) {
      String(b.de || "").replace(/\[\[(?!q:)([^\]]+)\]\]/g, function (all, code) { out.push("sl-" + code.toLowerCase()); });
    }); };
    scan(entry.blocks);
    (entry.parts || []).forEach(function (p) { scan(p.blocks); });
    return out;
  }
  function findReveals() {
    reveals = {};
    quests.forEach(function (q) {
      var p = q.id.toLowerCase() + "-";
      var setup = entries.get(p + "setup");
      var kit = setup && (setup.blocks || []).filter(function (b) { return b.type === "kit" && b.kit; })[0];
      if (!kit) { reveals[q.id] = null; return; }
      var r = { start: {}, by: {} };
      (kit.kit.tokens || []).forEach(function (t) { tokensIn(t.en).forEach(function (k) { r.start[k] = true; }); });
      // the quest's own encounters and intrigues, and the Secret Log reached from any of its entries
      var sources = [], seen = {};
      entries.forEach(function (e, key) {
        if (key.indexOf(p) !== 0) return;
        if (/-(enc|int)-/.test(key)) sources.push(key);
        linksOf(e).forEach(function (l) { if (!seen[l]) { seen[l] = true; } });
      });
      var todo = Object.keys(seen);
      while (todo.length) {
        var l = todo.pop(), e = entries.get(l);
        if (!e) continue;
        sources.push(l);
        linksOf(e).forEach(function (m) { if (!seen[m]) { seen[m] = true; todo.push(m); } });
      }
      var note = function (blocks, readKey, own) {
        (blocks || []).forEach(function (b) {
          tokensIn(b.en).forEach(function (k) {
            if ((p + k).toLowerCase() === own) return;
            (r.by[k] = r.by[k] || []).push(readKey);
          });
        });
      };
      sources.forEach(function (key) {
        var e = entries.get(key);
        note(e.blocks, key, key);
        (e.parts || []).forEach(function (part, i) { note(part.blocks, key + "#" + (part.id || i + 1), key); });
      });
      reveals[q.id] = r;
    });
  }
  /* shown on the quest screen: the setup's tokens, and those a read text named */
  function known(q, tok) {
    var r = reveals[q.id];
    if (!entries.has((q.id + "-" + tok).toLowerCase())) return false;
    if (!r) return true;
    if (r.start[tok]) return true;
    var read = load("read", {});
    if (read[(q.id + "-" + tok).toLowerCase()]) return true;   // opened before, e.g. through the fallback
    return (r.by[tok] || []).some(function (key) { return read[key]; });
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
    // older saves kept only a day (1 by default, before the dial was set)
    var tick = Number.isInteger(c.tick) && c.tick >= 0 && c.tick <= LAST_TICK ? c.tick
      : Number.isInteger(c.day) && c.day > 1 && c.day <= LAST_DAY ? (c.day - 1) * 4 + 1 : 0;
    return { level: number(c.level, 99), tick: tick, arc: text(c.arc), path: text(c.path),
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
  function card(kids, cls) { return el("section", { className: "card" + (cls ? " " + cls : "") }, kids); }
  function setTitle(text) { var t = document.getElementById("title"); if (t) t.textContent = text; }
  /* what an entry is, in a word; shown above its title */
  var KIND_LABELS = { intro: "Introduction", setup: "Setup", rules: "Quest End", encounter: "Encounter",
    intrigue: "Intrigue", ending: "Ending", secret: "Secret Log", event: "Event", story: "Chapter" };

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
  function ask(text, yesLabel, yes) { dialog(text, [[yesLabel, yes], ["Cancel"]]); }
  function tell(text) { dialog(text, [["OK"]]); }

  /* A hidden file input behind an ordinary button. With "multiple" the
     handler gets every picked file as an array. */
  function filePicker(label, accept, onFile, multiple) {
    var input = el("input", { type: "file", hidden: true });
    if (accept) input.accept = accept;
    if (multiple) input.multiple = true;
    input.onchange = function () {
      var files = Array.prototype.slice.call(input.files || []);
      input.value = "";
      if (files.length) onFile(multiple ? files : files[0]);
    };
    return el("span", {}, [button(label, function () { input.click(); }), input]);
  }

  /* Open an entry. Unknown ids answer the same way everywhere, so a button
     never tells whether something exists before it is pressed. */
  function open(id) {
    var entry = entries.get(id.toLowerCase());
    if (!entry) { tell("No entry."); return; }
    var go = function () { revealed = entry.id; location.hash = "e/" + encodeURIComponent(entry.id); };
    if (SECRET_KINDS[entry.kind]) ask("Really reveal it?", "Yes, show it", go);
    else go();
  }
  function entryButton(label, id) {
    var read = load("read", {})[id.toLowerCase()];
    return button(label, function () { open(id); }, read ? "read" : "");
  }
  function openQuest(id) { location.hash = "q/" + encodeURIComponent(id); }

  /* ---- The way up --------------------------------------------------------
     The arrow at the top goes one level up, not one step back: from a quest's
     text to its quest, from a quest to Now. A text that belongs to no quest
     (Secret Log, Event, chapter) goes up to the screen it was opened from. */
  var base = null;     // {hash, label}: the last quest or tab screen shown
  var up = null;       // where the arrow leads from the screen in front
  var TAB_LABELS = { "": "Now", code: "Code", rules: "Rules", campaign: "Campaign", data: "Data" };
  function questLabel(id) {
    var q = quests.find(function (x) { return x.id === id; });
    return q ? q.label : "Quest";
  }
  /* the quest a quest text belongs to ("q1-enc-II" -> q1), or null */
  function questOf(entryId) {
    var m = String(entryId).match(/^(.+)-(intro|setup|end|enc-[IV]+|int-[IV]+|ending)$/i);
    return m ? quests.find(function (x) { return x.id.toLowerCase() === m[1].toLowerCase(); }) || null : null;
  }
  /* after a reload nothing was shown yet: the quest being played, else Now */
  function defaultBase() {
    var s = path ? pathState() : null;
    var step = s && !foreign(s) ? current(s) : null, n = step ? pnode(step.node) : null;
    if (n && n.kind === "quest" && !s.done) return { hash: "q/" + encodeURIComponent(n.quest), label: questLabel(n.quest) };
    return { hash: "", label: "Now" };
  }
  function upFrom(kind, arg) {
    if (kind === "e") {
      var q = questOf(arg);
      return q ? { hash: "q/" + encodeURIComponent(q.id), label: q.label } : base || defaultBase();
    }
    if (kind === "rules" && arg) return { hash: "rules", label: "Rules" };
    return kind ? { hash: "", label: "Now" } : null;
  }
  function goUp() { if (up) location.hash = up.hash; }
  function questButton(q, label) {
    // with a path, progress lives only on the path
    var finished = path ? !!playedQuests(pathState())[q.id] : campaign().done.indexOf(q.id) >= 0;
    return button(label || q.label, function () { openQuest(q.id); }, finished ? "read" : "");
  }

  function codeForm() {
    var input = el("input", { type: "text", placeholder: "A01 or E02-2", ariaLabel: "Code",
      autocomplete: "off", autocapitalize: "characters", spellcheck: false, enterKeyHint: "go" });
    var form = el("form", { className: "code" }, [input, el("button", { type: "submit", textContent: "Open", className: "primary" })]);
    form.onsubmit = function (ev) {
      ev.preventDefault();
      var code = input.value.replace(/\s+/g, "").toUpperCase();
      if (code) open("sl-" + code);
    };
    return form;
  }

  /* Secret Log and event codes, by themselves: the screen the table needs most
     often. Recently opened codes come back with one tap. */
  function codeScreen(view) {
    setTitle("Code");
    view.append(el("h1", { textContent: "Look up a code" }),
      el("p", { className: "meta", textContent: "Secret Log or Event card: enter the code the book or the card gives." }),
      codeForm());
    var recent = load("recent", []).filter(function (id) { return entries.has(id.toLowerCase()); });
    if (recent.length) {
      view.append(heading("Recently opened"), row(recent.map(function (id) {
        return entryButton(id.replace(/^sl-/i, ""), id);
      })));
    }
  }
  function remember(entry) {
    if (!/^sl-/i.test(entry.id)) return;
    var list = load("recent", []).filter(function (id) { return id !== entry.id; });
    list.unshift(entry.id);
    save("recent", list.slice(0, 12));
  }

  /* ---- Rules base --------------------------------------------------------
     Search over the whole Rulebook in both languages; a section opens on
     its own screen. */
  function textLang() { return load("lang", "de") === "en" ? "en" : "de"; }
  function rulesLang() { return textLang(); }
  /* the one switch, shown on an entry and on the Rules screens */
  function langSwitch(extra) {
    var other = textLang() === "en" ? "de" : "en";
    return button(other.toUpperCase(), function () { save("lang", other); render(); }, "lang" + (extra ? " " + extra : ""));
  }
  function pieces(node, parts) {
    parts.forEach(function (part) { node.append(part[1] ? el("mark", { textContent: part[0] }) : part[0]); });
    return node;
  }
  function marked(node, text, query) { return pieces(node, QuestRules.marks(text, query)); }
  function sectionPlace(s, lang) {
    var ch = (rules.chapters || [])[s.ch];
    return (ch ? (ch[lang] || ch.en) + " · " : "") + "p. " + s.page;
  }
  function rulesScreen(view, arg) {
    setTitle("Rules");
    if (!rulesIdx) {
      view.append(el("h1", { textContent: "Rules" }), card([el("p", { className: "meta",
        textContent: "No rules yet: import the content file under Data." })]));
      return;
    }
    if (arg) { ruleSection(view, arg); return; }
    var lang = rulesLang();
    var input = el("input", { type: "search", value: rulesQuery, placeholder: "Search: e.g. bleeding or bluten",
      autocomplete: "off", spellcheck: false, ariaLabel: "Search the rules" });
    var list = el("div", { className: "rules-list" });
    var show = function () {
      list.textContent = "";
      var query = rulesQuery.trim();
      if (!query) { list.append(rulesBrowse(lang)); return; }
      var found = QuestRules.search(rulesIdx, query);
      if (!found.results.length) { list.append(el("p", { className: "meta", textContent: "Nothing found." })); return; }
      if (found.partial) list.append(el("p", { className: "meta", textContent: "No section has all the words; these have some." }));
      found.results.slice(0, 40).forEach(function (r) {
        var s = r.section;
        list.append(el("a", { className: "rule-hit", href: "#rules/" + encodeURIComponent(s.id) }, [
          marked(el("b"), s[lang] || s.en, query),
          el("span", { className: "meta", textContent: sectionPlace(s, lang) }),
          pieces(el("p"), QuestRules.snippet(s, query, lang))
        ]));
      });
      if (found.results.length > 40) list.append(el("p", { className: "meta", textContent: (found.results.length - 40) + " more: add a word." }));
    };
    input.addEventListener("input", function () { rulesQuery = input.value; show(); });
    view.append(el("div", { className: "rules-head" }, [el("h1", { textContent: "Rules" }), langSwitch("small")]),
      el("form", { className: "code search", onsubmit: function (ev) { ev.preventDefault(); if (input.blur) input.blur(); } }, [input]),
      list);
    show();
  }
  /* no query: the chapters, each opening to its sections */
  function rulesBrowse(lang) {
    var box = el("div", { className: "chapters" });
    (rules.chapters || []).forEach(function (ch, n) {
      var mine = rules.sections.filter(function (s) { return s.ch === n; });
      if (!mine.length) return;
      box.append(el("details", {}, [
        el("summary", {}, [ch[lang] || ch.en, el("span", { className: "meta", textContent: " · " + mine.length })]),
        el("div", { className: "nav" }, mine.map(function (s) {
          return el("a", { href: "#rules/" + encodeURIComponent(s.id), textContent: s[lang] || s.en });
        }))
      ]));
    });
    return box;
  }
  function ruleSection(view, id) {
    var s = rulesIdx.byId[id];
    if (!s) { view.append(card([el("p", { textContent: "No such rule." })])); return; }
    var lang = rulesLang(), other = lang === "en" ? "de" : "en";
    if (!rulesLinks[lang]) rulesLinks[lang] = QuestRules.linker(rulesIdx, lang);
    var used = {};
    setTitle(s[lang] || s.en);
    view.append(el("p", { className: "kicker", textContent: sectionPlace(s, lang) }),
      el("div", { className: "rules-head" }, [marked(el("h1"), s[lang] || s.en, rulesQuery), langSwitch("small")]));
    if (s[other] && s[other] !== s[lang]) view.append(el("p", { className: "meta", textContent: s[other] }));
    var text = el("div", { className: "rule-text", lang: lang });
    s.body.forEach(function (b) {
      var p = el("p");
      QuestRules.links(b[lang] || b.en, rulesLinks[lang], used, s.id).forEach(function (part) {
        if (part[1]) {
          var target = part[1];
          p.append(button(part[0], function () { location.hash = "rules/" + encodeURIComponent(target); }, "ref"));
        } else marked(p, part[0], rulesQuery);
      });
      text.append(p);
    });
    view.append(text);
    // the neighbours in book order, to read on
    var at = rules.sections.indexOf(s);
    var prev = rules.sections[at - 1], next = rules.sections[at + 1];
    view.append(row([
      prev ? button("‹ " + (prev[lang] || prev.en), function () { location.hash = "rules/" + encodeURIComponent(prev.id); }, "small") : null,
      next ? button((next[lang] || next.en) + " ›", function () { location.hash = "rules/" + encodeURIComponent(next.id); }, "small") : null
    ], "rule-steps"));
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
    return n.kind === "end" ? "End" : "p. " + (n.page || "?");
  }
  function pageNote(id) { var n = pnode(id); return n && n.page ? "p. " + n.page : ""; }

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
    if (c.events) bits.push(c.events + (c.events === 1 ? " Event" : " Events"));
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
      view.append(card([el("div", { className: "kicker", textContent: "Campaign" }),
        el("h1", { textContent: "Not started yet" }),
        el("p", { className: "meta", textContent: "The path leads through the book step by step: what to read or play next, and which ways the book offers." }),
        button("Start the campaign", function () { go(s, { to: path.start, events: 0 }); }, "primary wide")], "now"));
      return;
    }
    if (foreign(s)) {
      // never offer undo here: it would delete steps that belong to the other content
      view.append(card([el("div", { className: "kicker", textContent: "Campaign" }),
        el("p", { textContent: "The saved path belongs to other content than the one loaded (for example the test path, or a content file that was removed). Nothing was changed." }),
        el("p", { className: "meta", textContent: "Import the matching content file again to carry on there. Or export the save and start over here." }),
        el("div", { className: "stack" }, [button("Export save", exportSave, "wide"), button("Start over here", function () {
          ask("Delete the saved path and start over? Export it first if it is still needed.", "Delete", function () {
            savePath({ steps: [], done: false }); render();
          });
        }, "link")])], "now"));
      return;
    }
    var step = current(s), n = pnode(step.node);
    if (!n) {
      view.append(card([el("div", { className: "kicker", textContent: "Campaign" }),
        el("p", { textContent: "The current step is missing from the loaded content (maybe the content file was replaced)." }),
        el("p", { className: "meta", textContent: "Under Campaign → Path the position can be set by hand; the steps so far stay." }),
        el("div", { className: "stack" }, [button("Set position", function () { location.hash = "campaign"; }, "primary wide"),
          button("Export save", exportSave, "wide")]),
        row([button("Undo last step", undoStep, "link")])], "now"));
      return;
    }
    var box = card([], "now");
    view.append(box);
    var kindWord = { quest: "Quest", read: "Read", pool: "Event card", end: "End" }[n.kind] || "";
    box.append(el("div", { className: "kicker", textContent: ["Now", kindWord, pageNote(step.node)].filter(Boolean).join(" · ") }),
      el("h1", { textContent: nodeTitle(step.node) }));

    if (step.events && !s.done) {
      var ticks = el("div", { className: "ticks" });
      for (var i = 1; i <= step.events; i++) {
        (function (i) {
          ticks.append(button("Event " + i, function () {
            step.ticks = step.ticks >= i ? i - 1 : i;
            savePath(s); render();
          }, step.ticks >= i ? "on" : ""));
        })(i);
      }
      box.append(heading("On the way · " + step.ticks + " of " + step.events), el("p", { className: "meta",
        textContent: "Per Event: draw an Event card, advance the time by 1, then tap." }), ticks);
    }
    if (step.revisit) {
      var rv = n.revisit;
      var note = el("div", { className: "block hint" });
      addText(note, rv ? rv.note : "Already played here: only passing through.");
      box.append(note);
    }
    if (n.note) { var nn = el("div", { className: "block hint" }); addText(nn, n.note); box.append(nn); }
    if (n.routes) {
      var key = routeKey(s);
      if (n.routes[key]) box.append(el("div", { className: "block hint", textContent: "Your way so far, per the app: " + n.routes[key] + "." }));
    }

    var replay = !step.revisit || (n.revisit && n.revisit.replay);
    if (n.kind === "end") {
      box.append(el("p", { textContent: "The campaign is complete." }));
    } else if (!s.done) {
      if (n.before && !step.skipped) {
        // only the label and page: the target's title could give the ending away
        n.before.forEach(function (b) {
          var where = pageNote(b.to);
          box.append(row([button(b.label + (where ? " → " + where : ""), function () {
            ask(b.label + "?" + (where ? " Then it goes on at " + where + "." : ""), "Yes", function () {
              step.skipped = true;
              go(s, { to: b.to, events: b.events || 0 });
            });
          })]));
        });
      }
      // one main action at a time: open what is to be played or read, then move on
      var main = [], opened = true;
      if (n.kind === "quest" && replay) {
        var q = quests.find(function (x) { return x.id === n.quest; });
        var qb = q ? questButton(q, "Open quest") : button("Open quest", function () { tell("No entry."); });
        qb.className += " primary wide";
        main.push(qb);
        opened = false;
      }
      if ((n.kind === "read" || n.kind === "pool") && n.entry) {
        opened = !!load("read", {})[n.entry.toLowerCase()];
        var rb = entryButton(n.kind === "pool" ? "Read how it works" : "Read", n.entry);
        rb.className += " wide" + (opened ? "" : " primary");
        main.push(rb);
      }
      var doneLabel = n.kind === "quest" && replay ? "Quest finished" : n.kind === "pool" ? "Card drawn" : "Continue";
      main.push(button(doneLabel, function () { s.done = true; savePath(s); render(); }, "wide" + (opened ? " primary" : "")));
      box.append(el("div", { className: "stack" }, main));
    } else {
      choices(box, s, step, n);
    }
    box.append(row([button("Undo last step", undoStep, "link")]));
  }

  /* the campaign sheet at a glance, under the path card */
  function statusStrip(view) {
    var c = campaign();
    var strip = el("div", { className: "strip" }, [
      c.tick ? el("span", {}, ["Day ", el("b", { textContent: dial(c.tick).day + " / " + LAST_DAY }),
        " · " + dial(c.tick).period])
        : el("span", {}, ["Moon Dial ", el("b", { textContent: "–" })]),
      el("span", {}, ["Level ", el("b", { textContent: String(c.level) })])
    ]);
    c.fate.slice().sort().forEach(function (token) {
      var parts = token.split(":");
      strip.append(el("span", { className: "chip c-" + (parts[1] ? parts[1].replace("ü", "ue") : "none"), textContent: parts[0] }));
    });
    strip.append(el("a", { href: "#campaign", textContent: "Sheet ›" }));
    view.append(strip);
  }

  function choices(box, s, step, n) {
    var list = options(step.node, s);
    var pool = n.kind === "pool";
    if (n.choose) { var ch = el("p"); addText(ch, n.choose); box.append(ch); }
    else box.append(el("p", { textContent: list.length === 1 ? "Next:" : "Where to next?" }));
    var open = list.filter(function (o) { return !o.closed; });
    box.append(el("div", { className: "choices" }, list.map(function (o) {
      var label = choiceLabel(o.c, pool);
      var b = button(label + (o.closed ? " (played)" : ""), function () {
        if (open.length === 1) { go(s, o.c); return; }
        ask("Choose: " + label + "?", "Choose", function () { go(s, o.c); });
      });
      b.disabled = o.closed;
      if (o.c.note) return el("div", {}, [b, el("p", { className: "meta", textContent: o.c.note })]);
      return b;
    })));
    if (!open.length && list.length) box.append(el("p", { className: "meta",
      textContent: "Every place offered has been played. Other ways on the map are below." }));
    // a printed place that was played can still be travelled to (only passing through)
    var others = (n.other || []).slice();
    list.forEach(function (o) {
      if (o.closed && !others.some(function (c) { return c.to === o.c.to; })) others.push(o.c);
    });
    if (others.length) {
      var more = el("details", { className: "other" }, [el("summary", { textContent: "Other ways on the map" })]);
      more.append(el("p", { className: "meta", textContent: "Places already played (passing through only) and ways the book does not offer here. The rulebook (p. 9) allows travelling on or turning back; the Events on the way still apply." }));
      var done = played(s);
      others.forEach(function (c) {
        var t = pnode(c.to);
        var again = !!done[c.to] && !(t && t.repeat);
        var label = choiceLabel(c, false) + (again ? " (played)" : "");
        more.append(row([button(label, function () {
          ask("Change course: " + label + "?", "Travel", function () { go(s, c, again ? { revisit: true } : {}); });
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
    var what = s.done ? "Mark “" + nodeTitle(step.node) + "” as open again?" :
      "Go back before “" + nodeTitle(step.node) + "”? The step is removed.";
    ask(what, "Undo", function () {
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
    setTitle("Quest Companion");
    if (path) { pathCard(view); statusStrip(view); journey(view); }
    else view.append(el("h1", { textContent: "Quests" }));
    // without a path the contents are the way in; with one they are a fallback
    var all = el("details", { className: "contents", open: !path }, [el("summary", { textContent: "All contents in book order" })]);
    view.append(all);
    contents(all);
  }

  /* The way so far, oldest first, under the Now card: the last few steps, the
     rest behind one tap. Only steps taken: nothing ahead is named. Each step
     opens its quest or text, so a finished quest is one tap away. */
  var TRAIL_SHOWN = 4;
  function journey(view) {
    var s = pathState();
    if (!s.steps.length || foreign(s)) return;
    var steps = [];
    s.steps.forEach(function (step, i) {
      var n = pnode(step.node);
      // the Event-card draw between valley quests is no place of its own
      if (n && n.kind !== "pool") steps.push({ id: step.node, n: n, step: step, now: i === s.steps.length - 1 && !s.done });
    });
    if (!steps.length) return;
    var count = Object.keys(played(s)).length;
    var list = el("ol", { className: "trail" });
    var hidden = Math.max(0, steps.length - TRAIL_SHOWN);
    steps.forEach(function (x, i) {
      var item = trailItem(x);
      if (i < hidden) item.className += " old";
      list.append(item);
    });
    var box = el("section", { className: "journey" }, [
      el("div", { className: "trail-head" }, [heading("Your path"),
        el("span", { className: "meta", textContent: count + (count === 1 ? " quest" : " quests") + " played" })])]);
    if (hidden) {
      list.className += " short";
      var more = button("Show all " + steps.length + " steps", function () {
        list.className = list.className.replace(" short", "");
        more.remove();
      }, "link");
      box.append(more);
    }
    box.append(list);
    view.append(box);
  }
  function trailItem(x) {
    var n = x.n, step = x.step, quest = n.kind === "quest";
    var passing = step.revisit && !(n.revisit && n.revisit.replay);
    var cls = x.now ? "now" : !quest ? "rd" : step.skipped || step.leftOpen ? "open" : passing ? "back" : "q";
    var mark = { now: "●", rd: "", open: "–", back: "↩", q: "✓" }[cls];
    var sub = [pageNote(x.id), passing ? "passing through" : step.revisit ? "played again" : "",
      step.skipped ? "left for the deadline" : step.leftOpen ? "left open" : "", x.now ? "now" : ""];
    var b = el("button", { type: "button" }, [el("span", { className: "mk", textContent: mark }),
      el("span", { className: "txt" }, [nodeTitle(x.id), el("span", { className: "sub", textContent: sub.filter(Boolean).join(" · ") })])]);
    if (quest) b.onclick = function () { openQuest(n.quest); };
    else if (n.entry) b.onclick = function () { open(n.entry); };
    else b.disabled = true;
    return el("li", { className: cls }, [b]);
  }

  function contents(view) {
    var acts = [];
    chapters.concat(quests).slice()
      .sort(function (a, b) { return (a.order || 9999) - (b.order || 9999); })
      .forEach(function (item) { if (acts.indexOf(item.act) < 0) acts.push(item.act); });
    var inAct = function (act) { return function (x) { return x.act === act; }; };
    acts.forEach(function (act) {
      view.append(heading(act));
      // book order inside the act, chapters and quests together
      var items = chapters.filter(inAct(act)).map(function (c) { return { o: c.order, b: navButton(entryButton(c.label, c.id), "Chapter") }; })
        .concat(quests.filter(inAct(act)).map(function (q) { return { o: q.order, b: navButton(questButton(q), "Quest") }; }))
        .sort(function (a, b) { return (a.o || 9999) - (b.o || 9999); });
      view.append(el("div", { className: "nav" }, items.map(function (x) { return x.b; })));
    });
  }
  /* a list button: a small word above its label */
  function navButton(b, sub) {
    var label = b.textContent;
    b.textContent = "";
    b.append(el("span", { className: "txt" }, [el("span", { className: "sub", textContent: sub }), label]));
    return b;
  }

  function questScreen(view, id) {
    var q = quests.find(function (x) { return x.id === id; });
    if (!q) { view.append(el("p", { textContent: "Unknown quest." })); return; }
    var p = q.id + "-";
    setTitle(q.label);
    view.append(el("div", { className: "kicker", textContent: q.act }), el("h1", { textContent: q.label }));

    // progress lives on the path: the quest that is the current step can be finished here
    var finish = null;
    if (path) {
      var s = pathState(), step = current(s), sn = step && !foreign(s) ? pnode(step.node) : null;
      var playingNow = sn && sn.kind === "quest" && sn.quest === q.id && !s.done &&
        (!step.revisit || (sn.revisit && sn.revisit.replay));
      if (playingNow) {
        finish = button("Quest finished → Path", function () {
          s.done = true; savePath(s); location.hash = "";
        }, "primary wide");
      } else if (playedQuests(s)[q.id]) {
        view.append(el("p", { className: "meta", textContent: "Already played on the path." }));
      }
    }

    // the order of play, top to bottom; the same buttons on every quest
    view.append(heading("1 · Prepare"), el("div", { className: "nav" }, [
      navButton(entryButton("Introduction", p + "intro"), "Read aloud"),
      navButton(entryButton("Setup", p + "setup"), "Field, components, rules"),
      navButton(entryButton("Quest End", p + "end"), "Conditions")
    ]));
    // only what the setup placed or a read text named; nothing hints at more
    var tokenGrid = function (title, nums, kind, cls) {
      var shown = nums.filter(function (n) { return known(q, kind + "-" + n); });
      view.append(heading(title));
      if (shown.length) view.append(el("div", { className: "grid " + cls }, shown.map(function (n) { return entryButton(n, p + kind + "-" + n); })));
      else view.append(el("p", { className: "meta", textContent: "None on the field." }));
      return nums.filter(function (n) { return shown.indexOf(n) < 0; });
    };
    var hiddenEnc = tokenGrid("2 · Encounters", ENCOUNTERS, "enc", "enc");
    var hiddenInt = tokenGrid("Intrigues", INTRIGUES, "int", "three int");
    // a way out if the app missed a trigger: every other number, existing or not
    if (reveals[q.id]) {
      var other = el("details", { className: "other" }, [el("summary", { textContent: "Encounter or Intrigue not listed?" })]);
      other.append(el("p", { className: "meta", textContent: "Open only when the game triggers it right now. The list shows every number, including ones this quest does not have." }));
      var pick = function (word, kind, n) {
        return button(word + " " + n, function () {
          ask("Open " + word + " " + n + "? Only if the game triggers it now.", "Open", function () { open(p + kind + "-" + n); });
        });
      };
      other.append(row(hiddenEnc.map(function (n) { return pick("Encounter", "enc", n); })
        .concat(hiddenInt.map(function (n) { return pick("Intrigue", "int", n); }))));
      view.append(other);
    }
    view.append(heading("Code from the text"), codeForm());
    view.append(heading("3 · Finish"), el("div", { className: "nav" }, [
      navButton(entryButton("Quest finished: Ending", p + "ending"), "Read only once the quest is over")]));
    if (finish) view.append(finish);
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
        else tell("No entry.");
      }, "ref"));
    });
  }

  function textOf(block) {
    return (textLang() === "en" ? block.en || block.de : block.de || block.en) || "";
  }
  function hasBoth(entry) {
    var any = function (blocks) { return (blocks || []).some(function (b) { return b.type !== "kit" && b.en && b.de; }); };
    return any(entry.blocks) || (entry.parts || []).some(function (p) { return any(p.blocks); });
  }
  function langOf(block) { return textLang() === "en" ? (block.en ? "en" : "de") : (block.de ? "de" : "en"); }
  function inParty(block) {
    var party = load("party", HEROES);
    return !block.hero || party.indexOf(block.hero) >= 0;
  }

  /* one word per kind of text, in the colour of its kind (style.css) */
  var BLOCK_LABELS = { setup: "Setup", rules: "Rule", condition: "Condition", result: "Result",
    twist: "Twist", hint: "Hint" };

  function renderBlocks(container, blocks, owner) {
    (blocks || []).filter(inParty).forEach(function (b, i) {
      if (b.type === "kit") { container.append(kitBlock(b, (owner || "") + "#" + i)); return; }
      var type = b.type || "lore";
      /* "flag": our note on a doubtful printed rule; the text stays as printed */
      var flag = typeof b.flag === "string" && b.flag;
      var node = el("div", { className: "block " + type + (flag ? " flagged" : ""), lang: langOf(b) });
      var who = b.hero || b.speaker || BLOCK_LABELS[type];
      if (who) node.append(el("span", { className: "tag", textContent: who }));
      addText(node, textOf(b));
      if (flag) {
        node.append(el("span", { className: "flag-mark", textContent: " *" }));
        node.append(el("span", { className: "flag", textContent: "* " + b.flag }));
      }
      container.append(node);
    });
  }

  /* Setup checklist read off the book's field layout picture: tiles by code,
     then tokens, figures and marks with the tile they sit on. Ticks last for
     this setup only (cleared with one tap) and are not part of the save. */
  var KIT_GROUPS = [["tokens", "Tokens"], ["hostiles", "Figures"], ["heroes", "Heroes"], ["spaces", "Spaces"], ["other", "Other"]];
  function kitBlock(b, slot) {
    var kit = b.kit || {};
    var ticks = load("kit", {});
    var mine = ticks[slot] || {};
    var box = el("div", { className: "kit" });
    var total = 0, got = 0;
    var line = function (key, kids, cls) {
      total++; if (mine[key]) got++;
      var cb = el("input", { type: "checkbox", checked: !!mine[key] });
      var lab = el("label", { className: (cls || "") + (mine[key] ? " got" : "") }, [cb].concat(kids));
      cb.onchange = function () {
        var all = load("kit", {}); all[slot] = all[slot] || {};
        if (cb.checked) all[slot][key] = true; else delete all[slot][key];
        save("kit", all);
        lab.className = (cls || "") + (cb.checked ? " got" : "");
        count.textContent = Object.keys(all[slot]).length + " / " + total;
      };
      return lab;
    };
    var name = function (x) { return x.en || x.de || ""; };
    var head = el("div", { className: "kit-head" });
    var count = el("span", { className: "count" });
    head.append(el("span", { className: "tag", textContent: "Components & Setup" }), count);
    box.append(head);
    var tiles = Array.isArray(kit.tiles) ? kit.tiles : [];
    if (tiles.length) {
      box.append(el("h3", { textContent: "Tiles (" + tiles.length + ")" }));
      box.append(el("div", { className: "tiles" }, tiles.map(function (t, i) {
        var kids = [el("span", {}, [el("span", { className: "code", textContent: String(t.code || "?") })].concat(
          name(t) ? [" ", el("span", { className: "on-tile", textContent: name(t) })] : []))];
        return line("t" + i, kids);
      })));
    }
    KIT_GROUPS.forEach(function (g) {
      var list = Array.isArray(kit[g[0]]) ? kit[g[0]] : [];
      if (!list.length) return;
      box.append(el("h3", { textContent: g[1] }));
      list.forEach(function (x, i) {
        var text = (x.n > 1 ? x.n + "× " : "") + name(x);
        box.append(line(g[0] + i, [el("span", {}, [text].concat(x.on ? [" ", el("span", { className: "on-tile", textContent: "on " + x.on })] : []))]));
      });
    });
    count.textContent = got + " / " + total;
    var tickedNow = Object.keys(mine).length;
    if (tickedNow) box.append(button("Clear ticks", function () {
      var all = load("kit", {}); delete all[slot]; save("kit", all); render();
    }, "link"));
    return box;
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
      button("Copy text", function () {
        var fail = function () { status.textContent = "Copying is not possible."; };
        if (!navigator.clipboard) { fail(); return; }
        navigator.clipboard.writeText(plain(getBlocks())).then(function () { status.textContent = "Copied."; }, fail);
      }),
      status
    ]);
  }

  /* Audio, one file per slot: an entry's id, or "entry#part" for a result.
     Files are copied into the app, so moving or deleting the original
     changes nothing. The voice-over tool names its files after the slot:
     <entry id>.<ext>, a result as <entry id>__<part id>.<ext> ("#" works
     too), and hands them over loose or as one zip (Daten > Audio importieren). */
  var AUDIO_TYPES = { mp3: "audio/mpeg", m4a: "audio/mp4", aac: "audio/aac", ogg: "audio/ogg", oga: "audio/ogg",
    opus: "audio/ogg", wav: "audio/wav", webm: "audio/webm", flac: "audio/flac" };
  var AUDIO_ACCEPT = "audio/*,.zip," + Object.keys(AUDIO_TYPES).map(function (x) { return "." + x; }).join(",");
  function narrated(blocks) {
    return (blocks || []).some(function (b) { return b.type === "lore" || b.type === "result"; });
  }
  /* every slot, by its lower-case name; .told = the slots with narration */
  function audioSlots() {
    var all = new Map(), told = [];
    entries.forEach(function (e) {
      var id = e.id.toLowerCase();
      all.set(id, id);
      if (narrated(e.blocks)) told.push(id);
      (e.parts || []).forEach(function (p, i) {
        var slot = id + "#" + (p.id || i + 1);
        all.set(slot.toLowerCase(), slot);
        if (narrated(p.blocks)) told.push(slot);
      });
    });
    all.told = told;
    return all;
  }
  function audioType(name) {
    var m = /\.([a-z0-9]+)$/i.exec(name);
    return m ? AUDIO_TYPES[m[1].toLowerCase()] : undefined;
  }
  /* The files of a zip, read off its central directory (stored or deflated,
     no zip64); each file's bytes are read only when it is saved. */
  function zipFiles(file) {
    var tail = Math.min(file.size, 65557);
    return file.slice(file.size - tail).arrayBuffer().then(function (buf) {
      var d = new DataView(buf), end = -1;
      for (var i = buf.byteLength - 22; i >= 0; i--) if (d.getUint32(i, true) === 0x06054b50) { end = i; break; }
      if (end < 0) throw new Error("not a zip");
      var count = d.getUint16(end + 10, true), size = d.getUint32(end + 12, true), start = d.getUint32(end + 16, true);
      return file.slice(start, start + size).arrayBuffer().then(function (dir) {
        var c = new DataView(dir), list = [], p = 0;
        for (var n = 0; n < count; n++) {
          if (c.getUint32(p, true) !== 0x02014b50) throw new Error("bad zip");
          var nameLength = c.getUint16(p + 28, true);
          list.push({ name: new TextDecoder().decode(new Uint8Array(dir, p + 46, nameLength)),
            method: c.getUint16(p + 10, true), size: c.getUint32(p + 20, true), offset: c.getUint32(p + 42, true) });
          p += 46 + nameLength + c.getUint16(p + 30, true) + c.getUint16(p + 32, true);
        }
        return list.map(function (z) {
          z.blob = function (type) {
            return file.slice(z.offset, z.offset + 30).arrayBuffer().then(function (head) {
              var h = new DataView(head);
              var from = z.offset + 30 + h.getUint16(26, true) + h.getUint16(28, true);
              var raw = file.slice(from, from + z.size);
              if (z.method === 0) return new Blob([raw], { type: type });
              if (z.method === 8 && typeof DecompressionStream === "function") {
                return new Response(raw.stream().pipeThrough(new DecompressionStream("deflate-raw"))).blob()
                  .then(function (b) { return new Blob([b], { type: type }); });
              }
              throw new Error("zip method " + z.method);
            });
          };
          return z;
        });
      });
    });
  }
  /* Background ambience comes in the same batches: loops named
     ambience-<loop>.<ext> (kept under "ambience:<loop>") and ambience.json,
     {"version": 1, "loops": {<loop>: {period, gain}}, "slots": {<slot>:
     [{t, loop}]}}: from second t of that voice file the loop plays (null =
     none). A later file's loops and slots replace the same keys only. */
  var AMBIENCE_KEY = "ambience.json";
  function isAmbienceKey(key) { return String(key).indexOf("ambience") === 0; }
  function cleanAmbience(d) {
    var out = { loops: {}, slots: {} };
    if (!d || typeof d !== "object" || d.version !== 1) return null;
    var num = function (v) { return typeof v === "number" && isFinite(v); };
    Object.keys(d.loops || {}).forEach(function (k) {
      var x = d.loops[k];
      if (x && num(x.period) && x.period > 0) {
        out.loops[k.toLowerCase()] = { period: x.period, gain: num(x.gain) && x.gain >= 0 ? x.gain : 1 };
      }
    });
    Object.keys(d.slots || {}).forEach(function (k) {
      var list = Array.isArray(d.slots[k]) ? d.slots[k] : [];
      out.slots[k.toLowerCase()] = list.filter(function (c) {
        return c && num(c.t) && c.t >= 0 && (c.loop === null || typeof c.loop === "string");
      }).map(function (c) {
        return { t: c.t, loop: c.loop === null ? null : c.loop.toLowerCase() };
      }).sort(function (a, b) { return a.t - b.t; });
    });
    return out;
  }
  function mergeAmbience(texts) {
    return Store.get("audio", AMBIENCE_KEY).then(function (saved) {
      var meta = saved && saved.data || { loops: {}, slots: {} }, bad = 0;
      texts.forEach(function (text) {
        var d;
        try { d = cleanAmbience(JSON.parse(text)); } catch (e) { d = null; }
        if (!d) { bad++; return; }
        Object.keys(d.loops).forEach(function (k) { meta.loops[k] = d.loops[k]; });
        Object.keys(d.slots).forEach(function (k) { meta.slots[k] = d.slots[k]; });
      });
      if (texts.length === bad) return bad;
      return Store.put("audio", AMBIENCE_KEY, { data: meta }).then(function () { return bad; });
    });
  }

  /* Loose audio files and zips in one go: each file lands in the slot it is
     named after (replacing what was there); other names are skipped. */
  function importAudio(files, status) {
    var slots = audioSlots(), jobs = [], unknown = [], failed = 0, cueFiles = [];
    // a book's worth of audio is large: ask the browser not to evict it
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
    function add(name, getBlob) {
      var base = name.split(/[\\/]/).pop(), type = audioType(base);
      if (base.toLowerCase() === AMBIENCE_KEY) {
        cueFiles.push(function () { return getBlob("application/json").then(function (b) { return b.text(); }); });
        return;
      }
      if (!type) return;  // folders, notes and the like in a zip
      var stem = base.replace(/\.[^.]+$/, ""), loop = /^ambience-(.+)$/i.exec(stem);
      if (loop) {
        jobs.push({ slot: "ambience:" + loop[1].toLowerCase(), name: base, loop: true, blob: function () { return getBlob(type); } });
        return;
      }
      var slot = slots.get(stem.replace("__", "#").toLowerCase());
      if (!slot) { unknown.push(base); return; }
      jobs.push({ slot: slot, name: base, blob: function () { return getBlob(type); } });
    }
    return Promise.all(files.map(function (file) {
      if (/\.zip$/i.test(file.name)) {
        return zipFiles(file).then(function (list) {
          list.forEach(function (z) { add(z.name, z.blob); });
        }, function () { failed++; });
      }
      if (!audioType(file.name) && file.name.toLowerCase() !== AMBIENCE_KEY) { unknown.push(file.name); return null; }
      add(file.name, function (type) { return Promise.resolve(new Blob([file], { type: type })); });
      return null;
    })).then(function () {
      var done = 0, loops = 0;
      return jobs.reduce(function (chain, job) {
        return chain.then(function () {
          if (status) status.textContent = "Saving " + (done + loops + 1) + " of " + jobs.length + " …";
          return job.blob().then(function (blob) {
            return Store.put("audio", job.slot, { blob: blob, name: job.name });
          }).then(function () { if (job.loop) loops++; else done++; }, function () { failed++; });
        });
      }, Promise.resolve()).then(function () {
        return Promise.all(cueFiles.map(function (read) {
          return read().then(null, function () { return ""; });
        })).then(mergeAmbience);
      }).then(function (badCues) {
        return { saved: done, loops: loops, cues: cueFiles.length - badCues, unknown: unknown, failed: failed + badCues };
      });
    });
  }

  /* Ambience under the voice. The voice is a plain <audio> element and stays
     outside Web Audio, so it plays whatever happens here; the loop is a Web
     Audio buffer (seamless, and its volume works on iOS too). Any failure
     leaves the voice alone. */
  var amb = { ctx: null, wanted: false, buffers: new Map(), stops: [] };
  function audioContext() {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try {
      if (!amb.ctx) amb.ctx = new AC();
      if (amb.ctx.state === "suspended" && amb.ctx.resume) {
        var resumed = amb.ctx.resume();
        if (resumed && resumed.catch) resumed.catch(function () {});
      }
    } catch (e) { return null; }
    return amb.ctx;
  }
  function ambienceLevel() {
    var v = load("ambience", 0.5);
    return typeof v === "number" && v >= 0 && v <= 1 ? v : 0.5;
  }
  /* decoded loops, the last few only: they are large in memory */
  function loopBuffer(name, ctx) {
    if (!amb.buffers.has(name)) {
      amb.buffers.set(name, Store.get("audio", "ambience:" + name).then(function (saved) {
        if (!saved) throw new Error("no loop");
        return saved.blob.arrayBuffer();
      }).then(function (bytes) {
        return new Promise(function (ok, bad) {
          var p = ctx.decodeAudioData(bytes, ok, bad);
          if (p && p.then) p.then(ok, bad);
        });
      }));
      if (amb.buffers.size > 3) amb.buffers.delete(amb.buffers.keys().next().value);
    }
    return amb.buffers.get(name);
  }
  /* cue in force at second t: the last one that has started */
  function cueAt(cues, t) {
    var loop = null;
    cues.forEach(function (c) { if (c.t <= t + 0.05) loop = c.loop; });
    return loop;
  }
  function ambienceFor(voice, cues, meta) {
    var current = null, playing = null, token = 0;
    var level = function (name) { return (meta.loops[name] ? meta.loops[name].gain : 1) * ambienceLevel() * 2; };
    function fadeOut(layer, secs) {
      try {
        var g = layer.gain.gain, now = layer.ctx.currentTime;
        g.cancelScheduledValues(now);
        g.setValueAtTime(g.value, now);
        g.linearRampToValueAtTime(0, now + secs);
        layer.src.stop(now + secs + 0.05);
      } catch (e) { /* already stopped */ }
    }
    function want(name, secs) {
      if (name === playing) return;
      playing = name;
      var my = ++token;
      if (current) fadeOut(current, secs);
      current = null;
      if (!name) return;
      var ctx = audioContext();
      if (!ctx) return;
      loopBuffer(name, ctx).then(function (buffer) {
        if (my !== token || voice.paused) return;
        var src = ctx.createBufferSource(), gain = ctx.createGain();
        var period = meta.loops[name] && meta.loops[name].period;
        var cycle = period && buffer.duration >= 1 + period;
        src.buffer = buffer;
        src.loop = true;
        // the file runs past one period: loop a whole period, clear of the encoder's lead-in
        if (cycle) { src.loopStart = 1; src.loopEnd = 1 + period; }
        src.connect(gain);
        gain.connect(ctx.destination);
        var now = ctx.currentTime;
        gain.gain.setValueAtTime(0, now);
        gain.gain.linearRampToValueAtTime(level(name), now + secs);
        src.start(now, cycle ? 1 : 0);
        current = { ctx: ctx, src: src, gain: gain, name: name };
      }).catch(function () { /* the voice plays alone */ });
    }
    var follow = function (secs) { return function () { if (!voice.paused) want(cueAt(cues, voice.currentTime), secs); }; };
    voice.addEventListener("play", function () { amb.wanted = true; want(cueAt(cues, voice.currentTime), 2); });
    voice.addEventListener("timeupdate", follow(4));
    voice.addEventListener("seeked", follow(2));
    voice.addEventListener("pause", function () { want(null, 1.5); });
    voice.addEventListener("ended", function () { want(null, 1.5); });
    amb.stops.push(function () { token++; playing = null; if (current) fadeOut(current, 0.3); current = null; });
    return {
      setLevel: function () {
        if (!current) return;
        try { current.gain.gain.setTargetAtTime(level(current.name), current.ctx.currentTime, 0.1); } catch (e) { /* ignore */ }
      }
    };
  }
  function stopAmbience() {
    amb.stops.forEach(function (stop) { stop(); });
    amb.stops = [];
  }

  /* The player sits under the title; nothing shows while a slot is empty.
     Where the slot has ambience cues, a "Hintergrund" slider goes with it. */
  function audioPlayer(slot) {
    var box = el("div", { className: "audio-player" });
    Promise.all([Store.get("audio", slot), Store.get("audio", AMBIENCE_KEY).then(null, function () { return null; })])
      .then(function (found) {
        var saved = found[0];
        if (!saved) return;
        var url = URL.createObjectURL(saved.blob);
        audioUrls.push(url);
        var voice = el("audio", { controls: true, preload: "metadata", src: url });
        box.append(voice);
        var meta = found[1] && found[1].data;
        var cues = meta && meta.slots && meta.slots[slot.toLowerCase()];
        if (!cues || !cues.some(function (c) { return c.loop; })) return;
        try {
          var control = ambienceFor(voice, cues, meta);
          var shown = el("output", { textContent: Math.round(ambienceLevel() * 100) + " %" });
          var slider = el("input", { type: "range", min: 0, max: 100, step: 5, value: String(Math.round(ambienceLevel() * 100)),
            ariaLabel: "Background volume" });
          slider.oninput = function () {
            save("ambience", Number(slider.value) / 100);
            shown.textContent = slider.value + " %";
            control.setLevel();
          };
          box.append(el("label", { className: "field ambience" }, [el("span", { textContent: "Background" }), slider, shown]));
        } catch (e) { /* the voice plays alone */ }
      }, function () {});
    return box;
  }
  /* Attaching by hand, at the foot of an entry; redraws the screen so the
     player above follows. */
  function audioSlot(slot) {
    var box = el("div", { className: "row audio" });
    function attach(file) {
      if (!/^audio\//.test(file.type) && !audioType(file.name)) {
        tell("That is not an audio file.");
        return;
      }
      Store.put("audio", slot, { blob: new Blob([file], { type: file.type || audioType(file.name) || "audio/mpeg" }), name: file.name })
        .then(render, function () { tell("The file could not be saved."); });
    }
    Store.get("audio", slot).then(function (saved) {
      if (!saved) { box.append(filePicker("Attach audio", AUDIO_ACCEPT, attach)); return; }
      box.append(
        el("span", { className: "meta", textContent: "Audio: " + saved.name }),
        filePicker("Replace", AUDIO_ACCEPT, attach),
        button("Remove", function () {
          ask("Remove the audio?", "Remove", function () { Store.remove("audio", slot).then(render); });
        })
      );
    }, function () { box.textContent = "Audio is not available here."; });
    return box;
  }

  function entryScreen(view, id) {
    var entry = entries.get(id.toLowerCase());
    if (!entry) { setTitle("No entry"); view.append(el("p", { textContent: "No entry." })); return; }
    // A reload or a typed address must not reveal a secret by itself.
    if (SECRET_KINDS[entry.kind] && revealed !== entry.id) {
      setTitle("Hidden");
      view.append(card([el("p", { textContent: "Hidden entry." }), button("Reveal", function () {
        revealed = entry.id; render();
      }, "primary wide")]));
      return;
    }
    var read = load("read", {});
    read[entry.id.toLowerCase()] = true;
    save("read", read);
    remember(entry);

    var kind = KIND_LABELS[entry.kind] || "Entry";
    setTitle(kind);
    view.append(el("div", { className: "entry-head" }, [
      el("div", { className: "kicker", textContent: kind + (entry.page ? " · p. " + entry.page : "") }),
      // the switch turns the book's text; shown where there is text in both
      hasBoth(entry) ? langSwitch() : null
    ]), el("h1", { textContent: entry.title || entry.id }), audioPlayer(entry.id.toLowerCase()));
    renderBlocks(view, entry.blocks, entry.id.toLowerCase());

    (entry.parts || []).forEach(function (part, i) {
      var box = el("div", { className: "part" });
      var label = part.label || "Result " + (i + 1);
      box.append(button("Show: " + label, function () {
        // an opened result counts as read: it may name a new encounter
        var seen = load("read", {});
        seen[entry.id.toLowerCase() + "#" + (part.id || i + 1)] = true;
        save("read", seen);
        box.textContent = "";
        box.append(heading(label), audioPlayer(entry.id.toLowerCase() + "#" + (part.id || i + 1)));
        renderBlocks(box, part.blocks, entry.id.toLowerCase() + "#" + (part.id || i + 1));
        box.append(copyRow(function () { return part.blocks; }),
          audioSlot(entry.id.toLowerCase() + "#" + (part.id || i + 1)));
      }, "wide"));
      view.append(box);
    });

    // the way on: the next preparation step, then up to the quest (or wherever the text was opened from)
    var q = questOf(entry.id);
    var way = el("div", { className: "stack" });
    if (q) {
      var nextOf = { intro: ["setup", "Next: Setup"], setup: ["end", "Next: Quest End"] }[entry.id.slice(q.id.length + 1).toLowerCase()];
      if (nextOf) { var nb = entryButton(nextOf[1], q.id + "-" + nextOf[0]); nb.className += " primary wide"; way.append(nb); }
    }
    var back = upFrom("e", entry.id);
    way.append(button("‹ " + back.label, function () { location.hash = back.hash; }, "wide"));
    view.append(way);

    view.append(el("div", { className: "tools" }, [copyRow(function () { return entry.blocks; }), audioSlot(entry.id.toLowerCase())]));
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
  /* − n + : one tap per day or level, no keyboard at the table */
  function stepper(value, max, onpick, min, show) {
    min = min === undefined ? 1 : min;
    show = show || String;
    var out = el("output", { textContent: show(value) });
    var step = function (d) {
      return function () {
        value = Math.min(max, Math.max(min, value + d));
        out.textContent = show(value);
        onpick(value);
      };
    };
    return el("span", { className: "stepper" + (show === String ? "" : " wide") }, [button("−", step(-1)), out, button("+", step(1))]);
  }
  function textArea(value, label, oninput) {
    var node = el("textarea", { value: value, rows: 2, ariaLabel: label, placeholder: label });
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
      // the token is drawn in its colour, so the button shows the letter only
      var label = parts[0] + (colour ? " (" + colourName(colour) + ")" : " (colour?)");
      var b = button(colour ? parts[0] : label, function () {
        ask("Give back Fate " + label + "?", "Give back", function () {
          change(function (x) { x.fate = x.fate.filter(function (f) { return f !== token; }); });
          render();
        });
      }, "token " + (colour ? "c-" + colour.replace("ü", "ue") : "c-none"));
      b.ariaLabel = "Fate " + label;
      held.append(b);
    });
    var pick = el("div");
    var colours = row(FATE_COLOURS.map(function (colour) {
      return button("+ " + colourName(colour), function () {
        pick.textContent = "";
        pick.append(el("p", { className: "meta", textContent: "Letter for " + colourName(colour) + ":" }), row(FATE.map(function (letter) {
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
    view.append(heading("Path"));
    var reset = row([button("Reset the whole path", function () {
      ask("Delete the whole path? Fate tokens, party and notes stay.", "Delete", function () {
        savePath({ steps: [], done: false }); render();
      });
    }, "small")]);
    if (foreign(s)) {
      view.append(el("p", { className: "meta", textContent: "The saved path belongs to other content than the one loaded." }),
        row([button("Export save", exportSave)]), reset);
      return;
    }
    if (!s.steps.length) view.append(el("p", { className: "meta", textContent: "Not started yet." }));
    var list = el("ol", { className: "history" });
    s.steps.forEach(function (step, i) {
      var last = i === s.steps.length - 1;
      var bits = [nodeTitle(step.node), pageNote(step.node)];
      if (step.revisit) bits.push("return");
      if (step.manual) bits.push("set by hand");
      if (last) bits.push(s.done ? "done" : "now");
      list.append(el("li", { textContent: bits.filter(Boolean).join(" · ") }));
    });
    view.append(list);
    var ids = Object.keys(path.nodes).sort(function (a, b) {
      return (path.nodes[a].page || 0) - (path.nodes[b].page || 0);
    });
    var target = select([["", "Choose a step…"]].concat(ids.map(function (id) {
      return [id, pageNote(id) + " · " + nodeTitle(id)];
    })), "", function () {});
    var manual = el("details", {}, [el("summary", { textContent: "Emergency: set the position by hand" })]);
    view.append(row([button("Undo last step", undoStep)]), manual);
    // the list names every step of the book, so it stays folded away
    manual.append(
      el("p", { className: "meta", textContent: "In case the app and the game drift apart. The steps so far stay." }),
      row([target, button("Set it here", function () {
        if (!target.value) return;
        ask("Set the position to “" + nodeTitle(target.value) + "”?", "Set", function () {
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

    setTitle("Campaign Sheet");
    view.append(el("h1", { textContent: "Campaign Sheet" }));
    var sheet = card([]);
    view.append(sheet);
    // without a path (old data) the sheet keeps its hand-entered fields
    if (!path) {
      sheet.append(
        field("Arc", select([["", "–"]].concat(ARCS.map(function (a) { return [a, "Arc " + a]; })), c.arc, set("arc"))),
        field("Path", pathField),
        field("Current quest", select([["", "–"]].concat(quests.map(function (q) {
          return [q.id, q.act + ", " + q.label];
        })), c.current, set("current"))));
    }
    sheet.append(
      field("Moon Dial (" + LAST_DAY + " days)", stepper(c.tick, LAST_TICK, set("tick"), 0, dialText)),
      el("p", { className: "meta", textContent: "Set it when the book says so (Day 1, Dawn). " +
        "Then + after every Quest, Event and Rest." }),
      field("Hero level", stepper(c.level, 99, set("level"))));

    view.append(heading("Party Fate tokens"));
    var fate = card([]);
    view.append(fate);
    fateSheet(fate, c);

    // items and upgrades stay on the heroes' cards and in the box, not here
    view.append(heading("Heroes in the party"),
      el("p", { className: "meta", textContent: "Lines of other heroes are hidden." }));
    var heroes = card([]);
    view.append(heroes);
    var party = load("party", HEROES).slice();
    HEROES.forEach(function (hero) {
      var cb = el("input", { type: "checkbox", checked: party.indexOf(hero) >= 0 });
      cb.onchange = function () {
        party = toggle(party, hero, cb.checked);
        save("party", party);
      };
      heroes.append(el("label", { className: "hero" }, [cb, " " + hero]));
    });

    view.append(heading("Notes"), textArea(c.notes, "Notes", set("notes")));

    if (path) pathSheet(view);
    else {
      view.append(heading("Finished quests"));
      quests.forEach(function (q) {
        var cb = el("input", { type: "checkbox", checked: c.done.indexOf(q.id) >= 0 });
        cb.onchange = function () { change(function (x) { x.done = toggle(x.done, q.id, cb.checked); }); };
        view.append(el("label", { className: "hero" }, [cb, " " + q.act + ", " + q.label]));
      });
    }

    view.append(heading("Read marks"),
      button("Reset all", function () { save("read", {}); render(); }));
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
    var okRules = function (r) {
      return r && typeof r === "object" && Array.isArray(r.chapters) && Array.isArray(r.sections) &&
        r.sections.every(function (x) {
          return x && isText(x.id) && isText(x.en) && Number.isInteger(x.ch) && Array.isArray(x.body) &&
            x.body.every(function (b) { return b && typeof b.en === "string"; });
        });
    };
    var ok = data && okList(data.quests) && (data.chapters === undefined || okList(data.chapters)) &&
      (data.path === undefined || okPath(data.path)) && (data.rules === undefined || okRules(data.rules)) &&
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
        .concat(d.path ? ["path"] : []).concat(d.rules ? ["rules"] : []);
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
      catch (e) { tell("Not a valid content file. Nothing changed."); return; }
      var count = clashes(file.name, data);
      if (count) { tell(count + " ids are already taken. Nothing changed."); return; }
      return Store.put("packs", file.name, data).then(loadPacks).then(function () {
        render();
        tell("Imported: " + data.quests.length + " quests, " + Object.keys(data.entries).length + " entries" +
          (data.path ? ", campaign path" : "") + (data.rules ? ", rules" : "") + ".");
      });
    }).catch(function () { tell("The file could not be saved."); });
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
    var link = el("a", { href: url, download: "save-" + state.exported.slice(0, 10) + ".json" });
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
        tell("Not a valid save. Nothing changed.");
        return;
      }
      ask("Overwrite the current save with the one from " + String(s.exported).slice(0, 10) + "?",
        "Overwrite", function () {
          save("party", s.party.filter(function (h) { return HEROES.indexOf(h) >= 0; }));
          save("read", s.read);
          // a version 1 file has no campaign sheet: keep the one on this device
          if (s.version >= 2) save("campaign", cleanCampaign(s.campaign));
          // only version 3 carries the path; an older file keeps this device's path
          if (newPath) save("path", newPath);
          render();
          tell("Save loaded.");
        });
    }).catch(function () { tell("The file could not be read. Nothing changed."); });
  }

  function dataScreen(view) {
    setTitle("Data");
    view.append(el("h1", { textContent: "Data" }));
    var legend = [heading("Colours in the text"), el("div", { className: "legend" }, [
      ["Story", "--c-story"], ["Setup", "--c-setup"], ["Rule", "--c-rules"], ["Condition", "--c-cond"],
      ["Result", "--c-result"], ["Twist", "--c-twist"], ["Hero line", "--c-hero"], ["Hint", "--c-hint"],
      ["* Our note", "--c-flag"]
    ].map(function (x) { return el("span", { textContent: x[0], style: "border-color:var(" + x[1] + ")" }); }))];
    view.append(heading("Contents"));
    view.append(el("p", { className: "meta", textContent: packs.length ?
      "The test quest is hidden while content is imported." : "Only the test quest. Nothing imported yet." }));
    packs.forEach(function (pack) {
      view.append(row([
        el("span", { textContent: pack.name + " (" + Object.keys(pack.data.entries).length + " entries)" }),
        button("Remove", function () {
          ask("Remove content " + pack.name + "?", "Remove", function () {
            Store.remove("packs", pack.name).then(loadPacks).then(render);
          });
        })
      ]));
    });
    var actions = [filePicker("Import content file", "", importPack)];
    // a bundle repeats ids of single packs, so it needs a clean slate
    if (packs.length > 1) actions.push(button("Remove all contents", function () {
      ask("Remove all " + packs.length + " content files? Save and audio stay.", "Remove", function () {
        Promise.all(packs.map(function (p) { return Store.remove("packs", p.name); })).then(loadPacks).then(render);
      });
    }));
    view.append(row(actions));

    view.append(heading("Save"), row([
      button("Export", exportSave),
      filePicker("Import", "", importSave)
    ]));

    // the voice-over arrives in batches: loose files or one zip, named by entry
    var audio = el("p", { className: "meta" });
    var audioStatus = el("p", { className: "meta" });
    var audioActions = row([filePicker("Import audio", AUDIO_ACCEPT, function (files) {
      audioStatus.textContent = "Reading files …";
      importAudio(files, audioStatus).then(function (r) {
        render();
        tell(r.saved + " audio files saved." +
          (r.loops ? " " + r.loops + " background loops." : "") +
          (r.cues ? " Background timing updated." : "") +
          (r.unknown.length ? " " + r.unknown.length + " match no entry and were skipped." : "") +
          (r.failed ? " " + r.failed + " could not be read." : ""));
      }, function () { audioStatus.textContent = ""; tell("The files could not be read. Nothing changed."); });
    }, true)]);
    view.append(heading("Voice-over"), audio, audioActions, audioStatus);
    var storage = el("p", { className: "meta" });
    view.append(heading("Storage"), storage);
    legend.forEach(function (n) { view.append(n); });
    Store.keys("audio").then(function (keys) {
      var slots = audioSlots(), have = new Set(keys);
      var voiced = slots.told.filter(function (s) { return have.has(s); }).length;
      var voice = keys.filter(function (k) { return !isAmbienceKey(k); }).length;
      var loops = keys.filter(function (k) { return String(k).indexOf("ambience:") === 0; }).length;
      audio.textContent = "Voiced: " + voiced + " of " + slots.told.length + " story texts (" + voice +
        " audio files" + (loops ? ", " + loops + " background loops" : "") +
        "). Not part of the save: keep the originals.";
      if (keys.length) audioActions.append(button("Remove all audio", function () {
        ask("Remove all " + keys.length + " audio files?", "Remove", function () {
          Promise.all(keys.map(function (k) { return Store.remove("audio", k); })).then(render);
        });
      }));
    }, function () { audio.textContent = "Audio is not available here."; });
    if (navigator.storage && navigator.storage.persisted) {
      navigator.storage.persisted().then(function (yes) {
        storage.textContent = yes ? "Persistent storage: yes." :
          "Persistent storage: not granted. Add the app to the home screen and export the save.";
      });
    }
  }

  function render() {
    settle();
    var view = document.getElementById("view");
    view.textContent = "";
    stopAmbience();
    audioUrls.forEach(function (url) { URL.revokeObjectURL(url); });
    audioUrls = [];
    var m = location.hash.slice(1).match(/^([^/]*)\/?(.*)$/);
    var arg = decodeURIComponent(m[2]);
    if (m[1] === "q") questScreen(view, arg);
    else if (m[1] === "e") entryScreen(view, arg);
    else if (m[1] === "code") codeScreen(view);
    else if (m[1] === "campaign") campaignScreen(view);
    else if (m[1] === "rules") rulesScreen(view, arg);
    else if (m[1] === "data") dataScreen(view);
    else home(view);
    // texts keep the screen they were opened from; every other screen becomes it
    if (m[1] === "q") base = { hash: "q/" + encodeURIComponent(arg), label: questLabel(arg) };
    else if (m[1] !== "e" && TAB_LABELS.hasOwnProperty(m[1])) base = { hash: m[1], label: TAB_LABELS[m[1]] };
    up = upFrom(m[1], arg);
    var back = document.getElementById("back");
    if (back) {
      back.style.visibility = up ? "visible" : "hidden";
      back.textContent = "";
      back.append(el("span", { className: "chev", textContent: "‹" }), up ? el("span", { className: "to", textContent: up.label }) : "");
      back.ariaLabel = up ? "Up to " + up.label : "Back";
    }
    // the tab of the screen in front; quests and entries belong to "Now"
    var tab = { code: "code", rules: "rules", campaign: "campaign", data: "data" }[m[1]] || "";
    var links = document.querySelectorAll ? document.querySelectorAll("#tabs a") : [];
    Array.prototype.forEach.call(links, function (a) { a.className = a.getAttribute("data-tab") === tab ? "on" : ""; });
    window.scrollTo(0, 0);
  }

  window.QuestApp = {
    start: function () {
      document.getElementById("back").onclick = goUp;
      window.addEventListener("hashchange", function () { render(); });
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
      // phones start Web Audio only from a tap: any tap once a loop was wanted
      if (document.addEventListener) ["touchend", "click"].forEach(function (type) {
        document.addEventListener(type, function () { if (amb.wanted) audioContext(); }, true);
      });
      loadPacks().catch(function () {
        rebuild();
        document.getElementById("errors").append(
          el("p", { textContent: "Storage not available: imported content is missing." }));
      }).then(render);
      if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) {
        navigator.serviceWorker.register("sw.js");
      }
    }
  };
})();

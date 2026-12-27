/* Rules base search: one index over both languages of every section, so
   "bluten" and "bleeding" find the same entry. Words are folded (case,
   umlauts, accents) and cut to a stem: "bluten", "blutet", "Blutung" and
   "Blutend" all start with "blut", "bleeding" with "bleed". A query word
   matches any word that starts with its stem. No book text lives here; the
   rules arrive with the imported content file. */
(function (root) {
  "use strict";

  function fold(text) {
    return String(text || "").toLowerCase().replace(/ß/g, "ss")
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  }
  var WORD = /[0-9A-Za-zÀ-ÖØ-öø-ÿ]+/g;
  function words(text) { return fold(text).match(/[a-z0-9]+/g) || []; }

  // endings of German and English word forms, longest first
  var ENDINGS = ["ungen", "ung", "ende", "end", "ing", "ern", "est", "en", "er", "es", "et", "ed", "e", "n", "s"];
  function stem(word) {
    for (var i = 0; i < ENDINGS.length; i++) {
      var e = ENDINGS[i];
      if (word.length - e.length >= 4 && word.slice(-e.length) === e) return word.slice(0, -e.length);
    }
    return word;
  }

  /* the query as stems; a short word ("AP", "T") must match a whole word */
  function terms(query) {
    var seen = {};
    return words(query).map(function (w) { return { stem: w.length < 4 ? w : stem(w), whole: w.length < 3 }; })
      .filter(function (t) { if (seen[t.stem]) return false; seen[t.stem] = true; return true; });
  }
  function hits(word, term) { return term.whole ? word === term.stem : word.indexOf(term.stem) === 0; }

  function index(rules) {
    var sections = (rules && rules.sections) || [];
    return {
      rules: rules,
      byId: sections.reduce(function (m, s) { m[s.id] = s; return m; }, {}),
      docs: sections.map(function (s, order) {
        var body = [];
        (s.body || []).forEach(function (b) { body = body.concat(words(b.en), words(b.de)); });
        return { section: s, order: order, title: words(s.en).concat(words(s.de)), body: body };
      })
    };
  }

  function score(doc, term) {
    var title = 0, body = 0;
    // the title word itself, or it with an ending ("poison" -> "Poisoned"),
    // before a longer word that only starts the same way
    doc.title.forEach(function (w) {
      if (hits(w, term)) title = Math.max(title, w.length - term.stem.length <= 3 || stem(w) === term.stem ? 20 : 8);
    });
    doc.body.forEach(function (w) { if (hits(w, term)) body++; });
    return title + Math.min(body, 6);
  }

  /* sections holding every query word, best first: a word in the title
     counts most, a keyword entry before a section that only mentions it.
     With no section holding all of them, the ones holding most. */
  function search(idx, query) {
    var ts = terms(query);
    if (!idx || !ts.length) return { results: [], partial: false };
    var scored = idx.docs.map(function (doc) {
      var found = 0, total = 0;
      ts.forEach(function (t) { var s = score(doc, t); if (s) { found++; total += s; } });
      if (found && doc.section.kind === "entry" && total >= 20 * found) total += 3;
      return { section: doc.section, order: doc.order, found: found, score: total };
    }).filter(function (r) { return r.found; });
    var all = scored.filter(function (r) { return r.found === ts.length; });
    var list = all.length ? all : scored;
    list.sort(function (a, b) { return b.found - a.found || b.score - a.score || a.order - b.order; });
    return { results: list, partial: !all.length && list.length > 0 };
  }

  /* a text cut into [piece, isHit] for marking the query's words */
  function marks(text, query) {
    var ts = typeof query === "string" ? terms(query) : query;
    var out = [], last = 0, m;
    text = String(text || "");
    if (!ts.length) return [[text, false]];
    WORD.lastIndex = 0;
    while ((m = WORD.exec(text))) {
      var w = fold(m[0]);
      if (ts.some(function (t) { return hits(w, t); })) {
        if (m.index > last) out.push([text.slice(last, m.index), false]);
        out.push([m[0], true]);
        last = m.index + m[0].length;
      }
    }
    if (last < text.length) out.push([text.slice(last), false]);
    return out;
  }

  /* about `width` characters around the first hit in this language's text */
  function snippet(section, query, lang, width) {
    var ts = terms(query);
    width = width || 150;
    var blocks = section.body || [];
    var pick = null;
    // the hit in the reader's language; else where the query's language has it
    [lang, lang === "en" ? "de" : "en"].forEach(function (l) {
      for (var i = 0; i < blocks.length && !pick; i++) {
        var text = blocks[i][l] || blocks[i].en || "";
        if (marks(text, ts).some(function (p) { return p[1]; })) pick = text;
      }
    });
    if (!pick) pick = blocks.length ? (blocks[0][lang] || blocks[0].en || "") : "";
    var at = 0, first = marks(pick, ts);
    for (var k = 0, pos = 0; k < first.length; pos += first[k][0].length, k++) {
      if (first[k][1]) { at = pos; break; }
    }
    var start = Math.max(0, at - Math.floor(width / 3));
    if (start > 0) { var sp = pick.indexOf(" ", start); start = sp > 0 && sp < at ? sp + 1 : start; }
    var end = Math.min(pick.length, start + width);
    if (end < pick.length) { var sp2 = pick.lastIndexOf(" ", end); end = sp2 > at ? sp2 : end; }
    var cut = (start > 0 ? "… " : "") + pick.slice(start, end) + (end < pick.length ? " …" : "");
    return marks(cut, ts);
  }

  /* The keyword entries a text can link to: their titles, longest first, as
     one pattern. "Burn (X)" and "Poison I" are linked by "Burn" and "Poison". */
  function linker(idx, lang) {
    var names = {};
    idx.docs.forEach(function (d) {
      if (d.section.kind !== "entry") return;
      var name = String(d.section[lang] || "").replace(/\s*\([^)]*\)\s*$/, "").replace(/\s+(?:I|II|III|IV|V)$/, "").trim();
      if (name.length >= 4 && !names[name]) names[name] = d.section.id;
    });
    var list = Object.keys(names).sort(function (a, b) { return b.length - a.length; });
    if (!list.length) return null;
    var esc = list.map(function (n) { return n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); });
    return { re: new RegExp("(^|[^0-9A-Za-zÀ-ÖØ-öø-ÿ])(" + esc.join("|") + ")(?![0-9A-Za-zÀ-ÖØ-öø-ÿ])", "g"), ids: names };
  }

  /* a text cut into [piece, sectionId|null]; each entry linked once per call
     sequence (pass the same `used` object for a whole section) */
  function links(text, link, used, self) {
    text = String(text || "");
    if (!link) return [[text, null]];
    var out = [], last = 0, m;
    link.re.lastIndex = 0;
    while ((m = link.re.exec(text))) {
      var id = link.ids[m[2]], at = m.index + m[1].length;
      if (id === self || used[id]) continue;
      used[id] = true;
      if (at > last) out.push([text.slice(last, at), null]);
      out.push([m[2], id]);
      last = at + m[2].length;
    }
    if (last < text.length) out.push([text.slice(last), null]);
    return out;
  }

  root.QuestRules = { fold: fold, words: words, stem: stem, terms: terms, index: index, search: search,
    marks: marks, snippet: snippet, linker: linker, links: links };
})(typeof window !== "undefined" ? window : this);

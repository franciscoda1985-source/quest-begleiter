QuestData.add({
 "chapters": [
  {
   "id": "story-test",
   "act": "Testakt (frei erfunden)",
   "label": "Testprolog",
   "order": 1
  },
  {
   "id": "story-late",
   "act": "Testakt (frei erfunden)",
   "label": "Testende: zu spät",
   "order": 5
  },
  {
   "id": "story-end",
   "act": "Testakt (frei erfunden)",
   "label": "Testfinale",
   "order": 6
  },
  {
   "id": "story-end-a",
   "act": "Testakt (frei erfunden)",
   "label": "Testfinale A",
   "order": 7
  },
  {
   "id": "story-end-b",
   "act": "Testakt (frei erfunden)",
   "label": "Testfinale B",
   "order": 8
  }
 ],
 "quests": [
  {
   "id": "test1",
   "act": "Testakt (frei erfunden)",
   "label": "Test-Quest 1",
   "order": 2
  },
  {
   "id": "test2",
   "act": "Testakt (frei erfunden)",
   "label": "Test-Quest 2",
   "order": 3
  },
  {
   "id": "test3",
   "act": "Testakt (frei erfunden)",
   "label": "Test-Quest 3",
   "order": 4
  }
 ],
 "entries": {
  "story-test": {
   "kind": "story",
   "page": 1,
   "title": "Testprolog",
   "blocks": [
    {
     "type": "lore",
     "de": "Im Hafen reden alle nur über die Enten. Weiter geht es mit [[q:test1|Test-Quest 1]].",
     "en": "In the harbour everyone talks about the ducks. Continue with [[q:test1|Test Quest 1]]."
    }
   ]
  },
  "test1-intro": {
   "kind": "intro",
   "page": 1,
   "title": "Einleitung",
   "blocks": [
    {
     "type": "lore",
     "de": "Der Leuchtturm der Enten ist seit 3 Nächten dunkel. Jemand muss die Laterne wieder anzünden.",
     "en": "The lighthouse of the ducks has been dark for 3 nights. Someone has to light the lantern again."
    },
    {
     "type": "hero",
     "hero": "Tharos",
     "de": "„Enten. Warum sind es immer Enten?“",
     "en": "\"Ducks. Why is it always ducks?\""
    },
    {
     "type": "hero",
     "hero": "Anari",
     "de": "„Ich habe Brot dabei. Nur für den Notfall.“",
     "en": "\"I brought bread. Just in case.\""
    }
   ]
  },
  "test1-setup": {
   "kind": "setup",
   "page": 2,
   "title": "Aufbau & Regeln",
   "blocks": [
    {
     "type": "kit",
     "de": "Tiles: 3B, 7A. Marker: Begegnung I (auf 3B), 2 Fässer. Helden starten auf (Eingang).",
     "en": "Tiles: 3B, 7A. Tokens: Encounter I (on 3B), 2 barrels. Heroes start on (Entrance).",
     "kit": {
      "tiles": [
       {
        "code": "3B",
        "de": "Teichufer",
        "en": "Pond shore"
       },
       {
        "code": "7A",
        "de": "",
        "en": ""
       }
      ],
      "tokens": [
       {
        "n": 1,
        "de": "Marker Begegnung I",
        "en": "Encounter I token",
        "on": "3B"
       },
       {
        "n": 2,
        "de": "Fass",
        "en": "Barrel",
        "on": "3B"
       }
      ],
      "heroes": [
       {
        "de": "Helden starten auf (Eingang)",
        "en": "Heroes start on (Entrance)",
        "on": "3B"
       }
      ]
     }
    },
    {
     "type": "setup",
     "de": "Platziert 2 Fässer neben dem Eingang.\nPlatziert die Begegnungsmarker I und II.",
     "en": "Place 2 barrels next to the entrance.\nPlace encounter tokens I and II."
    },
    {
     "type": "rules",
     "de": "Questregel: Nasse Felder kosten 1 zusätzlichen Bewegungspunkt.",
     "en": "Quest rule: wet spaces cost 1 additional movement point.",
     "flag": "Test-Markierung: so gedruckt, vermutlich anders gemeint."
    },
    {
     "type": "hint",
     "de": "Brot hilft nicht gegen jede Ente.",
     "en": "Bread does not help against every duck."
    }
   ]
  },
  "test1-end": {
   "kind": "rules",
   "page": 2,
   "title": "Questende",
   "blocks": [
    {
     "type": "rules",
     "de": "Die Quest endet, sobald alle Helden das Feld durch den Ausgang verlassen haben.",
     "en": "The quest ends once all heroes have left the field through the exit."
    }
   ]
  },
  "test1-enc-I": {
   "kind": "encounter",
   "page": 3,
   "title": "Begegnung I",
   "blocks": [
    {
     "type": "lore",
     "de": "Eine sehr große Ente versperrt die Treppe.",
     "en": "A very large duck blocks the stairs."
    },
    {
     "type": "condition",
     "de": "Würfelt eine Probe. Der Zielwert ist 12.",
     "en": "Roll a check. The target value is 12."
    }
   ],
   "parts": [
    {
     "id": "pass",
     "label": "Ergebnis: Probe geschafft",
     "blocks": [
      {
       "type": "result",
       "de": "Die Ente tritt zur Seite. Lest [[T01]] im Geheimen Logbuch (S. 6).",
       "en": "The duck steps aside. Read [[T01]] in the Secret Log (p. 6)."
      }
     ]
    },
    {
     "id": "fail",
     "label": "Ergebnis: Probe misslungen",
     "blocks": [
      {
       "type": "result",
       "de": "Die Ente schnattert empört. Jeder Held erleidet 1 Schaden. Legt den Marker für Begegnung II auf 7A.",
       "en": "The duck quacks indignantly. Each hero takes 1 damage. Place the Encounter II token on 7A."
      }
     ]
    }
   ]
  },
  "test1-enc-II": {
   "kind": "encounter",
   "page": 3,
   "title": "Begegnung II",
   "blocks": [
    {
     "type": "lore",
     "de": "Oben steht die Laterne.",
     "en": "The lantern stands at the top."
    },
    {
     "type": "twist",
     "de": "Wendung: Der Docht ist nass!",
     "en": "Twist: the wick is wet!"
    }
   ]
  },
  "test1-int-I": {
   "kind": "intrigue",
   "page": 4,
   "title": "Intrige I",
   "blocks": [
    {
     "type": "lore",
     "de": "Eine lose Diele knarrt. Wer nachsehen will, liest [[T02]].",
     "en": "A loose floorboard creaks. Whoever wants to look reads [[T02]]."
    }
   ]
  },
  "test1-ending": {
   "kind": "ending",
   "page": 5,
   "title": "Ende",
   "blocks": [
    {
     "type": "lore",
     "de": "Die Laterne brennt. Wählt, was zutrifft.",
     "en": "The lantern burns. Choose what applies."
    }
   ],
   "parts": [
    {
     "id": "a",
     "label": "Ende A",
     "blocks": [
      {
       "type": "lore",
       "de": "Die Enten ernennen euch zu Ehrenenten.",
       "en": "The ducks name you honorary ducks."
      }
     ]
    },
    {
     "id": "b",
     "label": "Ende B",
     "blocks": [
      {
       "type": "lore",
       "de": "Die Enten nehmen das Brot und gehen wortlos.",
       "en": "The ducks take the bread and leave without a word."
      }
     ]
    }
   ]
  },
  "sl-T01": {
   "kind": "secret",
   "page": 6,
   "title": "Geheimes Logbuch T01",
   "blocks": [
    {
     "type": "lore",
     "de": "Hinter der Ente liegt ein Schlüssel. Legt den Marker für Intrige I neben die Treppe.",
     "en": "Behind the duck lies a key. Place the Intrigue I token next to the stairs."
    }
   ]
  },
  "sl-T02": {
   "kind": "secret",
   "page": 6,
   "title": "Geheimes Logbuch T02",
   "blocks": [
    {
     "type": "lore",
     "de": "Unter der Diele findet ihr 4 alte Münzen.",
     "en": "Under the floorboard you find 4 old coins."
    }
   ]
  },
  "sl-E99-1": {
   "kind": "secret",
   "page": 6,
   "title": "Ereignis E99-1",
   "blocks": [
    {
     "type": "lore",
     "de": "Ihr helft dem Händler. Er schenkt euch eine Karte.",
     "en": "You help the merchant. He gives you a map."
    }
   ]
  },
  "test2-intro": {
   "kind": "intro",
   "page": 1,
   "title": "Test-Quest 2: Einleitung",
   "blocks": [
    {
     "type": "lore",
     "de": "Die Enten warten am Teich, Teil 2.",
     "en": "The ducks wait at the pond, part 2."
    }
   ]
  },
  "test2-setup": {
   "kind": "setup",
   "page": 1,
   "title": "Test-Quest 2: Aufbau",
   "blocks": [
    {
     "type": "lore",
     "de": "Stellt 2 Enten auf.",
     "en": "Place 2 ducks."
    }
   ]
  },
  "test2-end": {
   "kind": "rules",
   "page": 1,
   "title": "Test-Quest 2: Questende",
   "blocks": [
    {
     "type": "lore",
     "de": "Die Quest endet nach 2 Runden.",
     "en": "The quest ends after 2 rounds."
    }
   ]
  },
  "test2-ending": {
   "kind": "ending",
   "page": 1,
   "title": "Test-Quest 2: Ende",
   "blocks": [
    {
     "type": "lore",
     "de": "Die Enten sind zufrieden, Teil 2.",
     "en": "The ducks are content, part 2."
    }
   ]
  },
  "test3-intro": {
   "kind": "intro",
   "page": 1,
   "title": "Test-Quest 3: Einleitung",
   "blocks": [
    {
     "type": "lore",
     "de": "Die Enten warten am Teich, Teil 3.",
     "en": "The ducks wait at the pond, part 3."
    }
   ]
  },
  "test3-setup": {
   "kind": "setup",
   "page": 1,
   "title": "Test-Quest 3: Aufbau",
   "blocks": [
    {
     "type": "lore",
     "de": "Stellt 3 Enten auf.",
     "en": "Place 3 ducks."
    }
   ]
  },
  "test3-end": {
   "kind": "rules",
   "page": 1,
   "title": "Test-Quest 3: Questende",
   "blocks": [
    {
     "type": "lore",
     "de": "Die Quest endet nach 3 Runden.",
     "en": "The quest ends after 3 rounds."
    }
   ]
  },
  "test3-ending": {
   "kind": "ending",
   "page": 1,
   "title": "Test-Quest 3: Ende",
   "blocks": [
    {
     "type": "lore",
     "de": "Die Enten sind zufrieden, Teil 3.",
     "en": "The ducks are content, part 3."
    }
   ]
  },
  "story-late": {
   "kind": "story",
   "page": 1,
   "title": "Testende: zu spät",
   "blocks": [
    {
     "type": "lore",
     "de": "Ihr kommt zu spät; die Enten sind fort.",
     "en": "You are too late; the ducks are gone."
    }
   ]
  },
  "story-end": {
   "kind": "story",
   "page": 1,
   "title": "Testfinale",
   "blocks": [
    {
     "type": "lore",
     "de": "Wählt A (Brot) oder B (Körner).",
     "en": "Choose A (bread) or B (grain)."
    }
   ]
  },
  "story-end-a": {
   "kind": "ending",
   "page": 1,
   "title": "Testfinale A",
   "blocks": [
    {
     "type": "lore",
     "de": "Die Enten bekommen Brot.",
     "en": "The ducks get bread."
    }
   ]
  },
  "story-end-b": {
   "kind": "ending",
   "page": 1,
   "title": "Testfinale B",
   "blocks": [
    {
     "type": "lore",
     "de": "Die Enten bekommen Körner.",
     "en": "The ducks get grain."
    }
   ]
  }
 },
 "path": {
  "id": "test-path",
  "version": 1,
  "start": "story-test",
  "nodes": {
   "story-test": {
    "kind": "read",
    "entry": "story-test",
    "page": 1,
    "next": [
     {
      "to": "test1",
      "events": 0
     }
    ]
   },
   "test1": {
    "kind": "quest",
    "quest": "test1",
    "page": 2,
    "title": "Ententeich",
    "next": [
     {
      "to": "test2",
      "events": 2
     },
     {
      "to": "test3",
      "events": 1
     }
    ],
    "route": "nord",
    "other": [
     {
      "to": "test3",
      "events": 3
     }
    ]
   },
   "test2": {
    "kind": "quest",
    "quest": "test2",
    "page": 3,
    "title": "Schilfufer",
    "route": "nord",
    "next": [
     {
      "to": "test3",
      "events": 1
     },
     {
      "to": "story-end",
      "events": 2
     }
    ],
    "revisit": {
     "replay": false,
     "note": "Testhinweis: hier nur durchreisen."
    },
    "other": [
     {
      "to": "test1",
      "events": 2
     }
    ],
    "note": "Testhinweis zum Schritt mit Code [[A01]]."
   },
   "test3": {
    "kind": "quest",
    "quest": "test3",
    "page": 4,
    "title": "Mühlenwehr",
    "route": "sued",
    "next": [
     {
      "to": "test2",
      "events": 1
     },
     {
      "to": "story-end",
      "events": 1
     }
    ],
    "before": [
     {
      "to": "story-late",
      "label": "Nach Tag 13 angekommen"
     }
    ],
    "other": [
     {
      "to": "test1",
      "events": 3
     }
    ],
    "choose": "Wohin? (Testtext)"
   },
   "story-late": {
    "kind": "read",
    "entry": "story-late",
    "page": 5,
    "next": [
     {
      "to": "story-end",
      "events": 0
     }
    ]
   },
   "story-end": {
    "kind": "read",
    "entry": "story-end",
    "page": 6,
    "choose": "Eure Wahl (Test):",
    "routes": {
     "nord": "Nordweg",
     "nord+sued": "beide Wege",
     "sued": "Südweg"
    },
    "next": [
     {
      "to": "story-end-a",
      "events": 0,
      "label": "A"
     },
     {
      "to": "story-end-b",
      "events": 0,
      "label": "B",
      "unless": "story-late"
     }
    ]
   },
   "story-end-a": {
    "kind": "read",
    "entry": "story-end-a",
    "page": 7,
    "next": [
     {
      "to": "end",
      "events": 0
     }
    ]
   },
   "story-end-b": {
    "kind": "read",
    "entry": "story-end-b",
    "page": 7,
    "next": [
     {
      "to": "end",
      "events": 0
     }
    ]
   },
   "end": {
    "kind": "end",
    "page": 8,
    "next": [],
    "note": "Testende."
   }
  }
 },
 "rules": {
  "version": 1,
  "book": {
   "en": "Test rules",
   "de": "Testregeln"
  },
  "chapters": [
   {
    "en": "Test States",
    "de": "Testzustände",
    "page": 1
   },
   {
    "en": "Test Movement",
    "de": "Testbewegung",
    "page": 2
   }
  ],
  "sections": [
   {
    "id": "glimmering",
    "ch": 0,
    "en": "Glimmering",
    "de": "Schimmernd",
    "page": 1,
    "kind": "entry",
    "body": [
     {
      "en": "A Glimmering model glows. It loses Glimmering at the end of its turn.",
      "de": "Ein schimmerndes Modell leuchtet. Es verliert Schimmernd am Ende seines Zuges."
     }
    ]
   },
   {
    "id": "dizzy",
    "ch": 0,
    "en": "Dizzy",
    "de": "Schwindlig",
    "page": 1,
    "kind": "entry",
    "body": [
     {
      "en": "A Dizzy model halves its hops. A Glimmering model cannot be Dizzy.",
      "de": "Ein schwindliges Modell halbiert seine Hüpfer. Ein Schimmernd-Modell kann nicht Schwindlig sein."
     }
    ]
   },
   {
    "id": "hopping",
    "ch": 1,
    "en": "Hopping",
    "de": "Hüpfen",
    "page": 2,
    "kind": "section",
    "body": [
     {
      "en": "A model hops up to three squares.\n• Hops end on a free square.",
      "de": "Ein Modell hüpft bis zu drei Felder weit.\n• Hüpfer enden auf einem freien Feld."
     }
    ]
   }
  ]
 }
});

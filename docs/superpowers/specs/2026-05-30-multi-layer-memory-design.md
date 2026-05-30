# Design: Mehrschichtiges, selbst-lernendes Gedächtnis für Claude Code

**Datum:** 2026-05-30
**Status:** Design abgenommen — bereit für Implementierungsplan
**Scope:** Eine Claude-Code-Erweiterung, die jedem Git-Repo ein mehrschichtiges,
mergebares, selbst-lernendes Gedächtnis gibt. **Nur Design** — keine Umsetzung in diesem Dokument.

---

## 1. Ziel & Kontextabgrenzung

### Ziel
Claude Code um ein **mehrschichtiges Gedächtnis** erweitern, das:

- sich per **Init-Kommando** in jedes Git-Repo installieren lässt,
- seinen Speicher **im Repo** ablegt und **mergebar** ist (parallele Teamarbeit),
- aus sechs Schichten besteht (Session, Agent, Knowledge Base, Daily Notes, Nominations, Audit),
- in der Knowledge Base **nur wichtige, qualitätsgeprüfte** Punkte enthält,
- die **Pflicht-Nutzung** in allen Sessions und Agents verankert,
- **selbst lernend** ist (Erkenntnisse werden erfasst und kontrolliert befördert),
- die Arbeit der AI **laufend prüft** (Hooks fangen Fehler/Regelverstöße früh ab),
- Wissen **granular** abrufbar macht, damit der Context nicht aufgebläht wird.

### Nicht-Ziele (Abgrenzung)
- **Keine** Skills/Agents/Hooks für sonstige Entwicklungstätigkeiten.
- Dieses Dokument ist reines Design; keine Implementierung.

---

## 2. Architektur-Entscheidungen (abgenommen)

| # | Thema | Entscheidung |
|---|-------|--------------|
| 1 | Verpackung/Auslieferung | **Standalone-Installer** (npx), selbst-enthalten im Ziel-Repo |
| 2 | Speicherformat | **Hybrid je Schicht** — Markdown (editierbar) + append-only JSONL (Logs) |
| 3 | Abruf-Mechanismus | **Nur MCP-Server** — aller Abruf inkl. Startup über MCP-Tools |
| 4 | Enforcement | **Gestuft hard/soft** — Hard → PreToolUse `deny`, Soft → Hinweis, alles ins Audit |
| 5 | Lern-Pipeline | **Auto-Nominate → LLM-Judge → Mensch bestätigt**, konfigurierbare Auto-Schwelle |
| 6 | Verankerung Pflicht-Nutzung | **Mehrschichtig** — Hooks + MCP-Instructions + CLAUDE.md-Block + Agent-Preamble |
| 7 | Implementierungs-Stack | **Node.js / TypeScript** — MCP-Server + Hooks, npx-Installer |
| 8 | Suche | **Gestuft** mit optionaler Vektor-DB (T0 Keyword → T1 Vektor → T2 agentisch), graceful degradation |

---

## 3. Gesamtarchitektur

Drei Bausteine, alle in TypeScript:

1. **Installer-CLI** — `npx claude-memory <cmd>` mit `init`, `update`, `doctor`, `review`.
   Scaffoldet die Speicher-Struktur, verdrahtet Hooks & MCP in `.claude/settings.json`,
   patcht `CLAUDE.md` und `.gitattributes`, setzt Agent-Preamble.
2. **MCP-Server** (`claude-memory-mcp`) — die **zentrale Drehscheibe**. Liest/schreibt
   alle Memory-Dateien, bietet Such-, Schreib-, Enforcement- und Lern-Tools. Hält intern
   einen wegwerfbaren (gitignored) Suchindex.
3. **Hook-Scripts** (TS, via `node`) — dünne Klebeschicht an Lifecycle-Punkten, die **nur
   MCP-Tools aufrufen**. Keine Geschäftslogik in Hooks → gesamte Logik an einem testbaren Ort.

**Leitprinzip:** Hooks entscheiden nichts selbst; sie fragen den MCP. Logik lebt zentral und testbar.

---

## 4. Speicher-Layout im Repo

```
.claude-memory/                    # committed, im Repo
├── knowledge-base/                # KB — eine Regel = eine .md (editierbar, reviewbar)
│   └── <slug>.md                  # Frontmatter: id,title,tags,enforcement,match,scope,source,created
├── agents/<agent-name>/<slug>.md  # Agent Memory — pro Agent/Rolle persistent
├── sessions/<branch-or-id>.md     # Session Memory — pro Branch/Session (kein Sharing-Konflikt)
├── daily/YYYY-MM-DD.jsonl         # Daily Notes — append-only, Session-Logs + Handoff
├── nominations/queue.jsonl        # Nominations — append-only, Status-Maschine
├── audit/YYYY-MM.jsonl            # Audit Logs — append-only, Verdicts/Failures/Incidents
├── config.json                    # Schwellen, Enforcement-Defaults, Judge-/Such-Policy
├── .gitignore                     # ignoriert index/ und Vektor-DB-Artefakte
├── index/                         # abgeleiteter Such-/Vektor-Index — gitignored, wegwerfbar
└── .gitattributes                 # *.jsonl  merge=union
```

### Merge-Garantien
- **KB / Agent Memory:** eine Datei pro Fakt → Konflikt nur bei Edit *derselben* Regel.
- **JSONL (Daily/Nominations/Audit):** `merge=union` löst parallele Anhänge automatisch.
- **Session Memory:** pro Branch/Session eigene Datei → kollidiert nie.
- **Index/Vektor-DB:** gitignored → nie im Merge, jederzeit aus Markdown neu baubar.
- **Quelle der Wahrheit** bleibt immer Markdown/JSONL; Index ist abgeleitet & wegwerfbar.

---

## 5. Die sechs Gedächtnis-Schichten

| Schicht | Format | Geschrieben von | Gelesen bei | Lebensdauer |
|---------|--------|-----------------|-------------|-------------|
| **Session Memory** | MD pro Branch | Stop-Hook, `memory_session_update` | SessionStart | aktuelle Arbeit |
| **Agent Memory** | MD pro Agent | Judge/Promotion | gezielt via `memory_search` | über Sessions |
| **Knowledge Base** | MD, qualitätsgeprüft | nur Promotion (gated) | Startup (hard rules) + Suche | dauerhaft |
| **Daily Notes** | JSONL | Stop/SubagentStop | SessionStart (letzter Handoff) | chronologisch |
| **Nominations** | JSONL Status-Maschine | PostToolUse auto, Judge | Review-Command | bis promoted/rejected |
| **Audit Logs** | JSONL | jeder Verdict/Fehler | `review`, Trend-Report | dauerhaft |

**„Agent"-Schlüssel:** Name des Subagents/der Rolle; der Haupt-Thread ist `main`.

---

## 6. MCP-Tools (granularer Zugriff, Context-schonend)

- `memory_bootstrap()` → Startup-Paket: Pflicht-Direktive + **hard rules** + letzter Daily-Handoff.
  (Aufruf durch SessionStart-Hook.)
- `memory_search(query, layers?, limit?)` → granulare **Snippets** statt ganzer Dateien →
  verhindert Context-Aufblähen.
- `memory_get(id)` → vollständiger Eintrag bei Bedarf.
- `memory_check(tool, args)` → Enforcement: prüft pendende Tool-Aktion gegen hard rules →
  `allow | deny` + Grund. (Aufruf durch PreToolUse-Hook.)
- `memory_nominate(content, type, evidence)` → Kandidat in die Nominations-Queue.
- `memory_session_update(focus, tasks, open_questions)` → Session Memory aktualisieren.
- `memory_daily_append(entry)` → Daily Note / Handoff schreiben.
- `memory_propose()` / `memory_promote(id, decision)` → Judge schlägt vor, Mensch bestätigt.
- `memory_audit(event)` → Audit-Eintrag (meist intern).

---

## 7. Hook-Pipeline (laufende Prüfung)

| Hook | Aktion |
|------|--------|
| **SessionStart** | `memory_bootstrap` → Pflicht-Direktive + hard rules + letzter Handoff injizieren |
| **UserPromptSubmit** | `memory_search(prompt)` → nur passende Snippets granular nachladen |
| **PreToolUse** | `memory_check` → hard-rule-Verstoß ⇒ `deny`; Verdict ins Audit-Log |
| **PostToolUse** | Signale erkennen (gelöster Fehler, wiederkehrendes Muster) → `memory_nominate` |
| **Stop / SubagentStop** | Daily Note + Session-Handoff schreiben, Nominierungen flushen, optional Judge anstoßen |

---

## 8. Selbst-Lern-Pipeline (Nominations → Knowledge Base)

### Status-Maschine
```
nominated
   │  (LLM-Judge: Wichtigkeit, Allgemeingültigkeit, Dedup, KB-Konflikt-Check)
   ▼
proposed ──(rejected)──► verworfen (mit Begründung im Audit)
   │
   │  hohe Confidence + deterministisch prüfbar ⇒ optional Auto-promote
   │  Grenzfall ⇒ Mensch bestätigt via /memory-review
   ▼
promoted ──► neue KB-Datei
```

- Jeder Schritt wird ins **Audit-Log** geschrieben (Verdict-Trail für Trendanalyse).
- **Auto-Promote-Schwelle** in `config.json`. **Default konservativ:** nichts auto-promoten,
  alles `proposed` → menschliche Bestätigung. (Anpassbar, sobald Vertrauen besteht.)
- **Judge-Trigger:** primär per `/memory-review`-Command + optional am Session-Ende
  (nicht bei jedem `Stop`, um Token zu sparen).

### Judge-Ausführung
- **Gewählt:** Der Judge läuft als **Claude-Code-Subagent** (kein API-Key im MCP-Server nötig,
  läuft im Claude-Code-Kontext).
- **Dokumentierte Alternative:** Der MCP-Server fährt Claude **selbst** (Agent SDK / Messages-API)
  — relevant, falls der Judge unabhängig von einer laufenden Claude-Code-Session laufen soll.
  Erfordert Auth (API-Key in `config.json`/Env). Per Default aus.

---

## 9. Enforcement-Modell (gestuft hard/soft)

KB-Frontmatter macht Regeln **deterministisch prüfbar** (kein Raten):

```yaml
enforcement: hard            # hard | soft
match:                       # nur für hard: deterministische Bedingung
  tool: Bash
  pattern: "rm -rf /"        # Regex auf Tool-Args / Pfad
```

- **Hard rules:** PreToolUse wertet die `match`-Bedingung gegen den pendenden Tool-Call aus →
  bei Treffer `deny` + Grund. Harte Durchsetzung mit **minimalen Falsch-Positiven**, weil nur
  explizit als `hard` markierte, deterministisch prüfbare Regeln blockieren.
- **Soft rules:** erscheinen als Hinweis/Kontext, blockieren nie.
- **Jeder Verdict** (allow/deny) wird ins Audit-Log geschrieben → Qualitäts-Trendanalyse.

---

## 10. Verankerung der Pflicht-Nutzung (mehrschichtig)

Damit „in *allen* Sessions **und** Agents" wirklich erfüllt ist, mehrere redundante Andockpunkte
mit knapper, einheitlicher Formulierung:

1. **CLAUDE.md-Block** — Installer patcht einen knappen Pflicht-Block ins Repo (projektweit, reviewbar).
2. **MCP-Server-Instructions** — server-level Instructions, präsent wo immer der MCP geladen ist.
3. **SessionStart- / UserPromptSubmit-Hooks** — injizieren Direktive + relevante KB live.
4. **Agent-Preamble** — Installer setzt ein Standard-Preamble in vorhandene Agent-Definitionen
   → deckt Subagents ab, die SessionStart nicht zwingend durchlaufen.

---

## 11. Such-Architektur (gestuft, graceful degradation)

Tiers fallen sauber nach unten durch — der MCP funktioniert **immer**, auch ohne Vektor-DB / ohne API:

- **Tier 0 — Keyword/FTS** (immer verfügbar, null Deps): Volltext über Markdown/JSONL.
- **Tier 1 — Vektor-Semantik** (optional): Embedding je Eintrag, semantische Ähnlichkeitssuche.
  Vektor-DB ist **gitignored & wegwerfbar**, jederzeit aus den Markdown-Quellen neu baubar.
- **Tier 2 — Agentisch** (optional, Default aus): Claude für Query-Expansion / Re-Ranking /
  Synthese; läuft als **Claude-Code-Subagent** (gewählt). Alternative: MCP fährt Claude selbst.

Fehlt Tier 1/2 (keine DB / kein Key), nutzt der MCP automatisch die darunterliegende Stufe.

### Offene Detail-Entscheidungen (in Implementierungsplan zu klären)

**Vektor-DB-Backend (Tier 1)** — Optionen für den Plan:
- **Embedded-Datei** (z. B. sqlite-vec / LanceDB) — lokal, gitignored, kein Service, aus Markdown neu baubar, team-trivial. *(Tendenz/Empfehlung)*
- **Externer Service** (Qdrant / Chroma) — mächtiger/skalierbarer, aber jeder im Team muss ihn betreiben.
- **In-Memory** (hnswlib) — null Persistenz-Deps, Aufbau bei jedem Start aus Markdown.

**Embedding-Provider (Tier 1) Default** — Optionen für den Plan:
- **Lokales Modell** (transformers.js / fastembed) — kein API-Key, keine Kosten, datenschutzfreundlich; Modell-Download, langsamer. *(Tendenz/Empfehlung)*
- **Voyage AI** — Anthropics empfohlener Embedding-Partner, Top-Qualität; API-Key & Kosten, Daten verlassen die Maschine.
- **Konfigurierbar, kein Default** — Provider rein über `config.json`; ohne Konfig bleibt es bei Tier-0-Keyword-Suche.

---

## 12. Installer-CLI

`npx claude-memory <command>`:

- **`init`** — legt `.claude-memory/` an, patcht `.claude/settings.json` (Hooks + MCP-Server-
  Registrierung), patcht `CLAUDE.md`-Pflichtblock, setzt `.gitattributes` (`*.jsonl merge=union`)
  und Agent-Preamble, schreibt `config.json` mit Defaults.
- **`update`** — aktualisiert Hook-/MCP-Code & Konfig im Repo auf neue Version (löst die
  Update-Pflege-Schwäche des Standalone-Modells).
- **`doctor`** — prüft Setup (Hooks registriert, MCP erreichbar, `.gitattributes` korrekt,
  Node-Version, optionale Vektor-DB/Embedding-Verfügbarkeit).
- **`review`** — öffnet/bearbeitet die Nominations-Queue für menschliche Promotion-Bestätigung
  (auch als `/memory-review` verfügbar).

---

## 13. Komponenten-Übersicht (Isolation & Verantwortlichkeiten)

| Unit | Verantwortung | Schnittstelle | Abhängigkeiten |
|------|---------------|---------------|----------------|
| Installer-CLI | Setup/Update/Diagnose im Repo | `npx`-Subcommands | Dateisystem, settings.json |
| MCP-Server | Lesen/Schreiben/Suchen/Enforcen/Lernen | MCP-Tools (Abschnitt 6) | Speicher-Dateien, opt. Vektor-DB/LLM |
| Storage-Layer | Markdown/JSONL lesen/schreiben, Frontmatter | interne API | Dateisystem |
| Search-Layer | T0/T1/T2 + Fallback | `memory_search` | Storage, opt. Embeddings |
| Enforcement-Layer | `match`-Auswertung, Verdicts | `memory_check` | KB, Audit |
| Learning-Layer | Nominate → Judge → Promote | `memory_nominate/propose/promote` | Nominations, KB, Audit, opt. Claude |
| Hook-Scripts | Lifecycle → MCP-Calls | settings.json-Hooks | MCP-Server |

Jede Unit hat einen klaren Zweck, kommuniziert über definierte Schnittstellen und ist isoliert testbar.

---

## 14. Zusammengefasste offene Punkte für den Implementierungsplan

1. Vektor-DB-Backend: Embedded-Datei / Externer Service / In-Memory (s. Abschnitt 11).
2. Embedding-Provider-Default: Lokales Modell / Voyage AI / konfigurierbar (s. Abschnitt 11).
3. Genaue Auto-Promote-Schwellen & Judge-Trigger-Kadenz (Default konservativ, Abschnitt 8).
4. Konkrete Felder/Schema von `config.json`.
5. Genaues Format der PostToolUse-Signal-Erkennung für Auto-Nominierung.

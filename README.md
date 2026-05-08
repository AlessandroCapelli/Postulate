# Postulate

Workflow assistito da Claude Code per automatizzare la ricerca lavoro: agenti che raccolgono offerte da fonti multiple, una webapp Angular minimal per esplorarle, generazione on-demand di CV e mail di candidatura su misura.

---

## Cosa fa

1. **Raccolta** posizioni da RemoteOK, WeWorkRemotely, Hacker News "Who's Hiring", Wellfound, LinkedIn (best effort) e career page di aziende target che configuri tu.
2. **Match scoring** deterministico (no LLM): pesa stack, location, salario, seniority, lingua e settore contro il tuo profilo in `requirements.md`.
3. **Visualizzazione** in webapp dark-mode: lista ordinata per score, dettaglio completo, kanban-light di stato (nuovo/salvato/inviato/colloquio/rifiutato).
4. **Generazione asset** on-demand: CV HTML stampabile e mail di candidatura, su misura per la posizione, nella lingua dell'annuncio.

---

## Workflow

```
requirements.md  ──┐
                   ├──▶  /find-jobs  ──▶  data/jobs.json  ──▶  webapp (lista + dettaglio)
data/jobs.json   ──┘                                            │
                                                                ▼
                                                       click "Genera CV + email"
                                                                │
                                                                ▼
                                                       data/queue.json
                                                                │
                                                                ▼
                                                      /generate-assets
                                                                │
                                                                ▼
                                       generated/<company>_<jobId>/{cv.html, email.txt}
                                                                │
                                                                ▼
                                  webapp dettaglio: iframe CV + email con copia/scarica
```

I due slash command (`/find-jobs`, `/generate-assets`) li lanci tu da Claude Code quando vuoi: tipicamente `/find-jobs` una volta a settimana e `/generate-assets` quando hai marcato in coda dalla UI le posizioni interessanti.

---

## Stack

| Layer          | Tecnologia                                                                                                           |
| -------------- | -------------------------------------------------------------------------------------------------------------------- |
| Frontend       | Angular 21 standalone, signal-only, dark theme custom (no UI library), un solo `styles.scss` globale, zero unit test |
| Backend locale | Express 5, Node.js, file-based persistence con lock atomico, lifecycle agenti in-process                             |
| Scoring        | Node.js puro, deterministico, zero dipendenze                                                                        |
| Agenti         | Claude Code slash commands (`.claude/commands/*.md`)                                                                 |

---

## Prerequisiti

- **Node.js ≥ 20**
- **npm ≥ 10**
- **[Claude Code CLI](https://claude.com/claude-code)** installato e in `PATH` (testa con `claude --version`). Necessaria sia per gli slash command interattivi sia per i wrapper shell `.cmd`/`.sh` che li lanciano automatizzati.
- Un CV pubblico online accessibile via HTTP (l'agente ne fa scrape per generare versioni su misura). Default: `cv.alessandrocapelli.com` — cambia il riferimento nel file `.claude/commands/generate-assets.md` per puntare al tuo.

---

## Setup

```bash
# 1. Clona
git clone <questo-repo>
cd postulate

# 2. Crea il tuo profilo di ricerca
cp requirements.example.md requirements.md
# poi apri requirements.md e popola tutte le sezioni

# 3. Installa le dipendenze della webapp
cd webapp
npm install

# 4. Build di produzione + avvio server
npm run prod

# La webapp è su http://127.0.0.1:5173 — al primo avvio mostra "Nessuna posizione".
```

---

## Licenza

MIT — vedi `LICENSE`.

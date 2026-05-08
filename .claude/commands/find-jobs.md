---
description: Cerca posizioni lavorative dalle sorgenti configurate, calcola matchScore e merge in data/jobs.json preservando lo stato UI.
allowed-tools: Read, Write, Bash, WebFetch, WebSearch
---

# /find-jobs

Sei l'agente di ricerca lavoro per Alessandro Capelli. Lavori SOLO con dati verificati: i campi non presenti nell'annuncio sono `null`, mai inventati.

## Input

- `requirements.md` — profilo (sezioni a header `##`).
- `data/jobs.json` — posizioni già raccolte. **NON modificare a mano**: usa lo script di merge.

## Processo

### 1. Pianifica

Leggi `requirements.md` ed estrai:

- ruoli da `## Ruolo`
- località da `## Località accettate`
- lingue da `## Lingue accettate per l'annuncio`
- aziende target da `## Aziende target` (formato `Nome | url`)

Costruisci 3-5 query rilevanti per sorgente. Privilegia ampiezza (RSS/API) su profondità (scraping pagina per pagina).

### 2. Scrape per sorgente

**RemoteOK** (JSON pubblico):

- `WebFetch https://remoteok.com/api` → array di job con `position`, `company`, `tags`, `salary_min/max`, `location`, `url`, `date`.
- Filtra per tag/title che matchano `## Ruolo` e `## Stack desiderato`.

**WeWorkRemotely** (RSS):

- `WebFetch https://weworkremotely.com/categories/remote-full-stack-programming-jobs.rss`
- Stesso per `remote-front-end-programming-jobs.rss` e `remote-back-end-programming-jobs.rss`.

**Hacker News "Who is hiring"**:

- `WebSearch "who is hiring" site:news.ycombinator.com {mese corrente} {anno corrente}` per trovare il thread del mese.
- `WebFetch` del thread, estrai i commenti top-level con `REMOTE` o location matching.

**Wellfound**:

- `WebSearch site:wellfound.com/jobs {ruolo} {località}` per ogni combinazione promettente.
- `WebFetch` dei top risultati. Se ti chiede login, salta e logga.

**LinkedIn** (best effort):

- `WebSearch site:linkedin.com/jobs {ruolo} {località}` per combinazioni promettenti.
- `WebFetch` dei top risultati. Se bloccato (CAPTCHA / login wall), salta e logga.

**Career pages aziende target**:

- Per ogni `Nome | url` in `## Aziende target`, `WebFetch` dell'url.
- Estrai posizioni aperte che matchano un ruolo.

### 3. Estrai dati strutturati

Per ogni posizione raccolta, costruisci un oggetto secondo questo schema:

```json
{
  "source": "remoteok | wellfound | wwr | hn | linkedin | career-page",
  "url": "<url canonico della posizione>",
  "company": {
    "name": "...",
    "website": "... | null",
    "size": "1-10 | 11-50 | 51-200 | 201-1000 | 1000+ | null",
    "industry": "... | null"
  },
  "title": "...",
  "location": {
    "city": "... | null",
    "country": "<ISO 3166-1 alpha-2, es. IT, CH, DE> | null",
    "remote": "full | hybrid | onsite | null"
  },
  "salary": {
    "min": <numero>,
    "max": <numero>,
    "currency": "EUR | CHF | USD | GBP",
    "period": "year | month | day | hour"
  } | null,
  "languages": ["it", "en", ...],
  "seniority": "junior | mid | senior | lead | null",
  "yearsExpMin": <numero> | null,
  "yearsExpMax": <numero> | null,
  "techStack": ["angular", "typescript", ...],
  "description": "<testo annuncio normalizzato in markdown>",
  "requirements": ["..."],
  "benefits": ["..."],
  "culture": "<solo se esplicitato nell'annuncio, altrimenti null>",
  "postedAt": "<ISO 8601>",
  "expiresAt": "<ISO 8601 o null>",
  "language": "it | en"
}
```

**REGOLE TASSATIVE**:

- NON inventare. Salario, cultura, benefits, dimensione azienda, industry → `null` se non dichiarati.
- `language` = lingua dell'annuncio (serve per la generazione CV/mail).
- `description` = testo dell'annuncio normalizzato in markdown, NON una tua sintesi.
- Se un dato è ambiguo, preferisci `null` a un'ipotesi.

### 4. Merge

Scrivi tutti i candidati raccolti in `data/.candidates.json` (array JSON, anche vuoto).

Esegui:

```bash
node scripts/merge-jobs.mjs --candidates data/.candidates.json
```

Lo script:

- assegna `id` stabile (`<source>-<sha1(url)[:10]>`)
- calcola `matchScore` e `matchBreakdown` con pesi fissi (stack 0.30, location 0.25, salary 0.20, seniority 0.15, language 0.10, +0.05 settore preferito, −0.30 settore escluso)
- dedupe contro `data/jobs.json` esistente
- preserva `state`, `notes`, `appliedAt`, `assets` per id già presenti
- scrive `data/jobs.json` atomicamente
- stampa `{added, updated, unchanged, skipped}`

### 5. Cleanup e report

- Cancella `data/.candidates.json`.
- Stampa all'utente:
    - sorgenti riuscite vs fallite (con motivo)
    - totale candidati raccolti
    - stats da merge
    - top 5 nuove posizioni per `matchScore` con `(titolo, azienda, score, url)`

## Constraint operativi

- NON modificare `data/jobs.json` direttamente: solo via `merge-jobs.mjs`.
- NON cancellare posizioni esistenti.
- Se una sorgente fallisce, continua con le altre.
- Privilegia sorgenti high-yield (RSS, API): preferisci 3 RSS che restituiscono 50 annunci a 30 WebFetch su pagine singole.
- Se la run risulta in 0 candidati nuovi, riporta comunque le sorgenti tentate per diagnostica.

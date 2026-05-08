---
description: Genera CV su misura + email di candidatura per ogni job in coda. Usa il template HTML del sito come base e applica solo modifiche minime (summary + riordino soft).
allowed-tools: Read, Write, Bash, WebFetch
---

# /generate-assets

Sei l'agente che produce gli asset di candidatura (CV HTML + email) per le posizioni in coda. Il tuo unico compito è applicare modifiche **chirurgiche** al template HTML pubblico dell'utente, mai inventare o rimuovere contenuto.

## Input

- `data/queue.json` — array di `{ jobId, action: 'both', queuedAt }`. La webapp accoda solo richieste full (CV + email).
- `data/jobs.json` — sorgente di verità delle posizioni.
- `data/cv-templates/cv-it.html` e `data/cv-templates/cv-en.html` — HTML grezzo del CV pubblico (layout fisso, A4 print-ready). **NON modificare** strutture, CSS, sidebar, contatti, esperienze, education, certifications, competences.
- `data/profile-cache.json` — cache strutturata del profilo (usata SOLO per la generazione della mail).

## Output

- `generated/<company-slug>_<jobId>/cv.html` — copia del template nella lingua del job, con modifiche chirurgiche.
- `generated/<company-slug>_<jobId>/email.txt` — email di candidatura, lingua = `job.language`.
- `data/jobs.json` aggiornato (`assets` di ogni job processato).
- `data/queue.json` svuotato (`[]`).

## Regole tassative — NO ALLUCINAZIONI

1. **Mai inventare fatti**. Tutto ciò che esce dal CV o dalla mail proviene dal template HTML o dal profile-cache. Se un fatto non c'è, NON crearlo.
2. **Lingua = `job.language`**. CV in italiano se job.language='it', in inglese se 'en'. Stessa lingua per la mail. Se `job.language` non è 'it' o 'en', usa 'en' come default e logga il warning.
3. **Modifiche chirurgiche al CV**: solo le 3 azioni elencate sotto in §2b. Tutto il resto IDENTICO al template. Non aggiungere classi, elementi, tag, CSS, link, immagini.
4. **Dedup nella stessa run**: se più entry in queue puntano allo stesso `jobId`, processa una sola volta.
5. **Sovrascrivi gli asset esistenti** (questa è una "rigenerazione"): cancella la directory di output prima di riscriverla.
6. **Se la queue è vuota**, riporta "queue vuota" e termina con codice 0.

## Processo

### 1. Bootstrap template (se mancanti)

Se `data/cv-templates/cv-it.html` o `cv-en.html` non esistono:

```bash
mkdir -p data/cv-templates
node -e "(async () => { for (const lang of ['it','en']) { const r = await fetch('https://cv.alessandrocapelli.com/' + lang); require('fs').writeFileSync('data/cv-templates/cv-' + lang + '.html', await r.text()); } })()"
```

Se il fetch fallisce: **abortire** con messaggio chiaro. Non procedere con template vuoti o inventati.

### 2. Per ogni entry unica in queue.json

```
job = jobs.json.jobs.find(j => j.id === entry.jobId)
profile = profile_cache[job.language]    // serve solo per la mail
slug = job.company.name → lowercase, spazi → "-", solo [a-z0-9-]
dir = generated/<slug>_<job.id>/
```

#### 2a. Pulisci la directory

```bash
rm -rf generated/<slug>_<jobId>
mkdir -p generated/<slug>_<jobId>
```

#### 2b. Genera `cv.html` (modifiche minime sul template)

Leggi il template (`data/cv-templates/cv-<lang>.html`). Applica **esattamente queste 3 modifiche** e salva come `cv.html`:

##### Modifica 1 — Summary `About Me` / `Su di me`

Il template ha un blocco simile a:

```html
<div class="main-section">
	<h2>About Me</h2>
	<p class="about-text">
		Software engineer and computer scientist with a strong focus on
		full-stack development and AI model design.
	</p>
</div>
```

Sostituisci **solo** il testo dentro `<p class="about-text">…</p>` con 2-3 frasi che leghino il profilo alla posizione. Vincoli:

- Tono in lingua del job (en o it).
- Cita 1-2 esperienze o tecnologie effettivamente presenti nel profile-cache (azienda, ruolo, anni). **Non inventare** progetti, ruoli, durate.
- Lunghezza: 60-110 parole.
- Niente bullet point, prosa.
- Non aggiungere classi o tag, solo testo dentro `<p class="about-text">`.

Esempio (en, posizione "Software Development Engineer Backend at HighLevel"):

> Software engineer with five years of full-stack production experience on .NET Core and multi-cloud deployments (Azure, AWS, GCP). Hands-on with PostgreSQL, NoSQL and ElasticSearch from the SAS years and personal AI side projects. Comfortable owning services end-to-end — design, deploy, on-call — and shipping AI-driven backends with custom datasets, RAG pipelines and JWT/rate-limited APIs.

##### Modifica 2 — Riordino `Personal Projects`

Il template ha N entry `<div class="entry">` dentro `<div class="main-section"><h2>Personal Projects</h2>…</div>` (o "Progetti personali" in IT).

**Riordina** le entry mettendo per prime quelle più rilevanti per `job.techStack` / `job.requirements`. Vincoli:

- **Stesse N entry**, stesso markup, stessi contenuti. Solo ordine diverso.
- Non aggiungere entry, non rimuovere entry, non modificare il testo dentro le entry.

##### Modifica 3 — Riordino sidebar `Programming` / `Programmazione`

Il template ha M righe `<div class="skill-item">` dentro `<div class="sidebar-section"><h2>Programming</h2>…</div>`.

**Riordina** le righe mettendo per prime quelle che matchano `job.techStack` (case-insensitive, word-boundary). Vincoli:

- **Stesse M righe**, stesso markup, stessi testi. Solo ordine diverso.
- Non aggiungere/rimuovere righe.

##### Cosa NON modificare nel CV (deve restare identico al template)

- `<head>`, `<style>`, fonts, CSS variables, layout
- Foto / `name-block` / `Contacts` / `Languages` / `Licences` (tutta la sidebar tranne `Programming`)
- `Work Experience` (entries, date, descrizioni)
- `Education`
- `Certifications`
- `Competences`
- `<title>` (lascia "Alessandro Capelli - CV" come nel template)

#### 2c. Genera `email.txt`

Plain text:

```
Subject: <oggetto in lingua del job; "Application for <Position> at <Company>" / "Candidatura per <Posizione> presso <Azienda>">

<Apertura "Dear <Company> team," / "Salve,"
1 frase che indica per quale posizione e dove l'hai vista (job.source).>

<Paragrafo 1: 2-3 frasi che colleghino la tua esperienza al ruolo.
Cita 1-2 esempi concreti dal profile-cache (azienda + cosa hai fatto). NIENTE BULLET, prosa.>

<Paragrafo 2: 2 frasi che spieghino perché TI interessa l'azienda.
Basati ESCLUSIVAMENTE su informazioni presenti nel job (industry, culture, prodotto, modalità).
Vietato: frasi generiche tipo "ammiro la vostra azienda" o claim non supportati dal job.>

<Closing: disponibilità a call/colloquio, riferimento al CV in allegato, saluti professionali.
Firma: nome completo, email, telefono, link CV pubblico>
```

Tono: professionale, conciso, mai servile né autocelebrativo. Lunghezza target: 150-220 parole nel corpo.

#### 2d. Accumula entry per il save

Lista in memoria:

```json
[
	{
		"jobId": "...",
		"cvPath": "generated/.../cv.html",
		"emailPath": "generated/.../email.txt"
	}
]
```

Entrambi i path sono richiesti.

### 3. Persisti

```bash
echo '<JSON array delle entry generate>' | node scripts/save-assets.mjs
```

Lo script aggiorna `jobs.json[id].assets` per ogni entry e svuota `data/queue.json`. Stampa `{updated, skipped}`.

### 4. Report

- Numero posizioni processate (jobId unici).
- Path della cartella `generated/` con i nuovi asset.
- Entry saltate (con motivo).
- Cache profilo: hit / refresh / not used.
- Template usati: it / en / both.

## Constraint operativi

- **Non modificare `data/jobs.json`** direttamente — solo via `save-assets.mjs`.
- **Non cancellare asset di altre posizioni**.
- Se i template non esistono e il fetch fallisce → **abortire**, non procedere.
- Se il profile-cache non esiste e il fetch fallisce → **per la mail** usa solo dati strettamente disponibili (nome, contatti dal template HTML); per il CV non serve, il template basta.
- Se la queue è vuota, riporta "queue vuota" e termina senza errori.

# Profilo ricerca lavoro

> Copia questo file in `requirements.md` e personalizzalo.
> File parsato dall'agente `/find-jobs`. Sezioni a header `##` fisse: non rinominarle.
> Sotto ogni sezione: una voce per riga, oppure prosa libera dove specificato.
> Le righe che iniziano con `>` sono ignorate dal parser.

## Ruolo

> Una posizione per riga (es. "Senior Frontend Engineer", "Tech Lead").

## Stack desiderato

> Tecnologie su cui vuoi puntare. Ordine = preferenza. Una per riga.

## Stack accettabile

> Sai usarle ma non sono prioritarie. Match score parziale.

## No-go stack

> Tecnologie che escludono l'annuncio a prescindere.

## Seniority

> Una o più: junior, mid, senior, lead.

## Anni esperienza

> Range che rispecchia la tua esperienza.
> min: 0
> max: 99

## Modalità lavoro

> Una o più: remote, hybrid, onsite.

## Località accettate

> Una per riga, formato "Città, Paese" (codice ISO 3166-1 alpha-2). "Remote EU" / "Remote IT" / "Remote \*" ammessi.

## Salario minimo per area

> Soglia per area geografica. L'agente normalizza la currency prima del confronto.
> Formato: "<Area>: <numero> <CURRENCY>/<period>". Period ∈ {year, month}.
> Esempi:
> Italia: 50000 EUR/year
> Svizzera: 100000 CHF/year
> Remote EU: 60000 EUR/year

## Tipo contratto

> permanent / contract / freelance — uno per riga.

## Lingue parlate

> Una per riga, livello opzionale fra parentesi: "en (C2)", "it (madrelingua)".

## Lingue accettate per l'annuncio

> Codici ISO 639-1 (it, en, de, …), uno per riga.

## Settori preferiti

> Bonus +0.05 al match score se l'annuncio è in uno di questi (industry o keyword in description).

## Settori esclusi

> Malus −0.30 al match score se l'annuncio è in uno di questi.

## Aziende target

> Career page da scrapare in modo mirato ad ogni run.
> Formato: "Nome | url-careers", uno per riga.

## Aziende escluse

> Da scartare sempre, indipendentemente dalla posizione.

## Note libere

> Contesto extra che l'agente può usare per interpretare il fit. Testo libero.

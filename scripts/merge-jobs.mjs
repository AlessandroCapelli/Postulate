#!/usr/bin/env node
// Deterministic merge: parse requirements, compute matchScore, dedup, preserve UI fields.
// Usage: node scripts/merge-jobs.mjs --candidates <path> [--requirements <path>] [--jobs <path>]

import { createHash } from "node:crypto";
import { readFileSync, renameSync, writeFileSync } from "node:fs";

const RATES_TO_EUR = { EUR: 1, CHF: 1.05, USD: 0.92, GBP: 1.17 };
const PERIOD_TO_YEAR = { year: 1, month: 12, week: 52, day: 220, hour: 1760 };
const SECTOR_BONUS = 0.05;
const SECTOR_MALUS = 0.3;
const WEIGHTS = {
	stack: 0.3,
	location: 0.25,
	salary: 0.2,
	seniority: 0.15,
	language: 0.1,
};

function parseArgs(argv) {
	const out = {};
	for (let i = 0; i < argv.length; i += 2)
		out[argv[i].replace(/^--/, "")] = argv[i + 1];
	return out;
}

function parseRequirements(text) {
	const sections = {};
	let current = null,
		buffer = [];
	for (const line of text.split(/\r?\n/)) {
		const m = /^## (.+?)\s*$/.exec(line);
		if (m) {
			if (current) sections[current] = buffer.join("\n").trim();
			current = m[1];
			buffer = [];
		} else if (current && !line.startsWith(">") && !line.startsWith("#")) {
			buffer.push(line);
		}
	}
	if (current) sections[current] = buffer.join("\n").trim();

	const lines = (key) =>
		(sections[key] ?? "")
			.split("\n")
			.map((l) => l.trim())
			.filter(Boolean);

	return {
		roles: lines("Ruolo"),
		stackDesired: lines("Stack desiderato"),
		stackAcceptable: lines("Stack accettabile"),
		stackNoGo: lines("No-go stack"),
		seniority: lines("Seniority").map((s) => s.toLowerCase()),
		yearsExp: parseYearsRange(sections["Anni esperienza"]),
		workMode: lines("Modalità lavoro").map((s) => s.toLowerCase()),
		locations: lines("Località accettate"),
		salaryByArea: parseSalaryMap(sections["Salario minimo per area"]),
		contractType: lines("Tipo contratto"),
		languagesAccepted: lines("Lingue accettate per l'annuncio").map((s) =>
			s.toLowerCase(),
		),
		sectorsPreferred: lines("Settori preferiti").map((s) =>
			s.toLowerCase(),
		),
		sectorsExcluded: lines("Settori esclusi").map((s) => s.toLowerCase()),
		companiesExcluded: lines("Aziende escluse").map((s) => s.toLowerCase()),
	};
}

function parseYearsRange(text) {
	if (!text) return { min: null, max: null };
	const min = /min:\s*(\d+)/i.exec(text)?.[1];
	const max = /max:\s*(\d+)/i.exec(text)?.[1];
	return { min: min ? +min : null, max: max ? +max : null };
}

function parseSalaryMap(text) {
	const map = {};
	if (!text) return map;
	for (const line of text.split("\n")) {
		const m = /^([^:]+):\s*(\d+)\s*([A-Z]{3})\s*\/\s*(year|month)/i.exec(
			line.trim(),
		);
		if (m)
			map[m[1].trim().toLowerCase()] = {
				value: +m[2],
				currency: m[3].toUpperCase(),
				period: m[4].toLowerCase(),
			};
	}
	return map;
}

function tagMatches(tech, query) {
	const norm = (s) =>
		s
			.toLowerCase()
			.replace(/[^a-z0-9 ]/g, " ")
			.replace(/\s+/g, " ")
			.trim();
	const t = norm(tech);
	const q = norm(query);
	if (!t || !q) return false;
	const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
	return new RegExp(`(^|\\s)${escaped}(\\s|$)`).test(t);
}

function scoreStack(job, req) {
	const tech = (job.techStack ?? []).map((s) => s.toLowerCase());
	if (tech.length === 0) return 0;
	const hasNoGo = req.stackNoGo.some((n) =>
		tech.some((t) => tagMatches(t, n)),
	);
	if (hasNoGo) return 0;
	const matchedDesired = req.stackDesired.filter((d) =>
		tech.some((t) => tagMatches(t, d)),
	).length;
	const matchedAcceptable = req.stackAcceptable.filter((a) =>
		tech.some((t) => tagMatches(t, a)),
	).length;
	return Math.min((matchedDesired + 0.3 * matchedAcceptable) / 3, 1);
}

function scoreLocation(job, req) {
	const loc = job.location ?? {};
	const cities = req.locations;
	const isRemoteJob = loc.remote === "full";
	const acceptsRemote = cities.some((c) => /^remote/i.test(c));
	const acceptsHybrid = req.workMode.includes("hybrid");
	const acceptsOnsite = req.workMode.includes("onsite");

	if (
		loc.remote &&
		!req.workMode.includes(loc.remote) &&
		!(isRemoteJob && acceptsRemote)
	) {
		if (loc.remote === "onsite" && !acceptsOnsite) return 0;
		if (loc.remote === "hybrid" && !acceptsHybrid) return 0;
	}
	if (isRemoteJob && acceptsRemote) return 1;

	const cityCountry = `${loc.city ?? ""}, ${loc.country ?? ""}`.toLowerCase();
	if (cities.some((c) => cityCountry.includes(c.toLowerCase()))) return 1;
	if (
		loc.country &&
		cities.some((c) =>
			c.toLowerCase().endsWith(`, ${loc.country.toLowerCase()}`),
		)
	)
		return 0.5;
	return 0;
}

function pickArea(job, req) {
	const country = (job.location?.country ?? "").toUpperCase();
	if (country === "CH" && req.salaryByArea["svizzera"]) return "svizzera";
	if (country === "IT" && req.salaryByArea["italia"]) return "italia";
	if (req.salaryByArea["remote eu"]) return "remote eu";
	return Object.keys(req.salaryByArea)[0];
}

function toEurYear(amount, currency, period) {
	const rate = RATES_TO_EUR[(currency ?? "EUR").toUpperCase()] ?? 1;
	const periodMul = PERIOD_TO_YEAR[(period ?? "year").toLowerCase()] ?? 1;
	return amount * rate * periodMul;
}

function scoreSalary(job, req) {
	if (!job.salary || job.salary.min == null) return 0.7;
	const area = pickArea(job, req);
	const threshold = req.salaryByArea[area];
	if (!threshold) return 0.7;
	const minEur = toEurYear(
		job.salary.min,
		job.salary.currency,
		job.salary.period,
	);
	const maxEur = toEurYear(
		job.salary.max ?? job.salary.min,
		job.salary.currency,
		job.salary.period,
	);
	const thresholdEur = toEurYear(
		threshold.value,
		threshold.currency,
		threshold.period,
	);
	if (minEur >= thresholdEur) return 1;
	if (maxEur >= thresholdEur) return 0.5;
	return 0;
}

function scoreSeniority(job, req) {
	if (job.seniority && req.seniority.includes(job.seniority.toLowerCase()))
		return 1;
	const yMin = req.yearsExp.min,
		yMax = req.yearsExp.max;
	const jMin = job.yearsExpMin ?? null,
		jMax = job.yearsExpMax ?? null;
	if (yMin != null && yMax != null && jMin != null) {
		if (jMin <= yMax && (jMax ?? jMin) >= yMin) return 1;
	}
	return job.seniority ? 0 : 0.5;
}

function scoreLanguage(job, req) {
	if (!job.language) return 0.5;
	return req.languagesAccepted.includes(job.language.toLowerCase()) ? 1 : 0;
}

function scoreSector(job, req) {
	const haystack =
		`${job.company?.industry ?? ""} ${job.description ?? ""}`.toLowerCase();
	const hasExcluded = req.sectorsExcluded.some((s) => haystack.includes(s));
	if (hasExcluded) return -SECTOR_MALUS;
	const hasPreferred = req.sectorsPreferred.some((s) => haystack.includes(s));
	return hasPreferred ? SECTOR_BONUS : 0;
}

function computeMatch(job, req) {
	const stack = scoreStack(job, req);
	const location = scoreLocation(job, req);
	const salary = scoreSalary(job, req);
	const seniority = scoreSeniority(job, req);
	const language = scoreLanguage(job, req);
	const sectorAdjust = scoreSector(job, req);
	const weighted =
		stack * WEIGHTS.stack +
		location * WEIGHTS.location +
		salary * WEIGHTS.salary +
		seniority * WEIGHTS.seniority +
		language * WEIGHTS.language;
	const score = Math.max(0, Math.min(1, weighted + sectorAdjust));
	return {
		score: Number(score.toFixed(3)),
		breakdown: {
			stack: Number(stack.toFixed(3)),
			location: Number(location.toFixed(3)),
			salary: Number(salary.toFixed(3)),
			seniority: Number(seniority.toFixed(3)),
			language: Number(language.toFixed(3)),
			sectorAdjust: Number(sectorAdjust.toFixed(3)),
		},
	};
}

function makeId(source, url) {
	const hash = createHash("sha1").update(url).digest("hex").slice(0, 10);
	return `${source}-${hash}`;
}

function isCompanyExcluded(job, req) {
	const name = (job.company?.name ?? "").toLowerCase();
	return req.companiesExcluded.some((e) => name.includes(e));
}

function atomicWrite(path, content) {
	const tmp = `${path}.tmp`;
	writeFileSync(tmp, content);
	renameSync(tmp, path);
}

function main() {
	const args = parseArgs(process.argv.slice(2));
	const candidatesPath = args.candidates;
	const requirementsPath = args.requirements ?? "requirements.md";
	const jobsPath = args.jobs ?? "data/jobs.json";

	if (!candidatesPath) {
		console.error("--candidates is required");
		process.exit(2);
	}

	const req = parseRequirements(readFileSync(requirementsPath, "utf8"));
	const candidates = JSON.parse(readFileSync(candidatesPath, "utf8"));
	let doc;
	try {
		doc = JSON.parse(readFileSync(jobsPath, "utf8"));
	} catch (e) {
		if (e.code !== "ENOENT") throw e;
		doc = { schemaVersion: 1, lastSync: null, jobs: [] };
	}
	const byId = new Map(doc.jobs.map((j) => [j.id, j]));

	const stats = { added: 0, updated: 0, unchanged: 0, skipped: 0 };

	for (const c of candidates) {
		if (!c.url || !c.source) {
			stats.skipped++;
			continue;
		}
		if (isCompanyExcluded(c, req)) {
			stats.skipped++;
			continue;
		}

		const id = makeId(c.source, c.url);
		const match = computeMatch(c, req);
		const existing = byId.get(id);

		const merged = {
			...c,
			id,
			matchScore: match.score,
			matchBreakdown: match.breakdown,
			state: existing?.state ?? "new",
			notes: existing?.notes ?? "",
			appliedAt: existing?.appliedAt ?? null,
			history: existing?.history ?? [
				{ state: "new", at: new Date().toISOString() },
			],
			assets: existing?.assets ?? null,
		};

		if (existing && JSON.stringify(existing) === JSON.stringify(merged)) {
			stats.unchanged++;
		} else if (existing) {
			byId.set(id, merged);
			stats.updated++;
		} else {
			byId.set(id, merged);
			stats.added++;
		}
	}

	const newDoc = {
		schemaVersion: 1,
		lastSync: new Date().toISOString(),
		jobs: [...byId.values()].sort(
			(a, b) =>
				b.matchScore - a.matchScore ||
				(b.postedAt ?? "").localeCompare(a.postedAt ?? ""),
		),
	};

	atomicWrite(jobsPath, JSON.stringify(newDoc, null, 2) + "\n");
	console.log(JSON.stringify(stats));
}

main();

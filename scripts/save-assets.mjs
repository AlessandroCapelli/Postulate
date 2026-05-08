#!/usr/bin/env node
// Update jobs.json[id].assets for each entry and empty data/queue.json.
// Usage: node scripts/save-assets.mjs < generated.json
//   stdin = array of { jobId, cvPath, emailPath }

import { readFileSync } from "node:fs";
import { readFile, rename, unlink, writeFile } from "node:fs/promises";

const JOBS_PATH = "data/jobs.json";
const QUEUE_PATH = "data/queue.json";
const LOCK_PATH = "data/jobs.json.lock";

async function withLock(fn) {
	const start = Date.now();
	while (true) {
		try {
			await writeFile(LOCK_PATH, String(process.pid), { flag: "wx" });
			break;
		} catch (e) {
			if (e.code !== "EEXIST") throw e;
			if (Date.now() - start > 5000) throw new Error("lock timeout");
			await new Promise((r) => setTimeout(r, 50));
		}
	}
	try {
		return await fn();
	} finally {
		try {
			await unlink(LOCK_PATH);
		} catch {
			/* ignore */
		}
	}
}

async function atomicWrite(path, content) {
	const tmp = `${path}.tmp`;
	await writeFile(tmp, content);
	await rename(tmp, path);
}

function readStdin() {
	return readFileSync(0, "utf8");
}

async function main() {
	const input = JSON.parse(readStdin());
	if (!Array.isArray(input)) {
		console.error(
			"stdin must be JSON array of { jobId, cvPath, emailPath }",
		);
		process.exit(2);
	}

	const generatedAt = new Date().toISOString();
	const stats = { updated: 0, skipped: 0 };

	await withLock(async () => {
		const doc = JSON.parse(await readFile(JOBS_PATH, "utf8"));
		const byId = new Map(doc.jobs.map((j) => [j.id, j]));

		for (const entry of input) {
			const { jobId, cvPath, emailPath } = entry;
			const job = byId.get(jobId);
			if (!job || !cvPath || !emailPath) {
				stats.skipped++;
				continue;
			}
			job.assets = { cvPath, emailPath, generatedAt };
			stats.updated++;
		}

		await atomicWrite(JOBS_PATH, JSON.stringify(doc, null, 2) + "\n");
		await atomicWrite(QUEUE_PATH, "[]\n");
	});

	console.log(JSON.stringify(stats));
}

main().catch((e) => {
	console.error(e.message);
	process.exit(1);
});

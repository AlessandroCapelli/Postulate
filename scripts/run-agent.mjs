#!/usr/bin/env node
// Run a Claude Code slash command from shell.
// Usage:
// node scripts/run-agent.mjs <find-jobs|generate-assets> [--auto] [extra prompt parts...]
// Examples:
// node scripts/run-agent.mjs find-jobs
// node scripts/run-agent.mjs find-jobs --auto "Limit to zone Cento +30km, salary >= 50k"
// node scripts/run-agent.mjs generate-assets --auto
// `--auto` → add `--permission-mode bypassPermissions` (Claude Code executes
// Edit/Write/Bash/WebFetch without asking). Necessary because /find-jobs e
// /generate-assets do WebFetch + write to data/ and generated/. Without --auto
// you are asked for confirmation for each tool call (useful for dry-run).

import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..");

const ALLOWED = new Set(["find-jobs", "generate-assets"]);

const argv = process.argv.slice(2);
const auto = argv.includes("--auto");
const positional = argv.filter((a) => a !== "--auto");
const [agent, ...extraParts] = positional;

if (!agent || !ALLOWED.has(agent)) {
	console.error(
		`Usage: node scripts/run-agent.mjs <${[...ALLOWED].join("|")}> [--auto] [extra prompt parts...]`,
	);
	process.exit(2);
}

const cmdFile = join(ROOT, ".claude", "commands", `${agent}.md`);
if (!existsSync(cmdFile)) {
	console.error(`Slash command file missing: ${cmdFile}`);
	process.exit(1);
}

const extra = extraParts.join(" ").trim();
let prompt = `Esegui lo slash command \`/${agent}\` definito in \`.claude/commands/${agent}.md\`. Working directory: \`${ROOT}\`.`;
if (extra) {
	prompt += `\n\nVincoli aggiuntivi per QUESTA esecuzione (override del default):\n${extra}`;
}

const claudeArgs = ["-p"];
if (auto) claudeArgs.push("--permission-mode", "bypassPermissions");

console.log(
	`▶ claude ${claudeArgs.join(" ")} (prompt via stdin, ${prompt.length} chars)`,
);
console.log("");

const child = spawn("claude", claudeArgs, {
	stdio: ["pipe", "inherit", "inherit"],
	cwd: ROOT,
	shell: process.platform === "win32",
});

child.on("error", (e) => {
	console.error(`\nFailed to spawn claude: ${e.message}`);
	console.error(
		"Verifica che la Claude Code CLI sia in PATH (`claude --version`).",
	);
	process.exit(1);
});
child.on("exit", (code, signal) => {
	if (code != null) process.exit(code);
	if (signal) {
		console.error(`claude exited via signal ${signal}`);
		process.exit(1);
	}
	process.exit(0);
});

child.stdin.write(prompt);
child.stdin.end();

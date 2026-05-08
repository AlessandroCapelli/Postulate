@echo off
REM Wrapper Windows: lancia /find-jobs in modalità auto-accept-edits.
REM Args opzionali concatenati come override prompt (es: find-jobs.cmd "zona Milano +30km, salario >= 50k").
node "%~dp0scripts\run-agent.mjs" find-jobs --auto %*

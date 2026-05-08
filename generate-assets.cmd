@echo off
REM Wrapper Windows: lancia /generate-assets in modalità auto-accept-edits.
REM Processa la coda data/queue.json. Senza argomenti.
node "%~dp0scripts\run-agent.mjs" generate-assets --auto %*

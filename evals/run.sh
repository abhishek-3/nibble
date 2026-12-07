#!/usr/bin/env bash
# Runs every eval case with and without Nibble: 5 cases x 2 arms = 10 sessions, $3 ceiling.
# Run it from Git Bash (PowerShell's bash is WSL's and breaks the scaffold scripts).
set -eu
cd "$(dirname "$0")/.."
claude plugin eval . --runs 1 -j 2 --max-cost-usd 3 --scaffold --no-publish --threshold 0 --output-dir evals/results/last

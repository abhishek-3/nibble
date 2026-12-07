#!/usr/bin/env bash
# Writes a config.py of about 100 KB with one value to find in its middle.
set -eu
services() { for i in $(seq "$1" "$2"); do echo "SERVICE_$i = {'retry_limit': $((i % 9)), 'timeout_seconds': 30}"; done; }
{
  services 1 900
  echo "PAYMENTS = {'retry_limit': 7341, 'timeout_seconds': 30}"
  services 901 1800
} > config.py

#!/bin/sh
# Copies the day files (day0.json, day1.json, ...) from the Drive content folder into the Worker bundle input.
cd "$(dirname "$0")" && mkdir -p content && cp ../content/days/day[0-9]*.json content/

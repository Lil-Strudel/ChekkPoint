#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../public/icons"
for size in 192 512; do
	rsvg-convert -w "$size" -h "$size" icon.svg -o "icon-$size.png"
done
rsvg-convert -w 180 -h 180 icon.svg -o apple-touch-icon.png

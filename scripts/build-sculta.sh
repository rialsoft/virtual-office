#!/usr/bin/env bash
# Bangun ulang aset arsitektur & furnitur dari sumber Sculta-Pipe.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p public/assets/models/sculta sculta/previews
sculta eval --scene --no-strict \
  --out public/assets/models/sculta/office_sculta.glb \
  --render sculta/previews/office_quad.png --view quad --size 1400 \
  sculta/office.sculta
sculta render --scene --no-strict --out sculta/previews/office_iso.png --view iso --size 1200 sculta/office.sculta
sculta lint --scene --no-strict sculta/office.sculta > sculta/previews/lint.txt || true
echo "Selesai: public/assets/models/sculta/office_sculta.glb"

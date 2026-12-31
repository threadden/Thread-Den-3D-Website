#!/bin/sh
# Renders every picture. Skips what already exists, one process per product so memory stays low.
cd "$(dirname "$0")"
SLUGS=$(python3 -c "import json;print(' '.join(p['slug'] for p in json.load(open('../src/db/catalog.json'))))")
for s in $SLUGS; do PRI=1 python3 -W ignore render_products.py $s 2>&1 | grep webp; done
for n in rail kolam trio monsoon night fall tote; do python3 -W ignore render_editorial.py $n 2>&1 | grep "^$n"; done
for s in $SLUGS; do python3 -W ignore render_products.py $s 2>&1 | grep webp; done
echo ALLDONE

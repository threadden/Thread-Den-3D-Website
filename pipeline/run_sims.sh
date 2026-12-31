#!/bin/sh
# drapes every garment on a hanger and on an invisible body
cd "$(dirname "$0")"; O=${1:-../../work}
[ -f cloth.so ] || gcc -O3 -march=native -ffast-math -shared -fPIC cloth.c -o cloth.so -lm
for k in tee tank longsleeve crewneck hoodie; do
 python3 garment_sim.py $k $O 0.0105 230 & BODY=1 python3 garment_sim.py $k $O 0.0105 270 & wait
done
python3 garment_sim.py tote $O 0.0095 220
python3 shadows.py $O

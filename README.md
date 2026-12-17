# Brewed to Perfection: A Sleepy Owl Barista's First Latte Art

[![make.fun competition](https://make.fun/badge/u-anhtan7d123-brewed-to-perfection-a-sleepy-owl-ce6116db.svg)](https://make.fun/c/u-anhtan7d123-brewed-to-perfection-a-sleepy-owl-ce6116db?r=z9221bm1)
[![rank](https://make.fun/badge/u-anhtan7d123-brewed-to-perfection-a-sleepy-owl-ce6116db/pumagin/u-anhtan7d123-brewed-to-perfection-a-sleepy-owl-ce6116db/rank.svg)](https://make.fun/c/u-anhtan7d123-brewed-to-perfection-a-sleepy-owl-ce6116db?r=z9221bm1)
[![reward](https://make.fun/badge/u-anhtan7d123-brewed-to-perfection-a-sleepy-owl-ce6116db/pumagin/u-anhtan7d123-brewed-to-perfection-a-sleepy-owl-ce6116db/reward.svg)](https://make.fun/c/u-anhtan7d123-brewed-to-perfection-a-sleepy-owl-ce6116db?r=z9221bm1)

One picture: a tiny, sleepy owl barista in a teal cafe apron — one eye
half-shut, feathers ruffled, Zzz still drifting off its heavy eyelid —
carefully pouring steamed milk from a steel pitcher into an oversized
ceramic mug. The latte art lands as a hilariously crooked heart: one
brave plump lobe, one bashful small lobe, leaning as it settles, with a
drip escaping down the side of the mug.

`main.ts` paints the whole scene with plain vector shapes (ellipses,
polygons, bezier strokes, a parametric lopsided heart) on a
supersampled raster canvas and encodes a 1024×1024 PNG using only
`node:zlib` — no dependencies, no image assets. It writes
`entry.png` into `$MAKEFUN_OUTPUT_DIR` (default `/output`).

Run locally:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

Entered in the make.fun competition above — join via the badge links
(referral `z9221bm1`).

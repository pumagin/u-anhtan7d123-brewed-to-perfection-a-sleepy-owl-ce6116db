// Brewed to Perfection — a sleepy owl barista's first latte art.
// One 1024x1024 picture, painted with plain vector shapes on a
// supersampled raster canvas and encoded as PNG with node:zlib only.
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const SIZE = 1024;
const SS = 2; // supersample factor, downscaled at the end for soft edges
const W = SIZE * SS;
const px = new Uint8ClampedArray(W * W * 4);

type Col = [number, number, number, number];
const C = (hex: string, a = 255): Col => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
  a,
];

function blend(x: number, y: number, c: Col) {
  if (x < 0 || y < 0 || x >= W || y >= W) return;
  const i = (y * W + x) * 4;
  const a = c[3] / 255;
  px[i] = c[0] * a + px[i] * (1 - a);
  px[i + 1] = c[1] * a + px[i + 1] * (1 - a);
  px[i + 2] = c[2] * a + px[i + 2] * (1 - a);
  px[i + 3] = 255;
}

// Fill every pixel whose centre passes `inside`, within a bounding box
// given in picture coordinates (0..1024).
function fill(
  x0: number, y0: number, x1: number, y1: number,
  inside: (x: number, y: number) => boolean, c: Col,
) {
  const ix0 = Math.max(0, Math.floor(x0 * SS));
  const iy0 = Math.max(0, Math.floor(y0 * SS));
  const ix1 = Math.min(W - 1, Math.ceil(x1 * SS));
  const iy1 = Math.min(W - 1, Math.ceil(y1 * SS));
  for (let y = iy0; y <= iy1; y++) {
    for (let x = ix0; x <= ix1; x++) {
      if (inside((x + 0.5) / SS, (y + 0.5) / SS)) blend(x, y, c);
    }
  }
}

function ellipse(cx: number, cy: number, rx: number, ry: number, c: Col, rot = 0) {
  const cos = Math.cos(rot), sin = Math.sin(rot);
  const r = Math.max(rx, ry) + 2;
  fill(cx - r, cy - r, cx + r, cy + r, (x, y) => {
    const dx = x - cx, dy = y - cy;
    const u = (dx * cos + dy * sin) / rx;
    const v = (-dx * sin + dy * cos) / ry;
    return u * u + v * v <= 1;
  }, c);
}

function circle(cx: number, cy: number, r: number, c: Col) {
  ellipse(cx, cy, r, r, c);
}

function poly(points: [number, number][], c: Col) {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  fill(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), (x, y) => {
    let inside = false;
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const [xi, yi] = points[i];
      const [xj, yj] = points[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
        inside = !inside;
      }
    }
    return inside;
  }, c);
}

function rrect(x: number, y: number, w: number, h: number, r: number, c: Col) {
  fill(x, y, x + w, y + h, (pxx, pyy) => {
    const qx = Math.max(x + r - pxx, 0, pxx - (x + w - r));
    const qy = Math.max(y + r - pyy, 0, pyy - (y + h - r));
    return qx * qx + qy * qy <= r * r;
  }, c);
}

// A thick round-ended stroke from a to b.
function capsule(x1: number, y1: number, x2: number, y2: number, w: number, c: Col) {
  const dx = x2 - x1, dy = y2 - y1;
  const len2 = dx * dx + dy * dy || 1;
  const r = w / 2 + 2;
  fill(Math.min(x1, x2) - r, Math.min(y1, y2) - r,
    Math.max(x1, x2) + r, Math.max(y1, y2) + r, (x, y) => {
      const t = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / len2));
      const ex = x - (x1 + t * dx), ey = y - (y1 + t * dy);
      return ex * ex + ey * ey <= (w / 2) * (w / 2);
    }, c);
}

// Stroke along a cubic bezier, width easing from w0 to w1.
function bezier(
  p: [number, number][], w0: number, w1: number, c: Col, steps = 42,
) {
  let prev: [number, number] | null = null;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, u = 1 - t;
    const x = u ** 3 * p[0][0] + 3 * u * u * t * p[1][0] +
      3 * u * t * t * p[2][0] + t ** 3 * p[3][0];
    const y = u ** 3 * p[0][1] + 3 * u * u * t * p[1][1] +
      3 * u * t * t * p[2][1] + t ** 3 * p[3][1];
    if (prev) capsule(prev[0], prev[1], x, y, w0 + (w1 - w0) * t, c);
    prev = [x, y];
  }
}

// Stroke along an elliptical arc (angles in radians).
function arc(
  cx: number, cy: number, rx: number, ry: number,
  a0: number, a1: number, w: number, c: Col, steps = 36,
) {
  let prev: [number, number] | null = null;
  for (let i = 0; i <= steps; i++) {
    const a = a0 + ((a1 - a0) * i) / steps;
    const pt: [number, number] = [cx + rx * Math.cos(a), cy + ry * Math.sin(a)];
    if (prev) capsule(prev[0], prev[1], pt[0], pt[1], w, c);
    prev = pt;
  }
}

// A heart, deliberately lopsided: the left lobe is plump, the right one
// shy, the whole thing tipped over and sheared — first-day latte art.
function crookedHeart(cx: number, cy: number, s: number, squash: number, c: Col) {
  const pts: [number, number][] = [];
  const rot = -0.17, cos = Math.cos(rot), sin = Math.sin(rot);
  for (let i = 0; i <= 90; i++) {
    const t = (i / 90) * Math.PI * 2;
    let hx = 16 * Math.sin(t) ** 3;
    const hy = 13 * Math.cos(t) - 5 * Math.cos(2 * t) -
      2 * Math.cos(3 * t) - Math.cos(4 * t);
    hx *= hx < 0 ? 1.22 : 0.74; // one brave lobe, one bashful lobe
    const sx = hx * s + hy * s * 0.10; // shear: it leans as it lands
    const sy = -hy * s * squash;
    pts.push([cx + sx * cos - sy * sin, cy + sx * sin + sy * cos]);
  }
  poly(pts, c);
}

function sparkle(cx: number, cy: number, r: number, c: Col) {
  poly([
    [cx, cy - r], [cx + r * 0.22, cy - r * 0.22], [cx + r, cy],
    [cx + r * 0.22, cy + r * 0.22], [cx, cy + r],
    [cx - r * 0.22, cy + r * 0.22], [cx - r, cy],
    [cx - r * 0.22, cy - r * 0.22],
  ], c);
}

// ---------------------------------------------------------------- palette
const wallTop = C("#f7d9b0"), wallBot = C("#eebd8d");
const wood = C("#9a5a33"), woodDark = C("#7c4525"), woodLight = C("#b5723f");
const owlBrown = C("#8a5a36"), owlDark = C("#6f4426"), owlDeep = C("#59351d");
const cream = C("#f6e3c2"), creamSoft = C("#efcf9f");
const apron = C("#2e7d74"), apronDark = C("#22635c"), apronLight = C("#3f9a8e");
const coral = C("#e2603f"), coralDark = C("#c44c2e"), coralLight = C("#f07d55");
const coffee = C("#5a3320"), coffeeLight = C("#7a4a2c");
const milk = C("#fff6e8"), steel = C("#c9d2d8"), steelDark = C("#93a5b1");
const ink = C("#3a2417"), blush = C("#f2a18c", 170);

// ------------------------------------------------------------------- room
for (let y = 0; y < W; y++) {
  const t = y / W;
  const c: Col = [
    wallTop[0] + (wallBot[0] - wallTop[0]) * t,
    wallTop[1] + (wallBot[1] - wallTop[1]) * t,
    wallTop[2] + (wallBot[2] - wallTop[2]) * t,
    255,
  ];
  for (let x = 0; x < W; x++) blend(x, y, c);
}
// Morning window, arched, behind the owl's left shoulder.
rrect(64, 92, 300, 430, 140, C("#fff3d6"));
rrect(88, 116, 252, 382, 118, C("#bfe0e8"));
circle(262, 218, 52, C("#ffd76e"));
circle(262, 218, 78, C("#ffe9a8", 110));
ellipse(150, 300, 86, 30, C("#ffffff", 200));
ellipse(268, 352, 70, 24, C("#ffffff", 170));
capsule(214, 116, 214, 498, 12, C("#fff3d6"));
capsule(88, 318, 340, 318, 12, C("#fff3d6"));
// Shelf with jars and cups, top right — kept quiet so the gag reads.
rrect(700, 196, 268, 18, 8, wood);
for (const [jx, jw, jh, jc] of [
  [716, 46, 74, "#d98e4a"], [776, 38, 58, "#a8c3a0"], [828, 50, 84, "#c96f4a"],
] as [number, number, number, string][]) {
  rrect(jx, 196 - jh, jw, jh, 10, C(jc));
  rrect(jx - 3, 196 - jh - 12, jw + 6, 14, 6, woodDark);
}
rrect(896, 150, 52, 46, 10, C("#f4ead8"));
arc(952, 173, 16, 15, -1.2, 1.2, 8, C("#f4ead8"));
// Hanging lamps.
for (const lx of [470, 640]) {
  capsule(lx, 0, lx, 84, 5, woodDark);
  poly([[lx - 46, 128], [lx + 46, 128], [lx + 20, 80], [lx - 20, 80]], apronDark);
  circle(lx, 140, 15, C("#ffe2a0"));
  circle(lx, 140, 44, C("#ffdf9e", 70));
}
// Counter.
rrect(-20, 812, 1064, 232, 26, wood);
rrect(-20, 812, 1064, 30, 14, woodLight);
for (let i = 0; i < 5; i++) {
  capsule(30, 884 + i * 34, 994, 876 + i * 34, 4, C("#8a4f2a", 150));
}

// -------------------------------------------------------------------- owl
// Ear tufts, ruffled: zig-zag feathers that slept wrong.
poly([[238, 268], [196, 150], [268, 196], [252, 120], [330, 206], [322, 268]], owlDark);
poly([[520, 268], [566, 156], [492, 198], [512, 124], [434, 206], [442, 268]], owlDark);
// Body.
ellipse(382, 566, 228, 306, owlBrown);
ellipse(382, 566, 228, 306, C("#000000", 0));
// Belly.
ellipse(382, 640, 158, 208, cream);
// Chest scallops peeking above the apron.
for (let row = 0; row < 3; row++) {
  for (let i = 0; i < 4; i++) {
    arc(316 + i * 44 + (row % 2) * 20, 500 + row * 34, 20, 15,
      0.15 * Math.PI, 0.85 * Math.PI, 6, creamSoft);
  }
}
// Face disc.
ellipse(382, 386, 186, 168, cream);
ellipse(382, 402, 150, 132, C("#fbf0da"));
// Ruffled cheek feathers.
for (const [fx, fy, dir] of [[206, 420, -1], [214, 486, -1], [558, 420, 1], [550, 486, 1]] as [number, number, number][]) {
  poly([[fx, fy], [fx + dir * 44, fy + 18], [fx + dir * 8, fy + 34],
    [fx + dir * 40, fy + 52], [fx, fy + 66]], owlBrown);
}
// One brave open eye...
circle(304, 392, 47, C("#ffffff"));
circle(310, 398, 27, ink);
circle(319, 388, 9, C("#ffffff"));
arc(304, 386, 50, 50, Math.PI * 1.08, Math.PI * 1.92, 9, owlDeep);
// ...and one that is losing the fight with morning.
circle(462, 392, 47, C("#ffffff"));
circle(468, 412, 24, ink);
circle(476, 404, 7, C("#ffffff"));
ellipse(462, 362, 52, 32, creamSoft); // heavy lid, more than half shut
arc(462, 392, 50, 46, Math.PI * 0.06, Math.PI * 0.94, 10, owlDeep);
for (const lx of [428, 462, 496]) capsule(lx, 434, lx - 6, 452, 7, owlDeep);
// Sleepy brows, tilted with effort.
capsule(256, 322, 344, 306, 13, owlDeep);
capsule(420, 302, 508, 330, 13, owlDeep);
// Beak, pursed in concentration, tongue-tip of effort.
poly([[382, 446], [414, 472], [382, 512], [350, 472]], C("#e8933a"));
poly([[382, 472], [404, 486], [382, 512], [360, 486]], C("#d97c26"));
ellipse(396, 500, 13, 9, C("#e87a7a"), 0.5);
circle(268, 478, 30, blush);
circle(498, 478, 30, blush);
// A stray feather standing straight up, unaware.
bezier([[382, 232], [376, 176], [402, 150], [436, 142]], 13, 6, owlDark);
ellipse(442, 140, 20, 11, owlDark, -0.4);
// Zzz drifting off the heavy eyelid.
function zed(cx: number, cy: number, s: number, c: Col) {
  capsule(cx - s, cy - s, cx + s, cy - s, s * 0.34, c);
  capsule(cx + s, cy - s, cx - s, cy + s, s * 0.34, c);
  capsule(cx - s, cy + s, cx + s, cy + s, s * 0.34, c);
}
zed(556, 312, 15, C("#7a6a9e", 210));
zed(596, 264, 21, C("#7a6a9e", 170));
zed(644, 208, 28, C("#7a6a9e", 130));

// ------------------------------------------------------------------ apron
capsule(298, 556, 322, 492, 17, apronDark); // neck straps
capsule(466, 556, 442, 492, 17, apronDark);
poly([[292, 548], [472, 548], [516, 856], [248, 856]], apron);
poly([[292, 548], [472, 548], [484, 640], [280, 640]], apronLight);
capsule(258, 700, 506, 700, 10, apronDark); // waist tie
circle(382, 700, 15, apronDark);
// Pocket with a spoon and a tiny crooked heart patch, sewn on wonky.
rrect(330, 740, 104, 88, 14, apronDark);
rrect(330, 740, 104, 20, 10, apronLight);
capsule(452, 752, 486, 700, 9, steelDark);
ellipse(492, 690, 13, 18, steel, 0.6);
crookedHeart(382, 790, 1.55, 1, C("#f2a18c"));
// (Feet hidden behind the counter — only the tiptoe effort shows.)

// ------------------------------------------------------------- wings/pour
// Left wing tucked at its side, holding itself awake.
ellipse(196, 650, 62, 150, owlDark, 0.35);
for (let i = 0; i < 3; i++) {
  arc(196, 600 + i * 62, 44, 52, Math.PI * 0.15, Math.PI * 0.8, 7, owlDeep);
}
// Right wing stretched out, ever so carefully, with the milk pitcher.
bezier([[520, 610], [600, 600], [648, 566], [676, 540]], 74, 52, owlBrown);
bezier([[520, 640], [596, 632], [640, 600], [664, 572]], 30, 22, owlDark);
// Pitcher, tipped toward the mug — big enough to read at a glance.
poly([[632, 452], [748, 502], [726, 628], [640, 612], [612, 508]], steel);
poly([[632, 452], [748, 502], [740, 542], [622, 500]], steelDark);
ellipse(690, 478, 60, 19, milk, 0.42); // milk surface inside the lip
poly([[748, 502], [800, 530], [744, 554]], steelDark); // spout
arc(622, 542, 32, 48, Math.PI * 0.5, Math.PI * 1.55, 14, steelDark); // handle
ellipse(662, 556, 17, 48, C("#e8eff3", 190), 0.25); // shine
// Wing-tip feathers gripping the handle, trembling slightly.
for (let i = 0; i < 3; i++) {
  ellipse(626 + i * 13, 520 + i * 24, 24, 12, owlBrown, 0.7);
}

// -------------------------------------------------------------------- mug
// Saucer.
ellipse(742, 922, 238, 44, C("#f4ead8"));
ellipse(742, 914, 238, 44, C("#fffaf0"));
ellipse(742, 916, 150, 26, C("#ead9bd"));
// Handle behind the body.
arc(918, 772, 62, 84, -Math.PI * 0.52, Math.PI * 0.52, 34, coralDark);
arc(918, 772, 62, 84, -Math.PI * 0.52, Math.PI * 0.52, 20, coral);
// Body: a big ceramic mug, because the owl is tiny and brave.
poly([[552, 668], [932, 668], [906, 884], [578, 884]], coral);
ellipse(742, 884, 164, 30, coralDark);
poly([[552, 668], [640, 668], [624, 884], [578, 884]], coralLight);
capsule(590, 716, 586, 838, 16, C("#ffffff", 90)); // glaze shine
// Coffee surface.
ellipse(742, 668, 192, 60, C("#fffaf0"));
ellipse(742, 668, 178, 52, coffee);
ellipse(700, 656, 110, 30, coffeeLight);
// THE crooked heart: foam, lopsided, leaning, with a drip escaping.
crookedHeart(744, 658, 5.6, 0.52, milk);
circle(648, 646, 13, milk);
circle(676, 682, 9, milk);
circle(856, 640, 10, milk);
circle(838, 686, 7, milk);
bezier([[826, 700], [838, 740], [830, 776], [836, 806]], 15, 11, milk);
circle(837, 816, 11, milk);
// The milk stream, thin and earnest, landing off-centre (of course).
bezier([[792, 536], [784, 586], [764, 616], [748, 644]], 15, 8, milk);
circle(726, 640, 8, milk);
circle(764, 632, 6, milk);
circle(748, 618, 5, milk);
// Steam curls, one shaped suspiciously like a question mark.
bezier([[592, 620], [566, 576], [604, 544], [584, 498]], 11, 7, C("#ffffff", 190));
bezier([[856, 606], [886, 560], [842, 528], [868, 478]], 11, 7, C("#ffffff", 170));
// Croissant on a plate, waiting for the verdict, plus scattered beans.
ellipse(150, 916, 118, 26, C("#fffaf0"));
ellipse(150, 910, 118, 26, C("#ead9bd"));
arc(150, 902, 74, 40, Math.PI * 1.02, Math.PI * 1.98, 44, C("#d98e4a"));
arc(150, 902, 74, 40, Math.PI * 1.1, Math.PI * 1.9, 16, C("#b96f30"));
for (const [bx, by, br] of [[470, 940, 0.4], [512, 958, -0.3], [952, 952, 0.9]] as [number, number, number][]) {
  ellipse(bx, by, 17, 12, coffee, br);
  capsule(bx - 12, by, bx + 12, by, 4, coffeeLight);
}
// Sparkles of quiet pride around the finished cup.
sparkle(536, 452, 24, C("#ffcf6e"));
sparkle(952, 560, 20, C("#ffcf6e"));
sparkle(150, 150, 17, C("#ffb84e", 220));

// ------------------------------------------------------------- PNG encode
const crcTable = new Int32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
function crc32(buf: Buffer): number {
  let c = -1;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}
function chunk(type: string, data: Buffer): Buffer {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, "ascii");
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
  return Buffer.concat([head, data, tail]);
}

const raw = Buffer.alloc(SIZE * (1 + SIZE * 4));
for (let y = 0; y < SIZE; y++) {
  const row = y * (1 + SIZE * 4);
  raw[row] = 0; // filter: none
  for (let x = 0; x < SIZE; x++) {
    // box-downscale the supersampled canvas
    let r = 0, g = 0, b = 0;
    for (let dy = 0; dy < SS; dy++) {
      for (let dx = 0; dx < SS; dx++) {
        const i = ((y * SS + dy) * W + x * SS + dx) * 4;
        r += px[i]; g += px[i + 1]; b += px[i + 2];
      }
    }
    const o = row + 1 + x * 4, n = SS * SS;
    raw[o] = r / n; raw[o + 1] = g / n; raw[o + 2] = b / n; raw[o + 3] = 255;
  }
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(SIZE, 0);
ihdr.writeUInt32BE(SIZE, 4);
ihdr[8] = 8; // bit depth
ihdr[9] = 6; // colour type RGBA
const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk("IHDR", ihdr),
  chunk("IDAT", deflateSync(raw, { level: 9 })),
  chunk("IEND", Buffer.alloc(0)),
]);

const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "entry.png"), png);
console.log(`wrote ${join(outDir, "entry.png")} (${png.length} bytes)`);

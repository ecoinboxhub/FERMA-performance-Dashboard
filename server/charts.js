const fs = require("fs");
const zlib = require("zlib");

const GLYPHS = {
  A: [".###.", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
  B: ["####.", "#...#", "#...#", "####.", "#...#", "#...#", "####."],
  C: [".####", "#....", "#....", "#....", "#....", "#....", ".####"],
  D: ["####.", "#...#", "#...#", "#...#", "#...#", "#...#", "####."],
  E: ["#####", "#....", "#....", "####.", "#....", "#....", "#####"],
  F: ["#####", "#....", "#....", "####.", "#....", "#....", "#...."],
  G: [".####", "#....", "#....", "#.###", "#...#", "#...#", ".###."],
  H: ["#...#", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
  I: ["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "#####"],
  J: ["..###", "...#.", "...#.", "...#.", "#..#.", "#..#.", ".##.."],
  K: ["#...#", "#..#.", "#.#..", "##...", "#.#..", "#..#.", "#...#"],
  L: ["#....", "#....", "#....", "#....", "#....", "#....", "#####"],
  M: ["#...#", "##.##", "#.#.#", "#...#", "#...#", "#...#", "#...#"],
  N: ["#...#", "##..#", "#.#.#", "#..##", "#...#", "#...#", "#...#"],
  O: [".###.", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
  P: ["####.", "#...#", "#...#", "####.", "#....", "#....", "#...."],
  Q: [".###.", "#...#", "#...#", "#...#", "#.#.#", "#..#.", ".##.#"],
  R: ["####.", "#...#", "#...#", "####.", "#.#..", "#..#.", "#...#"],
  S: [".####", "#....", "#....", ".###.", "....#", "....#", "####."],
  T: ["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "..#.."],
  U: ["#...#", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
  V: ["#...#", "#...#", "#...#", "#...#", "#...#", ".#.#.", "..#.."],
  W: ["#...#", "#...#", "#...#", "#...#", "#.#.#", "##.##", "#...#"],
  X: ["#...#", "#...#", ".#.#.", "..#..", ".#.#.", "#...#", "#...#"],
  Y: ["#...#", "#...#", ".#.#.", "..#..", "..#..", "..#..", "..#.."],
  Z: ["#####", "....#", "...#.", "..#..", ".#...", "#....", "#####"],
  "0": [".###.", "#...#", "#..##", "#.#.#", "##..#", "#...#", ".###."],
  "1": ["..#..", ".##..", "..#..", "..#..", "..#..", "..#..", ".###."],
  "2": [".###.", "#...#", "....#", "...#.", "..#..", ".#...", "#####"],
  "3": ["####.", "....#", "....#", ".###.", "....#", "....#", "####."],
  "4": ["...#.", "..##.", ".#.#.", "#..#.", "#####", "...#.", "...#."],
  "5": ["#####", "#....", "####.", "....#", "....#", "#...#", ".###."],
  "6": [".###.", "#....", "####.", "#...#", "#...#", "#...#", ".###."],
  "7": ["#####", "....#", "...#.", "..#..", ".#...", ".#...", ".#..."],
  "8": [".###.", "#...#", "#...#", ".###.", "#...#", "#...#", ".###."],
  "9": [".###.", "#...#", "#...#", ".####", "....#", "....#", ".###."],
  " ": [".....", ".....", ".....", ".....", ".....", ".....", "....."],
  ".": [".....", ".....", ".....", ".....", ".....", ".##..", ".##.."],
  ",": [".....", ".....", ".....", ".....", ".##..", ".##..", ".#..."],
  "-": [".....", ".....", ".....", "#####", ".....", ".....", "....."],
  ":": [".....", ".##..", ".##..", ".....", ".##..", ".##..", "....."],
  "(": ["...#.", "..#..", ".#...", ".#...", ".#...", "..#..", "...#."],
  ")": [".#...", "..#..", "...#.", "...#.", "...#.", "..#..", ".#..."],
  "/": ["....#", "....#", "...#.", "..#..", ".#...", "#....", "#...."],
  "%": ["##..#", "##.#.", "..#..", ".#...", "#.##.", "#..##", "....."],
  "+": [".....", "..#..", "..#..", "#####", "..#..", "..#..", "....."],
  "&": [".##..", "#..#.", "#.#..", ".#...", "#.#.#", "#..#.", ".##.#"],
  "=": [".....", ".....", "#####", ".....", "#####", ".....", "....."],
  "–": [".....", ".....", ".....", "#####", ".....", ".....", "....."]
};

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}

class Canvas {
  constructor(w, h, bg = [255, 255, 255, 255]) {
    this.w = w; this.h = h;
    this.buf = Buffer.alloc(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      this.buf[i * 4] = bg[0]; this.buf[i * 4 + 1] = bg[1];
      this.buf[i * 4 + 2] = bg[2]; this.buf[i * 4 + 3] = bg[3];
    }
  }
  px(x, y, rgb) {
    x = Math.round(x); y = Math.round(y);
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = (y * this.w + x) * 4;
    this.buf[i] = rgb[0]; this.buf[i + 1] = rgb[1]; this.buf[i + 2] = rgb[2]; this.buf[i + 3] = 255;
  }
  rect(x, y, w, h, rgb) {
    const x0 = Math.max(0, Math.round(x)), y0 = Math.max(0, Math.round(y));
    const x1 = Math.min(this.w, Math.round(x + w)), y1 = Math.min(this.h, Math.round(y + h));
    for (let yy = y0; yy < y1; yy++) {
      for (let xx = x0; xx < x1; xx++) {
        const i = (yy * this.w + xx) * 4;
        this.buf[i] = rgb[0]; this.buf[i + 1] = rgb[1]; this.buf[i + 2] = rgb[2]; this.buf[i + 3] = 255;
      }
    }
  }
  text(str, x, y, scale, rgb) {
    const s = String(str == null ? "" : str).toUpperCase();
    let cx = x;
    for (const ch of s) {
      const g = GLYPHS[ch] || GLYPHS[" "];
      for (let r = 0; r < 7; r++) {
        for (let c = 0; c < 5; c++) {
          if (g[r][c] === "#") this.rect(cx + c * scale, y + r * scale, scale, scale, rgb);
        }
      }
      cx += 6 * scale;
    }
    return cx - x;
  }
  textWidth(str, scale) { return String(str || "").length * 6 * scale; }
  toPng() {
    const raw = Buffer.alloc(this.h * (1 + this.w * 4));
    for (let y = 0; y < this.h; y++) {
      raw[y * (1 + this.w * 4)] = 0;
      this.buf.copy(raw, y * (1 + this.w * 4) + 1, y * this.w * 4, (y + 1) * this.w * 4);
    }
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(this.w, 0);
    ihdr.writeUInt32BE(this.h, 4);
    ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
    return Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      chunk("IHDR", ihdr),
      chunk("IDAT", zlib.deflateSync(raw, { level: 6 })),
      chunk("IEND", Buffer.alloc(0))
    ]);
  }
}

const GREEN = [10, 93, 51];
const GOLD = [199, 161, 73];
const DARK = [27, 27, 27];
const MUTED = [94, 106, 98];
const GRID = [226, 232, 227];

function niceMax(v) {
  if (v <= 0) return 10;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / p;
  const step = n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10;
  return step * p;
}

function renderFigure1(model) {
  const W = 900, H = 560;
  const c = new Canvas(W, H);
  const awarded = Number(model.headline.awarded) || 0;
  const completed = Number(model.headline.completed) || 0;
  const max = niceMax(Math.max(awarded, completed) * 1.15);
  const title = "FIGURE 1: PROJECTS AWARDED AND COMPLETED";
  c.text(title, (W - c.textWidth(title, 3)) / 2, 30, 3, DARK);
  const sub = model.period.label.toUpperCase();
  c.text(sub, (W - c.textWidth(sub, 2)) / 2, 64, 2, MUTED);

  const left = 110, right = 850, top = 120, bottom = 470;
  const plotH = bottom - top;
  for (let i = 0; i <= 5; i++) {
    const y = bottom - (i / 5) * plotH;
    c.rect(left, y, right - left, 1, GRID);
    const label = Math.round((i / 5) * max).toLocaleString("en-NG");
    c.text(label, left - 10 - c.textWidth(label, 2), y - 7, 2, MUTED);
  }
  c.rect(left, top, 2, plotH, MUTED);
  c.rect(left, bottom, right - left, 2, MUTED);

  const bars = [["AWARDED", awarded, GREEN], ["COMPLETED", completed, GOLD]];
  const bw = 150, gap = 130;
  bars.forEach(([label, val, color], i) => {
    const x = left + 110 + i * (bw + gap);
    const h = Math.max(2, (val / max) * plotH);
    c.rect(x, bottom - h, bw, h, color);
    const v = val.toLocaleString("en-NG");
    c.text(v, x + (bw - c.textWidth(v, 2)) / 2, bottom - h - 24, 2, DARK);
    c.text(label, x + (bw - c.textWidth(label, 2)) / 2, bottom + 16, 2, DARK);
  });
  c.rect(510, 505, 18, 18, GREEN); c.text("AWARDED", 536, 506, 2, DARK);
  c.rect(680, 505, 18, 18, GOLD); c.text("COMPLETED", 706, 506, 2, DARK);
  return c.toPng();
}

function renderFigure2(model) {
  const W = 900, H = 560;
  const c = new Canvas(W, H);
  const rows = (model.zoneRows || []).slice(0, 8);
  const max = niceMax(Math.max(1, ...rows.map(z => (Number(z.approved) || 0) / 1e9)) * 1.15);
  const title = "FIGURE 2: PROJECT VALUE BY GEOPOLITICAL ZONE";
  c.text(title, (W - c.textWidth(title, 3)) / 2, 26, 3, DARK);
  const sub = "NGN BILLION  ·  " + model.period.label.toUpperCase();
  c.text(sub, (W - c.textWidth(sub, 2)) / 2, 60, 2, MUTED);

  const left = 230, right = 800, top = 115, rowH = 52;
  for (let i = 0; i <= 5; i++) {
    const x = left + (i / 5) * (right - left);
    c.rect(x, top - 10, 1, rows.length * rowH + 15, GRID);
    const label = ((i / 5) * max).toFixed(1);
    c.text(label, x - c.textWidth(label, 2) / 2, top + rows.length * rowH + 12, 2, MUTED);
  }
  rows.forEach((z, i) => {
    const y = top + i * rowH + 8;
    const name = String(z.zone || "").toUpperCase().slice(0, 22);
    c.text(name, 20, y + 6, 2, DARK);
    const val = (Number(z.approved) || 0) / 1e9;
    const w = Math.max(2, (val / max) * (right - left));
    c.rect(left, y, w, 26, GREEN);
    const lab = val.toFixed(2);
    c.text(lab, left + w + 10, y + 6, 2, DARK);
  });
  return c.toPng();
}

function generateCharts(model, tmpDir) {
  const figure1 = require("path").join(tmpDir, "figure1.png");
  const figure2 = require("path").join(tmpDir, "figure2.png");
  fs.writeFileSync(figure1, renderFigure1(model));
  fs.writeFileSync(figure2, renderFigure2(model));
  return { figure1, figure2 };
}

module.exports = { generateCharts, renderFigure1, renderFigure2 };

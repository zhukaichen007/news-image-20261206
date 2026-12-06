// news-image-20261206 — draws the 6 December 2026 world-news front page.
// Node 22, standard library only. No network. Fully deterministic:
// every run writes the same bytes to $MAKEFUN_OUTPUT_DIR/entry.png.
//
// The image: a newspaper front page, "THE WORLD IN ONE DAY", dated
// SUNDAY 6 DECEMBER 2026, with ten numbered cards, one per story,
// each with a region kicker, a headline and a short factual detail.
import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { deflateSync } from "node:zlib";

const WIDTH = 1024;
const HEIGHT = 1024;

// ---------------------------------------------------------------------------
// PNG encoding (truecolour, 8 bit, filter 0 on every row)
// ---------------------------------------------------------------------------

const CRC_TABLE: number[] = (() => {
  const table: number[] = [];
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "ascii");
  data.copy(out, 8);
  out.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, "ascii"), data])), 8 + data.length);
  return out;
}

function encodePng(width: number, height: number, rgb: Buffer): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type 2 = truecolour RGB
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace
  const raw = Buffer.alloc(height * (1 + width * 3));
  for (let y = 0; y < height; y++) {
    raw[y * (1 + width * 3)] = 0; // filter type 0: none
    rgb.copy(raw, y * (1 + width * 3) + 1, y * width * 3, (y + 1) * width * 3);
  }
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", idat),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------------------
// 5x7 pixel font. Each glyph is 7 rows; each row is a 5-bit mask, bit 4 = left.
// Uppercase, digits and the punctuation the page needs. All page text is
// uppercase, so no lowercase glyphs are required.
// ---------------------------------------------------------------------------

const FONT: Record<string, number[]> = {
  A: [0x0e, 0x11, 0x11, 0x1f, 0x11, 0x11, 0x11],
  B: [0x1e, 0x11, 0x11, 0x1e, 0x11, 0x11, 0x1e],
  C: [0x0e, 0x11, 0x10, 0x10, 0x10, 0x11, 0x0e],
  D: [0x1e, 0x11, 0x11, 0x11, 0x11, 0x11, 0x1e],
  E: [0x1f, 0x10, 0x10, 0x1e, 0x10, 0x10, 0x1f],
  F: [0x1f, 0x10, 0x10, 0x1e, 0x10, 0x10, 0x10],
  G: [0x0e, 0x11, 0x10, 0x17, 0x11, 0x11, 0x0f],
  H: [0x11, 0x11, 0x11, 0x1f, 0x11, 0x11, 0x11],
  I: [0x0e, 0x04, 0x04, 0x04, 0x04, 0x04, 0x0e],
  J: [0x07, 0x02, 0x02, 0x02, 0x02, 0x12, 0x0c],
  K: [0x11, 0x12, 0x14, 0x18, 0x14, 0x12, 0x11],
  L: [0x10, 0x10, 0x10, 0x10, 0x10, 0x10, 0x1f],
  M: [0x11, 0x1b, 0x15, 0x15, 0x11, 0x11, 0x11],
  N: [0x11, 0x19, 0x15, 0x13, 0x11, 0x11, 0x11],
  O: [0x0e, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0e],
  P: [0x1e, 0x11, 0x11, 0x1e, 0x10, 0x10, 0x10],
  Q: [0x0e, 0x11, 0x11, 0x11, 0x15, 0x12, 0x0d],
  R: [0x1e, 0x11, 0x11, 0x1e, 0x14, 0x12, 0x11],
  S: [0x0f, 0x10, 0x10, 0x0e, 0x01, 0x01, 0x1e],
  T: [0x1f, 0x04, 0x04, 0x04, 0x04, 0x04, 0x04],
  U: [0x11, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0e],
  V: [0x11, 0x11, 0x11, 0x11, 0x11, 0x0a, 0x04],
  W: [0x11, 0x11, 0x11, 0x15, 0x15, 0x15, 0x0a],
  X: [0x11, 0x11, 0x0a, 0x04, 0x0a, 0x11, 0x11],
  Y: [0x11, 0x11, 0x0a, 0x04, 0x04, 0x04, 0x04],
  Z: [0x1f, 0x01, 0x02, 0x04, 0x08, 0x10, 0x1f],
  "0": [0x0e, 0x11, 0x13, 0x15, 0x19, 0x11, 0x0e],
  "1": [0x04, 0x0c, 0x04, 0x04, 0x04, 0x04, 0x0e],
  "2": [0x0e, 0x11, 0x01, 0x06, 0x08, 0x10, 0x1f],
  "3": [0x1f, 0x02, 0x04, 0x02, 0x01, 0x11, 0x0e],
  "4": [0x02, 0x06, 0x0a, 0x12, 0x1f, 0x02, 0x02],
  "5": [0x1f, 0x10, 0x1e, 0x01, 0x01, 0x11, 0x0e],
  "6": [0x06, 0x08, 0x10, 0x1e, 0x11, 0x11, 0x0e],
  "7": [0x1f, 0x01, 0x02, 0x04, 0x08, 0x08, 0x08],
  "8": [0x0e, 0x11, 0x11, 0x0e, 0x11, 0x11, 0x0e],
  "9": [0x0e, 0x11, 0x11, 0x0f, 0x01, 0x02, 0x0c],
  " ": [0, 0, 0, 0, 0, 0, 0],
  ".": [0, 0, 0, 0, 0, 0x0c, 0x0c],
  ",": [0, 0, 0, 0, 0x0c, 0x04, 0x08],
  ":": [0, 0x0c, 0x0c, 0, 0x0c, 0x0c, 0],
  ";": [0, 0x0c, 0x0c, 0, 0x0c, 0x04, 0x08],
  "!": [0x04, 0x04, 0x04, 0x04, 0x04, 0, 0x04],
  "?": [0x0e, 0x11, 0x01, 0x06, 0x04, 0, 0x04],
  "'": [0x04, 0x04, 0x08, 0, 0, 0, 0],
  "-": [0, 0, 0, 0x0e, 0, 0, 0],
  "(": [0x02, 0x04, 0x08, 0x08, 0x08, 0x04, 0x02],
  ")": [0x08, 0x04, 0x02, 0x02, 0x02, 0x04, 0x08],
  "/": [0x01, 0x02, 0x02, 0x04, 0x08, 0x08, 0x10],
  "%": [0x19, 0x1a, 0x02, 0x04, 0x08, 0x0b, 0x13],
  "+": [0, 0x04, 0x04, 0x1f, 0x04, 0x04, 0],
  "=": [0, 0, 0x1f, 0, 0x1f, 0, 0],
  "&": [0x0c, 0x12, 0x14, 0x08, 0x15, 0x12, 0x0d],
  '"': [0x0a, 0x0a, 0, 0, 0, 0, 0],
  "*": [0, 0x15, 0x0e, 0x15, 0, 0, 0],
  "|": [0x04, 0x04, 0x04, 0x04, 0x04, 0x04, 0x04],
};

// ---------------------------------------------------------------------------
// Canvas: an RGB buffer with rectangle, circle and scaled-text drawing.
// ---------------------------------------------------------------------------

type Rgb = [number, number, number];

const PAPER: Rgb = [246, 241, 231];
const INK: Rgb = [26, 26, 26];
const WHITE: Rgb = [255, 255, 255];
const RED: Rgb = [179, 38, 30];
const MUTED: Rgb = [90, 84, 72];

class Canvas {
  readonly pixels: Buffer;
  readonly width: number;
  readonly height: number;
  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.pixels = Buffer.alloc(width * height * 3);
  }

  fill(color: Rgb): void {
    for (let i = 0; i < this.pixels.length; i += 3) {
      this.pixels[i] = color[0];
      this.pixels[i + 1] = color[1];
      this.pixels[i + 2] = color[2];
    }
  }

  set(x: number, y: number, color: Rgb): void {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return;
    const i = (y * this.width + x) * 3;
    this.pixels[i] = color[0];
    this.pixels[i + 1] = color[1];
    this.pixels[i + 2] = color[2];
  }

  rect(x: number, y: number, w: number, h: number, color: Rgb): void {
    for (let yy = y; yy < y + h; yy++) {
      for (let xx = x; xx < x + w; xx++) this.set(xx, yy, color);
    }
  }

  disc(cx: number, cy: number, r: number, color: Rgb): void {
    for (let yy = cy - r; yy <= cy + r; yy++) {
      for (let xx = cx - r; xx <= cx + r; xx++) {
        const dx = xx - cx;
        const dy = yy - cy;
        if (dx * dx + dy * dy <= r * r) this.set(xx, yy, color);
      }
    }
  }

  // One glyph cell is 6 wide (5 + 1 spacing) and 7 tall, times the scale.
  textWidth(text: string, scale: number): number {
    return text.length === 0 ? 0 : text.length * 6 * scale - scale;
  }

  drawText(x: number, y: number, text: string, scale: number, color: Rgb): void {
    let cx = x;
    for (const ch of text) {
      const glyph = FONT[ch] ?? FONT["?"];
      for (let row = 0; row < 7; row++) {
        const bits = glyph[row];
        for (let col = 0; col < 5; col++) {
          if (bits & (1 << (4 - col))) {
            this.rect(cx + col * scale, y + row * scale, scale, scale, color);
          }
        }
      }
      cx += 6 * scale;
    }
  }

  drawTextCentred(y: number, text: string, scale: number, color: Rgb): void {
    const x = Math.floor((this.width - this.textWidth(text, scale)) / 2);
    this.drawText(x, y, text, scale, color);
  }
}

// Greedy word wrap: returns lines that each fit maxWidth pixels at scale.
// A single word longer than the line is split by characters.
function wrapText(text: string, maxWidth: number, scale: number, canvas: Canvas): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split("\n")) {
    let line = "";
    for (const word of paragraph.split(" ")) {
      const trial = line === "" ? word : line + " " + word;
      if (canvas.textWidth(trial, scale) <= maxWidth) {
        line = trial;
        continue;
      }
      if (line !== "") lines.push(line);
      line = word;
      while (canvas.textWidth(line, scale) > maxWidth) {
        // Word alone too long: cut it at the widest fitting prefix.
        let cut = 1;
        while (cut < line.length && canvas.textWidth(line.slice(0, cut + 1), scale) <= maxWidth) cut++;
        lines.push(line.slice(0, cut));
        line = line.slice(cut);
      }
    }
    if (line !== "") lines.push(line);
  }
  return lines;
}

// ---------------------------------------------------------------------------
// The ten stories. Verified against live news on 6 December 2026.
// Most broke on Friday 4 / Saturday 5 December and lead the Sunday
// 6 December editions; the Bondi remembrance, the Eisenkot deadline and
// the Reko Diq announcement are Sunday's own news. See README.md.
// ---------------------------------------------------------------------------

interface Story {
  kicker: string;
  headline: string;
  detail: string;
  accent: Rgb;
}

const ACCENTS: Rgb[] = [
  [179, 38, 30], // red
  [31, 58, 95], // navy
  [15, 118, 110], // teal
  [180, 83, 9], // amber
  [22, 101, 52], // green
];

const STORIES: Story[] = [
  {
    kicker: "MIDDLE EAST | HORMUZ",
    headline: "FIVE TANKERS ABLAZE IN THE STRAIT OF HORMUZ",
    detail:
      "Iran says the ships broke its rules. A US F-16 went down nearby and its pilot was rescued.",
    accent: ACCENTS[0],
  },
  {
    kicker: "UNITED STATES | TEXAS",
    headline: "FORT HOOD KILLER EXECUTED BY FIRING SQUAD",
    detail:
      "Nidal Hasan, who killed 13 in 2009, is shot dead, the first US military firing squad since WWII.",
    accent: ACCENTS[1],
  },
  {
    kicker: "CHINA | FUJIAN",
    headline: "26 KILLED IN EXPRESSWAY TUNNEL FIRE",
    detail:
      "A truck caught fire in the Jikeng tunnel, trapping a bus behind it. The deadliest tunnel fire in years.",
    accent: ACCENTS[2],
  },
  {
    kicker: "AFRICA | THE GAMBIA",
    headline: "GAMBIANS VOTE AS BARROW SEEKS THIRD TERM",
    detail: "Marbles into drums pick the president. Results are expected on Sunday.",
    accent: ACCENTS[3],
  },
  {
    kicker: "EUROPE | UKRAINE WAR",
    headline: "MI6: 600,000 RUSSIAN TROOPS KILLED",
    detail:
      "Spy chief Blaise Metreweli says Russia has suffered 1.6 million casualties in Ukraine.",
    accent: ACCENTS[4],
  },
  {
    kicker: "UNITED STATES | POLITICS",
    headline: "TRUMP DEFENDS IRAN WAR AT REAGAN LIBRARY",
    detail:
      "He calls for a 1.5 trillion dollar military budget and touts tariffs after midterm losses.",
    accent: ACCENTS[0],
  },
  {
    kicker: "ASIA | PAKISTAN",
    headline: "EIGHT HOSTAGES DEAD IN PAKISTAN MINE ATTACK",
    detail:
      "Gunmen stormed the Reko Diq gold mine camp. Pakistan says all attackers were killed.",
    accent: ACCENTS[1],
  },
  {
    kicker: "AUSTRALIA | BONDI",
    headline: "A YEAR ON FROM THE BONDI HANUKKAH ATTACK",
    detail:
      "Albanese vows more action on antisemitism as 15,000 gather for a remembrance concert.",
    accent: ACCENTS[2],
  },
  {
    kicker: "MIDDLE EAST | ISRAEL",
    headline: "EISENKOT'S TIME TO FORM A GOVERNMENT RUNS OUT",
    detail: "His mandate expires on Sunday unless President Herzog grants an extension.",
    accent: ACCENTS[3],
  },
  {
    kicker: "LATIN AMERICA | BRAZIL",
    headline: "LULA HAS CANCEROUS SKIN LESION REMOVED",
    detail:
      "The 81-year-old president had surgery in Sao Paulo and will resume duties on Monday.",
    accent: ACCENTS[4],
  },
];

// ---------------------------------------------------------------------------
// Layout: masthead, 2 x 5 card grid, footer repeating the date.
// ---------------------------------------------------------------------------

function drawPage(): Buffer {
  const c = new Canvas(WIDTH, HEIGHT);
  c.fill(PAPER);

  // Masthead.
  c.drawTextCentred(14, "THE WORLD IN ONE DAY", 5, INK);
  c.drawTextCentred(60, "SUNDAY 6 DECEMBER 2026", 4, RED);
  c.rect(32, 106, WIDTH - 64, 4, INK);

  // Card grid: 2 columns x 5 rows.
  const cardW = 496;
  const cardH = 158;
  const gapX = 16;
  const gapY = 10;
  const gridX = 8;
  const gridY = 124;
  for (let i = 0; i < STORIES.length; i++) {
    const s = STORIES[i];
    const col = i % 2;
    const row = Math.floor(i / 2);
    const x = gridX + col * (cardW + gapX);
    const y = gridY + row * (cardH + gapY);
    c.rect(x, y, cardW, cardH, WHITE);
    c.rect(x, y, 10, cardH, s.accent);
    c.rect(x, y + cardH - 3, cardW, 3, s.accent);
    // Kicker (region) top-left.
    c.drawText(x + 22, y + 11, s.kicker, 2, s.accent);
    // Number badge top-right.
    const num = String(i + 1);
    const bx = x + cardW - 30;
    const by = y + 22;
    c.disc(bx, by, 14, INK);
    c.drawText(bx - Math.floor(c.textWidth(num, 2) / 2), by - 7, num, 2, WHITE);
    // Headline, up to 2 lines at scale 3.
    const headLines = wrapText(s.headline, cardW - 40, 3, c).slice(0, 2);
    headLines.forEach((line, li) => c.drawText(x + 22, y + 40 + li * 22, line, 3, INK));
    // Detail, up to 3 lines at scale 2. The font holds uppercase only,
    // so the detail is uppercased here to match the headlines.
    const detailLines = wrapText(s.detail.toUpperCase(), cardW - 40, 2, c).slice(0, 3);
    detailLines.forEach((line, li) => c.drawText(x + 22, y + 90 + li * 15, line, 2, MUTED));
  }

  // Footer: the date again, then the sources.
  const footY = gridY + 5 * cardH + 4 * gapY + 12;
  c.rect(32, footY - 4, WIDTH - 64, 2, INK);
  c.drawTextCentred(footY + 8, "SUNDAY 6 DECEMBER 2026", 3, RED);
  c.drawTextCentred(
    footY + 34,
    "SOURCES: AP, REUTERS, AFP, CNN, DAWN, AL JAZEERA",
    2,
    MUTED,
  );
  return encodePng(WIDTH, HEIGHT, c.pixels);
}

// ---------------------------------------------------------------------------
// Integrity validation. The gate refuses a file that is not a whole PNG
// of at most 1 MiB and 1024x1024, so the program checks its own output
// before it reports success and exits 1 on any failure.
// ---------------------------------------------------------------------------

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const MAX_BYTES = 1048576;

function validatePng(png: Buffer): void {
  if (png.length < 8 || !png.subarray(0, 8).equals(PNG_MAGIC)) {
    throw new Error("invalid PNG: bad magic bytes");
  }
  if (png.length < 33 || png.toString("ascii", 12, 16) !== "IHDR") {
    throw new Error("invalid PNG: first chunk is not IHDR");
  }
  const width = png.readUInt32BE(16);
  const height = png.readUInt32BE(20);
  if (width !== WIDTH || height !== HEIGHT) {
    throw new Error(`invalid PNG: ${width}x${height}, expected ${WIDTH}x${HEIGHT}`);
  }
  if (png.length > MAX_BYTES) {
    throw new Error(`invalid PNG: ${png.length} bytes exceeds the 1 MiB limit`);
  }
  // Last chunk: 4-byte length, "IEND", 4-byte CRC.
  if (png.toString("ascii", png.length - 8, png.length - 4) !== "IEND") {
    throw new Error("invalid PNG: missing IEND chunk");
  }
}

function sha256Hex(buf: Buffer): string {
  return createHash("sha256").update(buf).digest("hex");
}

// ---------------------------------------------------------------------------
// Entry point. Writes entry.png into the output directory.
// Grader safety: the output directory itself is never removed and never
// chmodded — in the grader it is a root-owned mount and this program runs
// as uid 65534, so both would throw. Only the contents inside it are
// cleared, and the directory is created if it does not exist yet.
// With --verify, the written file is read back, revalidated and its
// sha256 compared against the bytes this run produced.
// ---------------------------------------------------------------------------

function main(): void {
  const verify = process.argv.includes("--verify");
  const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? "./out";
  mkdirSync(outDir, { recursive: true });
  for (const name of readdirSync(outDir)) {
    rmSync(join(outDir, name), { recursive: true, force: true });
  }
  const png = drawPage();
  validatePng(png);
  const target = join(outDir, "entry.png");
  writeFileSync(target, png);
  const size = statSync(target).size;
  const digest = sha256Hex(png);
  console.log(`wrote ${target} (${size} bytes, ${WIDTH}x${HEIGHT}, sha256 ${digest})`);
  if (verify) {
    const back = readFileSync(target);
    validatePng(back);
    const backDigest = sha256Hex(back);
    if (backDigest !== digest) {
      throw new Error(`verify failed: written sha256 ${backDigest} != produced ${digest}`);
    }
    console.log(`verify ok: ${target} sha256 ${backDigest}`);
  }
}

main();

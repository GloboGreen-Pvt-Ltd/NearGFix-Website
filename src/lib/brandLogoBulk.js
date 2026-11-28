import { unzipSync } from 'fflate';

/**
 * Bulk brand logo upload — browser side (Master Data → Brands).
 *
 * ZIPs are unpacked here and every image is standardised here, so only small
 * 512 × 512 PNGs ever travel to master-data-service, which re-validates each one
 * (BrandBulkLogoService). Matching file names to brands is the server's job
 * (POST /master/brands/bulk-logo/preview) so there is one rule, not two.
 */

const num = (v, fallback) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

/** Upload limits. Override with NEXT_PUBLIC_BULK_LOGO_* at build time. */
export const LIMITS = {
  // Images per batch (the server enforces its own master.bulk-logo.max-files, 200 by default).
  maxFiles: num(process.env.NEXT_PUBLIC_BULK_LOGO_MAX_FILES, 200),
  // One source image (PNG / JPG / WebP) before standardising.
  maxImageBytes: num(process.env.NEXT_PUBLIC_BULK_LOGO_MAX_IMAGE_MB, 10) * 1024 * 1024,
  // A ZIP file as selected, and everything it would unpack to.
  maxZipBytes: num(process.env.NEXT_PUBLIC_BULK_LOGO_MAX_ZIP_MB, 100) * 1024 * 1024,
  maxZipUnpackedBytes: num(process.env.NEXT_PUBLIC_BULK_LOGO_MAX_ZIP_UNPACKED_MB, 300) * 1024 * 1024,
  // Uploads in flight at once.
  concurrency: num(process.env.NEXT_PUBLIC_BULK_LOGO_CONCURRENCY, 4),
};

/** Output geometry: 512 × 512 canvas, logo fitted inside 384 × 384, so ≥ 64 px white padding. */
export const LOGO = { size: 512, box: 384 };

const IMAGE_TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' };
// A ZIP entry may not expand more than this many times its compressed size (decompression bombs).
const MAX_ZIP_RATIO = 200;
// Decoded pixel budget for one source image (~50 MP).
const MAX_PIXELS = 50_000_000;

const extOf = (name) => {
  const m = /\.([a-z0-9]+)$/i.exec(name || '');
  return m ? m[1].toLowerCase() : '';
};

/** Last path segment only: "logos/../Apple.png" → "Apple.png". */
export const baseName = (path) => String(path || '').replace(/\\/g, '/').split('/').pop().trim();

/** "One Plus" → "one-plus" — the recommended file name stem for a brand. */
export const slugify = (s) =>
  String(s || '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

export const recommendedFileName = (brandName) => `${slugify(brandName) || 'brand'}.png`;

export const hasLogo = (brand) => !!(brand && ((brand.imageUrl && String(brand.imageUrl).trim()) || (brand.imageBase64 && String(brand.imageBase64).trim())));

/**
 * Selected / dropped files → image entries ({ name, blob }) plus per-file
 * rejections ({ name, reason }). ZIPs are unpacked with every entry checked
 * against the limits BEFORE it is inflated: folders are flattened (the name is
 * the last path segment, so "../" cannot point anywhere), hidden / __MACOSX /
 * non-image entries are ignored, and declared sizes and compression ratios are
 * bounded so a small ZIP cannot expand into gigabytes.
 */
export async function collectImages(fileList) {
  const images = [];
  const rejected = [];
  for (const file of Array.from(fileList || [])) {
    const ext = extOf(file.name);
    if (ext === 'zip' || file.type === 'application/zip' || file.type === 'application/x-zip-compressed') {
      await unpackZip(file, images, rejected);
    } else if (IMAGE_TYPES[ext]) {
      if (file.size > LIMITS.maxImageBytes) rejected.push({ name: file.name, reason: `Larger than ${mb(LIMITS.maxImageBytes)}` });
      else if (file.size === 0) rejected.push({ name: file.name, reason: 'Empty file' });
      else images.push({ name: baseName(file.name), blob: file });
    } else {
      rejected.push({ name: file.name, reason: 'Not a PNG, JPG, JPEG, WebP or ZIP file' });
    }
  }
  return { images, rejected };
}

const mb = (bytes) => `${Math.round(bytes / 1024 / 1024)} MB`;

async function unpackZip(file, images, rejected) {
  if (file.size > LIMITS.maxZipBytes) {
    rejected.push({ name: file.name, reason: `ZIP larger than ${mb(LIMITS.maxZipBytes)}` });
    return;
  }
  let total = 0;
  let entries = 0;
  const skipped = [];
  let unpacked;
  try {
    const data = new Uint8Array(await file.arrayBuffer());
    unpacked = unzipSync(data, {
      filter: (f) => {
        const name = baseName(f.name);
        if (!name || f.name.endsWith('/') || name.startsWith('.') || /(^|\/)__MACOSX\//.test(f.name)) return false;
        if (!IMAGE_TYPES[extOf(name)]) return false;
        if (f.originalSize > LIMITS.maxImageBytes) {
          skipped.push({ name: `${file.name} › ${name}`, reason: `Larger than ${mb(LIMITS.maxImageBytes)}` });
          return false;
        }
        if (f.size > 0 && f.originalSize / f.size > MAX_ZIP_RATIO && f.originalSize > 1024 * 1024) {
          skipped.push({ name: `${file.name} › ${name}`, reason: 'Suspicious compression ratio' });
          return false;
        }
        entries += 1;
        total += f.originalSize;
        if (entries > LIMITS.maxFiles || total > LIMITS.maxZipUnpackedBytes) {
          throw new Error(`ZIP holds more than ${LIMITS.maxFiles} images or ${mb(LIMITS.maxZipUnpackedBytes)} once unpacked`);
        }
        return true;
      },
    });
  } catch (e) {
    rejected.push({ name: file.name, reason: e?.message?.startsWith('ZIP holds') ? e.message : 'Not a readable ZIP file' });
    return;
  }
  rejected.push(...skipped);
  Object.entries(unpacked).forEach(([path, bytes]) => {
    const name = baseName(path);
    // The declared size bounded the inflate above; the real size is checked once more.
    if (!bytes?.length || bytes.length > LIMITS.maxImageBytes) {
      rejected.push({ name: `${file.name} › ${name}`, reason: 'Empty or too large' });
      return;
    }
    images.push({ name, blob: new Blob([bytes], { type: IMAGE_TYPES[extOf(name)] }) });
  });
}

/* ── Standardising one logo ─────────────────────────────────────────────── */

async function decode(blob) {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(blob);
    } catch {
      /* fall back to <img> below */
    }
  }
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

const canvasOf = (w, h) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
};

/**
 * Bounding box of the visible logo: pixels that are neither transparent nor
 * (near-)white. Trimming the existing margin first is what stops an image that
 * is already 512 × 512 with padding from being padded twice — it fits back to
 * the same size. Only background is trimmed; logo pixels are never cut.
 */
export function contentBox(ctx, w, h) {
  const { data } = ctx.getImageData(0, 0, w, h);
  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < h; y += 1) {
    let row = y * w * 4;
    for (let x = 0; x < w; x += 1, row += 4) {
      const a = data[row + 3];
      if (a <= 16) continue;
      if (data[row] >= 250 && data[row + 1] >= 250 && data[row + 2] >= 250) continue;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  return maxX < 0 ? null : { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

/** Where a w × h logo lands on the 512 canvas: scaled to fit 384 × 384, centred. */
export function fitBox(w, h) {
  const scale = Math.min(LOGO.box / w, LOGO.box / h);
  const dw = Math.max(1, Math.round(w * scale));
  const dh = Math.max(1, Math.round(h * scale));
  return { scale, dw, dh, dx: Math.round((LOGO.size - dw) / 2), dy: Math.round((LOGO.size - dh) / 2) };
}

/** Halve repeatedly before the final draw — one big downscale on canvas aliases badly. */
function scaleDown(source, sx, sy, sw, sh, dw, dh) {
  let cur = source;
  let cx = sx;
  let cy = sy;
  let cw = sw;
  let ch = sh;
  while (cw / 2 >= dw && ch / 2 >= dh) {
    const nw = Math.max(1, Math.round(cw / 2));
    const nh = Math.max(1, Math.round(ch / 2));
    const step = canvasOf(nw, nh);
    const g = step.getContext('2d');
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.drawImage(cur, cx, cy, cw, ch, 0, 0, nw, nh);
    cur = step;
    cx = 0;
    cy = 0;
    cw = nw;
    ch = nh;
  }
  return { cur, cx, cy, cw, ch };
}

/**
 * Any PNG / JPG / WebP → a 512 × 512 PNG on pure white, the logo trimmed of its
 * old margin, scaled proportionally to fit 384 × 384 (so at least 64 px padding
 * all round) and centred. Never stretched, cropped or recoloured.
 *
 * @returns {Promise<{ blob: Blob, source: {w:number,h:number}, logo: {w:number,h:number}, lowRes: boolean }>}
 */
export async function standardizeLogo(blob) {
  const img = await decode(blob);
  const w = img.width || img.naturalWidth;
  const h = img.height || img.naturalHeight;
  try {
    if (!w || !h) throw new Error('Not a readable image');
    if (w * h > MAX_PIXELS) throw new Error(`Image is ${w} × ${h} — too large to process`);

    // Flatten onto white first: transparent areas become white background.
    const flat = canvasOf(w, h);
    const fctx = flat.getContext('2d', { willReadFrequently: true });
    fctx.fillStyle = '#ffffff';
    fctx.fillRect(0, 0, w, h);
    fctx.drawImage(img, 0, 0);
    const box = contentBox(fctx, w, h);
    if (!box) throw new Error('Image is blank (only white or transparent pixels)');

    const { scale, dw, dh, dx, dy } = fitBox(box.w, box.h);
    const { cur, cx, cy, cw, ch } = scale < 1
      ? scaleDown(flat, box.x, box.y, box.w, box.h, dw, dh)
      : { cur: flat, cx: box.x, cy: box.y, cw: box.w, ch: box.h };

    const out = canvasOf(LOGO.size, LOGO.size);
    const octx = out.getContext('2d');
    octx.fillStyle = '#ffffff';
    octx.fillRect(0, 0, LOGO.size, LOGO.size);
    octx.imageSmoothingEnabled = true;
    octx.imageSmoothingQuality = 'high';
    octx.drawImage(cur, cx, cy, cw, ch, dx, dy, dw, dh);

    const png = await new Promise((resolve, reject) =>
      out.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not export PNG'))), 'image/png'));
    // Upscaled more than 2× — readable, but worth a sharper source.
    return { blob: png, source: { w, h }, logo: { w: box.w, h: box.h }, lowRes: scale > 2 };
  } finally {
    if (typeof img.close === 'function') img.close();
  }
}

/* ── Brand list download ────────────────────────────────────────────────── */

const csvCell = (v) => {
  const s = v == null ? '' : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** CSV of brands: id, name, recommended logo file name, current logo URL (Excel-friendly UTF-8). */
export function downloadBrandList(brands, fileLabel = 'all') {
  const rows = [['brand_id', 'brand_name', 'recommended_filename', 'current_logo_url']];
  (brands || []).forEach((b) => {
    const url = b.imageUrl && !String(b.imageUrl).startsWith('data:') ? b.imageUrl : (hasLogo(b) ? '(inline image)' : '');
    rows.push([b.id, b.name, recommendedFileName(b.name), url]);
  });
  const csv = `﻿${rows.map((r) => r.map(csvCell).join(',')).join('\r\n')}\r\n`;
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `neargfix-brands-${fileLabel}-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Run `task` over `items`, at most `limit` at a time. */
export async function runPool(items, limit, task) {
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next;
      next += 1;
      // eslint-disable-next-line no-await-in-loop
      await task(items[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
}

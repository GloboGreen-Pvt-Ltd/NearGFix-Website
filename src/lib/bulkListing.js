/**
 * bulkListing.js — pure logic for Bulk Listing (/shop-home/sell/bulk).
 *
 * Ported from the Partner app (screens/owner/sell/bulk/*: excelSheet.js,
 * excelImport.js, csv.js, bulkDraft.js) against the backend contract
 * (marketplace-service SellListingService.bulk, BulkProductRequest, BulkResult):
 *
 *   POST /shop/marketplace/products/bulk  { batchId, publish, items[] }   (≤ 100 items)
 *   → 200 { batchId, created, existing, failed, published, drafts,
 *           results: [{ index, clientRef, outcome CREATED|EXISTING|FAILED, status, productId, errors[], warnings[] }] }
 *
 * Every item is saved in its own transaction; a repeated clientRef returns
 * EXISTING (never a duplicate). With publish=true an item that is not
 * publishable yet is still CREATED, as DRAFT, with "Saved as draft: …" warnings.
 *
 * No imports: master-data matching is injected, so all of this is unit-testable.
 */

export const MAX_ROWS = 100; // SellListingService.MAX_BULK_ITEMS
export const MAX_FILE_BYTES = 10 * 1024 * 1024;
export const MAX_PRICE = 9_999_999; // Partner app bulk cap ("Price looks too high")
export const MAX_QTY = 9999;
export const MIN_DEVICE_PHOTOS = 3;
export const MIN_OTHER_PHOTOS = 1;
export const MAX_PHOTOS = 10;
export const STORAGE_KEY = 'ggfix.sell.bulk.web.v1';

export const BULK_TYPES = {
  DEVICE: {
    label: 'Devices',
    noun: 'device',
    columns: ['Category', 'Brand', 'Model', 'Storage', 'RAM', 'Color', 'Condition', 'IMEI/Serial', 'Price', 'Quantity'],
    example: ['EXAMPLE Mobile', 'Apple', 'iPhone 11', '64 GB', '4 GB', 'Black', 'Used', '356938035643809', '24999', '1'],
  },
  SPARE_PART: {
    label: 'Spare Parts',
    noun: 'spare part',
    columns: ['Part Name', 'Brand', 'Compatible Model', 'Color', 'Condition', 'Price', 'Quantity'],
    example: ['EXAMPLE iPhone 11 Display (OEM)', 'Apple', 'iPhone 11', 'Black', 'New', '5299', '5'],
  },
  ACCESSORY: {
    label: 'Accessories',
    noun: 'accessory',
    columns: ['Accessory Name', 'Brand', 'Color', 'Condition', 'Price', 'Quantity'],
    example: ['EXAMPLE 20W USB-C Charger', 'Apple', 'White', 'New', '1499', '10'],
  },
};

/** Normalised header → field (Partner app excelImport.js / csv.js aliases). */
const ALIASES = {
  category: ['category', 'devicecategory'],
  brand: ['brand', 'make'],
  model: ['model', 'modelname', 'device', 'compatiblemodel', 'compatiblemodels'],
  storage: ['storage', 'rom', 'variant', 'internalstorage', 'capacity'],
  ram: ['ram', 'memory'],
  color: ['color', 'colour'],
  condition: ['condition', 'grade', 'itemcondition'],
  imei: ['imeiserial', 'imei', 'serial', 'imeinumber', 'serialnumber'],
  price: ['price', 'sellingprice', 'priceinr', 'amount', 'rate'],
  quantity: ['quantity', 'qty', 'stock', 'units'],
  title: ['partname', 'accessoryname', 'title', 'name', 'productname', 'itemname'],
};
const HEADER_TO_FIELD = Object.fromEntries(Object.entries(ALIASES).flatMap(([f, list]) => list.map((a) => [a, f])));

export const normHeader = (h) => String(h ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
/** Master-data match key (Partner app csv.js matchKey). */
export const matchKey = (v) => String(v ?? '').toLowerCase().replace(/[^a-z0-9+]/g, '');

/* ------------------------------------------------------------ templates */

const csvCell = (v) => {
  const s = String(v ?? '');
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** CSV template text (BOM + CRLF, like the app), header + one EXAMPLE row (skipped on import). */
export function templateCsv(type) {
  const t = BULK_TYPES[type];
  return `﻿${[t.columns, t.example].map((r) => r.map(csvCell).join(',')).join('\r\n')}\r\n`;
}

/** Rows for an .xlsx template (array of arrays). */
export const templateRows = (type) => [BULK_TYPES[type].columns, BULK_TYPES[type].example];

/* -------------------------------------------------------------- parsing */

let seq = 0;
/** Stable ids, fixed for the row's life (survive retries and reloads via storage). */
export function newId() {
  const c = typeof globalThis !== 'undefined' ? globalThis.crypto : null;
  if (c?.randomUUID) return c.randomUUID();
  seq += 1;
  return `xxxxxxxx-xxxx-4xxx-yxxx-${String(Date.now() + seq).padStart(12, '0').slice(-12)}`.replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    return (ch === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

export function newRow(fields = {}, line = null) {
  return {
    key: newId(),
    clientRef: newId(),
    line,
    category: '', brand: '', model: '', storage: '', ram: '', color: '', condition: '', imei: '', price: '', quantity: '1', title: '',
    ...fields,
    photos: [],
    master: null, // { categoryId, brandId, modelId, ramOptionId, storageOptionId, ... , errors: [] }
    result: null, // last server result for this row
  };
}

/** Recover an IMEI Excel turned into scientific notation (3.56938035643809E+14). */
export function cleanImei(v) {
  let s = String(v ?? '').trim();
  if (/^\d+(\.\d+)?e\+\d+$/i.test(s)) {
    const n = Number(s);
    if (Number.isSafeInteger(n)) s = String(n);
  }
  return s.replace(/\s+/g, '').toUpperCase();
}

/**
 * matrix: array of rows (arrays of cells) from SheetJS (header row first).
 * Returns { rows, error, warnings }. Example rows (first cell starts with EXAMPLE) are skipped.
 */
export function parseMatrix(matrix, type) {
  const warnings = [];
  const data = (Array.isArray(matrix) ? matrix : []).filter((r) => Array.isArray(r) && r.some((c) => String(c ?? '').trim() !== ''));
  if (!data.length) return { rows: [], error: 'The file is empty.', warnings };
  const headers = data[0].map(normHeader);
  const fields = headers.map((h) => HEADER_TO_FIELD[h] || null);
  const need = type === 'DEVICE' ? ['brand', 'model'] : ['title'];
  if (!need.every((f) => fields.includes(f))) {
    return { rows: [], error: `The first row must be the template headers (${BULK_TYPES[type].columns.join(', ')}). Download the template and use it.`, warnings };
  }
  const ignored = data[0].filter((h, i) => String(h ?? '').trim() && !fields[i]);
  if (ignored.length) warnings.push(`Ignored column(s): ${ignored.join(', ')}`);

  const body = data.slice(1).map((cells, i) => ({ cells, line: i + 2 })).filter(({ cells }) => !/^example/i.test(String(cells[0] ?? '').trim()));
  if (!body.length) return { rows: [], error: 'No product rows found (example rows are skipped).', warnings };
  if (body.length > MAX_ROWS) warnings.push(`Only the first ${MAX_ROWS} rows are imported per bulk — ${body.length - MAX_ROWS} more were left out.`);

  const rows = body.slice(0, MAX_ROWS).map(({ cells, line }) => {
    const f = {};
    fields.forEach((field, i) => {
      if (field && f[field] === undefined) f[field] = String(cells[i] ?? '').trim();
    });
    if (f.imei !== undefined) f.imei = cleanImei(f.imei);
    if (!f.quantity) f.quantity = '1';
    return newRow(f, line);
  });
  return { rows, error: null, warnings };
}

/* ------------------------------------------------------------ validation */

/** Partner app parseCondition → server itemCondition. */
export function parseCondition(v) {
  const k = matchKey(v);
  if (!k) return null;
  if (['new', 'brandnew', 'sealed', 'boxpacked'].includes(k)) return 'NEW';
  if (['refurbished', 'refurb', 'renewed'].includes(k)) return 'REFURBISHED';
  if (['used', 'likenew', 'excellent', 'good', 'fair', 'poor', 'secondhand', 'preowned', 'old'].includes(k)) return 'USED';
  return null;
}

export const toNumber = (v) => Number(String(v ?? '').replace(/[,\s₹]/g, ''));

export function priceError(v) {
  const s = String(v ?? '').trim();
  if (!s) return 'Enter a selling price';
  const n = toNumber(s);
  if (!Number.isFinite(n) || n <= 0) return 'Price must be more than ₹0';
  if (n > MAX_PRICE) return 'Price looks too high';
  return null;
}

const IMEI_RE = /^\d{15}$/;
const SERIAL_RE = /^[0-9A-Z]{6,20}$/;
/** Optional IMEI/serial (app excelImport): 15-digit IMEI, or 6–20 letters/digits that are not all digits. */
export function imeiFormatError(v) {
  const s = cleanImei(v);
  if (!s) return null;
  if (IMEI_RE.test(s)) return null;
  if (SERIAL_RE.test(s) && !/^\d+$/.test(s)) return null;
  return /^\d+$/.test(s) ? 'IMEI must be 15 digits' : `Invalid IMEI/Serial "${s}"`;
}

/** IMEI → number of rows using it (for duplicate-in-batch checks). */
export function imeiCounts(rows) {
  const m = new Map();
  for (const r of rows) {
    const k = cleanImei(r.imei);
    if (k) m.set(k, (m.get(k) || 0) + 1);
  }
  return m;
}

export const minPhotos = (type) => (type === 'DEVICE' ? MIN_DEVICE_PHOTOS : MIN_OTHER_PHOTOS);

/** Errors that block submitting a row. (Missing photos only make it a draft — server rule.) */
export function rowErrors(row, type, counts = imeiCounts([row])) {
  const e = [];
  if (type === 'DEVICE') {
    if (!String(row.brand).trim() || !String(row.model).trim()) e.push('Brand and Model are required');
    else if (row.master?.errors?.length) e.push(...row.master.errors);
    else if (!row.master?.modelId) e.push('Model not verified yet');
  } else if (String(row.title).trim().length < 3) {
    e.push(type === 'SPARE_PART' ? 'Enter the part name (3+ characters)' : 'Enter the accessory name (3+ characters)');
  }
  if (!String(row.condition).trim()) e.push('Condition is required');
  else if (!parseCondition(row.condition)) e.push(`Condition "${row.condition}" is not one of New, Used, Refurbished`);
  const pe = priceError(row.price);
  if (pe) e.push(pe);
  const q = toNumber(row.quantity);
  if (!Number.isInteger(q) || q < 1 || q > MAX_QTY) e.push(`Quantity must be 1–${MAX_QTY}`);
  if (type === 'DEVICE') {
    const imei = cleanImei(row.imei);
    const ie = imeiFormatError(imei);
    if (ie) e.push(ie);
    else if (imei) {
      if ((counts.get(imei) || 0) > 1) e.push('This IMEI is already used by another item in this batch');
      if (q > 1) e.push('A device with an IMEI is one unit — set quantity to 1');
    }
  }
  return e;
}

/** Non-blocking notes (e.g. will be saved as draft for lack of photos). */
export function rowWarnings(row, type, publish = true) {
  const w = [];
  const n = row.photos?.length || 0;
  if (publish && n < minPhotos(type)) w.push(`Needs ${minPhotos(type)} photo${minPhotos(type) > 1 ? 's' : ''} to go live — will be saved as draft`);
  return w;
}

export function validateAll(rows, type) {
  const counts = imeiCounts(rows);
  return rows.map((r) => ({ row: r, errors: rowErrors(r, type, counts) }));
}

/* -------------------------------------------------------- master matching */

/**
 * Resolve a device row against master data. `lookup` is injected:
 *   { categories(): [{id, code, name}], brands(categoryCode): [{id,name}],
 *     models(brandId, categoryId): [{id,name}], options(modelId): {specs, allRams, allStorages} }
 * Returns the row's `master` object ({…ids, labels, errors}).
 */
export async function resolveDeviceRow(row, lookup) {
  const errors = [];
  const cats = await lookup.categories();
  const ck = matchKey(row.category);
  const category = ck ? cats.find((c) => matchKey(c.name) === ck || matchKey(c.code) === ck) : cats.find((c) => String(c.code).toUpperCase() === 'MOBILE') || cats[0];
  if (!category) return { errors: [`Category "${row.category}" not found`] };

  const brands = await lookup.brands(category.code);
  const bk = matchKey(row.brand);
  const brand = brands.find((b) => matchKey(b.name) === bk);
  if (!brand) return { categoryId: category.id, categoryCode: category.code, errors: [`Brand "${row.brand}" not found in ${category.name || category.code}`] };

  const models = await lookup.models(brand.id, category.id);
  const mk = matchKey(row.model);
  const model = models.find((m) => matchKey(m.name) === mk || matchKey(`${brand.name}${m.name}`) === mk);
  if (!model) return { categoryId: category.id, categoryCode: category.code, brandId: brand.id, brandName: brand.name, errors: [`Model "${row.model}" not found under ${brand.name}`] };

  const out = { categoryId: category.id, categoryCode: category.code, categoryName: category.name, brandId: brand.id, brandName: brand.name, modelId: model.id, modelName: model.name, imageUrl: model.imageUrl || null, errors };
  const gb = (v) => parseInt(String(v ?? '').replace(/[^0-9]/g, ''), 10);
  if (String(row.storage).trim() || String(row.ram).trim()) {
    const opts = await lookup.options(model.id).catch(() => null);
    const sGb = gb(row.storage);
    const rGb = gb(row.ram);
    const spec = (opts?.specs || []).find((s) => gb(s.storageLabel) === sGb && (!rGb || !s.ramLabel || gb(s.ramLabel) === rGb));
    const sto = spec ? null : (opts?.allStorages || []).find((s) => s.valueGb === sGb);
    const ram = spec ? null : (opts?.allRams || []).find((r) => r.valueGb === rGb);
    if (String(row.storage).trim() && !spec && !sto) errors.push(`Storage "${row.storage}" not found for ${model.name}`);
    out.storageOptionId = spec?.storageOptionId || sto?.id || null;
    out.storageLabel = spec?.storageLabel || sto?.label || (row.storage ? String(row.storage) : null);
    out.ramOptionId = spec?.ramOptionId || ram?.id || null;
    out.ramLabel = spec?.ramLabel || ram?.label || (row.ram ? String(row.ram) : null);
  }
  return out;
}

/* ----------------------------------------------------------- submitting */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const uuidOrNull = (v) => (typeof v === 'string' && UUID_RE.test(v) ? v : null);

/** One bulk item (ProductRequest) for a validated row. */
export function buildItem(row, type, batchId) {
  const m = row.master || {};
  const qty = toNumber(row.quantity);
  const itemCondition = parseCondition(row.condition);
  const imei = type === 'DEVICE' ? cleanImei(row.imei) || null : null;
  const photos = (row.photos || []).slice(0, MAX_PHOTOS);
  const specs = [m.storageLabel, m.ramLabel && `${m.ramLabel} RAM`].filter(Boolean).join(' / ');
  const title = type === 'DEVICE' ? `${m.modelName || row.model}${specs ? ` (${specs})` : ''}` : String(row.title).trim();
  const listing =
    type === 'DEVICE'
      ? { category: m.categoryCode || null, brandName: m.brandName || row.brand, modelName: m.modelName || row.model }
      : { brandName: String(row.brand || '').trim() || null, compatibleModels: type === 'SPARE_PART' && row.model ? [String(row.model).trim()] : [], [type === 'SPARE_PART' ? 'partName' : 'accessoryName']: title };
  return {
    type: 'SELL',
    title,
    description: [listing.brandName, title, row.color].filter(Boolean).join(' · '),
    price: toNumber(row.price),
    quantity: imei ? 1 : qty,
    listingType: type,
    itemCondition,
    conditionLabel: itemCondition === 'NEW' ? 'New' : itemCondition === 'REFURBISHED' ? 'Refurbished' : 'Used',
    descriptionType: type === 'SPARE_PART' ? 'SPARE_PARTS' : null,
    brandId: uuidOrNull(m.brandId),
    modelId: uuidOrNull(m.modelId),
    ramOptionId: uuidOrNull(m.ramOptionId),
    storageOptionId: uuidOrNull(m.storageOptionId),
    ramLabel: m.ramLabel || null,
    storageLabel: m.storageLabel || null,
    color: String(row.color || '').trim() || null,
    imei,
    imageUrl: photos[0] || null,
    extraImageUrls: photos.slice(1),
    fulfilmentOptions: ['PICKUP'],
    clientRef: row.clientRef,
    batchId,
    assessmentJson: JSON.stringify({ listing, sellMeta: { listingType: type, itemCondition, quantity: imei ? 1 : qty, clientRef: row.clientRef } }),
  };
}

/** Rows still to send: not yet created on the server (no productId). */
export const pendingRows = (rows) => rows.filter((r) => !r.result?.productId);

/**
 * Attach server results to rows: by clientRef first, then by index within `sent`.
 * A sent row with no result gets a retryable failure.
 */
export function applyResults(rows, sent, response) {
  const results = Array.isArray(response?.results) ? response.results : [];
  const byRef = new Map(results.filter((r) => r?.clientRef).map((r) => [r.clientRef, r]));
  const sentIdx = new Map(sent.map((r, i) => [r.key, i]));
  return rows.map((row) => {
    if (!sentIdx.has(row.key)) return row;
    const hit = byRef.get(row.clientRef) || results.find((r) => r?.index === sentIdx.get(row.key) && !r.clientRef);
    if (!hit) return { ...row, result: { outcome: 'FAILED', errors: ['No result came back for this item. Retry to check it.'] } };
    return { ...row, result: { outcome: hit.outcome, status: hit.status || null, productId: hit.productId || null, errors: hit.errors || [], warnings: hit.warnings || [] } };
  });
}

/** Summary counts for the result screen. */
export function resultCounts(rows) {
  const c = { total: rows.length, created: 0, existing: 0, failed: 0, published: 0, drafts: 0, pending: 0 };
  for (const r of rows) {
    const o = r.result?.outcome;
    if (!r.result) c.pending += 1;
    else if (o === 'FAILED' || !r.result.productId) c.failed += 1;
    else {
      if (o === 'EXISTING') c.existing += 1;
      else c.created += 1;
      if (String(r.result.status).toUpperCase() === 'ACTIVE') c.published += 1;
      else if (String(r.result.status).toUpperCase() === 'DRAFT') c.drafts += 1;
    }
  }
  return c;
}

/* ------------------------------------------------------- My Listings groups */

/**
 * Group listings sharing a batchId (more than one) like the Partner app's
 * "Bulk · N Variants / Items". Returns entries in the input order:
 *   { kind: 'single', listing } | { kind: 'group', batchId, listings, title, label, qty, lo, hi, status }
 */
export function groupByBatch(listings) {
  const byBatch = new Map();
  for (const l of listings) if (l?.batchId) byBatch.set(l.batchId, [...(byBatch.get(l.batchId) || []), l]);
  const out = [];
  const done = new Set();
  for (const l of listings) {
    const members = l?.batchId ? byBatch.get(l.batchId) : null;
    if (!members || members.length < 2) {
      out.push({ kind: 'single', listing: l });
      continue;
    }
    if (done.has(l.batchId)) continue;
    done.add(l.batchId);
    const models = [...new Set(members.map((x) => x._assessment?.listing?.modelName).filter(Boolean))];
    const types = [...new Set(members.map((x) => x.listingType))];
    const storages = [...new Set(members.map((x) => x.storageLabel).filter(Boolean))];
    const title =
      models.length === 1
        ? `${models[0]}${storages.length === 1 ? ` (${storages[0]})` : ''}`
        : types.length === 1 && types[0] === 'SPARE_PART'
          ? 'Spare Parts'
          : types.length === 1 && types[0] === 'ACCESSORY'
            ? 'Mobile Accessories'
            : 'Bulk listing';
    const prices = members.map((x) => Number(x.price)).filter(Number.isFinite);
    const statuses = [...new Set(members.map((x) => String(x.status).toUpperCase()))];
    out.push({
      kind: 'group',
      batchId: l.batchId,
      listings: members,
      title,
      label: `Bulk · ${members.length} ${models.length === 1 ? 'Variants' : 'Items'}`,
      qty: members.reduce((s, x) => s + (Number(x.quantity) || 0), 0),
      lo: prices.length ? Math.min(...prices) : null,
      hi: prices.length ? Math.max(...prices) : null,
      status: statuses.length === 1 ? statuses[0] : 'MIXED',
    });
  }
  return out;
}

import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import * as B from '../src/lib/bulkListing.js';
import { installFetch, fresh } from './helpers.mjs';

/** Same read path as the page: SheetJS → matrix → parseMatrix. */
function matrixFrom(data, type) {
  const wb = XLSX.read(data, { type: typeof data === 'string' ? 'string' : 'array', raw: true });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  return sheet ? XLSX.utils.sheet_to_json(sheet, { header: 1, raw: false, defval: '' }) : [];
}

const LOOKUP = {
  categories: async () => [{ id: 'cat-m', code: 'MOBILE', name: 'Mobile' }, { id: 'cat-l', code: 'LAPTOP', name: 'Laptop' }],
  brands: async (code) => (code === 'MOBILE' ? [{ id: '11111111-1111-4111-8111-111111111111', name: 'Apple' }] : []),
  models: async () => [{ id: '22222222-2222-4222-8222-222222222222', name: 'iPhone 11' }],
  options: async () => ({ specs: [{ storageLabel: '64 GB', storageOptionId: '33333333-3333-4333-8333-333333333333', ramLabel: null, ramOptionId: null }], allRams: [], allStorages: [] }),
};

async function validDeviceRow(over = {}) {
  const r = B.newRow({ category: 'Mobile', brand: 'Apple', model: 'iPhone 11', storage: '64GB', condition: 'Used', price: '24999', quantity: '1', ...over });
  r.master = await B.resolveDeviceRow(r, LOOKUP);
  return r;
}

test('CSV template round-trips through the parser (example row skipped)', () => {
  for (const type of Object.keys(B.BULK_TYPES)) {
    const csv = B.templateCsv(type);
    assert.ok(csv.startsWith('﻿'));
    assert.match(csv, /\r\n/);
    const res = B.parseMatrix(matrixFrom(csv.replace(/^﻿/, ''), type), type);
    assert.equal(res.error, 'No product rows found (example rows are skipped).');
  }
});

test('XLSX import maps headers by alias and keeps the sheet line', () => {
  const ws = XLSX.utils.aoa_to_sheet([
    ['Category', 'Make', 'Model Name', 'ROM', 'Colour', 'Grade', 'IMEI Number', 'Selling Price', 'Qty', 'Notes'],
    ['EXAMPLE Mobile', 'Apple', 'iPhone 11', '64 GB', 'Black', 'Used', '', '1', '1', ''],
    ['Mobile', 'Apple', 'iPhone 11', '64 GB', 'Black', 'Good', '356938035643809', '24,999', '1', 'x'],
    ['', '', '', '', '', '', '', '', '', ''],
    ['Mobile', 'Apple', 'iPhone 11', '128 GB', 'Red', 'Refurbished', '', '29999', '', ''],
  ]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'S');
  const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
  const res = B.parseMatrix(matrixFrom(new Uint8Array(buf), 'DEVICE'), 'DEVICE');
  assert.equal(res.error, null);
  assert.deepEqual(res.warnings, ['Ignored column(s): Notes']);
  assert.equal(res.rows.length, 2);
  assert.deepEqual([res.rows[0].line, res.rows[0].brand, res.rows[0].storage, res.rows[0].condition, res.rows[0].imei, res.rows[0].price], [3, 'Apple', '64 GB', 'Good', '356938035643809', '24,999']);
  assert.equal(res.rows[1].quantity, '1'); // blank qty defaults to 1
  assert.notEqual(res.rows[0].clientRef, res.rows[1].clientRef);
});

test('invalid and empty files', () => {
  assert.equal(B.parseMatrix([], 'DEVICE').error, 'The file is empty.');
  assert.equal(B.parseMatrix([['', ''], []], 'DEVICE').error, 'The file is empty.');
  assert.match(B.parseMatrix([['Foo', 'Bar'], ['a', 'b']], 'DEVICE').error, /template headers/);
  assert.match(B.parseMatrix([['Brand', 'Model']], 'DEVICE').error, /No product rows/);
  assert.match(B.parseMatrix([['Brand'], ['x']], 'SPARE_PART').error, /template headers/);
});

test('more than 100 rows are cut with a warning', () => {
  const m = [['Brand', 'Model'], ...Array.from({ length: 105 }, () => ['Apple', 'iPhone 11'])];
  const res = B.parseMatrix(m, 'DEVICE');
  assert.equal(res.rows.length, 100);
  assert.match(res.warnings[0], /5 more were left out/);
});

test('IMEI clean-up: Excel scientific notation and spaces', () => {
  assert.equal(B.cleanImei('3.56938035643809E+14'), '356938035643809');
  assert.equal(B.cleanImei(' 3569 3803 5643 809 '), '356938035643809');
  assert.equal(B.cleanImei('c02xk1ab'), 'C02XK1AB');
});

test('condition parsing', () => {
  assert.equal(B.parseCondition('Like New'), 'USED');
  assert.equal(B.parseCondition('brand new'), 'NEW');
  assert.equal(B.parseCondition('Refurb'), 'REFURBISHED');
  assert.equal(B.parseCondition('broken?'), null);
});

test('master data matching: category, brand, model, storage', async () => {
  const ok = await validDeviceRow();
  assert.deepEqual(ok.master.errors, []);
  assert.equal(ok.master.modelName, 'iPhone 11');
  assert.equal(ok.master.storageOptionId, '33333333-3333-4333-8333-333333333333');
  assert.match((await validDeviceRow({ category: 'Tractor' })).master.errors[0], /Category "Tractor" not found/);
  assert.match((await validDeviceRow({ brand: 'Nokia' })).master.errors[0], /Brand "Nokia" not found in Mobile/);
  assert.match((await validDeviceRow({ model: 'iPhone 99' })).master.errors[0], /Model "iPhone 99" not found under Apple/);
  assert.match((await validDeviceRow({ storage: '2TB' })).master.errors[0], /Storage "2TB" not found/);
  assert.equal((await validDeviceRow({ model: 'Apple iPhone 11' })).master.modelName, 'iPhone 11');
  assert.equal((await validDeviceRow({ category: '' })).master.categoryCode, 'MOBILE');
});

test('row validation: missing and invalid fields', async () => {
  assert.deepEqual(B.rowErrors(await validDeviceRow(), 'DEVICE'), []);
  const bad = await validDeviceRow({ condition: '', price: '0', quantity: '0' });
  assert.deepEqual(B.rowErrors(bad, 'DEVICE'), ['Condition is required', 'Price must be more than ₹0', 'Quantity must be 1–9999']);
  assert.deepEqual(B.rowErrors(B.newRow({ condition: 'New', price: '1', quantity: '1' }), 'DEVICE'), ['Brand and Model are required']);
  assert.deepEqual(B.rowErrors(B.newRow({ brand: 'A', model: 'B', condition: 'New', price: '1' }), 'DEVICE'), ['Model not verified yet']);
  assert.deepEqual(B.rowErrors(B.newRow({ title: 'ab', condition: 'meh', price: '20000000', quantity: '2.5' }), 'SPARE_PART'), [
    'Enter the part name (3+ characters)',
    'Condition "meh" is not one of New, Used, Refurbished',
    'Price looks too high',
    'Quantity must be 1–9999',
  ]);
  assert.deepEqual(B.rowErrors(B.newRow({ title: 'Charger', condition: 'New', price: '499', quantity: '10', imei: 'whatever' }), 'ACCESSORY'), []);
});

test('IMEI rules: optional, format, one unit, duplicate in batch', async () => {
  assert.equal(B.imeiFormatError(''), null);
  assert.equal(B.imeiFormatError('356938035643809'), null);
  assert.equal(B.imeiFormatError('C02XK1ABJG5H'), null);
  assert.equal(B.imeiFormatError('12345'), 'IMEI must be 15 digits');
  assert.match(B.imeiFormatError('AB-12'), /Invalid IMEI\/Serial/);
  const a = await validDeviceRow({ imei: '356938035643809' });
  const b = await validDeviceRow({ imei: '356938035643809' });
  const c = await validDeviceRow({ imei: 'C02XK1ABJG5H', quantity: '2' });
  const res = B.validateAll([a, b, c], 'DEVICE');
  assert.ok(res[0].errors.includes('This IMEI is already used by another item in this batch'));
  assert.ok(res[1].errors.includes('This IMEI is already used by another item in this batch'));
  assert.deepEqual(res[2].errors, ['A device with an IMEI is one unit — set quantity to 1']);
});

test('buildItem: server ProductRequest shape with stable clientRef/batchId', async () => {
  const r = await validDeviceRow({ imei: '356938035643809', color: 'Black' });
  r.photos = ['p1', 'p2', 'p3'];
  const item = B.buildItem(r, 'DEVICE', 'batch-1');
  assert.equal(item.title, 'iPhone 11 (64 GB)');
  assert.equal(item.listingType, 'DEVICE');
  assert.equal(item.itemCondition, 'USED');
  assert.equal(item.quantity, 1);
  assert.equal(item.price, 24999);
  assert.equal(item.brandId, '11111111-1111-4111-8111-111111111111');
  assert.equal(item.ramOptionId, null);
  assert.equal(item.imageUrl, 'p1');
  assert.deepEqual(item.extraImageUrls, ['p2', 'p3']);
  assert.equal(item.clientRef, r.clientRef);
  assert.equal(item.batchId, 'batch-1');
  assert.ok(item.clientRef.length <= 64);
  assert.equal(JSON.parse(item.assessmentJson).sellMeta.clientRef, r.clientRef);
  const part = B.buildItem(B.newRow({ title: 'iPhone 11 Display', brand: 'Apple', model: 'iPhone 11', condition: 'New', price: '5299', quantity: '5', imei: '356938035643809' }), 'SPARE_PART', 'b');
  assert.equal(part.imei, null);
  assert.equal(part.descriptionType, 'SPARE_PARTS');
  assert.equal(part.quantity, 5);
  assert.deepEqual(JSON.parse(part.assessmentJson).listing.compatibleModels, ['iPhone 11']);
});

test('photo warnings: fewer than the minimum → saved as draft', () => {
  assert.match(B.rowWarnings({ photos: ['a'] }, 'DEVICE')[0], /Needs 3 photos/);
  assert.deepEqual(B.rowWarnings({ photos: ['a'] }, 'ACCESSORY'), []);
  assert.deepEqual(B.rowWarnings({ photos: [] }, 'DEVICE', false), []);
});

test('partial failure, then retry sends only failed rows; results match by clientRef', () => {
  const rows = [B.newRow({ title: 'A' }), B.newRow({ title: 'B' }), B.newRow({ title: 'C' })];
  const first = B.applyResults(rows, rows, {
    results: [
      { index: 0, clientRef: rows[0].clientRef, outcome: 'CREATED', status: 'ACTIVE', productId: 'p0' },
      { index: 1, clientRef: rows[1].clientRef, outcome: 'FAILED', errors: ['IMEI X is already used by another live listing of this shop'] },
      { index: 2, clientRef: rows[2].clientRef, outcome: 'CREATED', status: 'DRAFT', productId: 'p2', warnings: ['Saved as draft: a device listing needs 3 to 10 photos (has 0)'] },
    ],
  });
  assert.deepEqual(B.resultCounts(first), { total: 3, created: 2, existing: 0, failed: 1, published: 1, drafts: 1, pending: 0 });
  const retry = B.pendingRows(first);
  assert.deepEqual(retry.map((r) => r.title), ['B']);
  assert.equal(retry[0].clientRef, rows[1].clientRef); // same idempotency key on retry
  const second = B.applyResults(first, retry, { results: [{ index: 0, clientRef: rows[1].clientRef, outcome: 'EXISTING', status: 'ACTIVE', productId: 'p1' }] });
  assert.deepEqual(B.resultCounts(second), { total: 3, created: 2, existing: 1, failed: 0, published: 2, drafts: 1, pending: 0 });
  assert.equal(B.pendingRows(second).length, 0);
});

test('missing result for a sent row is a retryable failure; unsent rows untouched', () => {
  const rows = [B.newRow({ title: 'A' }), B.newRow({ title: 'B' })];
  const out = B.applyResults(rows, [rows[0]], { results: [] });
  assert.match(out[0].result.errors[0], /No result came back/);
  assert.equal(out[1].result, null);
  assert.equal(B.pendingRows(out).length, 2);
});

test('My Listings grouping by batchId', () => {
  const L = (id, batchId, extra = {}) => ({ id, batchId, status: 'ACTIVE', price: 100, quantity: 1, listingType: 'DEVICE', _assessment: { listing: { modelName: 'iPhone 11' } }, storageLabel: '64 GB', ...extra });
  const out = B.groupByBatch([L('1', 'b1'), L('2', null), L('3', 'b1', { price: 300, status: 'DRAFT' }), L('4', 'b2')]);
  assert.deepEqual(out.map((e) => e.kind), ['group', 'single', 'single']);
  assert.equal(out[0].label, 'Bulk · 2 Variants');
  assert.equal(out[0].title, 'iPhone 11 (64 GB)');
  assert.deepEqual([out[0].qty, out[0].lo, out[0].hi, out[0].status], [2, 100, 300, 'MIXED']);
  const parts = B.groupByBatch([L('a', 'p', { listingType: 'SPARE_PART', _assessment: {} }), L('b', 'p', { listingType: 'SPARE_PART', _assessment: {} })]);
  assert.equal(parts[0].title, 'Spare Parts');
  assert.equal(parts[0].label, 'Bulk · 2 Items');
});

test('bulk endpoint request: batchId + publish + items, to the v2 path', async () => {
  const calls = installFetch(() => ({ status: 200, body: { batchId: 'b', created: 1, existing: 0, failed: 0, published: 1, drafts: 0, results: [] } }));
  const api = await fresh('../src/lib/buySellApi.js');
  await api.sellApi.bulkCreate({ batchId: 'b', publish: false, items: [{ clientRef: 'r' }] });
  assert.equal(calls[0].method, 'POST');
  assert.equal(calls[0].url, 'https://api.test/marketplace/shop/marketplace/products/bulk');
  assert.deepEqual(calls[0].body, { batchId: 'b', publish: false, items: [{ clientRef: 'r' }] });
});

test('bulk endpoint 400 (batch-level) surfaces the server message', async () => {
  installFetch(() => ({ status: 400, body: { message: 'At most 100 items per upload' } }));
  const api = await fresh('../src/lib/buySellApi.js');
  await assert.rejects(api.sellApi.bulkCreate({ batchId: 'b', publish: true, items: [] }), (e) => e.status === 400 && e.message === 'At most 100 items per upload');
  assert.equal(api.buySellErrorMessage({ status: 400, message: 'At most 100 items per upload' }), 'At most 100 items per upload');
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFetch, fresh } from './helpers.mjs';

const MP = 'https://api.test/marketplace';
const API = '../src/lib/buySellApi.js';

test('mode probe: summary 200 → v2, sends shop token', async () => {
  const calls = installFetch((m, u) => (u === `${MP}/shop/marketplace/summary` ? { status: 200, body: {} } : undefined));
  const api = await fresh(API);
  assert.equal(await api.detectSellApiMode(), 'v2');
  assert.equal(calls[0].headers.Authorization, 'Bearer tok-123');
});

test('mode probe: 404 / 405 / 500 "No static resource" → legacy', async () => {
  for (const r of [{ status: 404 }, { status: 405 }, { status: 500, body: { message: 'No static resource shop/marketplace/summary' } }]) {
    installFetch(() => r);
    const api = await fresh(API);
    assert.equal(await api.detectSellApiMode(), 'legacy');
  }
});

test('mode probe: 401 / 403 / 5xx / network errors are NOT read as legacy', async () => {
  for (const r of [{ status: 401 }, { status: 403 }, { status: 502 }, { throw: new TypeError('fetch failed') }]) {
    installFetch(() => r);
    const api = await fresh(API);
    await assert.rejects(api.detectSellApiMode());
  }
});

test('error messages', async () => {
  const api = await fresh(API);
  assert.match(api.buySellErrorMessage({ status: 401 }), /session has expired/);
  assert.match(api.buySellErrorMessage({ status: 403, message: 'Request failed (403): /x' }), /permission/);
  const msg = 'This reserved listing can not be marked SOLD.';
  assert.equal(api.buySellErrorMessage({ status: 409, message: msg }), msg);
  assert.match(api.buySellErrorMessage(new TypeError('x')), /Network/);
  assert.match(api.buySellErrorMessage({ status: 503, message: 'Request failed (503): /x' }), /server could not/);
});

test('v2 fetchAll pages through every page with status=ALL', async () => {
  const calls = installFetch((m, u) => {
    const page = Number(new URL(u).searchParams.get('page'));
    return { status: 200, body: { content: [{ id: `p${page}` }], totalPages: 3, counts: { ALL: 3 } } };
  });
  const api = await fresh(API);
  const res = await api.listingService.fetchAll('v2');
  assert.deepEqual(res.rows.map((r) => r.id), ['p0', 'p1', 'p2']);
  assert.deepEqual(res.counts, { ALL: 3 });
  assert.equal(calls.length, 3);
  assert.match(calls[0].url, /\/shop\/marketplace\/products\?status=ALL&page=0&size=100/);
});

test('legacy fetchAll keeps only this shop, drops deleted and duplicates', async () => {
  installFetch((m, u) => {
    const s = new URL(u).searchParams.get('status');
    if (s === 'ACTIVE') return { status: 200, body: [{ id: 'a', shopId: 'SHOP1', status: 'ACTIVE', updatedAt: '2026-01-01' }, { id: 'x', shopId: 'other', status: 'ACTIVE' }] };
    if (s === 'SOLD') return { status: 200, body: [{ id: 'b', sellerUserId: 'u1', status: 'SOLD', updatedAt: '2026-02-01' }, { id: 'a', shopId: 'shop1', status: 'ACTIVE' }] };
    if (s === 'DRAFT') return { status: 200, body: [{ id: 'd', shopId: 'shop1', status: 'DELETED' }] };
    return { status: 200, body: [] };
  });
  const api = await fresh(API);
  const res = await api.listingService.fetchAll('legacy', { sellerIds: { shopId: 'shop1', userId: 'u1' } });
  assert.deepEqual(res.rows.map((r) => r.id), ['b', 'a']);
});

test('v2 status change, partial sale, update, delete hit the v2 endpoints', async () => {
  const calls = installFetch(() => ({ status: 200, body: {} }));
  const api = await fresh(API);
  const s = api.listingService;
  await s.setStatus('v2', 'id1', 'SOLD', 2);
  await s.setStatus('v2', 'id1', 'INACTIVE');
  await s.update('v2', 'id1', { price: 500 });
  assert.deepEqual(calls.map((c) => [c.method, c.url.replace(MP, ''), c.body]), [
    ['PATCH', '/shop/marketplace/products/id1/status', { status: 'SOLD', quantitySold: 2 }],
    ['PATCH', '/shop/marketplace/products/id1/status', { status: 'INACTIVE' }],
    ['PUT', '/shop/marketplace/products/id1', { price: 500 }],
  ]);
  const del = installFetch(() => ({ status: 204 }));
  assert.equal(await s.remove('v2', 'id1'), null);
  assert.deepEqual([del[0].method, del[0].url.replace(MP, '')], ['DELETE', '/shop/marketplace/products/id1']);
});

test('legacy refuses partial sale and drafts; full changes use PUT', async () => {
  const calls = installFetch(() => ({ status: 200, body: {} }));
  const api = await fresh(API);
  await assert.rejects(api.listingService.setStatus('legacy', 'id1', 'SOLD', 1), { code: 'SERVER_UPDATE_REQUIRED' });
  await assert.rejects(api.listingService.setStatus('legacy', 'id1', 'DRAFT'), { code: 'SERVER_UPDATE_REQUIRED' });
  await api.listingService.setStatus('legacy', 'id1', 'SOLD');
  assert.equal(calls.length, 1);
  assert.deepEqual([calls[0].method, calls[0].url.replace(MP, ''), calls[0].body], ['PUT', '/marketplace/products/id1', { status: 'SOLD' }]);
});

test('create: v2 endpoint, clientRef in body, no custom idempotency header', async () => {
  const calls = installFetch((m, u) => (m === 'POST' && u === `${MP}/shop/marketplace/products` ? { status: 200, body: { id: 'L1' } } : undefined));
  const api = await fresh(API);
  const body = { title: 't', clientRef: 'ref-1' };
  const a = await api.listingService.create('v2', body);
  const b = await api.listingService.create('v2', body); // duplicate submit → server replays the same row
  assert.equal(a.id, b.id);
  assert.ok(calls.every((c) => c.body.clientRef === 'ref-1'));
  assert.ok(!('Idempotency-Key' in calls[0].headers));
  const legacy = installFetch(() => ({ status: 200, body: { id: 'L2' } }));
  await api.listingService.create('legacy', body);
  assert.equal(legacy[0].url, `${MP}/marketplace/products`);
});

test('server validation errors surface with status (invalid input)', async () => {
  installFetch(() => ({ status: 400, body: { message: 'price must be greater than 0' } }));
  const api = await fresh(API);
  await assert.rejects(api.listingService.update('v2', 'id1', { price: 0 }), (e) => e.status === 400 && /price must be/.test(e.message));
});

test('unauthorized requests reject with 401', async () => {
  installFetch(() => ({ status: 401, body: { error: 'unauthorized', message: 'Authentication required' } }));
  const api = await fresh(API);
  await assert.rejects(api.listingService.fetchAll('v2'), (e) => e.status === 401);
});

test('openOrders: v2 lists, 404 → [], auth errors rethrown, legacy → []', async () => {
  installFetch(() => ({ status: 200, body: { content: [{ id: 'o1' }] } }));
  let api = await fresh(API);
  assert.deepEqual(await api.listingService.openOrders('v2'), [{ id: 'o1' }]);
  assert.deepEqual(await api.listingService.openOrders('legacy'), []);
  installFetch(() => ({ status: 404 }));
  api = await fresh(API);
  assert.deepEqual(await api.listingService.openOrders('v2'), []);
  installFetch(() => ({ status: 403 }));
  api = await fresh(API);
  await assert.rejects(api.listingService.openOrders('v2'));
});

test('unknown purchase steps / order actions are refused client-side', async () => {
  const calls = installFetch(() => ({ status: 200, body: {} }));
  const api = await fresh(API);
  await assert.rejects(api.buyApi.purchaseStep('id', 'delete-everything'));
  await assert.rejects(api.sellApi.orderAction('id', 'refund'));
  await api.buyApi.purchaseStep('id', 'payout', { method: 'UPI' });
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /\/order\/sell-orders\/shop-purchases\/id\/payout$/);
});

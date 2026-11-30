import { test } from 'node:test';
import assert from 'node:assert/strict';
import { accessoryErrors, buildAccessoryListing, PART_QUALITY } from '../src/lib/sellAccessory.js';

const ful = { fulfilmentOptions: ['PICKUP'], sellFulfilment: { buyerType: 'SHOP', options: ['SHOP'], deliveryRadiusKm: null } };

test('accessory needs type, name, condition, a photo and a price (app messages)', () => {
  const e = accessoryErrors({ photos: [] });
  assert.equal(e.accessoryType, 'Select the accessory type');
  assert.equal(e.accessoryName, 'Enter the accessory name');
  assert.equal(e.itemCondition, 'Select the condition type');
  assert.ok(e.photos && e.price);
  assert.deepEqual(accessoryErrors({ accessoryType: 'Cable', accessoryName: 'USB-C', itemCondition: 'NEW', photos: ['u'], price: '99' }), {});
});

test('accessory body mirrors the app request', () => {
  const b = buildAccessoryListing({ accessoryType: 'Cable', accessoryName: ' USB-C ', itemCondition: 'NEW', photos: ['a', 'b'], price: '99', quantity: '3', clientRef: 'r' }, 'shop-1', ful);
  assert.equal(b.listingType, 'ACCESSORY');
  assert.equal(b.title, 'USB-C');
  assert.equal(b.quantity, 3);
  assert.equal(b.negotiable, false);
  assert.equal(b.imageUrl, 'a');
  assert.deepEqual(b.extraImageUrls, ['b']);
  const j = JSON.parse(b.assessmentJson);
  assert.equal(j.listing.accessoryType, 'Cable');
  assert.equal(j.sellMeta.listingType, 'ACCESSORY');
  assert.equal(j.sellFulfilment.buyerType, 'SHOP');
});

test('part quality labels match the app', () => {
  assert.deepEqual(PART_QUALITY.map(([, l]) => l), ['Original Parts', 'Second Quality Parts', 'Normal Quality Parts']);
});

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

test('spare part needs the app fields and posts SPARE_PART with brand + model', () => {
  const e = accessoryErrors({ listingType: 'SPARE_PART', photos: [] });
  assert.equal(e.partType, 'Select the part type');
  assert.equal(e.modelId, 'Select the model it fits');
  assert.equal(e.partQuality, 'Select part quality');
  const ok = { listingType: 'SPARE_PART', partType: 'Battery', partName: 'Battery', brandId: 'b', brandName: 'Apple', modelId: 'm', modelName: 'iPhone 13', compatibleModels: 'OEM battery', partQuality: 'OEM', itemCondition: 'NEW', photos: ['p'], price: '500', videoUrl: 'v.mp4' };
  assert.deepEqual(accessoryErrors(ok), {});
  const b = buildAccessoryListing(ok, 's', ful);
  assert.equal(b.listingType, 'SPARE_PART');
  assert.equal(b.descriptionType, 'SPARE_PARTS');
  assert.equal(b.title, 'Battery – iPhone 13');
  assert.equal(b.modelId, 'm');
  assert.equal(b.videoUrl, 'v.mp4');
  assert.equal(JSON.parse(b.assessmentJson).listing.partQuality, 'OEM');
});

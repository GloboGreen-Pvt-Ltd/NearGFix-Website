/**
 * sellAccessory.js — Accessory listing + part quality, as the Partner App's
 * SellStepDetailsScreen / draftToFields (preview). No imports.
 */

export const PART_QUALITY = [
  ['ORIGINAL', 'Original Parts'],
  ['OEM', 'Second Quality Parts'],
  ['COMPATIBLE', 'Normal Quality Parts'],
];

export const ACCESSORY_TYPES = ['Charger / Adapter', 'Cable', 'Case / Cover', 'Screen Guard / Tempered Glass', 'Earphones / Headphones', 'Power Bank', 'Smartwatch Strap', 'Other'];

export const ITEM_CONDITIONS = [
  ['NEW', 'New'],
  ['USED', 'Used'],
  ['REFURBISHED', 'Refurbished'],
];

/** App validation messages. Returns { field: message } (empty when valid). */
export function accessoryErrors(a) {
  const e = {};
  if (!a.accessoryType) e.accessoryType = 'Select the accessory type';
  if (!String(a.accessoryName || '').trim()) e.accessoryName = 'Enter the accessory name';
  if (!a.itemCondition) e.itemCondition = 'Select the condition type';
  if (!(a.photos || []).length) e.photos = 'Add at least 1 photo';
  if (!(Number(a.price) > 0)) e.price = 'Enter a price';
  return e;
}

/** ProductRequest body (app toProductRequest: listing fields + assessmentJson.sellMeta). */
export function buildAccessoryListing(a, shopId, ful) {
  const name = String(a.accessoryName || '').trim();
  const title = name || [a.brandName, a.accessoryType].filter(Boolean).join(' ') || 'Accessory';
  const condition = (ITEM_CONDITIONS.find(([v]) => v === a.itemCondition) || [])[1] || null;
  const quantity = Number(a.quantity) || 1;
  const photos = (a.photos || []).filter(Boolean).slice(0, 10);
  const sellMeta = { listingType: 'ACCESSORY', itemCondition: a.itemCondition, quantity, negotiable: false, fulfilmentOptions: ful.fulfilmentOptions, videoUrl: null, clientRef: a.clientRef || null };
  return {
    shopId: shopId || null,
    type: 'SELL',
    listingType: 'ACCESSORY',
    itemCondition: a.itemCondition,
    title,
    description: String(a.description || '').trim(),
    price: Number(a.price),
    quantity,
    negotiable: false,
    fulfilmentOptions: ful.fulfilmentOptions,
    color: a.color || null,
    conditionLabel: condition,
    imageUrl: photos[0] || null,
    extraImageUrls: photos.slice(1),
    assessmentJson: JSON.stringify({
      listing: { accessoryType: a.accessoryType, accessoryName: name || null, brandName: a.brandName || null, compatibleModels: a.compatibleModels || null },
      sellFulfilment: ful.sellFulfilment,
      sellMeta,
    }),
  };
}

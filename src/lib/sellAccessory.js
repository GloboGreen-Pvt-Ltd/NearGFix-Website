/**
 * sellAccessory.js — Accessory and standalone Spare Part listings + part
 * quality, as the Partner App's SellStepDetailsScreen / draftToFields
 * (preview). No imports.
 */

export const PART_QUALITY = [
  ['ORIGINAL', 'Original Parts'],
  ['OEM', 'Second Quality Parts'],
  ['COMPATIBLE', 'Normal Quality Parts'],
];

export const PART_TYPES = ['Display / Screen', 'Battery', 'Back Panel / Housing', 'Camera', 'Charging Port / Board', 'Speaker / Mic', 'Motherboard', 'Buttons / Flex Cable', 'Other'];

export const ACCESSORY_TYPES = ['Charger / Adapter', 'Cable', 'Case / Cover', 'Screen Guard / Tempered Glass', 'Earphones / Headphones', 'Power Bank', 'Smartwatch Strap', 'Other'];

export const ITEM_CONDITIONS = [
  ['NEW', 'New'],
  ['USED', 'Used'],
  ['REFURBISHED', 'Refurbished'],
];

const isPart = (a) => a.listingType === 'SPARE_PART';

/** App validation messages. Returns { field: message } (empty when valid). */
export function accessoryErrors(a) {
  const e = {};
  if (isPart(a)) {
    if (!a.partType) e.partType = 'Select the part type';
    if (!String(a.partName || '').trim()) e.partName = 'Enter the part name';
    if (!a.brandId) e.brandId = 'Select the brand';
    if (!a.modelId) e.modelId = 'Select the model it fits';
    if (!String(a.compatibleModels || '').trim()) e.compatibleModels = 'Describe the part';
    if (!a.partQuality) e.partQuality = 'Select part quality';
  } else {
    if (!a.accessoryType) e.accessoryType = 'Select the accessory type';
    if (!String(a.accessoryName || '').trim()) e.accessoryName = 'Enter the accessory name';
  }
  if (!a.itemCondition) e.itemCondition = 'Select the condition type';
  if (!(a.photos || []).length) e.photos = 'Add at least 1 photo';
  if (!(Number(a.price) > 0)) e.price = 'Enter a price';
  return e;
}

/** App draftTitle for a spare part / accessory. */
export function nonDeviceTitle(a) {
  if (isPart(a)) return [String(a.partName || '').trim() || a.partType, a.modelName || a.compatibleModels].filter(Boolean).join(' – ') || 'Spare part';
  return String(a.accessoryName || '').trim() || [a.brandName, a.accessoryType].filter(Boolean).join(' ') || 'Accessory';
}

/** ProductRequest body (app toProductRequest: listing fields + assessmentJson.sellMeta). */
export function buildAccessoryListing(a, shopId, ful) {
  const part = isPart(a);
  const listingType = part ? 'SPARE_PART' : 'ACCESSORY';
  const condition = (ITEM_CONDITIONS.find(([v]) => v === a.itemCondition) || [])[1] || null;
  const quantity = Number(a.quantity) || 1;
  const photos = (a.photos || []).filter(Boolean).slice(0, 10);
  const videoUrl = a.videoUrl || null;
  const sellMeta = { listingType, itemCondition: a.itemCondition, quantity, negotiable: false, fulfilmentOptions: ful.fulfilmentOptions, videoUrl, clientRef: a.clientRef || null };
  return {
    shopId: shopId || null,
    type: 'SELL',
    listingType,
    itemCondition: a.itemCondition,
    title: nonDeviceTitle(a),
    description: String((part ? a.compatibleModels : a.description) || '').trim(),
    price: Number(a.price),
    quantity,
    negotiable: false,
    fulfilmentOptions: ful.fulfilmentOptions,
    brandId: a.brandId || null,
    modelId: part ? a.modelId || null : null,
    color: part ? null : a.color || null,
    conditionLabel: condition,
    ...(part ? { descriptionType: 'SPARE_PARTS' } : {}),
    imageUrl: photos[0] || null,
    extraImageUrls: photos.slice(1),
    videoUrl,
    assessmentJson: JSON.stringify({
      listing: part
        ? { partName: String(a.partName || '').trim() || null, partType: a.partType, partQuality: a.partQuality, compatibleModels: a.compatibleModels || null, brandName: a.brandName || null, modelName: a.modelName || null }
        : { accessoryType: a.accessoryType, accessoryName: String(a.accessoryName || '').trim() || null, brandName: a.brandName || null, compatibleModels: a.compatibleModels || null },
      sellFulfilment: ful.sellFulfilment,
      sellMeta,
    }),
  };
}

/**
 * sellListing.js — the listing half of Sell a Device (everything after Select
 * Model), ported from the Partner app's OWNER_LIST flow:
 *
 *   sales-category → select-variant → description ─┬─ DETAILED / DEAD_SHORT:
 *                  │                               │    screening → screen-condition → functional
 *                  │                               │    → device-config (skips itself when empty)
 *                  │                               │    → accessories → images → price → listed
 *                  │                               └─ SHORT: images → price → listed
 *                  └─ spare-parts → price → listed
 *
 * THE DRAFT. The app carries every answer forward in route params. The web
 * keeps the same object in sessionStorage instead (one tab, survives a
 * refresh and the browser's Back), started fresh when a model is picked and
 * replaced by just { listed } once the listing is created — so Back from the
 * success page can't post the same listing twice.
 *
 * Writes (the app's two):
 *   POST {MASTER}/master/media/upload (multipart: file, folder) — each photo, as it's picked
 *   POST {MARKETPLACE_BASE}/shop/marketplace/products (v2; legacy /marketplace/products fallback)
 *        — the listing (one per spare part), with a per-draft clientRef against duplicates
 */

import { useEffect, useState } from 'react';

import { MEDIA_UPLOAD_URL } from '@/lib/api';
import { detectSellApiMode, listingService } from '@/lib/buySellApi';
import { SHOP_TOKEN_KEY } from '@/lib/shopAuth';

/* -------------------------------------------------------------------------- */
/* Draft                                                                       */
/* -------------------------------------------------------------------------- */

const DRAFT_KEY = 'ggfix.sellDraft';

export function readSellDraft() {
  try {
    const raw = window.sessionStorage.getItem(DRAFT_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeDraft(draft) {
  try {
    window.sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  } catch {
    /* storage full or blocked — the in-page state still carries this step */
  }
  return draft;
}

/** Replace the draft (a new model picked, or the listing created). */
export const startSellDraft = (draft) => writeDraft(draft);

/** Merge one step's answers into the draft. */
export const saveSellDraft = (patch) => writeDraft({ ...(readSellDraft() || {}), ...patch });

export function clearSellDraft() {
  try {
    window.sessionStorage.removeItem(DRAFT_KEY);
  } catch {
    /* nothing to clear */
  }
}

/** The draft, read after mount: undefined while reading, null when there is none. */
export function useSellDraft() {
  const [draft, setDraft] = useState(undefined);
  useEffect(() => setDraft(readSellDraft()), []);
  return draft;
}

// Switching description type (or Working ↔ Dead, which changes the screening
// questions) starts the assessment over, as a fresh navigation does in the app.
/** Dead and unverified devices skip the Quick Device Check, physical condition and problems (app deadFlow). */
export const skipsDeviceCheck = (working) => working === 'DEAD' || working === 'UNVERIFIED';

/** Written description for Dead / Unverified devices (app: Detailed 20–500, Short 10–150 characters). */
export function descriptionError(text, type) {
  const n = String(text ?? '').trim().length;
  const [min, max] = type === 'SHORT' ? [10, 150] : [20, 500];
  if (n < min) return `Write at least ${min} characters about the device.`;
  if (n > max) return `Keep it under ${max} characters for a ${type === 'SHORT' ? 'short' : 'detailed'} description.`;
  return null;
}

export const CLEARED_ASSESSMENT = {
  screeningAnswers: null,
  conditions: null,
  issues: null,
  deviceConfig: null,
  accessories: null,
  warranty: null,
  warrantyLabel: null,
};

/* -------------------------------------------------------------------------- */
/* Category rules (the app's keyword lists)                                    */
/* -------------------------------------------------------------------------- */

export const draftCategoryCode = (draft) => String(draft?.category?.code || draft?.device?.categoryCode || '').toUpperCase();
const hasAny = (code, words) => words.some((w) => code.includes(w));

/** Smart watches and audio devices take no RAM/storage pick. */
export const noRamStorageFor = (code) => hasAny(code, ['WATCH', 'AUDIO', 'HEADPHONE', 'EARBUD']);
/** Laptop / audio / watch / tablet listings carry no warranty question. */
export const noWarrantyFor = (code) => hasAny(code, ['LAPTOP', 'AUDIO', 'WATCH', 'HEADPHONE', 'EARBUD', 'TABLET']);

/* -------------------------------------------------------------------------- */
/* Photos                                                                      */
/* -------------------------------------------------------------------------- */

// Keys match the app's SellImagesScreen slots; their order is the gallery order.
export const PHOTO_SLOTS = [
  { key: 'front', label: 'Front side' },
  { key: 'back', label: 'Back side' },
  { key: 'side', label: 'Side & center' },
  { key: 'camera', label: 'Camera' },
  { key: 'other', label: 'Other angle' },
];

export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

/** Upload one photo (folder 'sell' or 'spare-parts', as the app does); returns its hosted URL. */
export async function uploadSellPhoto(file, folder) {
  if (!file) return null;
  if (!String(file.type || '').startsWith('image/')) throw new Error('Choose an image file.');
  if (file.size > MAX_PHOTO_BYTES) throw new Error('Photos must be 5 MB or smaller.');
  return postSellMedia(file, folder);
}

// Server limit (master-data spring.servlet.multipart.max-file-size) and the app's 30 s cap.
export const MAX_VIDEO_BYTES = 10 * 1024 * 1024;
export const MAX_VIDEO_SEC = 30;

/** Upload one listing video (app SellStepPhotosScreen: folder 'sell', slot 'video'); returns its URL. */
export async function uploadSellVideo(file, durationSec) {
  if (!file) return null;
  if (!/^video\/(mp4|webm|quicktime)$/.test(String(file.type || ''))) throw new Error('Choose an MP4 or WebM video.');
  if (file.size > MAX_VIDEO_BYTES) throw new Error('Videos must be 10 MB or smaller.');
  if (durationSec > MAX_VIDEO_SEC + 0.5) throw new Error(`Videos can be up to ${MAX_VIDEO_SEC} seconds.`);
  return postSellMedia(file, 'sell', 'video');
}

async function postSellMedia(file, folder, slot) {
  const fd = new FormData();
  fd.append('file', file);
  fd.append('folder', folder);
  if (slot) fd.append('slot', slot);
  let token = null;
  try {
    token = window.localStorage.getItem(SHOP_TOKEN_KEY);
  } catch {
    token = null;
  }
  const res = await fetch(MEDIA_UPLOAD_URL(), {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    body: fd,
  });
  if (!res.ok) throw new Error(`Upload failed (${res.status})`);
  const data = await res.json().catch(() => ({}));
  if (!data?.url) throw new Error('Upload returned no URL');
  return data.url;
}

/* -------------------------------------------------------------------------- */
/* Listing                                                                     */
/* -------------------------------------------------------------------------- */

/** "12,500.00" — the app's price format. */
export const formatPrice = (n) => Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 });

/** Digits (and a decimal point) only; anything else is 0. */
export const toPrice = (s) => {
  const n = Number(String(s ?? '').replace(/[^0-9.]/g, ''));
  return Number.isNaN(n) ? 0 : n;
};

export const deviceSpecs = (device) => [device?.ramLabel, device?.storageLabel].filter(Boolean).join(' / ');

/** The uploaded device photos, in slot order. */
// Photos from Condition & Description (app order, cover first); else the older per-slot photos.
export const draftPhotoList = (draft) =>
  Array.isArray(draft?.photos) && draft.photos.length ? draft.photos.filter(Boolean).slice(0, 10) : PHOTO_SLOTS.map((s) => draft?.images?.[s.key]).filter(Boolean);

/**
 * The whole-device listing — the app's OwnerSellGadgetPriceScreen payload,
 * field for field. The catalogue photo leads (so listing cards show the real
 * device); the uploaded photos follow as extras. A DEAD / UNVERIFIED device
 * carries no Quick Device Check, physical condition or problems (app deadFlow).
 */
export function buildDeviceListing(draft, price, shopId) {
  const device = draft.device || {};
  const checked = !skipsDeviceCheck(draft.workingCondition) && draft.descriptionType !== 'DEAD_SHORT';
  const photos = draftPhotoList(draft);
  const specs = deviceSpecs(device);
  const assessment = {
    screeningAnswers: (checked && draft.screeningAnswers) || [],
    conditions: (checked && draft.conditions) || [],
    issues: (checked && draft.issues) || [],
    accessories: draft.accessories || [],
    warranty: draft.warranty || null,
    warrantyLabel: draft.warrantyLabel || null,
    warrantyValidTill: draft.warrantyValidTill || null,
    missingParts: draft.missingParts || null,
    descriptionMode: draft.descriptionType === 'SHORT' ? 'SHORT' : 'DETAILED',
    deviceConfig: draft.deviceConfig || null,
    spareParts: null,
  };
  return {
    shopId: shopId || null,
    type: 'SELL',
    status: 'ACTIVE',
    title: `${device.modelName || 'Device'}${specs ? ` (${specs})` : ''}`,
    // App draftToFields: the written description, then defects and missing parts.
    description:
      [String(draft.deviceDescription || '').trim(), (draft.issues || []).some((i) => i.name) ? `Defects: ${draft.issues.map((i) => i.name).filter(Boolean).join(', ')}` : '', draft.missingParts ? `Missing / damaged parts: ${draft.missingParts}` : '']
        .filter(Boolean)
        .join('\n') ||
      `${device.modelName || ''}${device.color ? ` · ${device.color}` : ''}${specs ? ` · ${specs}` : ''}`.trim(),
    price,
    brandId: device.brandId || null,
    modelId: device.modelId || null,
    ramOptionId: device.ramOptionId || null,
    storageOptionId: device.storageOptionId || null,
    // App draftToFields: 'New · Working' from Condition Type + Item Condition; older drafts keep their label.
    conditionLabel: draft.itemCondition
      ? [{ NEW: 'New', USED: 'Used', REFURBISHED: 'Refurbished' }[draft.itemCondition], { WORKING: 'Working', DEAD: 'Dead / Not working', UNVERIFIED: 'Unverified' }[draft.workingCondition]].filter(Boolean).join(' · ')
      : draft.workingCondition === 'DEAD' ? 'Dead / Unknown' : draft.workingCondition === 'UNVERIFIED' ? 'Unverified' : draft.deviceCondition || 'Good',
    color: device.color || null,
    ramLabel: device.ramLabel || null,
    storageLabel: device.storageLabel || null,
    imei: device.imei || null,
    workingCondition: draft.workingCondition || null,
    descriptionType: draft.descriptionType === 'DEAD_SHORT' ? 'SHORT' : draft.descriptionType || null,
    imageUrl: device.imageUrl || photos[0] || null,
    extraImageUrls: photos.filter((u) => u !== device.imageUrl),
    listingType: 'DEVICE',
    itemCondition: draft.itemCondition || null,
    videoUrl: draft.videoUrl || null,
    assessmentJson: JSON.stringify(assessment),
  };
}

/** One spare-part listing — the app posts one of these per priced part. */
export function buildSparePartListing(part, price, partImages, shopId) {
  const fallbackImage = Object.values(partImages || {}).find(Boolean) || null;
  return {
    shopId: shopId || null,
    type: 'SELL',
    status: 'ACTIVE',
    title: part.partName,
    description: `${part.group} · ${part.partName}`,
    price,
    conditionLabel: 'Spare Part',
    descriptionType: 'SPARE_PARTS',
    imageUrl: part.imageUrl || fallbackImage,
    extraImageUrls: (part.imageUrls || []).filter((u) => u && u !== part.imageUrl),
    assessmentJson: JSON.stringify({ spareParts: [part] }),
  };
}

/**
 * Creates a listing: v2 POST /shop/marketplace/products when the server has it,
 * else the legacy POST /marketplace/products. `clientRef` (one per wizard draft)
 * makes a repeated submit return the same listing instead of a duplicate (v2).
 * `status` 'DRAFT' saves a server-side draft (v2 only).
 */
export async function createSellListing(payload, { clientRef, status } = {}) {
  const mode = await detectSellApiMode();
  if (status === 'DRAFT' && mode !== 'v2') {
    throw Object.assign(new Error('Saving drafts needs the latest NearGFix server update.'), { code: 'SERVER_UPDATE_REQUIRED' });
  }
  const body = { ...payload, ...(clientRef ? { clientRef: String(clientRef).slice(0, 64) } : {}), ...(status ? { status } : {}) };
  return listingService.create(mode, body);
}

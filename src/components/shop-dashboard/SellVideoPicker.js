'use client';

/**
 * "Add Video" (optional) — Partner App SellStepPhotosScreen: one video, up to
 * 30 s, uploaded as soon as it is picked (folder 'sell', slot 'video').
 */

import { useState } from 'react';
import { Loader2, Video, X } from 'lucide-react';

import { MAX_VIDEO_SEC, uploadSellVideo } from '@/lib/sellListing';
import { notifyError } from '@/lib/toast';

/** Duration in seconds from the file's metadata (0 when the browser can't tell). */
function videoDuration(file) {
  return new Promise((resolve) => {
    const v = document.createElement('video');
    const url = URL.createObjectURL(file);
    v.preload = 'metadata';
    v.onloadedmetadata = () => { URL.revokeObjectURL(url); resolve(Number.isFinite(v.duration) ? v.duration : 0); };
    v.onerror = () => { URL.revokeObjectURL(url); resolve(0); };
    v.src = url;
  });
}

export default function SellVideoPicker({ value, onChange, disabled }) {
  const [busy, setBusy] = useState(false);

  async function onPick(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    try {
      onChange(await uploadSellVideo(file, await videoDuration(file)));
    } catch (err) {
      notifyError(err?.message || 'Video upload failed. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <p className="text-[14.5px] font-bold text-[#111111]">Add Video <span className="font-medium text-[#666666]">(Optional)</span></p>
      <p className="mb-2 mt-0.5 text-[12.5px] text-[#666666]">Up to {MAX_VIDEO_SEC} seconds · MP4 or WebM · 10 MB max</p>
      {value ? (
        <div className="relative w-full max-w-[320px] overflow-hidden rounded-2xl border border-[#ECECEC] bg-black">
          <video src={value} controls preload="metadata" className="aspect-video w-full" />
          <button type="button" aria-label="Remove video" onClick={() => onChange(null)} className="absolute right-2 top-2 rounded-full bg-white/90 p-1"><X className="h-3.5 w-3.5" /></button>
        </div>
      ) : (
        <label className={`inline-flex items-center gap-2 rounded-2xl border-[1.5px] border-dashed border-[#035C6C]/40 px-4 py-3 text-[13.5px] font-semibold text-[#035C6C] ${busy || disabled ? 'cursor-wait opacity-70' : 'cursor-pointer'}`}>
          {busy ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> : <Video className="h-5 w-5" aria-hidden="true" />}
          {busy ? 'Uploading video…' : 'Add Video'}
          <input type="file" accept="video/mp4,video/webm,video/quicktime" className="sr-only" disabled={busy || disabled} onChange={onPick} />
        </label>
      )}
    </div>
  );
}

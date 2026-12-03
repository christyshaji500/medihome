'use client';

import { useEffect, useRef, useState } from 'react';
import { Camera, RefreshCw } from 'lucide-react';
import { Spinner } from './ui';
import { describeFace, loadFaceApi } from '@/lib/face';

/**
 * Front-camera selfie with on-device face detection.
 * onCapture({ dataBase64, contentType, descriptor }) — descriptor is null if no face was found.
 */
export default function SelfieCamera({ onCapture, busy, actionLabel = 'Take selfie', requireFace = false }) {
  const video = useRef(null);
  const canvas = useRef(null);
  const [stream, setStream] = useState(null);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState(null);
  const [working, setWorking] = useState(false);
  const [modelsReady, setModelsReady] = useState(false);

  useEffect(() => {
    let s;
    loadFaceApi().then(() => setModelsReady(true)).catch(() => setModelsReady(false));
    navigator.mediaDevices?.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 640 } }, audio: false })
      .then((st) => { s = st; setStream(st); if (video.current) video.current.srcObject = st; })
      .catch(() => setError('Camera access is needed for attendance. Allow the camera for this site in your browser settings and reload.'));
    return () => s?.getTracks().forEach((t) => t.stop());
  }, []);

  useEffect(() => { if (!preview && stream && video.current) video.current.srcObject = stream; }, [preview, stream]);

  const shoot = async () => {
    const v = video.current;
    const c = canvas.current;
    const size = Math.min(v.videoWidth, v.videoHeight);
    c.width = 480; c.height = 480;
    const ctx = c.getContext('2d');
    ctx.drawImage(v, (v.videoWidth - size) / 2, (v.videoHeight - size) / 2, size, size, 0, 0, 480, 480);
    setWorking(true);
    setError('');
    try {
      const descriptor = modelsReady ? await describeFace(c).catch(() => null) : null;
      if (requireFace && !descriptor) { setError('No clear face found. Face the camera in good light, remove sunglasses or mask, and try again.'); return; }
      const dataUrl = c.toDataURL('image/jpeg', 0.85);
      setPreview(dataUrl);
      await onCapture({ dataBase64: dataUrl.split(',')[1], contentType: 'image/jpeg', descriptor });
    } finally {
      setWorking(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="relative mx-auto aspect-square w-full max-w-[340px] overflow-hidden rounded-[22px] bg-ink">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {preview ? <img src={preview} alt="Your selfie" className="size-full object-cover" /> : <video ref={video} autoPlay playsInline muted className="size-full -scale-x-100 object-cover" />}
        {!preview && stream && <div className="pointer-events-none absolute inset-[14%] rounded-full border-2 border-dashed border-white/60" aria-hidden />}
        {!stream && !error && <div className="absolute inset-0 grid place-items-center text-white/70"><Spinner className="text-white" /></div>}
      </div>
      <canvas ref={canvas} className="hidden" />
      <p className="text-center text-[12.5px] text-muted">{modelsReady ? 'Face check runs on this phone. Only a selfie and a face code are sent.' : 'Loading face check…'}</p>
      {error && <p className="rounded-[10px] bg-alert-tint px-3 py-2 text-[14px] text-alert" role="alert">{error}</p>}
      {preview ? (
        <button type="button" className="btn-outline w-full" onClick={() => setPreview(null)} disabled={busy || working}><RefreshCw className="size-4" /> Retake</button>
      ) : (
        <button type="button" className="btn w-full bg-band-caregiver py-3 text-white" onClick={shoot} disabled={!stream || busy || working || (requireFace && !modelsReady)}>
          {working || busy ? <Spinner className="size-4 text-white" /> : <Camera className="size-5" />} {actionLabel}
        </button>
      )}
    </div>
  );
}

'use client';

/**
 * Face recognition in the browser with face-api.js (@vladmandic/face-api, MIT, free).
 * Models (~7 MB) are served from /models and cached by the browser after the first load.
 * Only the 128-number face "descriptor" is sent to the server — the comparison
 * (Euclidean distance < 0.5 = same person) happens in caregiver-service.
 */
let faceapi = null;
let loading = null;

export function loadFaceApi() {
  if (faceapi) return Promise.resolve(faceapi);
  if (!loading) {
    loading = (async () => {
      const mod = await import('@vladmandic/face-api/dist/face-api.esm.js');
      await Promise.all([
        mod.nets.tinyFaceDetector.loadFromUri('/models'),
        mod.nets.faceLandmark68Net.loadFromUri('/models'),
        mod.nets.faceRecognitionNet.loadFromUri('/models'),
      ]);
      faceapi = mod;
      return mod;
    })().catch((e) => { loading = null; throw e; });
  }
  return loading;
}

/** Returns a plain number[128] or null when no single clear face is found. */
export async function describeFace(canvas) {
  const api = await loadFaceApi();
  const result = await api.detectSingleFace(canvas, new api.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.5 })).withFaceLandmarks().withFaceDescriptor();
  return result ? Array.from(result.descriptor) : null;
}

// Copies the three face-api.js models the caregiver app needs into /public/models
// (tiny face detector + 68-point landmarks + 128-d face recognition, ~7 MB). Runs before dev/build.
import { cpSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const src = join(process.cwd(), 'node_modules', '@vladmandic', 'face-api', 'model');
const dest = join(process.cwd(), 'public', 'models');
const files = ['tiny_face_detector_model', 'face_landmark_68_model', 'face_recognition_model'];
if (!existsSync(src)) { console.warn('[face-models] @vladmandic/face-api not installed, skipping'); process.exit(0); }
mkdirSync(dest, { recursive: true });
for (const f of files) for (const ext of ['-weights_manifest.json', '.bin']) cpSync(join(src, f + ext), join(dest, f + ext));
console.log('[face-models] copied to public/models');

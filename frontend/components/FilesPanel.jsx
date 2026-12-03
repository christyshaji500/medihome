'use client';

import { useRef, useState } from 'react';
import { FileText, FolderOpen, Trash2, Upload } from 'lucide-react';
import { EmptyState, Spinner, useSubmit, ConfirmButton } from './ui';
import { useApi } from '@/lib/hooks';
import { api, fileToBase64 } from '@/lib/api';
import { fmtDate } from '@/lib/format';

const kb = (n) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.ceil(n / 1024)} KB`);

/** Medical files (old reports, scans, X-ray images) for one patient. Patients see only their own. */
export default function FilesPanel({ patientId, canUpload = true, compact = false }) {
  const { data, loading, reload } = useApi('/files', { patientId, purpose: 'medical-file' });
  const input = useRef(null);
  const [title, setTitle] = useState('');
  const [run, busy] = useSubmit();

  const upload = async (file) => {
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) return run(() => Promise.reject(new Error('That file is larger than 8 MB')));
    const ok = await run(async () => api('/files', {
      method: 'POST',
      body: { purpose: 'medical-file', filename: file.name, contentType: file.type, dataBase64: await fileToBase64(file), patientId, title: title || file.name },
    }), { success: 'Uploaded' });
    if (ok) { setTitle(''); reload(); }
    if (input.current) input.current.value = '';
  };

  return (
    <div className="space-y-4">
      {canUpload && (
        <div className="flex flex-col gap-2 rounded-[14px] border border-dashed border-line bg-paper/40 p-4 sm:flex-row sm:items-end">
          <label className="flex-1">
            <span className="field-label">Title (optional)</span>
            <input className="field" placeholder="e.g. MRI knee — March 2026" value={title} onChange={(e) => setTitle(e.target.value)} />
          </label>
          <input ref={input} type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="hidden" onChange={(e) => upload(e.target.files?.[0])} />
          <button type="button" className="btn-primary" onClick={() => input.current?.click()} disabled={busy}>{busy ? <Spinner className="size-4 text-white" /> : <Upload className="size-4" />} Upload file</button>
        </div>
      )}
      {loading && !data ? <Spinner /> : !data?.length ? (
        <EmptyState icon={FolderOpen} title="No files yet">{canUpload ? 'Upload old reports, scans or discharge papers (JPG, PNG or PDF up to 8 MB).' : 'Files uploaded by the patient or staff appear here.'}</EmptyState>
      ) : (
        <ul className={compact ? 'divide-y divide-line/70' : 'grid gap-3 sm:grid-cols-2'}>
          {data.map((f) => (
            <li key={f._id} className={compact ? 'flex items-center gap-3 py-3' : 'panel flex items-center gap-3 p-3'}>
              {f.contentType.startsWith('image/') ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={f.url} alt="" className="size-14 shrink-0 rounded-[10px] object-cover" />
              ) : (
                <span className="grid size-14 shrink-0 place-items-center rounded-[10px] bg-alert-tint text-alert"><FileText className="size-6" /></span>
              )}
              <div className="min-w-0 flex-1">
                <a href={f.url} target="_blank" rel="noreferrer" className="block truncate font-semibold hover:underline">{f.title}</a>
                <p className="text-[12.5px] text-muted">{fmtDate(f.createdAt)} · {kb(f.size)} · {f.uploadedBy?.name}</p>
              </div>
              {canUpload && <ConfirmButton className="btn-sm btn-ghost text-muted" confirmLabel="Delete?" onConfirm={() => run(() => api(`/files/${f._id}`, { method: 'DELETE' }), { success: 'Deleted' }).then(reload)}><Trash2 className="size-4" /></ConfirmButton>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

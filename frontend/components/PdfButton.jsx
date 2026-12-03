'use client';

import { useState } from 'react';
import clsx from 'clsx';
import { FileText } from 'lucide-react';
import { openPdf } from '@/lib/api';
import { Spinner, useToast } from './ui';

/** Opens a signed PDF (prescription, lab-report, invoice, pharmacy-bill, discharge) in a new tab. */
export default function PdfButton({ kind, id, label = 'PDF', className = 'btn-sm btn-outline', stop = true }) {
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  return (
    <button
      type="button"
      className={clsx(className)}
      disabled={busy}
      onClick={async (e) => {
        if (stop) e.stopPropagation();
        setBusy(true);
        try { await openPdf(`/pdf/${kind}/${id}`); } catch (err) { toast(err.message, 'error'); } finally { setBusy(false); }
      }}
    >
      {busy ? <Spinner className="size-4 text-current" /> : <FileText className="size-4" />} {label}
    </button>
  );
}

import Link from 'next/link';
import { CheckCircle2, XCircle } from 'lucide-react';
import Logo from '@/components/Logo';

export const metadata = { title: 'Verify document' };
export const dynamic = 'force-dynamic';

const GATEWAY = process.env.GATEWAY_URL || 'http://localhost:4000';
const KIND = { prescription: 'Prescription', 'lab-report': 'Lab report', invoice: 'Invoice', 'pharmacy-bill': 'Pharmacy bill', discharge: 'Discharge summary' };

/** Public page opened by scanning the QR code printed on every Medihome PDF. */
export default async function VerifyPage({ params }) {
  const { docId } = await params;
  let doc = null;
  try {
    const r = await fetch(`${GATEWAY}/api/public/verify/${encodeURIComponent(docId)}`, { cache: 'no-store' });
    if (r.ok) doc = (await r.json()).data;
  } catch { /* gateway down */ }
  const valid = doc?.valid;
  return (
    <div className="register-lines grid min-h-screen place-items-center px-5 py-10">
      <div className="w-full max-w-[520px]">
        <Link href="/"><Logo /></Link>
        <div className="panel mt-6 p-6">
          {valid ? <CheckCircle2 className="size-10 text-ok" /> : <XCircle className="size-10 text-alert" />}
          <h1 className="mt-3 text-[28px] font-semibold">{valid ? 'Genuine Medihome document' : 'Could not verify this document'}</h1>
          {valid ? (
            <dl className="mt-5 grid grid-cols-2 gap-3 text-[14.5px]">
              <div><dt className="text-muted">Type</dt><dd className="font-semibold">{KIND[doc.kind] || doc.kind}</dd></div>
              <div><dt className="text-muted">Number</dt><dd className="font-mono">{doc.docNo}</dd></div>
              <div><dt className="text-muted">Patient</dt><dd>{doc.patient}</dd></div>
              <div><dt className="text-muted">Issued</dt><dd>{new Date(doc.issuedAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</dd></div>
              <div className="col-span-2"><dt className="text-muted">Issued by</dt><dd>{doc.issuedBy}</dd></div>
              <div className="col-span-2"><dt className="text-muted">Digital signature</dt><dd className="break-all font-mono text-[12px]">RSA-SHA256 · valid · fingerprint {doc.fingerprint}</dd></div>
            </dl>
          ) : (
            <p className="mt-3 text-muted">{doc?.reason || 'The verification service could not be reached. Try again later or ask the hospital to confirm.'}</p>
          )}
        </div>
      </div>
    </div>
  );
}

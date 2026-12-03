'use client';

import { useState } from 'react';
import { CheckCircle2, Star } from 'lucide-react';
import { PageHeader, Panel, Spinner, useSubmit } from '@/components/ui';
import SelfieCamera from '@/components/SelfieCamera';
import { api } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { fmtDate } from '@/lib/format';

export default function CaregiverProfile() {
  const { data: me, reload } = useApi('/care/me');
  const [run, busy] = useSubmit();
  const [enrolling, setEnrolling] = useState(false);
  if (!me) return <Spinner />;
  const enrol = async ({ dataBase64, contentType, descriptor }) => {
    await run(async () => {
      const file = await api('/files', { method: 'POST', body: { purpose: 'caregiver-photo', filename: 'face.jpg', contentType, dataBase64 } });
      await api('/care/me/face', { method: 'POST', body: { descriptor, photoFileId: file._id } });
    }, { success: 'Face registered. You can check in now.' });
    setEnrolling(false);
    reload();
  };
  return (
    <div className="mx-auto max-w-[640px] space-y-6">
      <PageHeader title="My face & profile" />
      <Panel title="Face for attendance">
        {me.faceRegistered ? (
          <div className="flex items-center gap-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {me.photoUrl && <img src={me.photoUrl} alt="Registered face" className="size-24 rounded-[16px] object-cover" />}
            <div>
              <p className="flex items-center gap-1.5 font-semibold text-ok"><CheckCircle2 className="size-4" /> Registered on {fmtDate(me.faceRegisteredAt)}</p>
              <p className="text-[14px] text-muted">If your appearance changes a lot, ask your coordinator to reset it so you can register again.</p>
            </div>
          </div>
        ) : enrolling ? (
          <SelfieCamera onCapture={enrol} busy={busy} actionLabel="Register my face" requireFace />
        ) : (
          <div className="space-y-3 text-[14.5px]">
            <p>Your face is registered once. At every check-in, the selfie you take is compared with it on the server. Only a 128-number face code is stored, plus this one photo for your coordinator.</p>
            <ul className="list-disc space-y-1 pl-5 text-muted"><li>Use good light, face the camera</li><li>No mask, cap or sunglasses</li></ul>
            <button className="btn w-full bg-band-caregiver py-3 text-white" onClick={() => setEnrolling(true)}>Start camera</button>
          </div>
        )}
      </Panel>
      <Panel title="Profile">
        <dl className="grid grid-cols-2 gap-3 text-[14px]">
          <div><dt className="text-muted">Name</dt><dd className="font-semibold">{me.name}</dd></div>
          <div><dt className="text-muted">Phone</dt><dd>{me.phone}</dd></div>
          <div><dt className="text-muted">Qualification</dt><dd>{me.qualification || '—'}</dd></div>
          <div><dt className="text-muted">Languages</dt><dd>{me.languages?.join(', ') || '—'}</dd></div>
          <div><dt className="text-muted">Skills</dt><dd>{me.skills?.join(', ') || '—'}</dd></div>
          <div><dt className="text-muted">Rating from families</dt><dd className="flex items-center gap-1">{me.rating?.count ? <><Star className="size-3.5 fill-amber text-amber" /> {me.rating.avg} ({me.rating.count})</> : 'No ratings yet'}</dd></div>
        </dl>
      </Panel>
    </div>
  );
}

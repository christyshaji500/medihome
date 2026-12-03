'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft, ExternalLink, Video } from 'lucide-react';
import { ErrorNote, PageHeader, Spinner } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';

/**
 * Video consultation in an embedded Jitsi Meet room (free, no account needed).
 * The room name is long and random per appointment, so it cannot be guessed.
 */
export default function VideoRoom() {
  const { id } = useParams();
  const { user } = useAuth();
  const [room, setRoom] = useState(null);
  const [error, setError] = useState(null);
  const host = useRef(null);

  useEffect(() => { api(`/appointments/${id}/video`).then(setRoom).catch(setError); }, [id]);

  useEffect(() => {
    if (!room || !host.current) return undefined;
    let jitsi;
    const s = document.createElement('script');
    s.src = `https://${room.jitsiDomain}/external_api.js`;
    s.onload = () => {
       
      jitsi = new window.JitsiMeetExternalAPI(room.jitsiDomain, {
        roomName: room.room, parentNode: host.current, width: '100%', height: '100%',
        userInfo: { displayName: room.displayName },
        configOverwrite: { prejoinPageEnabled: true, disableDeepLinking: true },
        interfaceConfigOverwrite: { SHOW_JITSI_WATERMARK: false },
      });
    };
    s.onerror = () => setError(new Error('Could not load the video service. Use the "Open in a new tab" link instead.'));
    document.body.appendChild(s);
    return () => { jitsi?.dispose(); s.remove(); };
  }, [room]);

  return (
    <>
      <Link href={`/${user?.role || ''}`} className="btn-ghost mb-3 -ml-2"><ArrowLeft className="size-4" /> Back</Link>
      <PageHeader title={room ? `Video consultation with ${room.other}` : 'Video consultation'} description="Allow camera and microphone when your browser asks. The doctor will join at your slot time."
        actions={room && <a href={room.url} target="_blank" rel="noreferrer" className="btn-outline"><ExternalLink className="size-4" /> Open in a new tab</a>} />
      <ErrorNote error={error} />
      {!room && !error && <Spinner />}
      {room && <div ref={host} className="h-[72vh] min-h-[420px] overflow-hidden rounded-panel bg-ink"><div className="grid h-full place-items-center text-white/60"><Video className="size-8" /></div></div>}
    </>
  );
}

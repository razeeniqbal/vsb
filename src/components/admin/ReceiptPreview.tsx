import { useCallback, useEffect, useRef, useState } from 'react';
import { getReceiptSignedUrl } from '@/lib/receipts';

const LINK_SECONDS = 3600;
const RENEW_MS = 50 * 60_000; // before the link runs out

// A receipt shown in place; tap it for the full size. Console only: storage
// rules let admins open any receipt and organizers the ones for their games.
export function ReceiptPreview({ path, name, className }: { path: string; name: string; className: string }) {
  const [url, setUrl] = useState<string | null>();
  const [unreadable, setUnreadable] = useState(false); // e.g. an iPhone HEIC photo
  const request = useRef(0);
  const signedAt = useRef(0);

  // renewing: keep showing the picture we have, even if this attempt fails
  const sign = useCallback(async (renewing = false) => {
    const mine = ++request.current;
    if (!renewing) setUrl(undefined);
    const next = await getReceiptSignedUrl(path, LINK_SECONDS).catch(() => null);
    if (mine !== request.current) return;
    if (next) signedAt.current = Date.now();
    if (next || !renewing) { setUrl(next); setUnreadable(false); }
  }, [path]);

  useEffect(() => {
    signedAt.current = 0;
    sign();
    const renew = () => {
      if (!document.hidden && signedAt.current && Date.now() - signedAt.current > RENEW_MS) sign(true);
    };
    const timer = setInterval(renew, 60_000);
    document.addEventListener('visibilitychange', renew);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', renew);
    };
  }, [sign]);

  if (url === null) {
    return (
      <p className="text-sm text-red-300">
        Couldn't load the receipt.{' '}
        <button type="button" onClick={() => sign()} aria-label={`Try loading ${name}'s receipt again`} className="min-h-[40px] font-semibold text-vsb-400">Try again</button>
      </p>
    );
  }
  if (!url) return <div className={`${className} bg-ink-700`} aria-hidden />;
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" aria-label={`Open ${name}'s receipt full size`}
      className="block flex-shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vsb-400">
      {unreadable
        ? <span className="text-sm font-semibold text-vsb-400">Open receipt</span>
        : <img src={url} alt="" onError={() => setUnreadable(true)} className={`${className} bg-ink-700`} />}
    </a>
  );
}

import { useEffect, useState } from 'react';
import { getReceiptSignedUrl } from '@/lib/receipts';

// A receipt shown in place; tap it for the full size. Console only: storage
// rules let admins open any receipt and organizers the ones for their games.
export function ReceiptPreview({ path, name, className }: { path: string; name: string; className: string }) {
  const [url, setUrl] = useState<string | null>();
  const [unreadable, setUnreadable] = useState(false); // e.g. an iPhone HEIC photo

  useEffect(() => {
    let current = true;
    setUrl(undefined);
    setUnreadable(false);
    getReceiptSignedUrl(path, 3600).then((u) => { if (current) setUrl(u); }).catch(() => { if (current) setUrl(null); });
    return () => { current = false; };
  }, [path]);

  if (url === null) return <p className="text-sm text-red-300">Couldn't load the receipt.</p>;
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

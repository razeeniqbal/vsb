import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { disablePush, enablePush, usePushState } from '@/lib/push';

// The "Phone notifications" switch for this device. Used in My VSB and in the
// console's Messages; the parent draws the section around it (heading id
// "push-heading"), and nothing shows at all where push isn't set up.
export function PushToggle({ host, children }: { host?: boolean; children: (toggle: ReactNode) => ReactNode }) {
  const { t } = useTranslation();
  const { profile } = useAuth();
  const { show } = useToast();
  const { state, setState } = usePushState();
  const [busy, setBusy] = useState(false);
  if (state === 'hidden' || !profile) return null;

  const on = state === 'on';
  async function toggle() {
    if (!profile) return;
    setBusy(true);
    try {
      setState(on ? await disablePush(profile.id) : await enablePush(profile.id, { title: t('v2.push.welcomeTitle'), message: t('v2.push.welcomeBody') }));
    } catch {
      show(t('v2.push.error'), 'error');
    } finally {
      setBusy(false);
    }
  }

  return children(
    <>
      <div className="flex items-start justify-between gap-6">
        <p className="text-slate-300">{t(host ? 'v2.push.bodyHost' : 'v2.push.body')}</p>
        {(on || state === 'off') && (
          <button type="button" role="switch" aria-checked={on} aria-labelledby="push-heading" onClick={toggle} disabled={busy}
            className={`relative inline-flex h-7 w-12 flex-shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vsb-400 focus-visible:ring-offset-2 focus-visible:ring-offset-ink disabled:opacity-60 ${on ? 'bg-vsb-600' : 'bg-ink-500'}`}>
            <span className={`inline-block h-5 w-5 rounded-full bg-chalk transition-transform ${on ? 'translate-x-6' : 'translate-x-1'}`} />
          </button>
        )}
      </div>
      <p className="mt-2 text-sm font-semibold text-muted" aria-live="polite">{t(`v2.push.${state}`)}</p>
    </>,
  );
}

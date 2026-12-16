import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { Switch } from '@/components/Switch';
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
          <Switch on={on} labelledBy="push-heading" onClick={toggle} disabled={busy} />
        )}
      </div>
      <p className="mt-2 text-sm font-semibold text-muted" aria-live="polite">{t(`v2.push.${state}`)}</p>
    </>,
  );
}

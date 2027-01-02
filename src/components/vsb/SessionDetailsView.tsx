import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Info, Lock, MapPin, MessageCircle } from 'lucide-react';
import type { GameUpdate } from '@/lib/gameUpdates';
import { dateParts, formatDateLocale, formatDateTimeLocale, formatPrice, formatTime } from '@/lib/format';
import { getSessionStatus, SESSION_STATUS_KEY, type CourtPlayer, type SessionWithCount, type WaitlistPlayer } from '@/lib/sessions';
import { SKILL_LEVEL_KEY, SKILL_LEVEL_STYLE } from '@/lib/volleyball';
import { whatsappLink } from '@/lib/settings';
import type { ClubSettings } from '@/types/database';
import { PasskeyGate } from '@/components/PasskeyGate';
import { WhosPlaying } from '@/components/WhosPlaying';
import { SessionStatusChip } from '@/components/vsb/SessionStatusChip';
import { CapacityIndicator } from '@/components/vsb/CapacityIndicator';
import { sessionImage } from '@/lib/sessionMedia';
import { vsbAssets } from '@/lib/vsbAssets';

// Presentation for /sessions/:id: ONE scrollable session experience (no tabs):
//   this game (court | facts, price, action) → updates from the host (only
//   for players with a place, and only when there are any)
//   → who's playing (full width)
//   → what to know | venue + help.
// A sticky bottom bar repeats price + action on phones once the booking panel
// has scrolled away. Data and booking/waitlist behaviour live in SessionDetailsPage.

export interface SessionDetailsViewProps {
  session: SessionWithCount;
  players: CourtPlayer[];
  /** The waiting list in queue order (empty when nobody is waiting). */
  waiting?: WaitlistPlayer[];
  /** Messages from the host, newest first (empty for anyone without a place). */
  updates?: GameUpdate[];
  settings: ClubSettings | null;
  needsPasskey: boolean;
  unlocked: boolean;
  onUnlocked: () => void;
  onWaitlist: boolean;
  onBook: () => void;
  onJoinWaitlist: () => void;
}

export function SessionDetailsView({ session, players, waiting = [], updates = [], settings, needsPasskey, unlocked, onUnlocked, onWaitlist, onBook, onJoinWaitlist }: SessionDetailsViewProps) {
  const { t, i18n } = useTranslation();
  const railRef = useRef<HTMLDivElement>(null);
  // The phone booking bar only appears once the booking panel is off screen,
  // so price + action are never shown twice at once.
  const [railVisible, setRailVisible] = useState(true);
  useEffect(() => {
    const el = railRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([entry]) => setRailVisible(entry.isIntersecting), { threshold: 0.15 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const status = getSessionStatus(session, session.confirmed_count);
  const canBook = status === 'Available' || status === 'Almost Full';
  const available = Math.max(0, session.maximum_capacity - session.confirmed_count);
  const skill = session.skill_level || 'Open Level';
  const d = dateParts(session.session_date, i18n.language);
  const price = session.price > 0 ? formatPrice(session.price) : 'TBC';
  const locked = needsPasskey && !unlocked;
  const time = t('v2.session.timeRange', { start: formatTime(session.start_time), end: formatTime(session.end_time) });
  const requiredItems = [t('sessionDetails.itemShoes'), t('sessionDetails.itemWaterBottle'), t('sessionDetails.itemAttire'), t('sessionDetails.itemTowel')];
  const rules = [t('sessionDetails.rule1'), t('sessionDetails.rule2'), t('sessionDetails.rule3'), t('sessionDetails.rule4')];

  // The primary action, shared by the booking panel and the mobile sticky bar.
  function renderAction(compact = false): ReactNode {
    const size = compact ? '!py-3 text-base' : '!py-4 text-lg';
    if (locked) {
      return compact ? (
        <button onClick={() => railRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })} className={`v2-btn-primary w-full ${size}`}>
          <Lock className="h-4 w-4" aria-hidden /> {t('v2.sessionDetails.unlockToBook')}
        </button>
      ) : <PasskeyGate sessionId={session.id} onUnlocked={onUnlocked} />;
    }
    if (canBook) {
      const held = waiting.length > 0 && available <= waiting.length;
      return (
        <>
          <button onClick={onBook} className={`v2-btn-primary w-full ${size}`}>{t('v2.sessionDetails.bookMySpot')}</button>
          {held && !compact && <p className="mt-3 text-sm text-amber-300">{t('v2.sessionDetails.heldForWaitlist')}</p>}
        </>
      );
    }
    if (status === 'Fully Booked') {
      return onWaitlist ? (
        compact ? (
          <div className="w-full rounded-md border border-amber-500/40 bg-amber-500/10 py-3 text-center font-bold text-amber-300">{t('sessionDetails.onWaitlist')}</div>
        ) : (
          <div className="flex items-end gap-4 border border-amber-500/40 bg-amber-500/10 pl-2 pr-4 pt-2">
            <img src={vsbAssets.states.waiting.sm.src} alt="" width={vsbAssets.states.waiting.sm.width} height={vsbAssets.states.waiting.sm.height} decoding="async" className="h-28 w-auto" />
            <div className="pb-4">
              <p className="font-display text-lg font-bold text-amber-300">{t('sessionDetails.onWaitlist')}</p>
              <p className="mt-1 text-sm text-slate-300">{t('v2.sessionDetails.waitlistAuto')}</p>
            </div>
          </div>
        )
      ) : (
        <button onClick={onJoinWaitlist} className={`w-full rounded-md bg-amber-500 font-display font-bold text-ink transition-colors hover:bg-amber-400 ${size}`}>
          {t('sessionDetails.joinWaitlist')}
        </button>
      );
    }
    return <div className={`w-full rounded-md bg-ink-700 text-center font-bold text-slate-300 ${compact ? 'py-3' : 'py-4'}`}>{t(SESSION_STATUS_KEY[status] || status)}</div>;
  }

  return (
    <div className="bg-ink text-chalk">
      <div className="vsb-gutter border-b border-ink-600 py-3">
        <Link to="/sessions" className="inline-flex items-center gap-2 text-sm font-semibold text-muted hover:text-chalk">
          <ArrowLeft className="h-4 w-4" aria-hidden /> {t('sessionDetails.backToSessions')}
        </Link>
      </div>

      {/* ===== This game: the court | everything needed to decide and book ===== */}
      <header className="grid border-b border-ink-600 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <div className="relative min-h-[13rem] overflow-hidden sm:min-h-[18rem] lg:min-h-[34rem]">
          <img src={sessionImage(session.cover_image_path, 'lg')} alt="" width={2128} height={739} fetchPriority="high" className="absolute inset-0 h-full w-full object-cover" />
          <div className="absolute inset-0 bg-gradient-to-t from-ink via-ink/30 to-ink/10" aria-hidden />
          <p className="vsb-gutter absolute bottom-0 left-0 pb-6 font-display leading-none lg:pb-10" aria-hidden>
            <span className="block text-xl font-bold text-vsb-300 lg:text-2xl">{d.weekday}</span>
            <span className="block text-8xl font-bold text-chalk lg:text-[10rem]">{d.day}</span>
            <span className="block text-xl font-bold text-chalk lg:text-2xl">{d.month}</span>
          </p>
        </div>

        <div ref={railRef} id="booking-panel" aria-label={t('v2.sessionDetails.bookingLabel')} className="vsb-gutter flex flex-col justify-between gap-8 border-ink-600 bg-ink-850 py-8 lg:border-l lg:!px-10 lg:py-10">
          <div>
            <h1 className="vsb-display text-5xl lg:text-6xl xl:text-7xl">{session.title}</h1>
            <div className="mt-4 flex flex-wrap gap-2">
              <span className={`v2-chip ${SKILL_LEVEL_STYLE[skill]}`}>{t(SKILL_LEVEL_KEY[skill])}</span>
              <span className="v2-chip bg-ink text-chalk">
                {needsPasskey && <Lock className="mr-1 h-3 w-3" aria-hidden />}
                {needsPasskey ? t('v2.session.private') : t('v2.session.public')}
              </span>
              <SessionStatusChip status={status} />
            </div>
            <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-4 border-t border-ink-600 pt-5">
              <Fact label={t('sessionDetails.dateLabel')} value={formatDateLocale(session.session_date, i18n.language, 'medium')} />
              <Fact label={t('sessionDetails.timeLabel')} value={time} />
              <Fact label={t('sessionDetails.venueLabel')} value={session.venue_name} />
              <Fact label={t('sessionDetails.courtLabel')} value={session.court_number || t('common.notSpecified')} />
            </dl>
          </div>

          <div>
            <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4 border-t border-ink-600 pt-5">
              <p>
                <span className="mb-1 block text-sm text-muted">{t('sessionDetails.pricePerPlayer')}</span>
                <span className="font-display text-5xl font-bold leading-none text-chalk">{price}</span>
              </p>
              <div className="min-w-[12rem] flex-1 sm:max-w-xs">
                <CapacityIndicator confirmed={session.confirmed_count} max={session.maximum_capacity} />
                {canBook && <p className={`mt-1.5 text-sm ${available <= 3 ? 'font-semibold text-amber-300' : 'text-slate-400'}`}>{t('v2.session.openSlots', { count: available })}</p>}
                {status === 'Fully Booked' && <p className="mt-1.5 text-sm font-semibold text-ball">{t('v2.sessionDetails.fullNote')}</p>}
              </div>
            </div>
            {session.price === 0 && <p className="mt-2 text-xs text-amber-300">{t('sessionDetails.tbcNote')}</p>}
            <div className="mt-6">{renderAction()}</div>
            <div className="mt-3 space-y-0.5 text-xs text-muted">
              {session.booking_close_at && <p>{t('sessionDetails.bookingDeadline', { date: formatDateLocale(session.booking_close_at, i18n.language, 'medium') })}</p>}
              <p>{t('sessionDetails.cancellationDeadline')} · <span className="text-amber-300">{t('sessionDetails.nonRefundable')}</span></p>
            </div>
          </div>
        </div>
      </header>

      {/* ===== Updates from the host ===== */}
      {updates.length > 0 && (
        <section id="updates" aria-labelledby="host-updates" className="vsb-section scroll-mt-16 border-b border-ink-600">
          <h2 id="host-updates" className="vsb-display mb-6 text-3xl sm:text-4xl">{t('v2.sessionDetails.hostUpdates')}</h2>
          <ol className="max-w-3xl divide-y divide-ink-600 border-y border-ink-600">
            {updates.map((u) => (
              <li key={u.id} className="py-4">
                <p className="whitespace-pre-wrap break-words text-lg leading-relaxed text-chalk">{u.message}</p>
                <time dateTime={u.created_at} className="mt-1 block text-sm text-muted">{formatDateTimeLocale(u.created_at, i18n.language)}</time>
              </li>
            ))}
          </ol>
        </section>
      )}

      {/* ===== Who's playing: the people on this court ===== */}
      <div className="vsb-section border-b border-ink-600">
        <WhosPlaying players={players} capacity={session.maximum_capacity} waiting={waiting} />
      </div>

      {/* ===== What to know | venue + help ===== */}
      <div className="vsb-section grid gap-14 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <section aria-labelledby="what-to-know">
          <h2 id="what-to-know" className="vsb-display mb-6 text-3xl sm:text-4xl">{t('v2.sessionDetails.whatToKnow')}</h2>
          {session.description && <p className="mb-6 max-w-3xl text-lg leading-relaxed text-slate-300">{session.description}</p>}
          {session.notes && (
            <div className="mb-8 flex max-w-3xl gap-3 border-l-2 border-vsb-500 pl-4">
              <Info className="mt-0.5 h-5 w-5 flex-shrink-0 text-vsb-300" aria-hidden />
              <div>
                <p className="vsb-meta mb-1">{t('sessionDetails.notesFromClub')}</p>
                <p className="text-slate-300">{session.notes}</p>
              </div>
            </div>
          )}
          <div className="grid gap-10 md:grid-cols-2">
            <div>
              <h3 className="mb-3 font-semibold text-chalk">{t('sessionDetails.sessionRules')}</h3>
              <ol className="divide-y divide-ink-600 border-y border-ink-600">
                {rules.map((rule, i) => (
                  <li key={rule} className="flex gap-4 py-3 text-slate-200">
                    <span className="w-4 flex-shrink-0 font-display text-xl font-bold tabular-nums leading-6 text-vsb-500">{i + 1}</span>{rule}
                  </li>
                ))}
              </ol>
            </div>
            <div>
              <h3 className="mb-3 font-semibold text-chalk">{t('sessionDetails.whatToBring')}</h3>
              <ul className="divide-y divide-ink-600 border-y border-ink-600">
                {requiredItems.map((item) => <li key={item} className="py-3 text-slate-200">{item}</li>)}
              </ul>
            </div>
          </div>
        </section>

        <div className="space-y-12">
          <section aria-labelledby="venue">
            <h2 id="venue" className="vsb-display mb-4 text-3xl sm:text-4xl">{t('v2.sessionDetails.venue')}</h2>
            <p className="font-display text-2xl font-bold text-chalk">{session.venue_name}</p>
            {session.court_number && <p className="font-display text-lg font-bold text-vsb-300">{session.court_number}</p>}
            <p className="mt-3 max-w-md text-slate-300">{session.venue_address || t('common.notSpecified')}</p>
            {session.maps_link && (
              <a href={session.maps_link} target="_blank" rel="noopener noreferrer" className="v2-btn-secondary mt-5">
                <MapPin className="h-4 w-4" aria-hidden /> {t('sessionDetails.viewOnMaps')}
              </a>
            )}
          </section>

          <section aria-labelledby="help" className="border-t border-ink-600 pt-8">
            <h2 id="help" className="vsb-display mb-4 text-3xl">{t('sessionDetails.needHelp')}</h2>
            <div className="flex flex-col gap-3">
              <a
                href={whatsappLink(settings?.contact_whatsapp || '0137441727', t('sessionDetails.whatsappQuestion', { title: session.title, date: formatDateLocale(session.session_date, i18n.language) }))}
                target="_blank" rel="noopener noreferrer"
                className="inline-flex items-center gap-2 font-semibold text-green-400 hover:text-green-300"
              >
                <MessageCircle className="h-5 w-5" aria-hidden />
                {t('sessionDetails.whatsappBtn', { number: settings?.contact_whatsapp || '0137441727' })}
              </a>
              {settings?.whatsapp_group_link && (
                <a href={settings.whatsapp_group_link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 font-semibold text-green-400 hover:text-green-300">
                  <MessageCircle className="h-5 w-5" aria-hidden />
                  {t('sessionDetails.joinGroup')}
                </a>
              )}
            </div>
          </section>
        </div>
      </div>

      {/* Phone booking bar: sits above the bottom tab bar */}
      <div className="h-20 lg:hidden" aria-hidden />
      <div className={`fixed inset-x-0 bottom-[calc(4.1rem+env(safe-area-inset-bottom))] z-40 border-t border-ink-600 bg-ink/95 backdrop-blur-sm transition-transform duration-200 md:bottom-0 lg:hidden ${railVisible ? 'pointer-events-none translate-y-[200%]' : ''}`} aria-hidden={railVisible || undefined}>
        <div className="vsb-gutter flex items-center gap-4 py-3">
          <p className="leading-none">
            <span className="block font-display text-2xl font-bold text-chalk">{price}</span>
            <span className="text-xs text-muted">{t('v2.session.perPlayer')}</span>
          </p>
          <div className="flex-1">{renderAction(true)}</div>
        </div>
      </div>
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="mb-0.5 text-sm text-muted">{label}</dt>
      <dd className="text-base font-medium leading-snug text-chalk sm:text-lg">{value}</dd>
    </div>
  );
}

import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowRight, Search } from 'lucide-react';
import { fetchCommunity, type CommunityPlayer } from '@/lib/community';
import { PLAYING_POSITIONS, POSITION_ABBR, POSITION_KEY, SKILL_LEVELS, SKILL_LEVEL_KEY } from '@/lib/volleyball';
import { formatDateLocale } from '@/lib/format';
import { vsbAssets } from '@/lib/vsbAssets';
import { playstyleKey, type Playstyle } from '@/lib/yourGame';
import type { PlayingPosition, SkillLevel } from '@/types/database';
import { PlayerAvatar } from '@/components/PlayerAvatar';
import { RosterSkeleton } from '@/components/vsb/Skeletons';
import { sessionPath } from '@/lib/site';

// Community: the club roster. Every tile is a real member (never illustration
// characters standing in for people); the header lineup is decorative art.
// Grouped by position, the way a volleyball club reads its roster; groups
// without members are skipped.

type PosFilter = 'all' | PlayingPosition;
type LevelFilter = 'all' | SkillLevel;
type Group = PlayingPosition | 'none';

export default function CommunityPage() {
  const { t, i18n } = useTranslation();
  const [players, setPlayers] = useState<CommunityPlayer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [query, setQuery] = useState('');
  const [pos, setPos] = useState<PosFilter>('all');
  const [level, setLevel] = useState<LevelFilter>('all');

  useEffect(() => {
    fetchCommunity().then(setPlayers).catch(() => setError(true)).finally(() => setLoading(false));
  }, []);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return players.filter((p) =>
      (!q || p.display_name.toLowerCase().includes(q)) &&
      (pos === 'all' || p.playing_position === pos) &&
      (level === 'all' || p.skill_level === level));
  }, [players, query, pos, level]);

  const groups = ([...PLAYING_POSITIONS, 'none'] as Group[])
    .map((g) => ({ key: g, items: shown.filter((p) => (p.playing_position ?? 'none') === g) }))
    .filter((g) => g.items.length > 0);

  const playingSoon = players.filter((p) => p.next_session_id).length;
  const filtered = query.trim() !== '' || pos !== 'all' || level !== 'all';
  const clear = () => { setQuery(''); setPos('all'); setLevel('all'); };
  const lang = i18n.language;

  return (
    <div className="bg-ink text-chalk">
      {/* Header */}
      <section className="relative overflow-hidden border-b border-ink-600">
        <div className="vsb-gutter relative grid items-end gap-8 pt-10 lg:grid-cols-[1fr_auto] lg:pt-12">
          <div className="pb-8 lg:pb-12">
            <p className="vsb-meta mb-3 !text-vsb-400">{t('v2.community.meta')}</p>
            <h1 className="vsb-display text-5xl sm:text-6xl xl:text-7xl">{t('v2.community.titleLine1')}<br />{t('v2.community.titleLine2')}</h1>
            <p className="mt-5 max-w-xl text-lg text-slate-300">{t('v2.community.intro')}</p>
            {!loading && !error && (
              <dl className="mt-8 flex gap-10 font-display leading-none">
                <div className="flex flex-col-reverse"><dt className="mt-1 text-sm font-bold text-muted">{t('v2.community.statMembers')}</dt><dd className="text-5xl font-bold text-chalk">{String(players.length).padStart(2, '0')}</dd></div>
                <div className="flex flex-col-reverse"><dt className="mt-1 text-sm font-bold text-muted">{t('v2.community.statPlayingSoon')}</dt><dd className="text-5xl font-bold text-vsb-400">{String(playingSoon).padStart(2, '0')}</dd></div>
              </dl>
            )}
          </div>
          {/* decorative lineup: illustration, not members */}
          <div className="hidden items-end self-end lg:flex" aria-hidden>
            {[vsbAssets.players[1], vsbAssets.players[5], vsbAssets.players[2]].map((c, i) => (
              <img key={c.sm.src} src={c.sm.src} alt="" width={c.sm.width} height={c.sm.height} decoding="async"
                className={`relative w-auto ${i === 1 ? 'z-10 -mx-5 h-64' : 'h-52'}`} />
            ))}
          </div>
        </div>
      </section>

      <section className="vsb-section !pt-8" aria-labelledby="community-list-heading">
        <h2 id="community-list-heading" className="sr-only">{t('v2.community.listHeading')}</h2>

        {/* Filters */}
        <div className="flex flex-col gap-5 border-b border-ink-600 pb-5 lg:flex-row lg:items-end lg:justify-between">
          <label className="relative block w-full max-w-sm">
            <span className="sr-only">{t('v2.community.search')}</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('v2.community.search')} className="v2-input !pl-9" />
          </label>
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap gap-x-5 gap-y-1" role="group" aria-label={t('v2.community.positionFilter')}>
              <button onClick={() => setPos('all')} aria-pressed={pos === 'all'} className="vsb-tab">{t('v2.community.allPositions')}</button>
              {PLAYING_POSITIONS.map((p) => (
                <button key={p} onClick={() => setPos(p)} aria-pressed={pos === p} className="vsb-tab" title={t(POSITION_KEY[p])}>
                  {POSITION_ABBR[p]}<span className="sr-only">: {t(POSITION_KEY[p])}</span>
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-x-5 gap-y-1" role="group" aria-label={t('v2.community.levelFilter')}>
              <button onClick={() => setLevel('all')} aria-pressed={level === 'all'} className="vsb-tab">{t('v2.community.allLevels')}</button>
              {SKILL_LEVELS.map((l) => (
                <button key={l} onClick={() => setLevel(l)} aria-pressed={level === l} className="vsb-tab">{t(SKILL_LEVEL_KEY[l])}</button>
              ))}
            </div>
          </div>
        </div>

        {/* Roster */}
        <div className="mt-8">
          {loading ? (
            <RosterSkeleton />
          ) : error ? (
            <p className="py-16 text-slate-400">{t('v2.community.error')}</p>
          ) : shown.length === 0 ? (
            <div className="border-b border-ink-600 py-12">
              <p className="font-display text-3xl font-bold leading-none text-chalk">{t('v2.community.none')}</p>
              {filtered && <button onClick={clear} className="hub-link mt-4">{t('v2.sessions.clearFilters')}</button>}
            </div>
          ) : (
            <div className="space-y-12">
              <p className="sr-only" aria-live="polite">{t('v2.community.showing', { count: shown.length })}</p>
              {groups.map((g) => (
                <section key={g.key} aria-labelledby={`grp-${g.key}`}>
                  <h3 id={`grp-${g.key}`} className="mb-4 flex items-baseline gap-4 font-display text-2xl font-bold text-chalk">
                    {g.key !== 'none' && <span className="text-vsb-500">{POSITION_ABBR[g.key]}</span>}
                    {t(`v2.community.group.${g.key === 'none' ? 'none' : POSITION_ABBR[g.key]}`)}
                    <span className="text-base font-bold text-muted">{g.items.length}</span>
                  </h3>
                  <ul className="grid grid-cols-1 gap-x-10 border-t border-ink-600 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
                    {g.items.map((p) => <MemberTile key={p.user_id} p={p} lang={lang} />)}
                  </ul>
                </section>
              ))}
            </div>
          )}
        </div>

        <p className="mt-10 max-w-2xl text-sm text-muted">
          {t('v2.community.privacy')}{' '}
          <Link to="/profile#community" className="font-semibold text-slate-300 underline decoration-ink-500 underline-offset-4 hover:text-white">{t('v2.community.privacyLink')}</Link>
        </p>
      </section>
    </div>
  );
}

function MemberTile({ p, lang }: { p: CommunityPlayer; lang: string }) {
  const { t } = useTranslation();
  const since = new Intl.DateTimeFormat(lang === 'ms' ? 'ms-MY' : 'en-MY', { month: 'short', year: 'numeric' }).format(new Date(p.member_since));
  return (
    <li className="flex gap-4 border-b border-ink-700 py-5">
      <PlayerAvatar name={p.display_name} src={p.avatar_url} size="lg" />
      <div className="min-w-0 flex-1">
        <p className="flex items-baseline gap-2">
          <span className="truncate font-display text-2xl font-bold leading-none text-chalk">{p.display_name}</span>
          {p.is_me && <span className="font-display text-xs font-bold text-vsb-400">{t('v2.community.you')}</span>}
        </p>
        <p className="mt-1.5 truncate font-display text-sm font-bold text-slate-300">
          {[p.playing_position ? t(POSITION_KEY[p.playing_position]) : t('v2.community.noPosition'),
            p.skill_level ? t(SKILL_LEVEL_KEY[p.skill_level]) : null].filter(Boolean).join(' · ')}
        </p>
        <p className="mt-1 truncate text-sm text-muted">
          {[p.playstyle ? t(playstyleKey(p.playstyle as Playstyle)) : null,
            t('v2.community.games', { count: p.games_played }),
            t('v2.community.since', { date: since })].filter(Boolean).join(' · ')}
        </p>
        {p.next_session_id && (
          <Link to={sessionPath(p.next_session_id)} className="mt-2 inline-flex max-w-full items-center gap-1.5 text-sm font-semibold text-vsb-400 hover:text-vsb-300">
            <span className="truncate">{t('v2.community.next', { title: p.next_session_title, date: formatDateLocale(p.next_session_date!, lang, 'medium') })}</span>
            <ArrowRight className="h-4 w-4 flex-shrink-0" aria-hidden />
          </Link>
        )}
      </div>
    </li>
  );
}

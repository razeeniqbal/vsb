import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowRight, ChevronLeft, Pause, Play, Minus, Palette, Plus, RotateCcw, SkipBack, SkipForward, X } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { CourtScene, type Pick, type Tick, type View } from '@/lib/learn/courtScene';
import { type LookId } from '@/lib/learn/looks';
import { GROUPS, LESSONS } from '@/lib/learn/lessons';
import { PATH, ZONE_POS, lengthOf, startOf, zoneOf, type Lesson } from '@/lib/learn/choreo';

const calm = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
const LOOK_KEY = 'vsb-learn-look';
const savedLook = (): LookId => { try { return localStorage.getItem(LOOK_KEY) === 'club' ? 'club' : 'studio'; } catch { return 'studio'; } };
const BAD = new Set(['out', 'fault', 'touch4']);

export default function LearnPage() {
  const { lesson: id } = useParams();
  const lesson = LESSONS.find((l) => l.id === id);
  if (!lesson) return <Navigate to="/learn" replace />;
  // A fresh player per lesson: its clock, court and state all start over.
  return <LessonPlayer key={lesson.id} lesson={lesson} />;
}

// The part of a step's title worth marking: what follows the last pause, or the last word.
const marked = (title: string): [string, string] => {
  const m = /^(.*[:?,])\s+(\S+(?:\s\S+){0,3})$/.exec(title) ?? /^(.*)\s(\S+)$/.exec(title); return m ? [m[1], m[2]] : ['', title];
};
function Caption({ title }: { title: string }) {
  const [lead, key] = marked(title); const words = lead ? lead.split(' ') : [];
  return (
    <>
      {words.map((w, i) => <span key={i}><span className="learn-word" style={{ animationDelay: `${i * 60}ms` }}>{w}</span> </span>)}
      <span className="learn-word learn-mark" style={{ animationDelay: `${words.length * 60 + 60}ms` }}>{key}</span>
    </>
  );
}

function LessonPlayer({ lesson }: { lesson: Lesson }) {
  const { t } = useTranslation();
  const { profile } = useAuth();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<CourtScene | null>(null);
  const barRef = useRef<HTMLInputElement>(null);
  const timeRef = useRef(0);
  const [now, setNow] = useState<Omit<Tick, 'time'>>({ step: 0, zone: 2, hud: '' });
  const [dir, setDir] = useState<-1 | 0 | 1>(() => (calm() ? 0 : 1));
  const [slow, setSlow] = useState(false);
  const [atEnd, setAtEnd] = useState(false);
  const [follow, setFollow] = useState(5);
  const [picked, setPicked] = useState<Pick | null>(null);
  const [zoom, setZoom] = useState({ in: true, out: true });
  const [view, setView] = useState<View>('court');
  const [ready, setReady] = useState(false);
  const [flat, setFlat] = useState(false);
  const [look, setLook] = useState(savedLook);
  const lookRef = useRef(look);
  const total = useMemo(() => lengthOf(lesson), [lesson]);

  const paint = useCallback((time: number) => {
    timeRef.current = time;
    const bar = barRef.current; if (!bar) return;
    bar.value = String(time); bar.style.setProperty('--at', `${(time / total) * 100}%`);
  }, [total]);

  useEffect(() => {
    try {
      const scene = new CourtScene(canvasRef.current!, lesson, {
        onTick: ({ time, step, zone, hud }) => {
          paint(time);
          setNow((p) => (p.step === step && p.zone === zone && p.hud === hud ? p : { step, zone, hud }));
        },
        onEnd: () => { setDir(0); setAtEnd(timeRef.current > 0); },
        onPick: (p) => { setPicked(p); if (p?.team === 'home') setFollow(p.player); },
        onZoom: setZoom,
        onReady: () => setReady(true),
        onFail: () => setFlat(true),
        look: lookRef.current,
        label: (k) => t(`v2.learn.tags.${k}`),
      });
      scene.seek(timeRef.current);
      sceneRef.current = scene;
      if (import.meta.env.DEV) (window as unknown as { __court?: CourtScene }).__court = scene;
      return () => { sceneRef.current = null; scene.dispose(); };
    } catch {
      setFlat(true); // no WebGL
    }
  }, [lesson, paint, t]);

  useEffect(() => { sceneRef.current?.setRate(dir * (slow ? 0.5 : 1)); }, [dir, slow]);
  useEffect(() => { lookRef.current = look; sceneRef.current?.setLook(look); }, [look]);
  const swapLook = () => {
    const to = look === 'club' ? 'studio' : 'club'; setLook(to);
    try { localStorage.setItem(LOOK_KEY, to); } catch { /* private mode */ }
  };
  useEffect(() => { sceneRef.current?.setFollow(follow); }, [follow]);

  useEffect(() => { sceneRef.current?.setPick(picked); }, [picked]);

  const seek = (time: number) => { setAtEnd(time >= total); paint(time); sceneRef.current?.seek(time); };
  const go = (step: number) => { seek(startOf(lesson, step)); setDir(1); };
  // Like a music player: back restarts the step first, then goes to the one before.
  const back = () => { const s = startOf(lesson, now.step); go(timeRef.current - s > 1.5 || now.step === 0 ? now.step : now.step - 1); };

  const current = lesson.steps[now.step];
  const title = t(`v2.learn.steps.${current.id}.title`);
  const key = `v2.learn.lessons.${lesson.id}`;
  const main = atEnd ? { icon: RotateCcw, label: t('v2.learn.replay'), act: () => go(0) }
    : dir === 1 ? { icon: Pause, label: t('v2.learn.pause'), act: () => setDir(0) }
      : { icon: Play, label: t('v2.learn.play'), act: () => setDir(1) };
  const MainIcon = main.icon;
  const small = 'v2-btn-secondary !h-11 !w-11 flex-shrink-0 !p-0 disabled:pointer-events-none disabled:opacity-35';
  const studio = look === 'studio' && !flat;
  const on = '!border-vsb-500 !bg-vsb-600 !text-white';
  const stepLabel = t('v2.learn.stepOf', { n: now.step + 1, total: lesson.steps.length, title });

  const turns = lesson.steps[now.step].rotations(Math.max(0, timeRef.current - startOf(lesson, now.step)));
  const who = picked && t(`v2.learn.${picked.team}Player`, { n: zoneOf(picked.player, picked.team === 'home' ? turns : 0) });
  const round = 'flex h-11 w-11 items-center justify-center bg-ink/85 text-chalk transition-colors hover:bg-ink-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vsb-400 disabled:text-slate-600';

  const order = GROUPS.flatMap((g) => [...g.lessons] as string[]); const nextId = order[order.indexOf(lesson.id) + 1];
  const all = (
    <Link to="/learn" className="-ml-1 inline-flex min-h-[2.75rem] items-center gap-1 font-semibold text-muted transition-colors hover:text-chalk focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vsb-400">
      <ChevronLeft className="h-5 w-5" aria-hidden />{t('v2.learn.allLessons')}
    </Link>
  );

  return (
    <div className="bg-ink text-chalk lg:grid lg:min-h-[calc(100svh-4rem)] lg:grid-cols-[minmax(0,1fr)_25rem] xl:grid-cols-[minmax(0,1fr)_28rem]">
      {/* ===== The court ===== */}
      <div className={`relative lg:sticky lg:top-16 ${flat ? 'lg:h-[calc(100svh-4rem)]' : 'lg:h-[calc(100svh-8.5rem)]'}`}>
        <div className="vsb-gutter lg:hidden">
          {all}
          <h1 className="vsb-display pb-2 pt-1 text-3xl">{t(`${key}.title`)}</h1>
        </div>
        {!flat && (
          <div className="vsb-gutter z-10 flex min-h-[2.75rem] items-end justify-between gap-4 pb-2 lg:pointer-events-none lg:absolute lg:inset-x-0 lg:top-0 lg:items-start lg:px-8 lg:pt-6">
            {lesson.zones ? (
              <p>
                <span className="hidden items-center gap-2 text-sm font-medium text-slate-300 lg:flex"><span className="h-2.5 w-2.5 rounded-full bg-ball" aria-hidden />{t('v2.learn.following')}</span>
                <span className="font-display text-xl font-bold lg:text-3xl"><span className="tabular-nums text-ball">{now.zone}</span> {t(`v2.learn.spot.${now.zone}`)}</span>
              </p>
            ) : (
              <p className={`font-display text-xl font-bold lg:text-4xl ${BAD.has(now.hud) ? 'text-red-400' : now.hud === 'in' || now.hud === 'point' ? 'text-green-400' : 'text-chalk'}`}>
                {/^\d/.test(now.hud) ? <span className="tabular-nums">{now.hud}</span> : now.hud && t(`v2.learn.hud.${now.hud}`)}
              </p>
            )}
            <div className="flex flex-shrink-0 gap-4 lg:pointer-events-auto lg:rounded-lg lg:border lg:border-ink-600 lg:bg-ink/85 lg:px-4">
              {(['court', 'top', 'eyes'] as const).map((v) => (
                <button key={v} type="button" className="vsb-tab" aria-pressed={view === v} onClick={() => { setView(v); sceneRef.current?.setView(v); }}>
                  {t({ court: 'v2.learn.viewCourt', top: 'v2.learn.viewTop', eyes: 'v2.learn.viewEyes' }[v])}
                </button>
              ))}
            </div>
          </div>
        )}
        <div className={`relative h-[44svh] min-h-[17rem] overflow-hidden lg:h-full ${flat && lesson.id !== 'rotation' ? 'max-lg:hidden' : ''}`}>
          {flat ? <FlatCourt /> : (
            <>
              <canvas ref={canvasRef} role="img" aria-label={t('v2.learn.sceneAlt')} className="absolute inset-0 h-full w-full cursor-grab touch-pan-y active:cursor-grabbing" />
              {!ready && <p role="status" className="absolute inset-x-0 bottom-6 text-center text-sm text-slate-300">{t('v2.learn.loading')}</p>}
              {studio && ready && (
                <p key={current.id} aria-hidden className="learn-caption pointer-events-none absolute inset-x-24 bottom-8 hidden text-center font-display text-4xl font-bold leading-[1.3] lg:block"><Caption title={title} /></p>
              )}
              {ready && (
                <button type="button" onClick={swapLook} aria-label={t('v2.learn.look')} title={t('v2.learn.look')}
                  className={`${round} absolute right-3 top-3 !w-[46px] rounded-lg border border-ink-600 lg:bottom-[7.75rem] lg:right-5 lg:top-auto`}><Palette className="h-5 w-5" aria-hidden /></button>
              )}
              {ready && (
                <div className="absolute bottom-3 right-3 flex flex-col overflow-hidden rounded-lg border border-ink-600 lg:bottom-5 lg:right-5">
                  <button type="button" className={round} disabled={!zoom.in} onClick={() => sceneRef.current?.zoomBy(1.35)} aria-label={t('v2.learn.zoomIn')}><Plus className="h-5 w-5" aria-hidden /></button>
                  <button type="button" className={`${round} border-t border-ink-600`} disabled={!zoom.out} onClick={() => sceneRef.current?.zoomBy(1 / 1.35)} aria-label={t('v2.learn.zoomOut')}><Minus className="h-5 w-5" aria-hidden /></button>
                </div>
              )}
              {who && (
                <div className="absolute bottom-3 left-3 flex items-center rounded-lg border border-ink-600 bg-ink/85 pl-3 text-sm font-medium lg:bottom-5 lg:left-8">
                  <span role="status">{who}</span>
                  <button type="button" className="ml-1 flex h-11 w-11 items-center justify-center text-muted hover:text-chalk focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vsb-400" onClick={() => setPicked(null)} aria-label={t('v2.learn.unpick')}><X className="h-4 w-4" aria-hidden /></button>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* ===== What is happening ===== */}
      <div className="vsb-gutter flex flex-col border-ink-600 pb-10 lg:border-l lg:px-8 lg:pt-4">
        <div className="hidden lg:block">
          {all}
          <h2 className="vsb-display mt-4 text-5xl">{t(`${key}.title`)}</h2>
          <p className="mt-3 text-slate-300">{t(`${key}.intro`)}</p>
        </div>

        {/* Phones: the current step only, right under the court */}
        <div className={`mt-4 min-h-[8rem] lg:hidden ${flat ? 'hidden' : ''}`} aria-live="polite">
          <h2 className={`font-display font-bold ${studio ? 'text-3xl leading-[1.25]' : 'text-2xl'}`}>{studio ? <Caption key={current.id} title={title} /> : <><span className="tabular-nums text-vsb-500">{now.step + 1}</span> {title}</>}</h2>
          <p className="mt-1 text-slate-300">{t(`v2.learn.steps.${current.id}.body`)}</p>
        </div>

        <ol className="mt-4 border-t border-ink-600 lg:mt-6">
          {lesson.steps.map((s, i) => {
            const active = i === now.step && !flat;
            return (
              <li key={s.id} className="border-b border-ink-600">
                <button type="button" disabled={flat} onClick={() => go(i)} aria-current={active ? 'step' : undefined}
                  className={`flex w-full gap-4 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vsb-400 ${active || flat ? 'text-chalk' : 'text-muted hover:text-chalk'}`}>
                  <span className={`w-4 flex-shrink-0 font-display text-xl font-bold leading-6 tabular-nums ${active ? 'text-vsb-500' : ''}`}>{i + 1}</span>
                  <span>
                    <span className="block font-semibold leading-6">{t(`v2.learn.steps.${s.id}.title`)}</span>
                    {(active || flat) && <span className={`mt-1 text-slate-300 ${flat ? 'block' : 'hidden lg:block'}`}>{t(`v2.learn.steps.${s.id}.body`)}</span>}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
        <p className="mt-5 text-sm text-muted">{t(!flat ? 'v2.learn.hint' : lesson.id === 'rotation' ? 'v2.learn.simple' : 'v2.learn.simpleText')}</p>
        {nextId && (
          <Link to={`/learn/${nextId}`} className="mt-6 flex items-center gap-3 rounded-lg border border-ink-600 px-4 py-3 transition-colors hover:bg-ink-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vsb-400">
            <span className="min-w-0 flex-1"><span className="block text-sm text-muted">{t('v2.learn.nextLesson')}</span><span className="block font-semibold">{t(`v2.learn.lessons.${nextId}.title`)}</span></span>
            <ArrowRight className="h-5 w-5 flex-shrink-0" aria-hidden />
          </Link>
        )}
      </div>

      {/* ===== Playback: pinned to the bottom of the screen like a video player,
           above the phone tab bar when there is one ===== */}
      {!flat && (
        <div className={`vsb-gutter sticky z-30 border-t border-ink-600 bg-ink pb-3 pt-1 md:bottom-0 lg:col-span-2 lg:flex lg:h-[4.5rem] lg:items-center lg:gap-6 lg:px-8 lg:py-0 ${profile ? 'bottom-[calc(3.8rem+env(safe-area-inset-bottom))]' : 'bottom-0 pb-[calc(0.75rem+env(safe-area-inset-bottom))]'}`}>
          {/* Drag to move through the whole lesson; the notches are its steps */}
          <div className="relative lg:order-2 lg:flex-1">
            <input ref={barRef} type="range" min={0} max={total} step={0.01} defaultValue={0} className="learn-bar"
              aria-label={t('v2.learn.timeline')} aria-valuetext={stepLabel}
              onPointerDown={() => setDir(0)}
              onChange={(e) => { setDir(0); seek(Number(e.target.value)); }} />
            {lesson.steps.slice(1).map((s, i) => (
              <span key={s.id} aria-hidden className="pointer-events-none absolute top-1/2 h-1.5 w-0.5 -translate-y-1/2 bg-ink" style={{ left: `${(startOf(lesson, i + 1) / total) * 100}%` }} />
            ))}
          </div>
          <div className="flex items-center gap-2">
            <button type="button" className={small} onClick={back} aria-label={t('v2.learn.back')}><SkipBack className="h-5 w-5" aria-hidden /></button>
            <button type="button" className={`${small} ${dir === -1 ? on : ''}`} aria-pressed={dir === -1} aria-label={t('v2.learn.reverse')}
              onClick={() => { setAtEnd(false); setDir(dir === -1 ? 0 : -1); }}><Play className="h-5 w-5 rotate-180" aria-hidden /></button>
            <button type="button" className="v2-btn-primary h-11 min-w-0 flex-1 !px-3 lg:w-44 lg:flex-none" onClick={main.act}><MainIcon className="h-5 w-5 flex-shrink-0" aria-hidden /> <span className="truncate">{main.label}</span></button>
            <button type="button" className={small} disabled={now.step === lesson.steps.length - 1} onClick={() => go(now.step + 1)} aria-label={t('v2.learn.next')}><SkipForward className="h-5 w-5" aria-hidden /></button>
            <button type="button" className={`${small} text-sm tabular-nums ${slow ? on : ''}`} aria-pressed={slow} aria-label={t('v2.learn.slow')} onClick={() => setSlow((s) => !s)}>½×</button>
          </div>
        </div>
      )}
    </div>
  );
}

// Our half from above, for devices without WebGL.
function FlatCourt() {
  const { t } = useTranslation();
  return (
    <svg viewBox="-5.5 -0.8 11 10.6" role="img" aria-label={t('v2.learn.diagramAlt')} className="absolute inset-0 h-full w-full py-4">
      <defs><marker id="learn-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0 10 5 0 10z" className="fill-chalk" /></marker></defs>
      <rect x="-4.5" y="0" width="9" height="9" className="fill-vsb-900 stroke-chalk" strokeWidth="0.06" />
      <path d="M-4.5 3H4.5" className="stroke-chalk" strokeWidth="0.05" />
      <path d="M-5 0H5" className="stroke-chalk" strokeWidth="0.16" />
      {PATH.map((from, i) => {
        const [x, z] = ZONE_POS[from]; const [a, b] = ZONE_POS[PATH[(i + 1) % 6]]; const d = Math.hypot(a - x, b - z); const ux = (a - x) / d; const uz = (b - z) / d;
        return (
          <g key={from}>
            <path d={`M${x + ux * 0.8} ${z + uz * 0.8}L${a - ux * 0.85} ${b - uz * 0.85}`} className="stroke-chalk" strokeWidth="0.09" markerEnd="url(#learn-arrow)" />
            <circle cx={x} cy={z} r="0.62" className="fill-vsb-600" />
            <text x={x} y={z + 0.3} textAnchor="middle" fontSize="0.85" className="fill-white font-display font-bold">{from}</text>
          </g>
        );
      })}
    </svg>
  );
}

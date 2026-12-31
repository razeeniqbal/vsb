import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { GROUPS, LESSONS } from '@/lib/learn/lessons';
import { learnCover } from '@/lib/vsbAssets';

// Every lesson as a picture from its own 3D scene. three.js only loads once a lesson is opened.
export default function LearnList() {
  const { t } = useTranslation();
  return (
    <div className="min-h-[calc(100svh-4rem)] bg-ink text-chalk">
      <div className="vsb-gutter mx-auto max-w-6xl pb-20 pt-8 lg:pt-14">
        <h1 className="vsb-display text-4xl lg:text-6xl">{t('v2.learn.listTitle')}</h1>
        <p className="mt-3 max-w-xl text-slate-300">{t('v2.learn.listIntro')}</p>
        {GROUPS.map((g, gi) => (
          <section key={g.id} aria-labelledby={`learn-${g.id}`} className="mt-10 lg:mt-14">
            <h2 id={`learn-${g.id}`} className="font-display text-2xl font-bold lg:text-3xl">{t(`v2.learn.groups.${g.id}`)}</h2>
            <ul className="mt-4 grid grid-cols-2 gap-x-3 gap-y-6 sm:gap-x-5 lg:grid-cols-3 lg:gap-y-10">
              {g.lessons.map((id, i) => {
                const cover = learnCover(id);
                return (
                  <li key={id}>
                    <Link to={`/learn/${id}`} className="group block h-full rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vsb-400 focus-visible:ring-offset-4 focus-visible:ring-offset-ink">
                      <span className="block overflow-hidden rounded-lg border border-ink-600 bg-ink-700 transition-colors group-hover:border-vsb-500">
                        <img src={cover.src} width={cover.width} height={cover.height} alt="" loading={gi === 0 && i < 4 ? 'eager' : 'lazy'} decoding="async"
                          className="aspect-[8/5] w-full object-cover transition-transform duration-300 group-hover:scale-[1.04] motion-reduce:transform-none motion-reduce:transition-none" />
                      </span>
                      <span className="mt-3 block font-semibold leading-snug lg:text-lg">{t(`v2.learn.lessons.${id}.title`)}</span>
                      <span className="mt-1 hidden text-slate-300 sm:block">{t(`v2.learn.lessons.${id}.intro`)}</span>
                      <span className="mt-1 block text-sm tabular-nums text-muted">{t('v2.learn.steps_n', { n: LESSONS.find((l) => l.id === id)!.steps.length })}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}

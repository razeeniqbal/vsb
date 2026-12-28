import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ChevronRight } from 'lucide-react';
import { GROUPS, LESSONS } from '@/lib/learn/lessons';

// Every lesson in one list. three.js only loads once a lesson is opened.
export default function LearnList() {
  const { t } = useTranslation();
  return (
    <div className="min-h-[calc(100svh-4rem)] bg-ink text-chalk">
      <div className="vsb-gutter mx-auto max-w-6xl pb-20 pt-8 lg:pt-14">
        <h1 className="vsb-display text-4xl lg:text-6xl">{t('v2.learn.listTitle')}</h1>
        <p className="mt-3 max-w-xl text-slate-300">{t('v2.learn.listIntro')}</p>
        {GROUPS.map((g) => (
          <section key={g.id} aria-labelledby={`learn-${g.id}`} className="mt-10 lg:mt-14 lg:grid lg:grid-cols-[16rem_minmax(0,1fr)] lg:gap-10">
            <h2 id={`learn-${g.id}`} className="font-display text-2xl font-bold lg:pt-3">{t(`v2.learn.groups.${g.id}`)}</h2>
            <ul className="mt-3 border-t border-ink-600 lg:mt-0">
              {g.lessons.map((id) => (
                <li key={id} className="border-b border-ink-600">
                  <Link to={`/learn/${id}`} className="group flex items-center gap-4 py-4 transition-colors hover:bg-ink-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vsb-400 lg:px-3">
                    <span className="min-w-0 flex-1">
                      <span className="block text-lg font-semibold">{t(`v2.learn.lessons.${id}.title`)}</span>
                      <span className="mt-0.5 block text-slate-300">{t(`v2.learn.lessons.${id}.intro`)}</span>
                    </span>
                    <span className="flex-shrink-0 whitespace-nowrap text-sm tabular-nums text-muted">{t('v2.learn.steps_n', { n: LESSONS.find((l) => l.id === id)!.steps.length })}</span>
                    <ChevronRight className="h-5 w-5 flex-shrink-0 text-muted group-hover:text-chalk" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}

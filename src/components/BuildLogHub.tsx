import { useEffect, useState } from 'react';
import { BookOpen, Wrench } from 'lucide-react';
import TroubleshootingList from './TroubleshootingList';
import { TROUBLESHOOTING_CASES } from '../data/troubleshootingData';
import { useLang } from '../i18n/useLang';
import { UI_TEXT } from '../i18n/translations';

export interface BuildLogSummary {
  id: string;
  day: number;
  date: string;
  cloud: string;
  layer: string;
  title: string;
  summary: string;
  tags: string[];
}

export default function BuildLogHub({ entries }: { entries: BuildLogSummary[] }) {
  const lang = useLang();
  const t = UI_TEXT[lang];
  const [tab, setTab] = useState<'logs' | 'troubleshooting'>('logs');

  useEffect(() => {
    const checkHash = () => {
      const hash = window.location.hash.replace('#', '');
      if (!hash) return;
      if (
        hash === 'troubleshooting' ||
        TROUBLESHOOTING_CASES.some((c) => c.id === hash)
      ) {
        setTab('troubleshooting');
        if (hash !== 'troubleshooting') {
          setTimeout(() => {
            document.getElementById(hash)?.scrollIntoView({ behavior: 'smooth' });
          }, 80);
        }
      }
    };
    checkHash();
    window.addEventListener('hashchange', checkHash);
    return () => window.removeEventListener('hashchange', checkHash);
  }, []);

  return (
    <div className="space-y-8">
      {/* Clean 2-Tab Switcher: Daily Notes vs. Troubleshooting Notes */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-4 dark:border-slate-800/80">
        <button
          type="button"
          onClick={() => {
            setTab('logs');
            if (window.location.hash) {
              history.replaceState(null, '', window.location.pathname);
            }
          }}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 font-mono text-xs font-semibold transition-colors cursor-pointer ${
            tab === 'logs'
              ? 'bg-orange-500 text-white shadow-sm shadow-orange-500/20 dark:bg-orange-500 dark:text-white'
              : 'border border-slate-200 bg-white text-slate-700 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
          }`}
        >
          <BookOpen className="h-3.5 w-3.5" />
          {t.dailyBuildNotesTab(entries.length)}
        </button>

        <button
          type="button"
          onClick={() => {
            setTab('troubleshooting');
            history.replaceState(null, '', '#troubleshooting');
          }}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 font-mono text-xs font-semibold transition-colors cursor-pointer ${
            tab === 'troubleshooting'
              ? 'bg-orange-500 text-white shadow-sm shadow-orange-500/20 dark:bg-orange-500 dark:text-white'
              : 'border border-slate-200 bg-white text-slate-700 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
          }`}
        >
          <Wrench className="h-3.5 w-3.5" />
          {t.troubleshootingTab(TROUBLESHOOTING_CASES.length)}
        </button>
      </div>

      {tab === 'logs' ? (
        <div className="space-y-6">
          {/* Quick Jump Strip */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="mr-1 font-mono text-xs text-slate-500">{t.jumpTo}</span>
            {entries.map((entry) => (
              <a
                key={entry.id}
                href={`/build-log/${entry.id}`}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-mono text-xs font-medium text-slate-700 transition-colors hover:border-orange-500/35 hover:text-orange-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-orange-500/35 dark:hover:text-orange-400"
              >
                {t.dayPad(entry.day)}
              </a>
            ))}
          </div>

          {/* Chronological Cards */}
          <div className="space-y-4">
            {entries.map((entry) => (
              <a
                key={entry.id}
                href={`/build-log/${entry.id}`}
                className="group block rounded-2xl border border-slate-200 bg-white p-5 transition-all hover:-translate-y-0.5 hover:border-orange-500/35 sm:p-6 dark:border-slate-800/90 dark:bg-[#0b111d]"
              >
                <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                  <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
                    <span className="rounded-lg border border-orange-500/35 bg-orange-500/12 px-2.5 py-0.5 font-bold text-orange-600 dark:text-orange-400">
                      {t.dayUpperPad(entry.day)}
                    </span>
                    <span className="text-slate-500 dark:text-slate-400">{entry.date}</span>
                    <span className="text-slate-300 dark:text-slate-700">·</span>
                    <span className="rounded bg-cyan-500/10 px-2 py-0.5 text-cyan-700 dark:text-cyan-400">
                      {entry.cloud}
                    </span>
                    <span className="rounded bg-slate-100 px-2 py-0.5 text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                      {entry.layer}
                    </span>
                  </div>

                  <span className="font-mono text-xs font-medium text-orange-600 transition-transform group-hover:translate-x-1 dark:text-orange-400">
                    {t.readDay(entry.day)}
                  </span>
                </div>

                <h2 className="mt-3 font-display text-lg font-bold text-slate-900 transition-colors group-hover:text-orange-600 sm:text-xl dark:text-white dark:group-hover:text-orange-400">
                  {entry.title}
                </h2>

                <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  {entry.summary}
                </p>

                <div className="mt-4 flex flex-wrap gap-1.5">
                  {entry.tags.map((tag) => (
                    <span
                      key={tag}
                      className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-600 dark:bg-slate-800/80 dark:text-slate-400"
                    >
                      #{tag}
                    </span>
                  ))}
                </div>
              </a>
            ))}
          </div>
        </div>
      ) : (
        <div id="troubleshooting">
          <TroubleshootingList />
        </div>
      )}
    </div>
  );
}

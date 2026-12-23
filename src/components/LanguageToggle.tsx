import { useEffect, useState } from 'react';
import { getInitialLang, setAppLang, type Lang } from '../i18n/useLang';

export default function LanguageToggle() {
  const [lang, setLang] = useState<Lang>('en');
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setLang(getInitialLang());
    setMounted(true);
    const handler = (e: Event) => {
      const custom = e as CustomEvent<Lang>;
      setLang(custom.detail === 'sl' ? 'sl' : getInitialLang());
    };
    window.addEventListener('langchange', handler);
    return () => window.removeEventListener('langchange', handler);
  }, []);

  const choose = (next: Lang) => {
    setLang(next);
    setAppLang(next);
  };

  return (
    <div
      role="group"
      aria-label="Language switcher"
      className="inline-flex h-9 items-center rounded-lg border border-slate-200 bg-white p-0.5 font-mono text-[11px] font-semibold dark:border-slate-800 dark:bg-slate-900/80"
    >
      <button
        type="button"
        onClick={() => choose('en')}
        aria-pressed={mounted ? lang === 'en' : true}
        title="Switch to English"
        className={`rounded-md px-2 py-1 transition-colors cursor-pointer ${
          !mounted || lang === 'en'
            ? 'bg-orange-500 text-white shadow-sm shadow-orange-500/20 dark:bg-orange-500 dark:text-white'
            : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
        }`}
      >
        EN
      </button>
      <button
        type="button"
        onClick={() => choose('sl')}
        aria-pressed={mounted ? lang === 'sl' : false}
        title="Preklopi v slovenščino"
        className={`rounded-md px-2 py-1 transition-colors cursor-pointer ${
          mounted && lang === 'sl'
            ? 'bg-orange-500 text-white shadow-sm shadow-orange-500/20 dark:bg-orange-500 dark:text-white'
            : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
        }`}
      >
        SL
      </button>
    </div>
  );
}

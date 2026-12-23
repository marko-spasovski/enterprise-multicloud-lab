import { useEffect, useState } from 'react';

export type Lang = 'en' | 'sl';

export function getInitialLang(): Lang {
  if (typeof document === 'undefined') return 'en';
  const fromDom = document.documentElement.dataset.lang;
  if (fromDom === 'sl') return 'sl';
  try {
    return localStorage.getItem('lang') === 'sl' ? 'sl' : 'en';
  } catch {
    return 'en';
  }
}

export function setAppLang(next: Lang): void {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.lang = next;
  document.documentElement.lang = next;
  try {
    localStorage.setItem('lang', next);
  } catch {
    // Ignore storage errors
  }
  window.dispatchEvent(new CustomEvent<Lang>('langchange', { detail: next }));
}

export function useLang(): Lang {
  const [lang, setLang] = useState<Lang>('en');

  useEffect(() => {
    setLang(getInitialLang());
    const handler = (e: Event) => {
      const custom = e as CustomEvent<Lang>;
      setLang(custom.detail === 'sl' ? 'sl' : getInitialLang());
    };
    window.addEventListener('langchange', handler);
    return () => window.removeEventListener('langchange', handler);
  }, []);

  return lang;
}

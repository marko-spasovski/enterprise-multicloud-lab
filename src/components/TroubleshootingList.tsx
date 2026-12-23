import { useState } from 'react';
import { Check, Copy, Terminal, ArrowUpRight, AlertTriangle } from 'lucide-react';
import { TROUBLESHOOTING_CASES } from '../data/troubleshootingData';
import { useLang } from '../i18n/useLang';
import { UI_TEXT } from '../i18n/translations';

const CATEGORIES = [
  'All',
  'Active Directory',
  'Firewall / Security',
  'Layer 2 / VLAN',
  'Linux Networking',
] as const;

export default function TroubleshootingList() {
  const lang = useLang();
  const t = UI_TEXT[lang];
  const [category, setCategory] = useState<string>('All');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const visible = TROUBLESHOOTING_CASES.filter(
    (c) => category === 'All' || c.category === category
  );

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2000);
    } catch {
      // Clipboard fallback ignored
    }
  };

  return (
    <div className="space-y-8">
      {/* Category Filter Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {CATEGORIES.map((cat) => {
          const count =
            cat === 'All'
              ? TROUBLESHOOTING_CASES.length
              : TROUBLESHOOTING_CASES.filter((c) => c.category === cat).length;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 font-mono text-xs font-medium transition-colors cursor-pointer ${
                category === cat
                  ? 'bg-orange-500 text-white shadow-sm shadow-orange-500/20 dark:bg-orange-500 dark:text-white'
                  : 'border border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
              }`}
            >
              <span>{t.categories[cat] ?? cat}</span>
              <span
                className={`rounded px-1.5 py-0.5 text-[10px] ${
                  category === cat
                    ? 'bg-white/20 text-white dark:bg-white/20 dark:text-white'
                    : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Case Cards */}
      <div className="space-y-6">
        {visible.map((c) => (
          <article
            key={c.id}
            id={c.id}
            className="scroll-mt-24 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800/90 dark:bg-[#0b111d]"
          >
            {/* Card Header */}
            <div className="flex flex-col justify-between gap-3 border-b border-slate-200 bg-slate-50/80 px-5 py-4 sm:flex-row sm:items-center sm:px-6 dark:border-slate-800/80 dark:bg-[#0e1626]">
              <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
                <span className="rounded-md bg-orange-500/12 px-2 py-0.5 font-semibold text-orange-600 dark:text-orange-400">
                  {t.dayLabel(c.day)} · {c.date}
                </span>
                <span className="rounded-md bg-slate-200/70 px-2 py-0.5 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                  {c.cloud}
                </span>
                <span className="text-slate-500 dark:text-slate-400">{t.categories[c.category] ?? c.category}</span>
              </div>

              <div className="flex items-center gap-3">
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold ${
                    c.severity === 'Critical'
                      ? 'border border-rose-500/35 bg-rose-500/12 text-rose-700 dark:text-rose-300'
                      : c.severity === 'High'
                        ? 'border border-amber-500/35 bg-amber-500/12 text-amber-700 dark:text-amber-300'
                        : 'border border-cyan-500/35 bg-cyan-500/12 text-cyan-700 dark:text-cyan-300'
                  }`}
                >
                  <AlertTriangle className="h-3 w-3" />
                  {t.severities[c.severity] ?? c.severity}
                </span>
                <a
                  href={`/build-log/${c.daySlug}`}
                  className="inline-flex items-center gap-1 font-mono text-xs font-medium text-cyan-700 hover:underline dark:text-cyan-400"
                >
                  {t.fullDayLog(c.day)}
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>

            {/* Body */}
            <div className="p-5 sm:p-6">
              <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                {c.title}
              </h2>

              <div className="mt-5 grid gap-4 md:grid-cols-3">
                <div className="rounded-xl border border-slate-200/90 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-[#080d17]">
                  <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-rose-600 dark:text-rose-400">
                    {t.symptomLabel}
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                    {c.symptom}
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200/90 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-[#080d17]">
                  <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                    {t.rootCauseLabel}
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                    {c.rootCause}
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200/90 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-[#080d17]">
                  <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-orange-600 dark:text-orange-400">
                    {t.verifiedFixLabel}
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                    {c.resolution}
                  </p>
                </div>
              </div>

              {/* Diagnostic Evidence Terminal */}
              <div className="mt-5 overflow-hidden rounded-xl border border-slate-200 bg-[#090e18] dark:border-slate-800">
                <div className="flex items-center justify-between border-b border-slate-800 bg-[#0d1422] px-4 py-2 font-mono text-[11px] text-slate-400">
                  <span className="inline-flex items-center gap-1.5">
                    <Terminal className="h-3.5 w-3.5 text-orange-400" />
                    {t.diagnosticEvidence(c.snippetLang)}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopy(c.id, c.diagnosticSnippet)}
                    className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[11px] text-slate-300 transition-colors hover:border-orange-500/35 hover:text-orange-400 cursor-pointer"
                  >
                    {copiedId === c.id ? (
                      <>
                        <Check className="h-3 w-3 text-orange-400" />
                        {t.copied}
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" />
                        {t.copy}
                      </>
                    )}
                  </button>
                </div>
                <pre className="overflow-x-auto p-4 font-mono text-xs leading-relaxed text-slate-200">
                  <code>{c.diagnosticSnippet}</code>
                </pre>
              </div>

              {/* Takeaway & Tags */}
              <div className="mt-4 flex flex-col justify-between gap-3 rounded-xl border border-orange-500/25 bg-orange-500/[0.08] px-4 py-3 sm:flex-row sm:items-center">
                <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                  <strong className="font-mono text-orange-600 dark:text-orange-400">{t.takeaway} </strong>
                  {c.takeaway}
                </p>
              </div>

              <div className="mt-4 flex flex-wrap gap-1.5">
                {c.tags.map((t) => (
                  <span
                    key={t}
                    className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-600 dark:bg-slate-800/80 dark:text-slate-400"
                  >
                    #{t}
                  </span>
                ))}
              </div>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}

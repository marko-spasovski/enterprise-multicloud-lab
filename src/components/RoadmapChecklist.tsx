import { useMemo, useState } from 'react';
import { CheckCircle2, Circle, Search, Star, Filter } from 'lucide-react';
import { ROADMAP_LAYERS, ROADMAP_TOPICS } from '../data/roadmapData';
import { useLang } from '../i18n/useLang';
import { UI_TEXT } from '../i18n/translations';

type FilterMode = 'all' | 'core' | 'completed' | 'remaining';

export default function RoadmapChecklist() {
  const lang = useLang();
  const t = UI_TEXT[lang];
  const [filter, setFilter] = useState<FilterMode>('all');
  const [selectedLayer, setSelectedLayer] = useState<string>('All');
  const [query, setQuery] = useState<string>('');

  const stats = useMemo(() => {
    const total = ROADMAP_TOPICS.length;
    const completed = ROADMAP_TOPICS.filter((t) => t.completed).length;
    const core = ROADMAP_TOPICS.filter((t) => t.core).length;
    const completedCore = ROADMAP_TOPICS.filter((t) => t.core && t.completed).length;
    const remaining = total - completed;
    return { total, completed, core, completedCore, remaining };
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return ROADMAP_TOPICS.filter((t) => {
      if (filter === 'core' && !t.core) return false;
      if (filter === 'completed' && !t.completed) return false;
      if (filter === 'remaining' && t.completed) return false;
      if (selectedLayer !== 'All' && t.layer !== selectedLayer) return false;
      if (
        q &&
        !t.title.toLowerCase().includes(q) &&
        !t.detail.toLowerCase().includes(q) &&
        !t.section.toLowerCase().includes(q) &&
        !t.layer.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [filter, selectedLayer, query]);

  const groupedByLayer = useMemo(() => {
    return ROADMAP_LAYERS.map((layerMeta) => ({
      ...layerMeta,
      allInLayer: ROADMAP_TOPICS.filter((t) => t.layer === layerMeta.id),
      items: filtered.filter((t) => t.layer === layerMeta.id),
    })).filter((g) => g.items.length > 0);
  }, [filtered]);

  const overallPct = Math.round((stats.completed / stats.total) * 100);
  const corePct = Math.round((stats.completedCore / stats.core) * 100);

  return (
    <div className="space-y-8">
      {/* Summary Cards */}
      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800/90 dark:bg-[#0c121e]">
          <div className="flex items-baseline justify-between">
            <span className="font-mono text-xs uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {t.overallProgress}
            </span>
            <span className="font-mono text-sm font-bold text-orange-600 dark:text-orange-400">
              {stats.completed} / {stats.total} ({overallPct}%)
            </span>
          </div>
          <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
            <div
              className="h-full rounded-full bg-gradient-to-r from-orange-500 to-amber-400 transition-all"
              style={{ width: `${overallPct}%` }}
            />
          </div>
          <p className="mt-2.5 text-xs text-slate-500 dark:text-slate-400">
            {t.overallProgressSub}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800/90 dark:bg-[#0c121e]">
          <div className="flex items-baseline justify-between">
            <span className="inline-flex items-center gap-1.5 font-mono text-xs uppercase tracking-wider text-amber-600 dark:text-amber-400">
              <Star className="h-3.5 w-3.5 fill-current" />
              {t.coreFundamentals}
            </span>
            <span className="font-mono text-sm font-bold text-amber-600 dark:text-amber-400">
              {stats.completedCore} / {stats.core} ({corePct}%)
            </span>
          </div>
          <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
            <div
              className="h-full rounded-full bg-gradient-to-r from-amber-500 to-orange-400 transition-all"
              style={{ width: `${corePct}%` }}
            />
          </div>
          <p className="mt-2.5 text-xs text-slate-500 dark:text-slate-400">
            {t.coreFundamentalsSub}
          </p>
        </div>
      </div>

      {/* Filter Controls */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 lg:flex-row lg:items-center lg:justify-between dark:border-slate-800/90 dark:bg-[#0b111d]">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: 'all', label: t.filterAll, count: stats.total },
              { id: 'core', label: t.filterCore, count: stats.core },
              { id: 'completed', label: t.filterCompleted, count: stats.completed },
              { id: 'remaining', label: t.filterRemaining, count: stats.remaining },
            ] as const
          ).map((btn) => (
            <button
              key={btn.id}
              type="button"
              onClick={() => setFilter(btn.id)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 font-mono text-xs font-medium transition-colors cursor-pointer ${
                filter === btn.id
                  ? 'bg-orange-500 text-white shadow-sm shadow-orange-500/20 dark:bg-orange-500 dark:text-white'
                  : 'border border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
              }`}
            >
              <span>{btn.label}</span>
              <span
                className={`rounded px-1.5 py-0.5 text-[10px] ${
                  filter === btn.id
                    ? 'bg-white/20 text-white dark:bg-white/20 dark:text-white'
                    : 'bg-slate-200/80 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                }`}
              >
                {btn.count}
              </span>
            </button>
          ))}
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative flex items-center">
            <Filter className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-slate-400" />
            <select
              aria-label="Filter by layer"
              value={selectedLayer}
              onChange={(e) => setSelectedLayer(e.target.value)}
              className="rounded-xl border border-slate-200 bg-slate-50 py-2 pr-8 pl-8 font-mono text-xs text-slate-800 focus:border-orange-500 focus:outline-none dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
            >
              <option value="All">{t.allLayers}</option>
              {ROADMAP_LAYERS.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.id}
                </option>
              ))}
            </select>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.searchTopicPlaceholder}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-3 pl-8 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-orange-500 focus:outline-none dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>
        </div>
      </div>

      {/* Results Count */}
      <div className="font-mono text-xs text-slate-500 dark:text-slate-400">
        {t.showingTopics(filtered.length, stats.total)}
      </div>

      {/* Grouped Layer Sections */}
      <div className="space-y-8">
        {groupedByLayer.map((group) => {
          const doneInLayer = group.allInLayer.filter((t) => t.completed).length;
          const totalInLayer = group.allInLayer.length;
          const layerPct = Math.round((doneInLayer / totalInLayer) * 100);

          return (
            <section
              key={group.id}
              className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800/90 dark:bg-[#0b111d]"
            >
              <div className="flex flex-col justify-between gap-3 border-b border-slate-200 bg-slate-50/90 px-5 py-4 sm:flex-row sm:items-center dark:border-slate-800/80 dark:bg-[#0e1626]">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                      {group.name}
                    </h2>
                    <span className="rounded bg-slate-200/70 px-2 py-0.5 font-mono text-[11px] text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                      {group.targets}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {group.subtitle}
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  <div className="w-28">
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                      <div
                        className="h-full rounded-full bg-orange-500"
                        style={{ width: `${layerPct}%` }}
                      />
                    </div>
                  </div>
                  <span className="font-mono text-xs font-semibold text-slate-700 dark:text-slate-300 whitespace-nowrap">
                    {doneInLayer} / {totalInLayer}
                  </span>
                </div>
              </div>

              <ul className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {group.items.map((topic) => (
                  <li
                    key={topic.id}
                    className={`flex items-start gap-3.5 px-5 py-3.5 transition-colors ${
                      topic.completed
                        ? 'bg-orange-500/[0.04] hover:bg-orange-500/[0.08]'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/25'
                    }`}
                  >
                    <div className="mt-0.5 shrink-0">
                      {topic.completed ? (
                        <CheckCircle2 className="h-4.5 w-4.5 text-orange-400" />
                      ) : (
                        <Circle className="h-4.5 w-4.5 text-slate-300 dark:text-slate-700" />
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[11px] text-slate-400">
                          #{String(topic.id).padStart(3, '0')}
                        </span>
                        <h3
                          className={`text-sm font-semibold ${
                            topic.completed
                              ? 'text-slate-900 dark:text-orange-100'
                              : 'text-slate-800 dark:text-slate-200'
                          }`}
                        >
                          {topic.title}
                        </h3>
                        {topic.core && (
                          <span
                            title="Core Interview Fundamental"
                            className="inline-flex items-center gap-0.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-amber-700 dark:text-amber-300"
                          >
                            {t.coreBadge}
                          </span>
                        )}
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                          {topic.section}
                        </span>
                        {topic.completedRef && (
                          <span className="ml-auto rounded-md border border-orange-500/35 bg-orange-500/12 px-2 py-0.5 font-mono text-[10px] font-medium text-orange-600 dark:text-orange-400">
                            {t.verifiedPrefix} {topic.completedRef}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                        {topic.detail}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}

        {groupedByLayer.length === 0 && (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center font-mono text-sm text-slate-500 dark:border-slate-800 dark:bg-[#0b111d]">
            {t.noTopicsMatched}
          </div>
        )}
      </div>
    </div>
  );
}

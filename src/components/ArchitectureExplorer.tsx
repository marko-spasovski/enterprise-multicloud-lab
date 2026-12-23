import { useState } from 'react';
import {
  Network,
  Server,
  ShieldAlert,
  Search,
  CheckCircle2,
  CircleDashed,
  HardDrive,
} from 'lucide-react';
import {
  VLSM_PLAN,
  VM_INVENTORY,
  FIREWALL_MATRIX,
  RAM_BUDGETS,
  type Status,
} from '../data/labData';
import { useLang, type Lang } from '../i18n/useLang';
import { STATUS_LABELS, UI_TEXT } from '../i18n/translations';

function StatusBadge({ status, lang }: { status: Status; lang: Lang }) {
  const label = STATUS_LABELS[lang][status];
  if (status === 'Done') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-orange-500/35 bg-orange-500/12 px-2 py-0.5 font-mono text-[11px] font-medium text-orange-600 dark:text-orange-400">
        <CheckCircle2 className="h-3 w-3" />
        {label}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-medium text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400">
      <CircleDashed className="h-3 w-3" />
      {label}
    </span>
  );
}

export default function ArchitectureExplorer() {
  const lang = useLang();
  const t = UI_TEXT[lang];
  const [vlanCloud, setVlanCloud] = useState<string>('All');
  const [vmCloud, setVmCloud] = useState<string>('All');
  const [vmStatus, setVmStatus] = useState<string>('All');
  const [vmQuery, setVmQuery] = useState<string>('');
  const [fwZone, setFwZone] = useState<string>('All');

  const filteredVlans = VLSM_PLAN.filter(
    (row) => vlanCloud === 'All' || row.owner === vlanCloud
  );

  const filteredVms = VM_INVENTORY.filter((vm) => {
    const matchCloud = vmCloud === 'All' || vm.cloud === vmCloud;
    const matchStatus = vmStatus === 'All' || vm.status === vmStatus;
    const q = vmQuery.trim().toLowerCase();
    const matchQuery =
      !q ||
      vm.vm.toLowerCase().includes(q) ||
      vm.ip.toLowerCase().includes(q) ||
      vm.os.toLowerCase().includes(q) ||
      vm.services.toLowerCase().includes(q);
    return matchCloud && matchStatus && matchQuery;
  });

  const filteredFw = FIREWALL_MATRIX.filter(
    (rule) => fwZone === 'All' || rule.zone === fwZone
  );

  return (
    <div className="space-y-16">
      {/* ================= 1. VLSM & VLAN PLAN ================= */}
      <section id="vlsm" className="scroll-mt-24 space-y-5">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <div className="inline-flex items-center gap-2 font-mono text-xs font-semibold uppercase tracking-widest text-cyan-600 dark:text-cyan-400">
              <Network className="h-3.5 w-3.5" />
              {t.ipAddressingTag}
            </div>
            <h2 className="mt-1 font-display text-2xl font-bold text-slate-900 dark:text-white">
              {t.vlsmTitle}
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              {t.vlsmDescBefore} <code className="font-mono text-xs text-cyan-700 dark:text-cyan-300">10.10.0.0/16</code> {t.vlsmDescMid} <code className="font-mono text-xs text-orange-600 dark:text-orange-400">/26</code> {t.vlsmDescAfter}
            </p>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {['All', 'GCP', 'Azure', 'AWS', 'All 3'].map((cloud) => (
              <button
                key={cloud}
                type="button"
                onClick={() => setVlanCloud(cloud)}
                className={`rounded-lg px-3 py-1.5 font-mono text-xs font-medium transition-colors cursor-pointer ${
                  vlanCloud === cloud
                    ? 'bg-orange-500 text-white shadow-sm shadow-orange-500/20 dark:bg-orange-500 dark:text-white'
                    : 'border border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
                }`}
              >
                {cloud === 'All' ? t.filterAll : cloud === 'All 3' ? t.filterMesh : cloud}
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-cyan-500/25 bg-cyan-500/[0.06] px-4 py-3 font-mono text-xs text-slate-700 dark:text-slate-300">
          <span className="font-semibold text-cyan-700 dark:text-cyan-400">{t.vlsmFormulaLabel}</span>{' '}
          {t.vlsmFormulaBody}{' '}
          <span className="text-slate-500 dark:text-slate-400">
            /24 = 254 · /25 = 126 · /26 = 62 (255.255.255.192) · /30 = 2 (255.255.255.252)
          </span>
        </div>

        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800/90 dark:bg-[#0b111d]">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 font-mono text-[11px] uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-[#0e1626] dark:text-slate-400">
                  <th className="px-4 py-3">{t.colVlan}</th>
                  <th className="px-4 py-3">{t.colZoneTier}</th>
                  <th className="px-4 py-3">{t.colOwner}</th>
                  <th className="px-4 py-3">{t.colSubnet}</th>
                  <th className="px-4 py-3">{t.mask}</th>
                  <th className="px-4 py-3">{t.gateway}</th>
                  <th className="px-4 py-3">{t.colUsableRange}</th>
                  <th className="px-4 py-3 text-right">{t.colStatus}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {filteredVlans.map((row) => (
                  <tr
                    key={`${row.vlan}-${row.cidr}`}
                    className="transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/30"
                  >
                    <td className="px-4 py-3 font-mono text-xs font-bold text-cyan-700 dark:text-cyan-400 whitespace-nowrap">
                      {row.vlan === '—' ? '—' : `VLAN ${row.vlan}`}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="text-xs font-semibold text-slate-900 dark:text-white">{row.zone}</div>
                      <div className="font-mono text-[11px] text-slate-500">{row.tier}</div>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {row.owner}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-900 dark:text-orange-400 whitespace-nowrap">
                      {row.cidr}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {row.mask}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {row.gateway}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {row.usableRange}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <StatusBadge status={row.status} lang={lang} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* ================= 2. 17-VM INVENTORY & RAM BUDGET ================= */}
      <section id="inventory" className="scroll-mt-24 space-y-5">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <div className="inline-flex items-center gap-2 font-mono text-xs font-semibold uppercase tracking-widest text-orange-600 dark:text-orange-400">
              <Server className="h-3.5 w-3.5" />
              {t.fleetCapacityTag}
            </div>
            <h2 className="mt-1 font-display text-2xl font-bold text-slate-900 dark:text-white">
              {t.inventoryTitle}
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              {t.inventoryDesc}
            </p>
          </div>
        </div>

        {/* RAM Budget Cards */}
        <div className="grid gap-4 md:grid-cols-3">
          {RAM_BUDGETS.map((b) => {
            const pct = Math.min(100, Math.round((b.totalGb / b.maxGb) * 100));
            return (
              <div
                key={b.host}
                className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800/90 dark:bg-[#0c121e]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 font-mono text-xs font-bold text-slate-900 dark:text-white">
                    <HardDrive className="h-3.5 w-3.5 text-orange-400" />
                    {b.host}
                  </span>
                  <span className="font-mono text-xs font-semibold text-cyan-700 dark:text-cyan-400">
                    ~{b.totalGb} / {b.maxGb} GB
                  </span>
                </div>
                <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                  <div
                    className={`h-full rounded-full ${
                      pct >= 95
                        ? 'bg-gradient-to-r from-amber-500 to-rose-500'
                        : 'bg-gradient-to-r from-orange-500 to-amber-400'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <p className="mt-2.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  {b.note}
                </p>
              </div>
            );
          })}
        </div>

        {/* Inventory Filters */}
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex gap-1">
              {['All', 'GCP', 'Azure', 'AWS'].map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setVmCloud(c)}
                  className={`rounded-lg px-3 py-1.5 font-mono text-xs font-medium transition-colors cursor-pointer ${
                    vmCloud === c
                      ? 'bg-orange-500 text-white shadow-sm shadow-orange-500/20 dark:bg-orange-500 dark:text-white'
                      : 'border border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
                  }`}
                >
                  {c === 'All' ? t.filterAll : c}
                </button>
              ))}
            </div>

            <div className="flex gap-1 border-l border-slate-200 pl-2 dark:border-slate-800">
              {(['All', 'Done', 'Planned'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setVmStatus(s)}
                  className={`rounded-lg px-2.5 py-1.5 font-mono text-xs font-medium transition-colors cursor-pointer ${
                    vmStatus === s
                      ? 'bg-cyan-600 text-white dark:bg-cyan-500 dark:text-slate-950'
                      : 'border border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
                  }`}
                >
                  {s === 'All' ? t.filterAll : STATUS_LABELS[lang][s]}
                </button>
              ))}
            </div>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={vmQuery}
              onChange={(e) => setVmQuery(e.target.value)}
              placeholder={t.searchVmPlaceholder}
              className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pr-3 pl-8 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-orange-500 focus:outline-none dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>
        </div>

        {/* VM Table */}
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800/90 dark:bg-[#0b111d]">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 font-mono text-[11px] uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-[#0e1626] dark:text-slate-400">
                  <th className="px-4 py-3">{t.colVm}</th>
                  <th className="px-4 py-3">{t.colCloud}</th>
                  <th className="px-4 py-3">{t.colVlan}</th>
                  <th className="px-4 py-3">{t.colIp}</th>
                  <th className="px-4 py-3">{t.colOsSizing}</th>
                  <th className="px-4 py-3">{t.colPrimaryServices}</th>
                  <th className="px-4 py-3 text-right">{t.colStatus}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {filteredVms.map((vm) => (
                  <tr
                    key={vm.vm}
                    className="transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/30"
                  >
                    <td className="px-4 py-3 font-mono text-xs font-bold text-slate-900 dark:text-white whitespace-nowrap">
                      {vm.vm}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {vm.cloud}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-cyan-700 dark:text-cyan-400 whitespace-nowrap">
                      {vm.vlan}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {vm.ip}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="text-xs font-medium text-slate-900 dark:text-slate-200">{vm.os}</div>
                      <div className="font-mono text-[11px] text-slate-500">
                        {vm.vcpu}c · {vm.ramGb} GB · {vm.disk}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-400">
                      {vm.services}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <StatusBadge status={vm.status} lang={lang} />
                    </td>
                  </tr>
                ))}
                {filteredVms.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center font-mono text-xs text-slate-500">
                      {t.noVmsMatched}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* ================= 3. DEFAULT-DENY FIREWALL MATRIX ================= */}
      <section id="firewall" className="scroll-mt-24 space-y-5">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <div className="inline-flex items-center gap-2 font-mono text-xs font-semibold uppercase tracking-widest text-rose-600 dark:text-rose-400">
              <ShieldAlert className="h-3.5 w-3.5" />
              {t.firewallTag}
            </div>
            <h2 className="mt-1 font-display text-2xl font-bold text-slate-900 dark:text-white">
              {t.firewallTitle}
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              {t.firewallDescPre} <strong>{t.firewallDescStrong}</strong>
            </p>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {['All', 'Admin', 'Internet', 'Identity', 'DMZ', 'Observability'].map((z) => (
              <button
                key={z}
                type="button"
                onClick={() => setFwZone(z)}
                className={`rounded-lg px-3 py-1.5 font-mono text-xs font-medium transition-colors cursor-pointer ${
                  fwZone === z
                    ? 'bg-orange-500 text-white shadow-sm shadow-orange-500/20 dark:bg-orange-500 dark:text-white'
                    : 'border border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
                }`}
              >
                {t.fwZones[z] ?? z}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800/90 dark:bg-[#0b111d]">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 font-mono text-[11px] uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-[#0e1626] dark:text-slate-400">
                  <th className="px-4 py-3">{t.colSourceZone}</th>
                  <th className="px-4 py-3">{t.colDestZone}</th>
                  <th className="px-4 py-3">{t.colPortsProto}</th>
                  <th className="px-4 py-3">{t.colPolicy}</th>
                  <th className="px-4 py-3">{t.colPurpose}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {filteredFw.map((r, idx) => (
                  <tr
                    key={`${r.source}-${idx}`}
                    className={`transition-colors ${
                      r.action === 'RESTRICTED'
                        ? 'bg-rose-500/[0.04] hover:bg-rose-500/[0.08]'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/30'
                    }`}
                  >
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {r.source}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-cyan-700 dark:text-cyan-400 whitespace-nowrap">
                      {r.destination}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-700 dark:text-slate-300">
                      {r.ports}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {r.action === 'RESTRICTED' ? (
                        <span className="rounded-full border border-rose-500/35 bg-rose-500/12 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-rose-700 dark:text-rose-300">
                          {t.policyDmz}
                        </span>
                      ) : (
                        <span className="rounded-full border border-orange-500/35 bg-orange-500/12 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-orange-600 dark:text-orange-400">
                          {t.policyPass}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-400">
                      {r.purpose}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}

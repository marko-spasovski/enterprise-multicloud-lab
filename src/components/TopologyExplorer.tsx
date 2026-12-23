import { useState } from 'react';
import {
  Cloud,
  Cpu,
  HardDrive,
  Network,
  Server,
  Shield,
  CheckCircle2,
  CircleDashed,
  ArrowRightLeft,
} from 'lucide-react';
import { CLOUD_NODES, type CloudHost, type Status } from '../data/labData';
import { useLang, type Lang } from '../i18n/useLang';
import { STATUS_LABELS, UI_TEXT } from '../i18n/translations';

function StatusPill({ status, lang }: { status: Status; lang: Lang }) {
  const label = STATUS_LABELS[lang][status];
  if (status === 'Done') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-orange-500/30 bg-orange-600/10 px-2.5 py-0.5 font-mono text-[11px] font-medium text-orange-700 dark:text-orange-200/90">
        <CheckCircle2 className="h-3 w-3" />
        {label}
      </span>
    );
  }
  if (status === 'In Progress') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-500/35 bg-cyan-500/12 px-2.5 py-0.5 font-mono text-[11px] font-medium text-cyan-700 dark:text-cyan-300">
        <span className="relative flex h-2 w-2">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-cyan-400 opacity-75"></span>
          <span className="relative inline-flex h-2 w-2 rounded-full bg-cyan-500"></span>
        </span>
        {label}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-slate-100 px-2.5 py-0.5 font-mono text-[11px] font-medium text-slate-600 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-400">
      <CircleDashed className="h-3 w-3" />
      {label}
    </span>
  );
}

const CARD_RING: Record<CloudHost['id'], string> = {
  gcp: 'border-orange-500/35 ring-1 ring-orange-500/20 bg-orange-600/[0.06] dark:bg-orange-600/[0.07]',
  azure: 'border-cyan-500/60 ring-1 ring-cyan-500/30 bg-cyan-500/[0.06] dark:bg-cyan-500/[0.07]',
  aws: 'border-amber-500/60 ring-1 ring-amber-500/30 bg-amber-500/[0.06] dark:bg-amber-500/[0.07]',
  wireguard: 'border-violet-500/60 ring-1 ring-violet-500/30 bg-violet-500/[0.06] dark:bg-violet-500/[0.07]',
};

const NODE_BADGE: Record<CloudHost['id'], string> = {
  gcp: 'text-orange-600 dark:text-orange-200/90/90 bg-orange-600/10 border-orange-500/25',
  azure: 'text-cyan-600 dark:text-cyan-400 bg-cyan-500/10 border-cyan-500/25',
  aws: 'text-amber-600 dark:text-amber-400 bg-amber-500/10 border-amber-500/25',
  wireguard: 'text-violet-600 dark:text-violet-400 bg-violet-500/10 border-violet-500/25',
};

export default function TopologyExplorer() {
  const lang = useLang();
  const t = UI_TEXT[lang];
  const [selectedId, setSelectedId] = useState<CloudHost['id']>('azure');
  const active = CLOUD_NODES.find((c) => c.id === selectedId) ?? CLOUD_NODES[0];

  return (
    <div className="space-y-6">
      {/* Interactive Cloud & WireGuard Node Cards */}
      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        {CLOUD_NODES.map((node) => {
          const isSelected = node.id === selectedId;
          const doneCount = node.vms.filter((v) => v.status === 'Done').length;
          return (
            <button
              key={node.id}
              type="button"
              onClick={() => setSelectedId(node.id)}
              className={`group relative flex flex-col justify-between rounded-2xl border p-4 text-left transition-all duration-200 cursor-pointer ${
                isSelected
                  ? CARD_RING[node.id]
                  : 'border-slate-200 bg-white hover:border-slate-300 hover:-translate-y-0.5 dark:border-slate-800/90 dark:bg-[#0c121e]/90 dark:hover:border-slate-700'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-wide ${NODE_BADGE[node.id]}`}
                  >
                    {node.id === 'wireguard' ? (
                      <ArrowRightLeft className="h-3 w-3" />
                    ) : (
                      <Cloud className="h-3 w-3" />
                    )}
                    {node.id === 'wireguard' ? 'WG Mesh' : node.id.toUpperCase()}
                  </span>
                  <StatusPill status={node.status} lang={lang} />
                </div>

                <h3 className="mt-3 font-display text-base font-bold text-slate-900 dark:text-white">
                  {node.name}
                </h3>
                <p className="mt-0.5 font-mono text-xs text-slate-500 dark:text-slate-400">
                  {node.wgIp}
                </p>
              </div>

              <div className="mt-4 flex flex-wrap gap-1.5 border-t border-slate-200/70 pt-3 dark:border-slate-800/80">
                {node.vlans.map((v) => (
                  <span
                    key={v.cidr}
                    className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-700 dark:bg-slate-800/90 dark:text-slate-300"
                  >
                    {v.cidr}
                  </span>
                ))}
              </div>

              <div className="mt-2.5 flex items-center justify-between font-mono text-[11px] text-slate-500 dark:text-slate-400">
                <span>
                  {node.id === 'wireguard'
                    ? t.meshPeers(node.vms.length)
                    : t.vmsBuilt(doneCount, node.vms.length)}
                </span>
                <span className="text-orange-600 opacity-80 transition-transform group-hover:translate-x-0.5 dark:text-orange-200/90/90">
                  {isSelected ? t.viewing : t.inspect}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Detailed Selected Node Inspector */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800/90 dark:bg-[#0b111d]">
        {/* Header Bar */}
        <div className="flex flex-col justify-between gap-4 border-b border-slate-200 bg-slate-50/80 px-5 py-4 sm:flex-row sm:items-center sm:px-6 dark:border-slate-800/80 dark:bg-[#0e1626]">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                {active.cloud} — <span className="font-mono text-orange-600 dark:text-orange-200/90/90">{active.name}</span>
              </h3>
              <StatusPill status={active.status} lang={lang} />
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              {active.region} · {active.assignedLayers}
            </p>
          </div>

          <div className="flex flex-wrap gap-2 font-mono text-xs">
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-slate-700 dark:border-slate-700/80 dark:bg-slate-900 dark:text-slate-300">
              <Shield className="h-3.5 w-3.5 text-cyan-500" />
              {active.firewall}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-slate-700 dark:border-slate-700/80 dark:bg-slate-900 dark:text-slate-300">
              <Network className="h-3.5 w-3.5 text-orange-400/90" />
              {active.wgIp}
            </span>
          </div>
        </div>

        {/* Host Telemetry Strip */}
        <div className="grid gap-4 border-b border-slate-200 px-5 py-4 sm:grid-cols-3 sm:px-6 dark:border-slate-800/80">
          <div className="flex items-start gap-3">
            <Cpu className="mt-0.5 h-4 w-4 shrink-0 text-orange-400/90" />
            <div>
              <div className="font-mono text-[11px] uppercase tracking-wider text-slate-500">
                {t.computeHypervisor}
              </div>
              <div className="mt-0.5 text-sm font-medium text-slate-900 dark:text-slate-100">
                {active.instanceType}
              </div>
              <div className="font-mono text-xs text-slate-500 dark:text-slate-400">
                {active.hypervisor}
              </div>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <Network className="mt-0.5 h-4 w-4 shrink-0 text-cyan-500" />
            <div>
              <div className="font-mono text-[11px] uppercase tracking-wider text-slate-500">
                {t.wanTransitOverlay}
              </div>
              <div className="mt-0.5 font-mono text-xs font-medium text-slate-900 dark:text-slate-100">
                {active.wanLink}
              </div>
              <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {active.specs}
              </div>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <HardDrive className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
            <div className="w-full">
              <div className="flex items-center justify-between font-mono text-[11px] uppercase tracking-wider text-slate-500">
                <span>{active.ramMaxGb > 0 ? t.plannedRamBudget : t.operationalNote}</span>
                {active.ramMaxGb > 0 && (
                  <span className="text-slate-700 dark:text-slate-300">
                    {active.ramUsedGb} / {active.ramMaxGb} GB
                  </span>
                )}
              </div>
              {active.ramMaxGb > 0 ? (
                <>
                  <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-orange-700 to-amber-600 transition-all duration-300"
                      style={{ width: `${Math.min(100, Math.round((active.ramUsedGb / active.ramMaxGb) * 100))}%` }}
                    />
                  </div>
                  <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                    {active.costNote}
                  </p>
                </>
              ) : (
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">{active.costNote}</p>
              )}
            </div>
          </div>
        </div>

        {/* VLANs / VLSM Subnets */}
        <div className="border-b border-slate-200 px-5 py-4 sm:px-6 dark:border-slate-800/80">
          <div className="mb-3 flex items-center justify-between">
            <h4 className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {t.routedVlans(active.vlans.length)}
            </h4>
            <span className="font-mono text-[11px] text-slate-500">{t.zeroOverlapSupernet}</span>
          </div>
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {active.vlans.map((vlan) => (
              <div
                key={vlan.cidr}
                className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-[#080d17]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-bold text-cyan-700 dark:text-cyan-400">
                    {vlan.id} · {vlan.tier}
                  </span>
                  <StatusPill status={vlan.status} lang={lang} />
                </div>
                <div className="mt-1.5 text-sm font-semibold text-slate-900 dark:text-white">
                  {vlan.name}
                </div>
                <div className="mt-2.5 space-y-1 font-mono text-xs text-slate-600 dark:text-slate-400">
                  <div className="flex justify-between">
                    <span className="text-slate-500">{t.cidr}</span>
                    <span className="font-semibold text-slate-900 dark:text-slate-200">{vlan.cidr}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">{t.gateway}</span>
                    <span className="text-orange-700 dark:text-orange-200/90/90">{vlan.gateway}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">{t.mask}</span>
                    <span>{vlan.mask}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">{t.usable}</span>
                    <span className="text-right">{vlan.usableRange}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Hosted VMs / Peers Table */}
        <div className="px-5 py-4 sm:px-6">
          <div className="mb-3 flex items-center gap-2">
            <Server className="h-4 w-4 text-orange-400/90" />
            <h4 className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {active.id === 'wireguard' ? t.wgMeshPeers : t.hostedVms} ({active.vms.length})
            </h4>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 font-mono text-[11px] uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="py-2.5 pr-4">{t.colNode}</th>
                  <th className="py-2.5 pr-4">{t.colVlan}</th>
                  <th className="py-2.5 pr-4">{t.colIp}</th>
                  <th className="py-2.5 pr-4">{t.colOsSpecs}</th>
                  <th className="py-2.5 pr-4">{t.colPrimaryRole}</th>
                  <th className="py-2.5 text-right">{t.colStatus}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {active.vms.map((vm) => (
                  <tr
                    key={vm.name}
                    className="transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/30"
                  >
                    <td className="py-3 pr-4 font-mono text-xs font-bold text-slate-900 dark:text-white">
                      {vm.name}
                    </td>
                    <td className="py-3 pr-4 font-mono text-xs text-cyan-700 dark:text-cyan-400 whitespace-nowrap">
                      {vm.vlan}
                    </td>
                    <td className="py-3 pr-4 font-mono text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {vm.ip}
                    </td>
                    <td className="py-3 pr-4 whitespace-nowrap">
                      <div className="text-xs font-medium text-slate-800 dark:text-slate-200">{vm.os}</div>
                      <div className="font-mono text-[11px] text-slate-500">{vm.resources}</div>
                    </td>
                    <td className="py-3 pr-4 text-xs text-slate-600 dark:text-slate-400">
                      {vm.role}
                    </td>
                    <td className="py-3 text-right whitespace-nowrap">
                      <StatusPill status={vm.status} lang={lang} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

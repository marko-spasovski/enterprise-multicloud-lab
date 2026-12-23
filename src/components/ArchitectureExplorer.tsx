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

function StatusBadge({ status }: { status: Status }) {
  if (status === 'Done') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-orange-500/30 bg-orange-600/10 px-2 py-0.5 font-mono text-[11px] font-medium text-orange-700 dark:text-orange-200/90">
        <CheckCircle2 className="h-3 w-3" />
        Done
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-medium text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400">
      <CircleDashed className="h-3 w-3" />
      Planned
    </span>
  );
}

export default function ArchitectureExplorer() {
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
              03 · IP Addressing
            </div>
            <h2 className="mt-1 font-display text-2xl font-bold text-slate-900 dark:text-white">
              VLSM Subnetting &amp; Zero-Overlap VLAN Plan
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Supernet <code className="font-mono text-xs text-cyan-700 dark:text-cyan-300">10.10.0.0/16</code> split cleanly across GCP, Azure, and AWS. VLAN 20 uses <code className="font-mono text-xs text-orange-700 dark:text-orange-200/90">/26</code> VLSM slices (62 usable hosts each) so WireGuard routes cleanly without NAT overlap.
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
                    ? 'bg-orange-700 text-white dark:bg-orange-700/85 dark:text-orange-50'
                    : 'border border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
                }`}
              >
                {cloud === 'All 3' ? 'Mesh' : cloud}
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-cyan-500/25 bg-cyan-500/[0.06] px-4 py-3 font-mono text-xs text-slate-700 dark:text-slate-300">
          <span className="font-semibold text-cyan-700 dark:text-cyan-400">VLSM Formula:</span>{' '}
          Usable Hosts = 2^(32 − CIDR) − 2 ·{' '}
          <span className="text-slate-500 dark:text-slate-400">
            /24 = 254 · /25 = 126 · /26 = 62 (255.255.255.192) · /30 = 2 (255.255.255.252)
          </span>
        </div>

        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800/90 dark:bg-[#0b111d]">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 font-mono text-[11px] uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-[#0e1626] dark:text-slate-400">
                  <th className="px-4 py-3">VLAN</th>
                  <th className="px-4 py-3">Zone / Tier</th>
                  <th className="px-4 py-3">Owner</th>
                  <th className="px-4 py-3">Subnet (CIDR)</th>
                  <th className="px-4 py-3">Mask</th>
                  <th className="px-4 py-3">Gateway</th>
                  <th className="px-4 py-3">Usable Range</th>
                  <th className="px-4 py-3 text-right">Status</th>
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
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-900 dark:text-orange-200/90 whitespace-nowrap">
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
                      <StatusBadge status={row.status} />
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
            <div className="inline-flex items-center gap-2 font-mono text-xs font-semibold uppercase tracking-widest text-orange-600 dark:text-orange-200/90/90">
              <Server className="h-3.5 w-3.5" />
              04 · Fleet &amp; Capacity
            </div>
            <h2 className="mt-1 font-display text-2xl font-bold text-slate-900 dark:text-white">
              Complete 17-VM Inventory &amp; RAM Budget
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Every planned and active VM across GCP, Azure, and AWS budgeted comfortably within each host's 32 GB physical RAM ceiling.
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
                    <HardDrive className="h-3.5 w-3.5 text-orange-400/90" />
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
                        : 'bg-gradient-to-r from-orange-700 to-amber-600'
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
                      ? 'bg-orange-700 text-white dark:bg-orange-700/85 dark:text-orange-50'
                      : 'border border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>

            <div className="flex gap-1 border-l border-slate-200 pl-2 dark:border-slate-800">
              {['All', 'Done', 'Planned'].map((s) => (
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
                  {s}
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
              placeholder="Filter VM, IP, OS, service..."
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
                  <th className="px-4 py-3">VM</th>
                  <th className="px-4 py-3">Cloud</th>
                  <th className="px-4 py-3">VLAN</th>
                  <th className="px-4 py-3">IP Address</th>
                  <th className="px-4 py-3">OS &amp; Sizing</th>
                  <th className="px-4 py-3">Primary Services</th>
                  <th className="px-4 py-3 text-right">Status</th>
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
                      <StatusBadge status={vm.status} />
                    </td>
                  </tr>
                ))}
                {filteredVms.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center font-mono text-xs text-slate-500">
                      No VMs matched your current filter.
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
              05 · Zero-Trust Segmentation
            </div>
            <h2 className="mt-1 font-display text-2xl font-bold text-slate-900 dark:text-white">
              Default-Deny Firewall Matrix (`fw01`, `fw02`, `fw03`)
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Golden Rule across all 3 OPNsense firewalls: <strong>everything not explicitly allowed below is DENIED and LOGGED.</strong>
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
                    ? 'bg-orange-700 text-white dark:bg-orange-700/85 dark:text-orange-50'
                    : 'border border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
                }`}
              >
                {z}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800/90 dark:bg-[#0b111d]">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 font-mono text-[11px] uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-[#0e1626] dark:text-slate-400">
                  <th className="px-4 py-3">Source Zone</th>
                  <th className="px-4 py-3">Destination Zone</th>
                  <th className="px-4 py-3">Ports / Protocols</th>
                  <th className="px-4 py-3">Policy</th>
                  <th className="px-4 py-3">Purpose</th>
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
                          DMZ ISOLATION
                        </span>
                      ) : (
                        <span className="rounded-full border border-orange-500/30 bg-orange-600/10 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-orange-700 dark:text-orange-200/90">
                          PASS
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

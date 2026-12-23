export interface TroubleshootingCase {
  id: string;
  day: number;
  daySlug: string;
  date: string;
  cloud: 'GCP' | 'Azure';
  severity: 'Critical' | 'High' | 'Medium';
  category: 'Firewall / Security' | 'Active Directory' | 'Linux Networking' | 'Layer 2 / VLAN';
  title: string;
  symptom: string;
  rootCause: string;
  resolution: string;
  takeaway: string;
  diagnosticSnippet: string;
  snippetLang: string;
  tags: string[];
}

export const TROUBLESHOOTING_CASES: TroubleshootingCase[] = [
  {
    id: 'ad-replication-58-1722-1908',
    day: 9,
    daySlug: 'day-09',
    date: '2026-12-22',
    cloud: 'Azure',
    severity: 'Critical',
    category: 'Active Directory',
    title: 'AD Replication Errors 58 / 1722 / 1908 & Missing IPv4 DNS on InterfaceIndex 6',
    symptom:
      'Immediately after promoting dc02 (Windows Server 2025 Core), repadmin /replsummary failed with error 58 on the _msdcs GUID, repadmin /syncall /AdeP returned 1722 (RPC server unavailable), and partial sync hung at 1/5 fails with error (1908) "Could not find the domain controller for this domain."',
    rootCause:
      'Test-NetConnection -Port 135 from dc01 succeeded, ruling out firewall drops. Inspecting Get-DnsClientServerAddress on dc02 revealed Ethernet (InterfaceIndex 6) had ZERO IPv4 DNS servers configured—only dummy IPv6 site-local defaults (fec0:0:0:ffff::1), leaving dc02 blind to dc01.corp.slolearn.com.',
    resolution:
      'Explicitly bound IPv4 DNS on InterfaceIndex 6 (partner dc01 10.10.10.10 primary, loopback 127.0.0.1 secondary), flushed DNS cache, forced record re-registration, and executed repadmin /syncall /Ade. Replication converged cleanly to 0 / 5 failures (0% error, 9s delta).',
    takeaway:
      'AD replication failures are DNS problems until proven otherwise. Always verify IPv4 DNS bindings per InterfaceIndex on Server Core and enforce cross-pointing (partner primary, 127.0.0.1 secondary) to prevent DNS islanding.',
    diagnosticSnippet: `# 1. Culprit discovered on dc02 (ZERO IPv4 DNS entries on InterfaceIndex 6):
Get-DnsClientServerAddress | Where-Object ServerAddresses
# Ethernet (Index 6) | IPv6 | {fec0:0:0:ffff::1, fec0:0:0:ffff::2, fec0:0:0:ffff::3}

# 2. Exact fix + verification:
Set-DnsClientServerAddress -InterfaceIndex 6 -ServerAddresses ("10.10.10.10","127.0.0.1")
ipconfig /flushdns && ipconfig /registerdns
repadmin /syncall /Ade
repadmin /replsummary
# DC02 -> DC01 : largest delta :09s | fails/total: 0 / 5 (0%)`,
    snippetLang: 'powershell',
    tags: ['Active Directory', 'repadmin', 'DNS', 'Server Core', 'Error 1908'],
  },
  {
    id: 'opnsense-floating-rule-wan-catch',
    day: 8,
    daySlug: 'day-08',
    date: '2026-12-21',
    cloud: 'Azure',
    severity: 'Critical',
    category: 'Firewall / Security',
    title: 'Security Catch: OPNsense Floating Rules Bound to "*" Exposing WAN Interface',
    symptom:
      'During post-configuration security audit on fw02 (OPNsense 26.7), the unified Firewall → Rules table displayed "*" in the Interfaces column for both "Allow DNS to fw02" and "Allow Internet Only" Floating rules.',
    rootCause:
      'Leaving the Interface dropdown empty when creating a Floating rule in OPNsense 26.x defaults to "*" (ALL interfaces, including WAN), inadvertently permitting inbound DNS (:53) and internet-forwarding traffic on the untrusted WAN interface.',
    resolution:
      'Edited both Floating rules to explicitly bind only VLAN10, VLAN20, and VLAN30 (confirming column count changed from "*" to "3"), verified Quick + Direction: in were set, and clicked Apply.',
    takeaway:
      'Never leave Interface unset ("*") on OPNsense Floating rules. Always audit the effective interface count column after saving—and remember that Day 9 later confirmed clicking "Apply" at the bottom is mandatory for OPT1–OPT3 rules to take effect.',
    diagnosticSnippet: `# BEFORE (DANGEROUS - applied to WAN too!):
* | IPv4 | TCP/UDP | * | * | This Firewall | domain | * | Allow DNS to fw02
* | IPv4 | *       | * | * | ! Corp_VLANs  | *      | * | Allow Internet Only

# AFTER (HARDENED - scoped strictly to VLAN10, VLAN20, VLAN30):
3 | IPv4 | TCP/UDP | * | * | This Firewall | domain | * | Allow DNS to fw02
3 | IPv4 | *       | * | * | ! Corp_VLANs  | *      | * | Allow Internet Only`,
    snippetLang: 'text',
    tags: ['OPNsense', 'Floating Rules', 'WAN Hardening', 'Security Audit'],
  },
  {
    id: 'opnsense-dns-inverted-alias-block',
    day: 6,
    daySlug: 'day-06',
    date: '2026-12-19',
    cloud: 'GCP',
    severity: 'High',
    category: 'Firewall / Security',
    title: 'OPNsense DNS Flood Blocked by Inverted !Corp_VLANs Destination Rule',
    symptom:
      'OPNsense Live View flooded every 5 seconds with UDP blocks from test-srv (10.10.20.10) to 10.10.20.1:53 hitting "Default deny / state violation rule", breaking name resolution on VLAN 20.',
    rootCause:
      'The "Allow DNS to fw01" Floating rule had Destination mistakenly set to "! Corp_VLANs" (NOT 10.10.0.0/16). Since fw01\'s own VLAN gateway 10.10.20.1 sits inside 10.10.0.0/16, local DNS queries failed both rules and dropped straight into Default-Deny.',
    resolution:
      'Unchecked Destination Invert on "Allow DNS to fw01", targeted "This Firewall" on port 53 (domain) with Quick enabled, ordered it above the internet egress rule, and verified resolution via getent hosts and ping -4 google.com.',
    takeaway:
      'Inverted network aliases (!Corp_VLANs) exclude the firewall\'s own internal SVIs. Always place explicit "This Firewall" service rules (like DNS :53) above inverted egress rules.',
    diagnosticSnippet: `# OPNsense Live View (every 5s retry):
VLAN20 | In | UDP | 10.10.20.10:47700 -> 10.10.20.1:53 | block | Default deny

# Fixed rule order on fw01:
1. Pass | VLAN20,VLAN50 | TCP/UDP | * -> This Firewall:53 | Quick | Allow DNS to fw01
2. Pass | VLAN20,VLAN50 | any     | * -> !Corp_VLANs:*    | Quick | Allow Internet only`,
    snippetLang: 'text',
    tags: ['OPNsense', 'DNS', 'Default-Deny', 'Live View', 'Aliases'],
  },
  {
    id: 'vlan-break-test-arp-vs-default-deny',
    day: 7,
    daySlug: 'day-07',
    date: '2026-12-20',
    cloud: 'GCP',
    severity: 'Medium',
    category: 'Layer 2 / VLAN',
    title: 'VLAN Break-Test: Separating Layer 2 ARP Health from Layer 3 Default-Deny ICMP Drops',
    symptom:
      'During the Layer 1 VLAN isolation break-test (tagging dmz01 NIC to VLAN 99 to observe ARP INCOMPLETE/FAILED), restoring the tag back to VLAN 50 still resulted in 100% packet loss when pinging gateway 10.10.50.1.',
    rootCause:
      'Layer 2 was actually 100% restored—but fw01\'s Floating rules only permit port 53 to This Firewall and !Corp_VLANs to the internet. Because 10.10.50.1 is inside Corp_VLANs, fw01 intentionally drops ICMP echo requests to its own gateway IP.',
    resolution:
      'Verified Layer 2 connectivity via ip neigh (confirming 10.10.50.1 resolved to fw01\'s MAC as REACHABLE/STALE) and verified Layer 3 routing + NAT via ping -c 3 1.1.1.1 (explicitly permitted destination).',
    takeaway:
      'Never rely solely on pinging a firewall gateway to prove VLAN health in a Default-Deny architecture. Separate OSI layers: ip neigh / tcpdump prove L2 ARP; an allowed upstream target proves L3 routing.',
    diagnosticSnippet: `# After restoring Proxmox NIC VLAN tag 99 -> 50:
ping -c 3 10.10.50.1   # Blocked by Default-Deny (10.10.50.1 is inside Corp_VLANs!)

# Correct OSI-layered verification:
ip neigh               # 10.10.50.1 dev ens18 lladdr bc:24:11:... REACHABLE (L2 OK!)
ping -c 3 1.1.1.1      # 3 transmitted, 3 received, 0% packet loss (L3 + NAT OK!)`,
    snippetLang: 'bash',
    tags: ['802.1Q', 'ARP', 'OSI Model', 'Break-Test', 'Default-Deny'],
  },
  {
    id: 'debian-ifupdown-ip-addr-flush',
    day: 6,
    daySlug: 'day-06',
    date: '2026-12-19',
    cloud: 'GCP',
    severity: 'Medium',
    category: 'Linux Networking',
    title: 'Debian ifupdown Stale Static IP Persistence Requiring ip addr flush',
    symptom:
      'After cloning 5 VLAN VMs from a static-IP Debian 13 template and updating /etc/network/interfaces, running systemctl restart networking left the old 10.10.20.10/24 address stuck on ens18 alongside or instead of the new VLAN IP.',
    rootCause:
      'Classic Debian ifupdown does not always tear down previously bound static secondary addresses on an interface during a live service restart if the interface definition changed in place.',
    resolution:
      'Chained ip addr flush dev ens18 immediately before systemctl restart networking to clear stale bindings cleanly without rebooting, and paired it with clearing /etc/machine-id before templating so clones never collide on DHCP DUIDs.',
    takeaway:
      'When re-IPing Debian ifupdown interfaces live, flush before restarting—and always truncate /etc/machine-id right before powering off a Linux golden template.',
    diagnosticSnippet: `# Flush stale cloned static IP and cleanly apply new VLAN config:
sudo ip addr flush dev ens18 && sudo systemctl restart networking
ip -br a

# Golden template hygiene (run right before poweroff):
sudo truncate -s 0 /etc/machine-id && sudo rm -f /var/lib/dbus/machine-id && sudo systemctl poweroff`,
    snippetLang: 'bash',
    tags: ['Debian 13', 'ifupdown', 'ip addr flush', 'VM Templates', 'machine-id'],
  },
  {
    id: 'wan-transit-ip-conflict-and-typo',
    day: 5,
    daySlug: 'day-05',
    date: '2026-12-18',
    cloud: 'GCP',
    severity: 'High',
    category: 'Layer 2 / VLAN',
    title: 'WAN /30 Transit Link Failures: Duplicate .1 IP Conflict (GCP) & Octet Typo (Azure)',
    symptom:
      'On Day 5 (GCP), SSH tunnel to fw01 threw "No route to host" and ping 10.10.255.2 returned "Destination Host Unreachable". On Day 8 (Azure), fw02 failed to ping both 10.10.253.1 and 1.1.1.1.',
    rootCause:
      'On GCP, ip neigh showed 10.10.255.2 FAILED even though IPv6 saw fw01\'s MAC (proving L2 worked); ifconfig vtnet0 revealed .255.1 assigned to both Proxmox vmbr0 and fw01. On Azure, MAC verification ruled out NIC swap, and ifconfig hn0 caught a single-digit typo: 10.10.153.2 instead of 10.10.253.2.',
    resolution:
      'Used bottom-up diagnostics (hypervisor NIC/MAC check → ARP table → guest ifconfig) to pinpoint both misconfigurations in minutes and corrected both WAN interfaces to .2/30 with .1 gateways.',
    takeaway:
      'When IPv6 neighbor discovery sees the peer MAC but IPv4 ARP shows FAILED, L2 wiring is fine—immediately inspect IPv4 addressing and subnet masks on both ends of the /30 link.',
    diagnosticSnippet: `# GCP Proxmox host diagnostics:
ip neigh show dev vmbr0        # 10.10.255.2 FAILED (while fe80:: saw bc:24:11:f7:4c:cb)
# Inside fw01 shell:
ifconfig vtnet0                # inet 10.10.255.1 -> DUPLICATE IP with vmbr0!

# Azure Hyper-V diagnostics:
Get-VMNetworkAdapter -VMName "fw02" | Select SwitchName, MacAddress
# Inside fw02 shell:
ifconfig hn0                   # inet 10.10.153.2 -> Typo (should be 10.10.253.2/30)`,
    snippetLang: 'bash',
    tags: ['/30 Transit', 'ARP', 'ifconfig', 'GCP', 'Azure Hyper-V'],
  },
];

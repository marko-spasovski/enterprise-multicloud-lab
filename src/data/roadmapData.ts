export interface RoadmapTopic {
  id: number;
  layer: string;
  section: string;
  title: string;
  detail: string;
  core: boolean;
  completed: boolean;
  completedRef?: string;
}

export interface RoadmapLayerMeta {
  id: string;
  name: string;
  subtitle: string;
  targets: string;
}

export const ROADMAP_LAYERS: RoadmapLayerMeta[] = [
  { id: 'Layer 0', name: 'Layer 0 — Design on Paper First', subtitle: 'Architecture, Subnetting & Runbooks', targets: 'corp-lab-design/' },
  { id: 'Layer 1', name: 'Layer 1 — Hypervisor, VLANs & Stateful Firewall', subtitle: 'Proxmox VE, 802.1Q Switching & OPNsense', targets: 'proxmox + fw01' },
  { id: 'Layer 2', name: 'Layer 2 — Windows Core: AD DS, DNS, DHCP, PKI & File Server', subtitle: 'Corporate Identity, PKI & SMB/DFS Storage', targets: 'fw02, dc01, dc02, ca01, fs01, client01' },
  { id: 'Layer 3', name: 'Layer 3 — Linux Templates, AD Join, Hardening & Core Services', subtitle: 'Ubuntu/RHEL, SELinux, Nginx WAF, Mail & Vault', targets: 'lnx01, rhel01, mail01, proxy01' },
  { id: 'Layer 4', name: 'Layer 4 — Monitoring, Observability & Backup/DR', subtitle: 'Prometheus/Grafana & Immutable PBS/Veeam Backups', targets: 'lnx01, rhel01, pbs01' },
  { id: 'Layer 5', name: 'Layer 5 — SIEM, SOC, Purple-Team & Compliance', subtitle: 'Wazuh SIEM, Sysmon, Suricata & Atomic Red Team', targets: 'siem01, sec01' },
  { id: 'Layer 6', name: 'Layer 6 — DevOps, Containers, C# AD Integration & Automation', subtitle: 'Ansible, OpenTofu, k3s/ArgoCD & ASP.NET Core', targets: 'dev01, app01' },
  { id: 'Side Sandboxes', name: 'Side Sandboxes — Public Cloud & Multi-Vendor CLI', subtitle: 'Entra ID, Cloud Landing Zones, Cisco IOS & FortiGate', targets: 'Cloud Free Tiers + CLI' },
];

// Complete 102-topic curriculum from Sysadmin.pdf (75 Core ★ Interview Fundamentals)
export const ROADMAP_TOPICS: RoadmapTopic[] = [
  // ================= LAYER 0 (6 items, 4 ★) =================
  {
    id: 1, layer: 'Layer 0', section: 'Design Fundamentals', core: true, completed: true, completedRef: 'Day 5–9',
    title: 'OSI Model & TCP/IP Stack',
    detail: '7-layer troubleshooting map tracing every packet from L2 VLAN → L3 Route → L4 Port → L7 App.',
  },
  {
    id: 2, layer: 'Layer 0', section: 'Design Fundamentals', core: true, completed: true, completedRef: 'Day 5, 7',
    title: 'IPv4 Subnetting & CIDR (/24, /16, /30, VLSM /26)',
    detail: 'Assigned zero-overlap subnets per security zone across 10.10.0.0/16 with /26 VLSM on VLAN 20.',
  },
  {
    id: 3, layer: 'Layer 0', section: 'Design Fundamentals', core: true, completed: true, completedRef: 'Master Plan v2.0',
    title: 'Tiered Administration Model (Tier-0 / Tier-1 / Tier-2)',
    detail: 'Separated DCs/PKI (Tier-0) from app/storage servers (Tier-1) and user workstations (Tier-2).',
  },
  {
    id: 4, layer: 'Layer 0', section: 'Design Fundamentals', core: true, completed: true, completedRef: 'Days 1–9',
    title: 'Runbooks, Architecture Diagrams (draw.io) & Postmortems',
    detail: 'Living architecture diagram, firewall matrix, and daily build/troubleshooting logs published on GitHub.',
  },
  {
    id: 5, layer: 'Layer 0', section: 'Design Fundamentals', core: false, completed: true, completedRef: 'Day 12',
    title: 'IPAM & DCIM (NetBox)',
    detail: 'Deployed NetBox v4.7 via Docker Compose on debian-sysadmin and REST-API-seeded all 4 Sites, 5 VLANs, 13 Prefixes, DHCP pool, 3 Clusters, and 17 VMs.',
  },
  {
    id: 6, layer: 'Layer 0', section: 'Design Fundamentals', core: false, completed: true, completedRef: 'Days 7–9',
    title: 'Change Management & Maintenance Windows',
    detail: 'Disciplined snapshot/checkpoint before every firewall, AD, or break-test change with verified rollback.',
  },

  // ================= LAYER 1 (21 items, 12 ★) =================
  {
    id: 7, layer: 'Layer 1', section: 'Hypervisor Foundation', core: true, completed: true, completedRef: 'Day 1, 2',
    title: 'Proxmox VE (PVE), KVM & QEMU',
    detail: 'Deployed Proxmox VE 9.3.1 on GCP & AWS with storage pools, virtual bridges, and VirtIO VM tuning.',
  },
  {
    id: 8, layer: 'Layer 1', section: 'Hypervisor Foundation', core: true, completed: true, completedRef: 'Day 6, 7',
    title: 'QEMU Guest Agent (qemu-guest-agent)',
    detail: 'Guest integration for clean IP reporting, graceful shutdown, and filesystem-consistent backups.',
  },
  {
    id: 9, layer: 'Layer 1', section: 'Hypervisor Foundation', core: true, completed: true, completedRef: 'Day 4, 6',
    title: 'VirtIO & Cloud-Init',
    detail: 'Paravirtualized VirtIO NICs and VirtIO SCSI Single storage controllers with checksum offloading disabled.',
  },
  {
    id: 10, layer: 'Layer 1', section: 'Hypervisor Foundation', core: true, completed: true, completedRef: 'Day 6, 7',
    title: 'VM Templates, Clones & Snapshots',
    detail: 'Built machine-id-cleaned templates, deployed linked clones, verified disk cleanup, and snapshotted fw01.',
  },
  {
    id: 11, layer: 'Layer 1', section: 'Hypervisor Foundation', core: false, completed: false,
    title: 'LXC (Linux Containers)',
    detail: 'Lightweight OS containers sharing the Proxmox host kernel (know when to use LXC vs. full KVM VM).',
  },
  {
    id: 12, layer: 'Layer 1', section: 'Hypervisor Foundation', core: false, completed: true, completedRef: 'Day 1, 2',
    title: 'CPU Microarchitecture (x86-64-v2 / x86-64-v3)',
    detail: 'Verified Xeon CPU flags (vmx) for RHEL 10 / AVX2 readiness and host CPU passthrough.',
  },
  {
    id: 13, layer: 'Layer 1', section: 'Hypervisor Foundation', core: false, completed: true, completedRef: 'Days 1–3',
    title: 'Live Migration, HA Clustering & Nested Virtualization',
    detail: 'Enabled and verified nested virtualization across GCP (gcloud YAML), AWS EC2, and Azure Hyper-V.',
  },
  {
    id: 14, layer: 'Layer 1', section: 'Hypervisor Foundation', core: false, completed: false,
    title: 'iDRAC / iLO / IPMI',
    detail: 'Out-of-band hardware console management on physical enterprise servers (Dell/HPE).',
  },
  {
    id: 15, layer: 'Layer 1', section: 'Virtual Switching, Routing & Firewall', core: true, completed: true, completedRef: 'Day 4, 8',
    title: 'Linux Bridge (vmbr1, bridge-vlan-aware)',
    detail: 'Built 802.1Q VLAN-aware virtual switch on Proxmox (vmbr1) and mirrored on Azure Hyper-V (vSwitch-Lab).',
  },
  {
    id: 16, layer: 'Layer 1', section: 'Virtual Switching, Routing & Firewall', core: true, completed: true, completedRef: 'Day 4, 7, 8',
    title: 'VLAN (802.1Q), Access Port vs. Trunk Port',
    detail: 'Configured Access tags on guest VMs and Trunk ports on fw01 (untagged) & fw02 (-NativeVlanId 0).',
  },
  {
    id: 17, layer: 'Layer 1', section: 'Virtual Switching, Routing & Firewall', core: true, completed: true, completedRef: 'Day 5, 7, 8',
    title: 'SVI / VLAN Gateway Interfaces',
    detail: 'Configured .1/.65 gateway SVIs across VLANs 10, 20 (/26 slices), 30, and 50 on fw01 & fw02.',
  },
  {
    id: 18, layer: 'Layer 1', section: 'Virtual Switching, Routing & Firewall', core: true, completed: true, completedRef: 'Day 4, 8',
    title: 'NAT (SNAT/Masquerade & DNAT)',
    detail: 'Routed private 10.10.x.x VLANs via OPNsense → Proxmox iptables MASQUERADE (GCP) and WinNAT (Azure).',
  },
  {
    id: 19, layer: 'Layer 1', section: 'Virtual Switching, Routing & Firewall', core: true, completed: true, completedRef: 'Day 5–8',
    title: 'Stateful Firewall & Default-Deny',
    detail: 'Enforced Default-Deny inter-VLAN isolation using !Corp_VLANs alias and verified via live drops.',
  },
  {
    id: 20, layer: 'Layer 1', section: 'Virtual Switching, Routing & Firewall', core: true, completed: true, completedRef: 'Day 5, 7',
    title: 'DMZ (Demilitarized Zone)',
    detail: 'Provisioned VLAN 50 DMZ on fw01 with strict isolation preventing lateral movement to VLAN 10 Tier-0.',
  },
  {
    id: 21, layer: 'Layer 1', section: 'Virtual Switching, Routing & Firewall', core: true, completed: true, completedRef: 'Day 4–8',
    title: 'OPNsense / pfSense (or VyOS for pure CLI)',
    detail: 'Deployed OPNsense 26.7 (ZFS) as fw01 (GCP) and fw02 (Azure) with Floating rules and hardened WAN access.',
  },
  {
    id: 22, layer: 'Layer 1', section: 'Virtual Switching, Routing & Firewall', core: true, completed: true, completedRef: 'Day 5–9',
    title: 'ARP, ICMP & Network Diagnostics (ip, ss, ping, tcpdump, mtr)',
    detail: 'Diagnosed WAN /30 conflicts, VLAN 99 ARP break-tests, and firewall Live View packet drops.',
  },
  {
    id: 23, layer: 'Layer 1', section: 'Virtual Switching, Routing & Firewall', core: false, completed: true, completedRef: 'Day 9–10',
    title: 'DHCP (Scopes, Leases, Reservations, Relay/IP Helper)',
    detail: 'Built VLAN 30 Workstations scope on Windows DHCP with 50/50 failover and enabled OPNsense DHCRelay on fw02 OPT3.',
  },
  {
    id: 24, layer: 'Layer 1', section: 'Virtual Switching, Routing & Firewall', core: false, completed: true, completedRef: 'Day 11',
    title: 'VPN (WireGuard, IPsec Site-to-Site, OpenVPN, Tailscale)',
    detail: 'Deployed Hub-and-Spoke WireGuard S2S Mesh (10.99.0.0/24, MTU 1380) linking GCP fw01 ↔ Azure fw02 ↔ debian-sysadmin with verified cross-cloud LDAPS :636 & private RDP.',
  },
  {
    id: 25, layer: 'Layer 1', section: 'Virtual Switching, Routing & Firewall', core: false, completed: false,
    title: 'VRRP / CARP / Keepalived (HA)',
    detail: 'Floating Virtual IP for redundant firewall/proxy high-availability failover.',
  },
  {
    id: 26, layer: 'Layer 1', section: 'Virtual Switching, Routing & Firewall', core: false, completed: false,
    title: 'Static vs. Dynamic Routing (OSPF, BGP), ACLs, QoS & IPv6',
    detail: 'Enterprise routing protocols and policy controls (practiced in Cisco CML / MikroTik CHR sandbox).',
  },
  {
    id: 27, layer: 'Layer 1', section: 'Virtual Switching, Routing & Firewall', core: false, completed: false,
    title: 'SD-WAN, 802.1X / NAC / RADIUS',
    detail: 'Branch WAN steering and switch-port authentication against Active Directory / internal PKI.',
  },

  // ================= LAYER 2 (16 items, 12 ★) =================
  {
    id: 28, layer: 'Layer 2', section: 'Active Directory, DNS & DHCP', core: true, completed: true, completedRef: 'Day 9',
    title: 'Active Directory Domain Services (AD DS) & Domain Controllers',
    detail: 'Promoted dc01 (GUI) & dc02 (Core) in corp.slolearn.com; verified 0/5 failures via repadmin /replsummary.',
  },
  {
    id: 29, layer: 'Layer 2', section: 'Active Directory, DNS & DHCP', core: true, completed: true, completedRef: 'Day 9',
    title: 'DNS (A, AAAA, CNAME, MX, SRV, PTR, TXT)',
    detail: 'AD-integrated DNS on dc01/dc02 with Reverse Lookup Zones (.10/.20/.30), forwarders, and cross-pointing.',
  },
  {
    id: 30, layer: 'Layer 2', section: 'Active Directory, DNS & DHCP', core: true, completed: true, completedRef: 'Day 9',
    title: 'DHCP Failover & Scopes',
    detail: 'Authorized dc01 & dc02 in AD and configured 50/50 Load-Balance Failover for VLAN 30 Workstations.',
  },
  {
    id: 31, layer: 'Layer 2', section: 'Active Directory, DNS & DHCP', core: true, completed: true, completedRef: 'Day 9',
    title: 'FSMO Roles',
    detail: 'Verified all 5 FSMO roles (Schema, Domain Naming, PDC, RID, Infrastructure) via netdom query fsmo.',
  },
  {
    id: 32, layer: 'Layer 2', section: 'Active Directory, DNS & DHCP', core: true, completed: true, completedRef: 'Day 9',
    title: 'OU Structure & AGDLP Group Nesting',
    detail: 'Built Corp OU hierarchy + Global (GG-IT/HR/Security) nested into Domain Local (DL-Share-*-RW) groups.',
  },
  {
    id: 33, layer: 'Layer 2', section: 'Active Directory, DNS & DHCP', core: true, completed: true, completedRef: 'Day 11',
    title: 'GPO (Group Policy Object), SYSVOL & NETLOGON',
    detail: 'Created GPO-User-Map-CorpShares linked to Corp -> Users auto-mapping S: -> \\\\corp.slolearn.com\\Shares on client01 with multi-user ABE verified.',
  },
  {
    id: 34, layer: 'Layer 2', section: 'Active Directory, DNS & DHCP', core: true, completed: false,
    title: 'Kerberos (TGT, TGS, KDC, Port 88), SPN & NTLM',
    detail: 'Ticket auth, NTP/W32Time skew enforcement (<5 min), and Service Principal Names for IIS SSO.',
  },
  {
    id: 35, layer: 'Layer 2', section: 'Active Directory, DNS & DHCP', core: true, completed: true, completedRef: 'Day 10',
    title: 'LDAP & LDAPS (Ports 389 / 636) + LDAP Filters',
    detail: 'Auto-enrolled DC certs via ca01 unlocking live LDAPS :636 on both dc01 & dc02 (verified via Test-NetConnection).',
  },
  {
    id: 36, layer: 'Layer 2', section: 'Active Directory, DNS & DHCP', core: true, completed: true, completedRef: 'Day 9',
    title: 'Service Accounts & gMSA',
    detail: 'Created least-privilege read-only bind account svc-ldap-bind in OU=ServiceAccounts (zero admin rights).',
  },
  {
    id: 37, layer: 'Layer 2', section: 'Active Directory, DNS & DHCP', core: false, completed: false,
    title: 'Windows LAPS & PAW (Privileged Access Workstation)',
    detail: 'Auto-rotate local Administrator passwords in AD and isolate admin jump hosts from standard user PCs.',
  },
  {
    id: 38, layer: 'Layer 2', section: 'Active Directory, DNS & DHCP', core: false, completed: false,
    title: 'WinRM / PowerShell Remoting (5985/5986), WSUS & Windows Admin Center',
    detail: 'Remote Windows fleet management and structured patch rings.',
  },
  {
    id: 39, layer: 'Layer 2', section: 'Internal PKI (ca01)', core: true, completed: true, completedRef: 'Day 10',
    title: 'AD CS (Enterprise Issuing CA)',
    detail: 'Deployed ca01 (Corp-Slolearn-CA, RSA-4096/SHA-256), published CorpWebServerSAN via remote RSAT, verified AD Root auto-trust & exported PEM cert.',
  },
  {
    id: 40, layer: 'Layer 2', section: 'Internal PKI (ca01)', core: true, completed: false,
    title: 'CSR, SAN, CRL, AIA & TLS Verification',
    detail: 'Issue multi-SAN TLS certificates for internal HTTPS URLs verified via openssl verify & curl -v (no -k).',
  },
  {
    id: 41, layer: 'Layer 2', section: 'Windows File Server (fs01)', core: true, completed: true, completedRef: 'Day 10',
    title: 'Windows File Server & SMB (445)',
    detail: 'Dedicated fs01 enforcing AGDLP DL-Share-*-RW Modify NTFS ACLs with Share Authenticated Users Change+Read.',
  },
  {
    id: 42, layer: 'Layer 2', section: 'Windows File Server (fs01)', core: false, completed: true, completedRef: 'Day 10',
    title: 'DFS Namespaces (\\\\corp.slolearn.com\\Shares) & DFS-R',
    detail: 'Deployed domain-based DFS Namespace \\\\corp.slolearn.com\\Shares (Win 2008 mode) unifying IT, HR, and Public targets.',
  },
  {
    id: 43, layer: 'Layer 2', section: 'Windows File Server (fs01)', core: false, completed: true, completedRef: 'Day 10',
    title: 'Access-Based Enumeration (ABE), FSRM & Volume Shadow Copies (VSS)',
    detail: 'Enabled SMB + DFS ABE (verified UAC token filtering), 100 MB Public hard quota, active ransomware file screening, and VSS shadow copies.',
  },

  // ================= LAYER 3 (18 items, 13 ★) =================
  {
    id: 44, layer: 'Layer 3', section: 'Linux Core (Ubuntu & RHEL)', core: true, completed: false,
    title: 'Systemd (systemctl, journalctl, units & timers)',
    detail: 'Author custom .service and .timer units as modern replacements for cron.',
  },
  {
    id: 45, layer: 'Layer 3', section: 'Linux Core (Ubuntu & RHEL)', core: true, completed: false,
    title: 'Package Management (apt vs. dnf / rpm)',
    detail: 'Patching, repository governance, and auditing installed packages across Debian/Ubuntu and RHEL.',
  },
  {
    id: 46, layer: 'Layer 3', section: 'Linux Core (Ubuntu & RHEL)', core: true, completed: false,
    title: 'Permissions, Ownership, SUID/SGID & POSIX ACLs',
    detail: 'Lock down .env and private key files (600/640) using chmod, chown, and setfacl.',
  },
  {
    id: 47, layer: 'Layer 3', section: 'Linux Core (Ubuntu & RHEL)', core: true, completed: true, completedRef: 'Day 13–14',
    title: 'LVM (PV, VG, LV) & Filesystems (ext4, XFS) + /etc/fstab',
    detail: 'Extended Ubuntu LVM live on lnx01 (18 GB) and built vg_data/lv_appdata + XFS on rhel01 /dev/sdb with persistent UUID /etc/fstab mount and zero-downtime lvextend -r (3G → 5G).',
  },
  {
    id: 48, layer: 'Layer 3', section: 'Linux Core (Ubuntu & RHEL)', core: true, completed: true, completedRef: 'Day 13–14',
    title: 'SELinux (Enforcing, Contexts, Booleans, semanage, audit2allow)',
    detail: 'Kept RHEL 10.3 strictly in Enforcing mode and resolved a real HAProxy port 8404 name_bind AVC denial cleanly via ausearch -m avc + semanage port -a -t http_port_t -p tcp 8404.',
  },
  {
    id: 49, layer: 'Layer 3', section: 'Linux Core (Ubuntu & RHEL)', core: false, completed: false,
    title: 'AppArmor',
    detail: 'Ubuntu path-based Mandatory Access Control equivalent to SELinux.',
  },
  {
    id: 50, layer: 'Layer 3', section: 'Linux Core (Ubuntu & RHEL)', core: true, completed: true, completedRef: 'Day 14–15',
    title: 'Host Firewalls (nftables, firewalld, ufw)',
    detail: 'Configured persistent firewalld rules on rhel01 (cockpit, 8080/tcp, 8404/tcp) and ufw default-deny incoming rules on mail01 (22, 25, 587, 993, 80, 443/tcp) for defense-in-depth inside VLAN 20.',
  },
  {
    id: 51, layer: 'Layer 3', section: 'Linux Core (Ubuntu & RHEL)', core: true, completed: true, completedRef: 'Day 13',
    title: 'OpenSSH Hardening, SFTP Chroot & FTPS (vsftpd)',
    detail: 'Deployed hardened Match Group sftpusers chroot jail (/srv/sftp/vendor01) with ForceCommand internal-sftp and forwarding disabled on lnx01.',
  },
  {
    id: 52, layer: 'Layer 3', section: 'Linux Core (Ubuntu & RHEL)', core: true, completed: true, completedRef: 'Day 13–15',
    title: 'SSSD, realmd / adcli, PAM & NSS',
    detail: 'Joined lnx01, rhel01 & mail01 to corp.slolearn.com via Samba backend, restricted SSH + sudo to Linux-SSH-Admins, and verified AD logins over WireGuard.',
  },
  {
    id: 53, layer: 'Layer 3', section: 'Linux Core (Ubuntu & RHEL)', core: true, completed: false,
    title: 'NTP (chrony), rsyslog, logrotate & Process Diagnostics',
    detail: 'Sync clocks to dc01 for Kerberos stability and profile workloads via top, ps, lsof, iostat, free.',
  },
  {
    id: 54, layer: 'Layer 3', section: 'Linux Core (Ubuntu & RHEL)', core: false, completed: true, completedRef: 'Day 14',
    title: 'Cockpit',
    detail: 'Enabled socket-activated RHEL web console (:9090) via firewalld on rhel01 with AD login & administrative access verified.',
  },
  {
    id: 55, layer: 'Layer 3', section: 'Reverse Proxy, WAF, Mail & Vault', core: true, completed: false,
    title: 'Nginx Reverse Proxy, TLS 1.2/1.3, SNI, HSTS & Security Headers',
    detail: 'Terminate HTTPS on proxy01 (VLAN 50 DMZ) with ca01 certs and strict HTTP→HTTPS redirects.',
  },
  {
    id: 56, layer: 'Layer 3', section: 'Reverse Proxy, WAF, Mail & Vault', core: true, completed: false,
    title: 'Nginx auth_request (AD LDAPS Gate)',
    detail: 'Protect internal UIs lacking native LDAP (Prometheus, Alertmanager, HAProxy, Cockpit) via AD IT group.',
  },
  {
    id: 57, layer: 'Layer 3', section: 'Reverse Proxy, WAF, Mail & Vault', core: true, completed: false,
    title: 'ModSecurity & OWASP CRS (WAF)',
    detail: 'Enable Web Application Firewall on proxy01 and verify 403 blocking against simulated SQLi/XSS.',
  },
  {
    id: 58, layer: 'Layer 3', section: 'Reverse Proxy, WAF, Mail & Vault', core: false, completed: true, completedRef: 'Day 14',
    title: 'HAProxy',
    detail: 'Deployed HAProxy 3.0.5 on rhel01 (:8080 frontend → lnx01 Vaultwarden with HTTP health checks + :8404/stats live dashboard, L7OK/200 in 1ms).',
  },
  {
    id: 59, layer: 'Layer 3', section: 'Reverse Proxy, WAF, Mail & Vault', core: false, completed: true, completedRef: 'Day 15',
    title: 'Postfix (25/587), Dovecot (993, LMTP) & Roundcube',
    detail: 'Deployed mail01 (Ubuntu 26.04) with ca01 Multi-SAN TLS, Postfix 3.10 (:25/:587 STARTTLS+SASL), Dovecot 2.4 (:993 IMAPS+LMTP) authenticating against dc01/dc02 LDAPS :636, and Roundcube HTTPS (verified two-user AD mail).',
  },
  {
    id: 60, layer: 'Layer 3', section: 'Reverse Proxy, WAF, Mail & Vault', core: true, completed: true, completedRef: 'Day 13',
    title: 'Vaultwarden / Bitwarden (Zero-Knowledge Vault)',
    detail: 'Deployed Vaultwarden via Docker Compose on lnx01 (:8080) with persistent vw-data volume and verified end-to-end via HAProxy (ready for proxy01 HTTPS).',
  },
  {
    id: 61, layer: 'Layer 3', section: 'Reverse Proxy, WAF, Mail & Vault', core: false, completed: false,
    title: 'HashiCorp Vault / Secrets Manager',
    detail: 'Distinction between human password vaults and machine dynamic secrets / CI token brokers.',
  },

  // ================= LAYER 4 (9 items, 7 ★) =================
  {
    id: 62, layer: 'Layer 4', section: 'Monitoring & Alerting', core: true, completed: false,
    title: 'Prometheus & PromQL',
    detail: 'Scrape Node Exporter (Linux :9100) and Windows Exporter (:9182) across all 3 clouds.',
  },
  {
    id: 63, layer: 'Layer 4', section: 'Monitoring & Alerting', core: true, completed: false,
    title: 'Grafana + AD LDAPS Sync',
    detail: 'Fleet observability dashboards with ldap.toml mapping AD IT group directly to Grafana Admin.',
  },
  {
    id: 64, layer: 'Layer 4', section: 'Monitoring & Alerting', core: true, completed: false,
    title: 'Blackbox Exporter & Alertmanager',
    detail: 'Probe HTTPS endpoints and TLS certificate expiry, routing firing alerts to mail01.',
  },
  {
    id: 65, layer: 'Layer 4', section: 'Monitoring & Alerting', core: false, completed: false,
    title: 'Zabbix & SNMP (v2c/v3)',
    detail: 'Enterprise agent + SNMP infrastructure monitoring.',
  },
  {
    id: 66, layer: 'Layer 4', section: 'Monitoring & Alerting', core: false, completed: false,
    title: 'Grafana Loki & Uptime Kuma',
    detail: 'Centralized log aggregation and clean staff-facing service status dashboard.',
  },
  {
    id: 67, layer: 'Layer 4', section: 'Backup & Disaster Recovery', core: true, completed: false,
    title: '3-2-1-1-0 Backup Rule, RPO & RTO',
    detail: 'Immutable off-site backup architecture with measurable Recovery Point & Recovery Time Objectives.',
  },
  {
    id: 68, layer: 'Layer 4', section: 'Backup & Disaster Recovery', core: true, completed: false,
    title: 'Proxmox Backup Server (PBS)',
    detail: 'Deploy pbs01 (:8007) on AWS with scoped append-only API tokens, dirty-bitmap incrementals, and pruning.',
  },
  {
    id: 69, layer: 'Layer 4', section: 'Backup & Disaster Recovery', core: true, completed: false,
    title: 'Veeam Backup & Replication Community Edition',
    detail: 'Native Proxmox VE and Windows Server backup orchestration.',
  },
  {
    id: 70, layer: 'Layer 4', section: 'Backup & Disaster Recovery', core: true, completed: false,
    title: 'AD System State Backup, SQL PITR & DR Drill',
    detail: 'Prove recoverability by deleting a test file and full VM, then restoring from PBS/Veeam.',
  },

  // ================= LAYER 5 (8 items, 8 ★) =================
  {
    id: 71, layer: 'Layer 5', section: 'SIEM, SOC & Purple-Team', core: true, completed: false,
    title: 'SIEM (Wazuh — Manager, Indexer, Dashboard, Filebeat)',
    detail: 'Deploy siem01 with ca01 TLS, AD LDAPS for Security + IT, and full multi-cloud agent enrollment.',
  },
  {
    id: 72, layer: 'Layer 5', section: 'SIEM, SOC & Purple-Team', core: true, completed: false,
    title: 'Sysmon (Windows) & EDR/XDR Concepts',
    detail: 'Feed granular Windows process, network, and PowerShell telemetry into Wazuh.',
  },
  {
    id: 73, layer: 'Layer 5', section: 'SIEM, SOC & Purple-Team', core: true, completed: false,
    title: 'IDS / IPS (Suricata on fw01) & NDR (Zeek)',
    detail: 'Inspect inter-VLAN traffic on fw01 and stream Suricata alerts to siem01.',
  },
  {
    id: 74, layer: 'Layer 5', section: 'SIEM, SOC & Purple-Team', core: true, completed: false,
    title: 'Vulnerability Management & CVE / CVSS',
    detail: 'Wazuh Vulnerability Detection + active nmap, nuclei, and Trivy scanning from sec01.',
  },
  {
    id: 75, layer: 'Layer 5', section: 'SIEM, SOC & Purple-Team', core: true, completed: false,
    title: 'MITRE ATT&CK & Atomic Red Team (sec01)',
    detail: 'Execute safe attack drills (SSH brute-force, port scans, suspicious PowerShell) and hunt in Wazuh.',
  },
  {
    id: 76, layer: 'Layer 5', section: 'SIEM, SOC & Purple-Team', core: true, completed: false,
    title: 'Incident Response Lifecycle (NIST) & SOAR (Wazuh Active Response)',
    detail: 'Trigger automated response playbooks blocking brute-force sources from sec01.',
  },
  {
    id: 77, layer: 'Layer 5', section: 'SIEM, SOC & Purple-Team', core: true, completed: false,
    title: 'OWASP Top 10 & PAM (Teleport / Guacamole)',
    detail: 'Web attack classes and session-recorded privileged access management.',
  },
  {
    id: 78, layer: 'Layer 5', section: 'SIEM, SOC & Purple-Team', core: true, completed: false,
    title: 'Compliance Basics: NIS2, ISO 27001, TISAX & CSPM (Prowler)',
    detail: 'EU 24h/72h NIS2 reporting timelines, audit evidence retention, and cloud posture checks.',
  },

  // ================= LAYER 6 (15 items, 11 ★) =================
  {
    id: 79, layer: 'Layer 6', section: 'Scripting & Automation', core: true, completed: false,
    title: 'Bash (set -euo pipefail, jq, awk / sed)',
    detail: 'Safe, deterministic Linux glue scripts and CI pipeline steps.',
  },
  {
    id: 80, layer: 'Layer 6', section: 'Scripting & Automation', core: true, completed: false,
    title: 'PowerShell (Object Pipeline, AD/DNS/CS/Azure Modules)',
    detail: 'Automate AD user/group provisioning, DNS records, Hyper-V VLANs, and GPO management.',
  },
  {
    id: 81, layer: 'Layer 6', section: 'Scripting & Automation', core: true, completed: false,
    title: 'Python (ldap3, requests, boto3, sqlite3)',
    detail: 'Cross-platform API glue, LDAPS sync tooling, and multi-cloud automation.',
  },
  {
    id: 82, layer: 'Layer 6', section: 'Scripting & Automation', core: true, completed: false,
    title: 'Ansible (Playbooks, Roles, Inventory, Idempotency)',
    detail: 'Configure Linux & Windows VMs repeatably from Git with zero drift.',
  },
  {
    id: 83, layer: 'Layer 6', section: 'Scripting & Automation', core: true, completed: false,
    title: 'Terraform / OpenTofu (HCL, State, Modules)',
    detail: 'Declarative provisioning of Proxmox VMs and AWS/Azure/GCP infrastructure.',
  },
  {
    id: 84, layer: 'Layer 6', section: 'Containers, K8s & CI/CD', core: true, completed: false,
    title: 'Docker & containerd (Compose, Volumes, Host Networking) + Podman',
    detail: 'Containerized workloads across Ubuntu and RHEL hosts.',
  },
  {
    id: 85, layer: 'Layer 6', section: 'Containers, K8s & CI/CD', core: true, completed: false,
    title: 'Git, Branch Protection & CI/CD (Gitea / GitHub Actions)',
    detail: 'CODEOWNERS, PR gates, SemVer tags, and automated build → staging → prod pipelines.',
  },
  {
    id: 86, layer: 'Layer 6', section: 'Containers, K8s & CI/CD', core: true, completed: false,
    title: 'DevSecOps Gates (gitleaks, Trivy, NuGet/npm Audit, SAST/DAST)',
    detail: 'Block leaked credentials and critical CVEs automatically before merge.',
  },
  {
    id: 87, layer: 'Layer 6', section: 'Containers, K8s & CI/CD', core: false, completed: false,
    title: 'Kubernetes / k3s (Pods, Deployments, Services, Ingress, RBAC) + Helm + ArgoCD',
    detail: 'Declarative GitOps container orchestration on dev01.',
  },
  {
    id: 88, layer: 'Layer 6', section: 'Containers, K8s & CI/CD', core: false, completed: false,
    title: 'Container / Artifact Registry (Harbor / Gitea Registry)',
    detail: 'Private internal Docker image and package storage.',
  },
  {
    id: 89, layer: 'Layer 6', section: 'C# / .NET Enterprise Ops', core: true, completed: false,
    title: 'IIS + ASP.NET Core Windows Auth (Negotiate / Kerberos + SPN)',
    detail: 'Seamless intranet SSO mapping AD groups directly to [Authorize(Roles = ...)].',
  },
  {
    id: 90, layer: 'Layer 6', section: 'C# / .NET Enterprise Ops', core: true, completed: false,
    title: 'ASP.NET Core OIDC / JWT (Microsoft.Identity.Web / Keycloak)',
    detail: 'Modern token SSO for React SPAs, Linux containers, and remote users.',
  },
  {
    id: 91, layer: 'Layer 6', section: 'C# / .NET Enterprise Ops', core: true, completed: false,
    title: 'Direct .NET LDAPS (System.DirectoryServices.Protocols)',
    detail: 'Query AD attributes and nested groups directly from Linux .NET workers.',
  },
  {
    id: 92, layer: 'Layer 6', section: 'C# / .NET Enterprise Ops', core: false, completed: false,
    title: 'Relational DB Ops (SQL Server / PostgreSQL / MySQL)',
    detail: 'Indexing, query plans, migrations, replication, and point-in-time backups.',
  },
  {
    id: 93, layer: 'Layer 6', section: 'C# / .NET Enterprise Ops', core: false, completed: false,
    title: 'ITSM / ITAM (Snipe-IT / GLPI) & Workflow Automation (n8n)',
    detail: 'Ticketing, asset tracking, and automated internal IT workflows.',
  },

  // ================= SIDE SANDBOXES (9 items, 8 ★) =================
  {
    id: 94, layer: 'Side Sandboxes', section: 'Public Cloud & Hybrid Identity', core: true, completed: false,
    title: 'Microsoft Entra ID, Entra Connect, OIDC/SAML, SCIM, MFA & Conditional Access',
    detail: 'Cloud identity and hybrid Active Directory synchronization.',
  },
  {
    id: 95, layer: 'Side Sandboxes', section: 'Public Cloud & Hybrid Identity', core: true, completed: false,
    title: 'Microsoft 365 (Exchange Online, SharePoint, Intune) & Google Workspace',
    detail: 'Corporate SaaS mail, collaboration, and MDM endpoint administration.',
  },
  {
    id: 96, layer: 'Side Sandboxes', section: 'Public Cloud & Hybrid Identity', core: true, completed: false,
    title: 'Landing Zone, Hub-and-Spoke VPC/VNet, Transit Gateway & Cloud Firewalls',
    detail: 'Native public-cloud equivalents of vmbr1 + fw01 segmented architecture.',
  },
  {
    id: 97, layer: 'Side Sandboxes', section: 'Public Cloud & Hybrid Identity', core: true, completed: false,
    title: 'Cloud Load Balancers + WAF (ALB/WAF, App Gateway, Cloud Armor) & Cloudflare',
    detail: 'Managed edge TLS termination and web application protection.',
  },
  {
    id: 98, layer: 'Side Sandboxes', section: 'Public Cloud & Hybrid Identity', core: true, completed: false,
    title: 'Zero-SSH Cloud Access (AWS SSM, Azure Bastion, GCP IAP)',
    detail: 'Private cloud instance administration without exposing TCP 22 or 3389.',
  },
  {
    id: 99, layer: 'Side Sandboxes', section: 'Public Cloud & Hybrid Identity', core: true, completed: false,
    title: 'Cloud IAM (Least Privilege, Roles, Managed Identities) & Managed PaaS',
    detail: 'Identity-first cloud security and managed RDS/AKS/EKS/Azure Files design.',
  },
  {
    id: 100, layer: 'Side Sandboxes', section: 'Multi-Vendor Networking CLI', core: true, completed: false,
    title: 'Cisco IOS / IOS-XE (IOSvL2 + IOSv)',
    detail: 'VLANs, access/trunk ports, SVIs, STP/RSTP, LACP, Port Security, DHCP Snooping, and OSPF.',
  },
  {
    id: 101, layer: 'Side Sandboxes', section: 'Multi-Vendor Networking CLI', core: true, completed: false,
    title: 'Fortinet FortiGate (FCA + VM Eval)',
    detail: 'Next-gen firewall policies, VLANs, IPsec/SSL VPN, SD-WAN, and IPS profiles.',
  },
  {
    id: 102, layer: 'Side Sandboxes', section: 'Multi-Vendor Networking CLI', core: false, completed: false,
    title: 'MikroTik RouterOS / CHR',
    detail: 'Lightweight VM on Proxmox for BGP/OSPF/VLAN/WireGuard CLI drills.',
  },
];

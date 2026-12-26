export type Status = 'Done' | 'In Progress' | 'Planned';

export interface CloudHost {
  id: 'gcp' | 'azure' | 'aws' | 'wireguard';
  name: string;
  cloud: string;
  region: string;
  instanceType: string;
  specs: string;
  hypervisor: string;
  firewall: string;
  wgIp: string;
  wanLink: string;
  status: Status;
  ramUsedGb: number;
  ramMaxGb: number;
  accentColor: string;
  assignedLayers: string;
  costNote: string;
  vlans: {
    id: string;
    name: string;
    tier: string;
    cidr: string;
    mask: string;
    gateway: string;
    usableRange: string;
    status: Status;
  }[];
  vms: {
    name: string;
    vlan: string;
    ip: string;
    os: string;
    resources: string;
    role: string;
    status: Status;
  }[];
}

export const LAB_META = {
  owner: 'Marko Spasovski',
  role: 'Systems, Network & Multi-Cloud Infrastructure Engineer',
  domain: 'corp.slolearn.com',
  siteUrl: 'https://markospasovski.slolearn.com',
  githubUrl: 'https://github.com/marko-spasovski/enterprise-multicloud-lab',
  currentDay: 15,
  currentLayer: 'Layer 3 · Linux Core',
  statusBadge: 'Active Build · Day 15 / Layer 3 (lnx01, rhel01 & mail01 Complete)',
  lastUpdated: '2026-12-28',
  planVersion: 'v2.0',
  totals: {
    clouds: 3,
    plannedVms: 17,
    deployedVms: 10, // fw01, lnx01, rhel01, mail01, fw02, dc01, dc02, ca01, fs01, client01 (plus 3 cloud hypervisor hosts)
    vcpus: 20,
    ramGb: 96,
    vlans: 5,
    roadmapTotal: 102,
  },
};

export const CLOUD_NODES: CloudHost[] = [
  {
    id: 'gcp',
    name: 'proxmox-cluster-1',
    cloud: 'Google Cloud (GCP)',
    region: 'europe-west3-c (Frankfurt)',
    instanceType: 'n2-standard-8',
    specs: '8 vCPU · 32 GB RAM · 100 GB Balanced PD',
    hypervisor: 'Proxmox VE 9.3.1 (Nested KVM)',
    firewall: 'fw01 (OPNsense 26.7 ZFS)',
    wgIp: '10.99.0.1/24 (Hub)',
    wanLink: '10.10.255.0/30 (.1 Host ↔ .2 fw01)',
    status: 'Done',
    ramUsedGb: 18,
    ramMaxGb: 32,
    accentColor: 'orange',
    assignedLayers: 'Layer 1 (HQ Firewall), Layer 3 (Core Linux & DMZ), Layer 4 (Monitoring)',
    costNote: 'Active Layer 3 build host (fw01, lnx01, rhel01 & mail01 complete & snapshotted); stopped immediately after each session.',
    vlans: [
      {
        id: 'VLAN 20',
        name: 'Core Linux (GCP /26 Slice)',
        tier: 'Tier-1',
        cidr: '10.10.20.0/26',
        mask: '255.255.255.192',
        gateway: '10.10.20.1 (fw01)',
        usableRange: '.20.1 – .20.62',
        status: 'Done',
      },
      {
        id: 'VLAN 50',
        name: 'DMZ / Edge',
        tier: 'Edge',
        cidr: '10.10.50.0/24',
        mask: '255.255.255.0',
        gateway: '10.10.50.1 (fw01)',
        usableRange: '.50.1 – .50.254',
        status: 'Done',
      },
    ],
    vms: [
      {
        name: 'fw01',
        vlan: 'Trunk (20, 50)',
        ip: '.255.2 / .20.1 / .50.1',
        os: 'OPNsense 26.7',
        resources: '2c · 3–4 GB · 16 GB',
        role: 'HQ Firewall, NAT, WireGuard Hub (10.99.0.1), Suricata IDS/IPS',
        status: 'Done',
      },
      {
        name: 'proxy01',
        vlan: 'VLAN 50',
        ip: '10.10.50.10/24',
        os: 'RHEL 10.3',
        resources: '2c · 2 GB · 16 GB',
        role: 'Nginx TLS (ca01), ModSecurity WAF, AD auth_request, SELinux Enforcing',
        status: 'Planned',
      },
      {
        name: 'lnx01',
        vlan: 'VLAN 20',
        ip: '10.10.20.10/26',
        os: 'Ubuntu 26.04 (LVM)',
        resources: '2c · 4 GB · 20 GB',
        role: 'AD-joined, Vaultwarden (Docker), SFTP Chroot, future Prometheus/Grafana',
        status: 'Done',
      },
      {
        name: 'rhel01',
        vlan: 'VLAN 20',
        ip: '10.10.20.11/26',
        os: 'RHEL 10.3',
        resources: '2c · 4 GB · 20+5 GB',
        role: 'AD-joined, SELinux Enforcing, CA-trusted, LVM+XFS online extend, HAProxy & Cockpit :9090',
        status: 'Done',
      },
      {
        name: 'mail01',
        vlan: 'VLAN 20',
        ip: '10.10.20.12/26',
        os: 'Ubuntu 26.04',
        resources: '2c · 2 GB · 16 GB',
        role: 'AD-joined, ca01 Multi-SAN TLS, Postfix 3.10 (25/587), Dovecot 2.4 (993, LMTP) LDAPS :636, Roundcube HTTPS & ufw',
        status: 'Done',
      },
    ],
  },
  {
    id: 'azure',
    name: 'win-server-2025',
    cloud: 'Microsoft Azure',
    region: 'Poland Central',
    instanceType: 'Standard_E4s_v3',
    specs: '4 vCPU · 32 GB RAM · 256 GB Std SSD',
    hypervisor: 'Windows Server 2025 + Hyper-V',
    firewall: 'fw02 (OPNsense 26.7 ZFS)',
    wgIp: '10.99.0.3/24 (Branch)',
    wanLink: '10.10.253.0/30 (.1 WinNAT ↔ .2 fw02)',
    status: 'Done',
    ramUsedGb: 22,
    ramMaxGb: 32,
    accentColor: 'cyan',
    assignedLayers: 'Layer 2 (Windows Core: fw02, dc01, dc02, ca01, fs01, client01)',
    costNote: 'Layer 2 complete (fw02 auto-start, public RDP 3389 locked down, dc01→dc02 failover verified, fw02-wg-ready checkpointed); deallocated when not needed.',
    vlans: [
      {
        id: 'VLAN 10',
        name: 'Identity & PKI',
        tier: 'Tier-0',
        cidr: '10.10.10.0/24',
        mask: '255.255.255.0',
        gateway: '10.10.10.1 (fw02)',
        usableRange: '.10.1 – .10.254',
        status: 'Done',
      },
      {
        id: 'VLAN 20',
        name: 'File Storage (Azure /26 Slice)',
        tier: 'Tier-1',
        cidr: '10.10.20.64/26',
        mask: '255.255.255.192',
        gateway: '10.10.20.65 (fw02)',
        usableRange: '.20.65 – .20.126',
        status: 'Done',
      },
      {
        id: 'VLAN 30',
        name: 'Workstations',
        tier: 'Tier-2',
        cidr: '10.10.30.0/24',
        mask: '255.255.255.0',
        gateway: '10.10.30.1 (fw02)',
        usableRange: '.30.1 – .30.254 (DHCP .100–.200)',
        status: 'Done',
      },
    ],
    vms: [
      {
        name: 'fw02',
        vlan: 'Trunk (10, 20, 30)',
        ip: '.253.2 / .10.1 / .20.65 / .30.1',
        os: 'OPNsense 26.7 ZFS',
        resources: '2c · 3 GB · 16 GB',
        role: 'Azure Branch Firewall, 802.1Q Trunk (-NativeVlanId 0), Inter-VLAN AD/SMB Rules, DHCRelay',
        status: 'Done',
      },
      {
        name: 'dc01',
        vlan: 'VLAN 10',
        ip: '10.10.10.10/24',
        os: 'Win Server 2025 GUI',
        resources: '2c · 3 GB · 32 GB',
        role: 'Primary AD DS (corp.slolearn.com), AD-integrated DNS, Reverse Zones, DHCP, LDAPS :636, AGDLP',
        status: 'Done',
      },
      {
        name: 'dc02',
        vlan: 'VLAN 10',
        ip: '10.10.10.11/24',
        os: 'Win Server 2025 Core',
        resources: '2c · 2 GB · 32 GB',
        role: 'Secondary AD DS, 0/5 Verified Replication, LDAPS :636, DNS Cross-Pointing, 50/50 DHCP Failover',
        status: 'Done',
      },
      {
        name: 'ca01',
        vlan: 'VLAN 10',
        ip: '10.10.10.12/24',
        os: 'Win Server 2025 Core',
        resources: '2c · 2 GB · 32 GB',
        role: 'AD CS Enterprise Root CA (Corp-Slolearn-CA), CorpWebServerSAN Template, Auto-Trust & LDAPS :636',
        status: 'Done',
      },
      {
        name: 'fs01',
        vlan: 'VLAN 20',
        ip: '10.10.20.66/26',
        os: 'Win Server 2025 GUI',
        resources: '2c · 4 GB · 50 GB',
        role: 'SMB :445, DFS (\\\\corp.slolearn.com\\Shares), AGDLP+NTFS, DFS ABE, FSRM Quotas/Screen, VSS',
        status: 'Done',
      },
      {
        name: 'client01',
        vlan: 'VLAN 30',
        ip: '10.10.30.100 (DHCP)',
        os: 'Windows 11 Education',
        resources: '2c · 4 GB · 40 GB',
        role: 'Domain-joined workstation, DHCP Relay lease, GPO S: DFS drive & ABE verified',
        status: 'Done',
      },
    ],
  },
  {
    id: 'aws',
    name: 'proxmox-cluster-2',
    cloud: 'Amazon Web Services (AWS)',
    region: 'eu-central-1 (Frankfurt)',
    instanceType: 'm8i.2xlarge',
    specs: '8 vCPU · 32 GB RAM · 100 GB EBS gp3',
    hypervisor: 'Proxmox VE 9.3.1 (Nested KVM)',
    firewall: 'fw03 (OPNsense 26.7)',
    wgIp: '10.99.0.2/24 (Branch)',
    wanLink: '10.10.254.0/30 (.1 Host ↔ .2 fw03)',
    status: 'Planned',
    ramUsedGb: 30,
    ramMaxGb: 32,
    accentColor: 'amber',
    assignedLayers: 'Layer 4 (pbs01), Layer 5 (SIEM/SOC), Layer 6 (DevOps/k3s/C#)',
    costNote: 'Host provisioned on Day 2 (Proxmox VE 9.3.1 verified); stopped (~$0.32/day) until Layer 4.',
    vlans: [
      {
        id: 'VLAN 40',
        name: 'Security / SIEM',
        tier: 'Tier-1',
        cidr: '10.10.40.0/24',
        mask: '255.255.255.0',
        gateway: '10.10.40.1 (fw03)',
        usableRange: '.40.1 – .40.254',
        status: 'Planned',
      },
      {
        id: 'VLAN 20',
        name: 'DevOps / Apps / PBS (AWS /26 Slice)',
        tier: 'Tier-1',
        cidr: '10.10.20.128/26',
        mask: '255.255.255.192',
        gateway: '10.10.20.129 (fw03)',
        usableRange: '.20.129 – .20.190',
        status: 'Planned',
      },
    ],
    vms: [
      {
        name: 'fw03',
        vlan: 'Trunk (40, 20)',
        ip: '.254.2 / .40.1 / .20.129',
        os: 'OPNsense 26.7',
        resources: '2c · 2 GB · 16 GB',
        role: 'AWS Branch Firewall, WireGuard Peer (10.99.0.2), VLAN 40 & 20 GW',
        status: 'Planned',
      },
      {
        name: 'siem01',
        vlan: 'VLAN 40',
        ip: '10.10.40.10/24',
        os: 'Ubuntu 24.04',
        resources: '4c · 10 GB · 40 GB',
        role: 'Wazuh Manager + Indexer + Dashboard (:1514/:1515), Sysmon + Suricata',
        status: 'Planned',
      },
      {
        name: 'sec01',
        vlan: 'VLAN 40',
        ip: '10.10.40.20/24',
        os: 'Kali / Ubuntu',
        resources: '2c · 4 GB · 20 GB',
        role: 'nmap, nuclei, Trivy, Atomic Red Team purple-team drills',
        status: 'Planned',
      },
      {
        name: 'dev01',
        vlan: 'VLAN 20',
        ip: '10.10.20.130/26',
        os: 'Ubuntu 24.04',
        resources: '2c · 6 GB · 30 GB',
        role: 'Docker, Gitea CI/CD + Registry, gitleaks/Trivy, k3s Kubernetes + ArgoCD',
        status: 'Planned',
      },
      {
        name: 'app01',
        vlan: 'VLAN 20',
        ip: '10.10.20.131/26',
        os: 'Win / Linux',
        resources: '2c · 4 GB · 25 GB',
        role: 'C# / ASP.NET Core (Kerberos SSO + SPN, OIDC/JWT, Direct LDAPS)',
        status: 'Planned',
      },
      {
        name: 'pbs01',
        vlan: 'VLAN 20',
        ip: '10.10.20.140/26',
        os: 'Proxmox Backup Server',
        resources: '2c · 4 GB · 40 GB',
        role: 'Proxmox Backup Server (:8007), append-only immutable backups (3-2-1-1-0)',
        status: 'Planned',
      },
    ],
  },
  {
    id: 'wireguard',
    name: 'WireGuard S2S Mesh',
    cloud: 'Inter-Cloud Overlay',
    region: 'GCP Hub ↔ Azure ↔ AWS ↔ Admin',
    instanceType: 'UDP 51820 · Hub-and-Spoke',
    specs: '10.99.0.0/24 · PersistentKeepalive=25',
    hypervisor: 'OPNsense WireGuard Kernel Module',
    firewall: 'fw01 Hub (10.99.0.1)',
    wgIp: '10.99.0.0/24',
    wanLink: 'Only UDP 51820 opened on GCP fw01 (ens4 DNAT -> 10.10.255.2)',
    status: 'Done',
    ramUsedGb: 0,
    ramMaxGb: 0,
    accentColor: 'violet',
    assignedLayers: 'Inter-Cloud Link (Live · GCP fw01 ↔ Azure fw02 ↔ debian-sysadmin)',
    costNote: 'Verified cross-cloud LDAPS :636 & private Azure RDP 10.10.253.1:3389 over MTU 1380 WireGuard.',
    vlans: [
      {
        id: 'WG Mesh',
        name: 'Site-to-Site Encrypted Tunnel',
        tier: 'Mesh',
        cidr: '10.99.0.0/24',
        mask: '255.255.255.0',
        gateway: '10.99.0.1 (fw01 Hub)',
        usableRange: '.1 GCP · .2 AWS · .3 Azure · .10 Admin',
        status: 'Done',
      },
    ],
    vms: [
      {
        name: 'fw01 (Hub)',
        vlan: 'WireGuard',
        ip: '10.99.0.1/24',
        os: 'OPNsense 26.7 (GCP)',
        resources: 'UDP 51820 Listener',
        role: 'Hub peer advertising 10.10.20.0/26 & 10.10.50.0/24',
        status: 'Done',
      },
      {
        name: 'fw03 (AWS Peer)',
        vlan: 'WireGuard',
        ip: '10.99.0.2/24',
        os: 'OPNsense 26.7 (AWS)',
        resources: 'Outbound Keepalive 25s',
        role: 'Spoke advertising 10.10.40.0/24 & 10.10.20.128/26',
        status: 'Planned',
      },
      {
        name: 'fw02 (Azure Peer)',
        vlan: 'WireGuard',
        ip: '10.99.0.3/24',
        os: 'OPNsense 26.7 (Azure)',
        resources: 'Outbound Keepalive 25s',
        role: 'Spoke advertising 10.10.10.0/24, 10.10.20.64/26, 10.10.30.0/24 & 10.10.253.0/30',
        status: 'Done',
      },
      {
        name: 'debian-sysadmin',
        vlan: 'WireGuard',
        ip: '10.99.0.10/24',
        os: 'Debian 13 (Local VM)',
        resources: 'Admin Workstation',
        role: 'Private SSH/RDP/WebUI/Ansible/Terraform access across all 3 clouds',
        status: 'Done',
      },
    ],
  },
];

export interface LayerProgress {
  layer: string;
  title: string;
  status: Status;
  hosts: string;
  progressPct: number;
  summary: string;
  completedHighlights: string[];
  nextMilestones: string[];
}

export const LAYER_TRACKER: LayerProgress[] = [
  {
    layer: 'Layer 0',
    title: 'Design on Paper First',
    status: 'Done',
    hosts: 'debian-sysadmin (Git + draw.io)',
    progressPct: 100,
    summary: 'Zero-overlap 10.10.0.0/16 supernet, VLSM /26 split, Tier-0/1/2 model, 17-VM budget, and Default-Deny matrix documented before VM builds.',
    completedHighlights: [
      'Multi-Cloud Master Plan v2.0 & Architecture Diagram',
      'vlans.md, vm-inventory.md, ad-design.md & firewall-matrix.md',
      'All 3 cloud hypervisors provisioned with verified nested virtualization',
    ],
    nextMilestones: [],
  },
  {
    layer: 'Layer 1',
    title: 'Hypervisor, VLANs & Stateful Firewall',
    status: 'Done',
    hosts: 'GCP proxmox-cluster-1 · fw01',
    progressPct: 100,
    summary: 'Proxmox VE 9.3.1, vmbr0 WAN NAT + MTU 1460 MSS clamping, vmbr1 802.1Q VLAN switch, fw01 OPNsense 26.7 aligned to v2.0 VLSM /26, verified break-tests, and clean snapshot.',
    completedHighlights: [
      'fw01 (OPNsense 26.7 ZFS) + VLAN 20 (/26) & VLAN 50 (/24) SVIs',
      'Default-Deny + !Corp_VLANs rules verified with live VLAN 99 ARP break-test',
      '2-hop passwordless SSH ProxyJump & clean l1-v2-clean snapshot taken',
    ],
    nextMilestones: [],
  },
  {
    layer: 'Layer 2',
    title: 'Windows Core: AD DS, DNS, DHCP, PKI & File Server',
    status: 'Done',
    hosts: 'Azure win-server-2025 · fw02, dc01, dc02, ca01, fs01, client01 + WireGuard Mesh + NetBox',
    progressPct: 100,
    summary: 'All 6 Azure VMs deployed & verified with GPO S: mapping, ABE isolation, dc01→dc02 failover, Azure public RDP lockdown, live GCP+Azure lab-status dashboard, fw01/fw02 snapshots, and NetBox v4.7 IPAM seeded.',
    completedHighlights: [
      'dc01 & dc02 dual-DC forest with 0/5 AD replication, DNS cross-pointing, 50/50 DHCP Failover & verified dc01→dc02 failover',
      'ca01 AD CS Enterprise Root CA (Corp-Slolearn-CA), CorpWebServerSAN & live LDAPS :636',
      'fs01 SMB/DFS/ABE/FSRM/VSS + client01 domain-joined with GPO-User-Map-CorpShares & multi-user ABE verified',
      'Inter-Cloud WireGuard S2S Mesh (10.99.0.0/24), Azure RDP 3389 locked down, live Proxmox REST API + Azure OpenSSH lab-status & NetBox v4.7 IPAM seeded',
    ],
    nextMilestones: [],
  },
  {
    layer: 'Layer 3',
    title: 'Linux Templates, AD Join, Hardening & Core Services',
    status: 'In Progress',
    hosts: 'GCP proxmox-cluster-1 · lnx01, rhel01, mail01, proxy01',
    progressPct: 75,
    summary: 'Ubuntu 26.04 LTS & RHEL 10.3 servers joined to AD via realmd/sssd (Samba backend), SELinux Enforcing, LVM+XFS online extend, Cockpit :9090, HAProxy, Vaultwarden, Hardened SFTP Chroot, Postfix 3.10 + Dovecot 2.4 LDAPS + Roundcube HTTPS, and upcoming Nginx DMZ + ModSecurity WAF + AD auth_request.',
    completedHighlights: [
      'Staged Ubuntu 26.04 LTS & RHEL 10.3 Boot ISOs on GCP Proxmox; added fw01 + fw02 cross-cloud VLAN 20 → Azure AD/CA rules',
      'lnx01 (Ubuntu 26.04) complete & snapshotted: live LVM extend (18 GB), AD-joined (Windows Server 2025 Samba backend + CNF conflict cleanup), Linux-SSH-Admins RBAC, Corp-Slolearn-CA trust via AD LDAP, Vaultwarden (Docker) & Hardened SFTP Chroot',
      'rhel01 (RHEL 10.3, --cpu host, SELinux Enforcing) complete & snapshotted (rhel01-ready): AD-joined + sudoers fixed, CA-trusted (0 ok), 2nd disk LVM+XFS UUID mount & live online extend (3G → 5G), Cockpit (:9090), HAProxy (:8080 + :8404/stats) & SELinux Enforcing port-bind break-test solved cleanly with ausearch + semanage',
      'mail01 (Ubuntu 26.04) complete & snapshotted (mail01-ready): AD-joined, DNS A/MX/PTR, ca01 Multi-SAN TLS (AD CS 0x80094800 CA01$ Read fix), Postfix 3.10 (:25/:587 STARTTLS+SASL) + Dovecot 2.4 (:993 IMAPS+LMTP) LDAPS :636, Roundcube HTTPS (PHP 8.5 array_first() fix) & ufw',
    ],
    nextMilestones: [
      'Deploy proxy01 (VLAN 50 DMZ RHEL 10.3: Nginx + ca01 TLS + ModSecurity WAF + AD auth_request LDAPS gate)',
      'Wire Vaultwarden SMTP to mail01 & update NetBox v4.7 VM statuses from Planned → Active',
    ],
  },
  {
    layer: 'Layer 4',
    title: 'Monitoring, Observability & Backup/DR',
    status: 'Planned',
    hosts: 'GCP lnx01 + AWS fw03, pbs01',
    progressPct: 0,
    summary: 'Prometheus + Grafana + Blackbox + Alertmanager scraping all VLANs, paired with Proxmox Backup Server (pbs01) append-only immutable 3-2-1-1-0 backups and restore drills.',
    completedHighlights: [],
    nextMilestones: [
      'Deploy Prometheus/Grafana/Alertmanager stack on lnx01',
      'Deploy fw03 & pbs01 (:8007) on AWS with immutable API tokens',
      'Execute live deleted-file & full-VM restore DR drill',
    ],
  },
  {
    layer: 'Layer 5',
    title: 'SIEM, SOC, Purple-Team & Compliance',
    status: 'Planned',
    hosts: 'AWS siem01, sec01 + fw01 Suricata',
    progressPct: 0,
    summary: 'Centralized Wazuh SIEM collecting agent telemetry, Windows Sysmon, and Suricata IDS/IPS logs; Atomic Red Team purple-team drills from sec01 triggering Active Response.',
    completedHighlights: [],
    nextMilestones: [
      'Deploy Wazuh Manager/Indexer/Dashboard on siem01 (ca01 TLS + LDAPS)',
      'Enable Sysmon across Windows VMs & Suricata IDS/IPS on fw01',
      'Run nmap/nuclei/Atomic Red Team simulations & automated Active Response',
    ],
  },
  {
    layer: 'Layer 6',
    title: 'DevOps, Containers, Kubernetes, C#/.NET & Automation',
    status: 'Planned',
    hosts: 'AWS dev01, app01 + debian-sysadmin',
    progressPct: 0,
    summary: 'Idempotent Ansible playbooks & Terraform/OpenTofu IaC, Gitea CI/CD with gitleaks/Trivy gates, k3s + ArgoCD GitOps, and ASP.NET Core Kerberos SSO / OIDC / Direct LDAPS.',
    completedHighlights: [],
    nextMilestones: [
      'Write Ansible roles & OpenTofu modules for fleet repeatability',
      'Deploy Gitea CI/CD + Registry + k3s + ArgoCD on dev01',
      'Deploy C# / ASP.NET Core on app01 with SPN Kerberos SSO & LDAPS',
    ],
  },
];

export interface VlanRow {
  vlan: string;
  zone: string;
  tier: string;
  owner: 'GCP' | 'Azure' | 'AWS' | 'All 3';
  cidr: string;
  mask: string;
  gateway: string;
  usableRange: string;
  broadcast: string;
  status: Status;
}

export const VLSM_PLAN: VlanRow[] = [
  {
    vlan: '10',
    zone: 'Identity & PKI',
    tier: 'Tier-0',
    owner: 'Azure',
    cidr: '10.10.10.0/24',
    mask: '255.255.255.0',
    gateway: '10.10.10.1 (fw02)',
    usableRange: '.10.1 – .10.254',
    broadcast: '.10.255',
    status: 'Done',
  },
  {
    vlan: '20',
    zone: 'Core Linux',
    tier: 'Tier-1',
    owner: 'GCP',
    cidr: '10.10.20.0/26',
    mask: '255.255.255.192',
    gateway: '10.10.20.1 (fw01)',
    usableRange: '.20.1 – .20.62',
    broadcast: '.20.63',
    status: 'Done',
  },
  {
    vlan: '20',
    zone: 'File Storage',
    tier: 'Tier-1',
    owner: 'Azure',
    cidr: '10.10.20.64/26',
    mask: '255.255.255.192',
    gateway: '10.10.20.65 (fw02)',
    usableRange: '.20.65 – .20.126',
    broadcast: '.20.127',
    status: 'Done',
  },
  {
    vlan: '20',
    zone: 'DevOps / Apps / PBS',
    tier: 'Tier-1',
    owner: 'AWS',
    cidr: '10.10.20.128/26',
    mask: '255.255.255.192',
    gateway: '10.10.20.129 (fw03)',
    usableRange: '.20.129 – .20.190',
    broadcast: '.20.191',
    status: 'Planned',
  },
  {
    vlan: '30',
    zone: 'Workstations',
    tier: 'Tier-2',
    owner: 'Azure',
    cidr: '10.10.30.0/24',
    mask: '255.255.255.0',
    gateway: '10.10.30.1 (fw02)',
    usableRange: '.30.1 – .30.254 (DHCP .100–.200)',
    broadcast: '.30.255',
    status: 'Done',
  },
  {
    vlan: '40',
    zone: 'Security / SIEM',
    tier: 'Tier-1',
    owner: 'AWS',
    cidr: '10.10.40.0/24',
    mask: '255.255.255.0',
    gateway: '10.10.40.1 (fw03)',
    usableRange: '.40.1 – .40.254',
    broadcast: '.40.255',
    status: 'Planned',
  },
  {
    vlan: '50',
    zone: 'DMZ / Edge',
    tier: 'Edge',
    owner: 'GCP',
    cidr: '10.10.50.0/24',
    mask: '255.255.255.0',
    gateway: '10.10.50.1 (fw01)',
    usableRange: '.50.1 – .50.254',
    broadcast: '.50.255',
    status: 'Done',
  },
  {
    vlan: '—',
    zone: 'GCP WAN Link',
    tier: 'Edge',
    owner: 'GCP',
    cidr: '10.10.255.0/30',
    mask: '255.255.255.252',
    gateway: '.255.1 (Proxmox Host)',
    usableRange: '.255.1 – .255.2 (fw01)',
    broadcast: '.255.3',
    status: 'Done',
  },
  {
    vlan: '—',
    zone: 'Azure WAN Link',
    tier: 'Edge',
    owner: 'Azure',
    cidr: '10.10.253.0/30',
    mask: '255.255.255.252',
    gateway: '.253.1 (WinNAT Host)',
    usableRange: '.253.1 – .253.2 (fw02)',
    broadcast: '.253.3',
    status: 'Done',
  },
  {
    vlan: '—',
    zone: 'AWS WAN Link',
    tier: 'Edge',
    owner: 'AWS',
    cidr: '10.10.254.0/30',
    mask: '255.255.255.252',
    gateway: '.254.1 (Proxmox Host)',
    usableRange: '.254.1 – .254.2 (fw03)',
    broadcast: '.254.3',
    status: 'Planned',
  },
  {
    vlan: '—',
    zone: 'WireGuard Mesh',
    tier: 'Mesh',
    owner: 'All 3',
    cidr: '10.99.0.0/24',
    mask: '255.255.255.0',
    gateway: '10.99.0.1 (fw01 Hub)',
    usableRange: '.1 GCP, .2 AWS, .3 Az, .10 Admin',
    broadcast: '.0.255',
    status: 'Done',
  },
];

export interface VmInventoryRow {
  vm: string;
  cloud: 'GCP' | 'Azure' | 'AWS';
  vlan: string;
  ip: string;
  os: string;
  vcpu: number;
  ramGb: number;
  disk: string;
  services: string;
  status: Status;
}

export const VM_INVENTORY: VmInventoryRow[] = [
  { vm: 'fw01', cloud: 'GCP', vlan: 'Trunk', ip: '.255.2 / .20.1 / .50.1', os: 'OPNsense 26.7 ZFS', vcpu: 2, ramGb: 3, disk: '16 GB', services: 'HQ Firewall, NAT, WireGuard Hub (10.99.0.1), Suricata IDS/IPS', status: 'Done' },
  { vm: 'proxy01', cloud: 'GCP', vlan: '50', ip: '10.10.50.10/24', os: 'RHEL 10.3', vcpu: 2, ramGb: 2, disk: '16 GB', services: 'Nginx TLS (ca01), ModSecurity WAF, AD auth_request, SELinux Enforcing', status: 'Planned' },
  { vm: 'lnx01', cloud: 'GCP', vlan: '20', ip: '10.10.20.10/26', os: 'Ubuntu 26.04 (LVM)', vcpu: 2, ramGb: 4, disk: '20 GB', services: 'AD-joined, Vaultwarden (Docker), SFTP Chroot, future Prometheus/Grafana/Alertmanager', status: 'Done' },
  { vm: 'rhel01', cloud: 'GCP', vlan: '20', ip: '10.10.20.11/26', os: 'RHEL 10.3', vcpu: 2, ramGb: 4, disk: '20+5 GB', services: 'AD-joined, SELinux Enforcing, LVM+XFS online extend, HAProxy, Cockpit :9090', status: 'Done' },
  { vm: 'mail01', cloud: 'GCP', vlan: '20', ip: '10.10.20.12/26', os: 'Ubuntu 26.04', vcpu: 2, ramGb: 2, disk: '16 GB', services: 'AD-joined, ca01 TLS, Postfix 3.10 (25/587), Dovecot 2.4 (993, LMTP) LDAPS, Roundcube HTTPS, ufw', status: 'Done' },
  { vm: 'fw02', cloud: 'Azure', vlan: 'Trunk', ip: '.253.2 / .10.1 / .20.65 / .30.1', os: 'OPNsense 26.7 ZFS', vcpu: 2, ramGb: 3, disk: '16 GB', services: 'Azure Branch Firewall, WireGuard Peer (10.99.0.3), DHCP Relay → dc01', status: 'Done' },
  { vm: 'dc01', cloud: 'Azure', vlan: '10', ip: '10.10.10.10/24', os: 'Win 2025 GUI', vcpu: 2, ramGb: 3, disk: '32 GB', services: 'Primary AD DS, DNS :53, Reverse Zones, DHCP, Kerberos :88, LDAPS :636, GPO', status: 'Done' },
  { vm: 'dc02', cloud: 'Azure', vlan: '10', ip: '10.10.10.11/24', os: 'Win 2025 Core', vcpu: 2, ramGb: 2, disk: '32 GB', services: 'Secondary AD DS, DNS Replication, 50/50 DHCP Failover, FSMO Standby', status: 'Done' },
  { vm: 'ca01', cloud: 'Azure', vlan: '10', ip: '10.10.10.12/24', os: 'Win 2025 Core', vcpu: 2, ramGb: 2, disk: '32 GB', services: 'AD CS Enterprise Root CA (Corp-Slolearn-CA), CorpWebServerSAN, Auto-Trust & LDAPS :636', status: 'Done' },
  { vm: 'fs01', cloud: 'Azure', vlan: '20', ip: '10.10.20.66/26', os: 'Win 2025 GUI', vcpu: 2, ramGb: 4, disk: '50 GB', services: 'SMB :445, DFS (\\\\corp.slolearn.com\\Shares), AGDLP+NTFS, DFS ABE, FSRM, VSS', status: 'Done' },
  { vm: 'client01', cloud: 'Azure', vlan: '30', ip: '10.10.30.100 (DHCP)', os: 'Windows 11 Ed', vcpu: 2, ramGb: 4, disk: '40 GB', services: 'Domain-joined workstation, DHCP Relay, GPO S: DFS drive & ABE verified', status: 'Done' },
  { vm: 'fw03', cloud: 'AWS', vlan: 'Trunk', ip: '.254.2 / .40.1 / .20.129', os: 'OPNsense 26.7', vcpu: 2, ramGb: 2, disk: '16 GB', services: 'AWS Branch Firewall, WireGuard Peer (10.99.0.2), VLAN 40 & 20 GW', status: 'Planned' },
  { vm: 'siem01', cloud: 'AWS', vlan: '40', ip: '10.10.40.10/24', os: 'Ubuntu 24.04', vcpu: 4, ramGb: 10, disk: '40 GB', services: 'Wazuh Manager + Indexer + Dashboard (:1514/:1515), Sysmon + Suricata', status: 'Planned' },
  { vm: 'sec01', cloud: 'AWS', vlan: '40', ip: '10.10.40.20/24', os: 'Kali / Ubuntu', vcpu: 2, ramGb: 4, disk: '20 GB', services: 'nmap, nuclei, Trivy, Atomic Red Team purple-team drills', status: 'Planned' },
  { vm: 'dev01', cloud: 'AWS', vlan: '20', ip: '10.10.20.130/26', os: 'Ubuntu 24.04', vcpu: 2, ramGb: 6, disk: '30 GB', services: 'Docker, Gitea CI/CD + Registry, gitleaks/Trivy, k3s Kubernetes + ArgoCD', status: 'Planned' },
  { vm: 'app01', cloud: 'AWS', vlan: '20', ip: '10.10.20.131/26', os: 'Win / Linux', vcpu: 2, ramGb: 4, disk: '25 GB', services: 'C# / ASP.NET Core (Kerberos SSO + SPN, OIDC/JWT, Direct LDAPS)', status: 'Planned' },
  { vm: 'pbs01', cloud: 'AWS', vlan: '20', ip: '10.10.20.140/26', os: 'Proxmox Backup', vcpu: 2, ramGb: 4, disk: '40 GB', services: 'Proxmox Backup Server (:8007), append-only immutable backups (3-2-1-1-0)', status: 'Planned' },
];

export interface FirewallRule {
  source: string;
  destination: string;
  ports: string;
  action: 'ALLOW' | 'RESTRICTED';
  purpose: string;
  zone: 'Admin' | 'Internet' | 'Identity' | 'DMZ' | 'Observability';
}

export const FIREWALL_MATRIX: FirewallRule[] = [
  { source: '10.10.255.1/32 (GCP Host)', destination: 'fw01 WAN (10.10.255.2)', ports: 'TCP 443, 22', action: 'ALLOW', purpose: 'OPNsense Web UI & ProxyJump SSH over encrypted tunnel', zone: 'Admin' },
  { source: '10.10.253.1/32 (Azure Host)', destination: 'fw02 WAN (10.10.253.2)', ports: 'TCP 443', action: 'ALLOW', purpose: 'OPNsense Web UI from Azure Hyper-V WinNAT host', zone: 'Admin' },
  { source: 'debian-sysadmin (10.99.0.10)', destination: '10.10.0.0/16', ports: 'TCP 22, 443, 3389, 8006, 8007', action: 'ALLOW', purpose: 'Private admin access over WireGuard mesh', zone: 'Admin' },
  { source: 'All VLANs (10–50)', destination: '!Corp_VLANs (!10.10.0.0/16)', ports: 'TCP 80, 443, UDP 123', action: 'ALLOW', purpose: 'Controlled internet egress while blocking all inter-VLAN traffic', zone: 'Internet' },
  { source: 'All VLANs (20–50)', destination: 'dc01, dc02 (10.10.10.10–11)', ports: 'UDP/TCP 53, UDP 123, TCP 636', action: 'ALLOW', purpose: 'Internal AD DNS resolution, NTP sync & LDAPS auth', zone: 'Identity' },
  { source: 'VLAN 30 (client01)', destination: 'VLAN 10 (dc01, dc02, ca01)', ports: 'TCP/UDP 88, 135, 389, 445, 636, 49152–65535', action: 'ALLOW', purpose: 'AD domain join, Kerberos, GPO, Certificate auto-enroll', zone: 'Identity' },
  { source: 'VLAN 30 (client01)', destination: 'fs01 (10.10.20.66)', ports: 'TCP 445', action: 'ALLOW', purpose: 'SMB / DFS corporate file shares', zone: 'Identity' },
  { source: 'VLAN 30 (client01)', destination: 'proxy01 (10.10.50.10)', ports: 'TCP 80, 443', action: 'ALLOW', purpose: 'Internal HTTPS reverse-proxied web UIs', zone: 'DMZ' },
  { source: 'VLAN 20 (Linux/Apps)', destination: 'dc01, dc02 (10.10.10.10–11)', ports: 'TCP/UDP 88, TCP 389, 445, 636', action: 'ALLOW', purpose: 'realmd / sssd AD join, Kerberos & LDAPS binds', zone: 'Identity' },
  { source: 'VLAN 50 (proxy01)', destination: 'VLAN 20 & 40 Backends', ports: 'TCP 3000, 8080, 9090, 443, 80', action: 'ALLOW', purpose: 'Strict reverse proxy forwarding to app backends only', zone: 'DMZ' },
  { source: 'VLAN 50 (proxy01)', destination: 'VLAN 10 (dc01, dc02)', ports: 'BLOCK 22, 135, 445, 3389, 5985 · ONLY TCP 636', action: 'RESTRICTED', purpose: 'DMZ Isolation — blocks lateral movement to Tier-0 DCs', zone: 'DMZ' },
  { source: 'All VLANs + fw01–03', destination: 'siem01 (10.10.40.10)', ports: 'TCP 1514, 1515, UDP/TCP 514', action: 'ALLOW', purpose: 'Wazuh agent telemetry + Syslog/Suricata IDS alerts', zone: 'Observability' },
  { source: 'lnx01 (10.10.20.10)', destination: 'All VLANs', ports: 'TCP 9100, 9182', action: 'ALLOW', purpose: 'Prometheus Node Exporter & Windows Exporter scraping', zone: 'Observability' },
  { source: 'GCP & AWS Proxmox Hosts', destination: 'pbs01 (10.10.20.140)', ports: 'TCP 8007', action: 'ALLOW', purpose: 'Append-only immutable Proxmox Backup Server storage', zone: 'Observability' },
];

export const RAM_BUDGETS = [
  {
    host: 'proxmox-cluster-1 (GCP)',
    vmsGb: 15,
    hostGb: 2,
    totalGb: 17,
    maxGb: 32,
    note: 'fw01 (3–4) + proxy01 (2) + lnx01 (4) + rhel01 (4) + mail01 (2) + 2 GB host',
  },
  {
    host: 'win-server-2025 (Azure)',
    vmsGb: 18,
    hostGb: 4,
    totalGb: 22,
    maxGb: 32,
    note: 'fw02 (3 ZFS) + dc01 (3 GUI) + dc02 (2 Core) + ca01 (2) + fs01 (4) + client01 (4) + 4 GB host',
  },
  {
    host: 'proxmox-cluster-2 (AWS)',
    vmsGb: 28,
    hostGb: 2,
    totalGb: 30,
    maxGb: 32,
    note: 'fw03 (2) + siem01 (10) + dev01 (6) + app01 (4) + pbs01 (4) + 2 GB host (~30/32 GB; sec01 4 GB runs on demand for drills)',
  },
];

export const CV_PROFILE = {
  name: 'Marko Spasovski',
  headline: 'Junior System Administrator · Windows · Linux · Networking · Multi-Cloud',
  location: 'Maribor, Slovenia',
  availability: 'Open to Junior Sysadmin & IT Infrastructure roles in Slovenia or remote/EU',
  email: 'spasovski.marko@outlook.com',
  phone: '+386 69 741 970',
  photo: '/marko-avatar.jpg',
  links: {
    github: 'https://github.com/marko-spasovski',
    githubLabel: 'github.com/marko-spasovski',
    linkedin: 'https://www.linkedin.com/in/marko-spasovski2',
    linkedinLabel: 'linkedin.com/in/marko-spasovski2',
    labRepo: 'https://github.com/marko-spasovski/enterprise-multicloud-lab',
  },
  introParagraphs: [
    "Hello, I'm Marko Spasovski. I finished my B.Sc. in Software Engineering in Skopje and moved to Maribor, Slovenia, where I'm currently pursuing an M.Sc. in Informatics and Data Technologies at the University of Maribor (FERI).",
    "During my studies, I got an 8-month System Engineer internship at OKTA AD and quickly became genuinely fascinated by infrastructure — how systems actually work under the hood, how networks connect and stay secure, and how good IT operations help people do their jobs smoothly. As a student and eager learner, I'm deeply grateful for every mentor and engineer who takes the time to share their experience. Right now I'm looking for an opportunity to join an IT or infrastructure team in Slovenia (or beyond) where I can learn from experienced mentors, collaborate, contribute from day one, and build my way up.",
  ],
  labOriginStory:
    "Combining that interest with what I learned during my internship — and using AI to help glue together the missing pieces — I put together a structured plan to build an enterprise lab across all three major clouds (GCP, Azure, and AWS) so I could explore each cloud and its services much deeper than I had before. I'm building the entire environment manually step by step, using AI as a guide whenever I get stuck, and documenting every configuration and troubleshooting mistake publicly so anyone interested can follow along or build the same thing.",
  profileSummary:
    'Junior System & Infrastructure Administrator with a B.Sc. in Software Engineering, currently pursuing an M.Sc. in Informatics and Data Technologies at the University of Maribor (FERI). During an 8-month System Engineer internship at OKTA AD, I worked hands-on with Windows Server, Active Directory, Group Policy, networking (VLANs, switches, routers, subnets), help desk support, and C# automation. Alongside systems and networking, I bring a solid programming background (C#, Java, Python, full-stack development) that helps me automate admin tasks and understand how applications rely on the underlying infrastructure. Still a dedicated student and learner who values mentorship and teamwork, I am actively seeking a Junior System Administrator or IT Infrastructure role in Slovenia or remote/EU where I can learn from experienced mentors, contribute from day one, and grow.',
  highlights: [
    {
      label: 'Current Study',
      title: 'M.Sc. Informatics & Data Tech',
      sub: 'University of Maribor (FERI) · Slovenia',
    },
    {
      label: 'Degree Completed',
      title: 'B.Sc. Software Engineering',
      sub: 'American College Skopje · 2022–2025',
    },
    {
      label: 'Internship (8 Months)',
      title: 'System Engineer Intern · OKTA AD',
      sub: 'Windows Server, AD/GPO, Networking, Help Desk, C#',
    },
    {
      label: 'Status',
      title: 'Open to Opportunities',
      sub: 'Seeking IT / Sysadmin teams in Slovenia & EU',
    },
  ],
};

export const CV_EDUCATION = [
  {
    degree: 'M.Sc. in Informatics and Data Technologies',
    institution: 'University of Maribor, Faculty of Electrical Engineering and Computer Science (FERI)',
    location: 'Maribor, Slovenia',
    period: '10/2025 – Present',
    status: 'Current',
  },
  {
    degree: 'B.Sc. in Software Engineering',
    institution: 'American College Skopje',
    location: 'Skopje, North Macedonia',
    period: '09/2022 – 06/2025',
    status: 'Completed',
  },
];

export const CV_EXPERIENCE = [
  {
    role: 'System Engineer Intern',
    company: 'OKTA AD',
    location: 'Skopje, North Macedonia',
    period: '03/2025 – 10/2025',
    bullets: [
      {
        lead: 'Help desk & SAP support:',
        text: 'Provided phone and on-site support, resolving laptop, monitor, peripheral, and software issues for employees, including SAP-related tasks.',
      },
      {
        lead: 'Workstation setup & hardware:',
        text: 'Configured employee workstations end-to-end, handling OS installations, updates, and hardware repairs.',
      },
      {
        lead: 'Active Directory & Group Policy:',
        text: 'Managed AD accounts, access permissions, and GPOs across Windows Server environments, including troubleshooting and monitoring.',
      },
      {
        lead: 'C# IT automation:',
        text: 'Automated administrative and operational tasks in C#, reducing manual repetitive work for the IT team.',
      },
      {
        lead: 'Network & server infrastructure:',
        text: 'Supported switches, routers, VLANs, subnets, fibre-optic connections, and server maintenance.',
      },
    ],
  },
];

export interface SkillGroup {
  category: string;
  items: string[];
}

export const CV_SKILLS: SkillGroup[] = [
  {
    category: 'Windows, Linux & IT Support',
    items: [
      'Windows Server 2025',
      'Active Directory (AD DS, OU/AGDLP)',
      'AD CS / Internal PKI & LDAPS :636',
      'DFS, ABE, FSRM & VSS File Services',
      'Group Policy (GPO)',
      'DNS & DHCP Failover',
      'Linux (Ubuntu, Debian, RHEL)',
      'Help Desk & SAP Support',
    ],
  },
  {
    category: 'Networking & Security',
    items: [
      'TCP/IP & VLSM Subnetting',
      '802.1Q VLANs (Access & Trunk)',
      'Switches & Routers',
      'OPNsense Firewalls (Default-Deny)',
      'WireGuard & OpenVPN',
      'nftables & Suricata',
      'Wazuh SIEM',
      'ARP / tcpdump / Nmap Diagnostics',
    ],
  },
  {
    category: 'Cloud & Virtualization',
    items: [
      'Proxmox VE (Nested KVM)',
      'Hyper-V (WinNAT & vSwitch)',
      'Google Cloud (GCP)',
      'Microsoft Azure',
      'AWS',
      'Docker',
      'Linux VPS Hosting',
      'Git & GitHub Actions',
    ],
  },
  {
    category: 'Scripting & Software Background',
    items: [
      'PowerShell',
      'Bash',
      'C# (.NET)',
      'Java',
      'Python',
      'SQL (PostgreSQL, MySQL, SQL Server)',
      'Full-Stack Web Engineering Foundation',
    ],
  },
];

export const ACTIVE_PROJECT = {
  id: 'enterprise-multicloud-lab',
  title: 'Enterprise Multi-Cloud Lab (corp.slolearn.com)',
  subtitle: 'Active Hands-On Build · GCP + Azure + AWS · Manually Built & Publicly Documented',
  badge: 'Active Build · Day 15 / Layer 3 Linux Core (lnx01, rhel01 & mail01 Complete)',
  summary:
    'A production-style corporate infrastructure environment spanning GCP, Azure, and AWS — built manually from bare hypervisors and 802.1Q VLANs through Default-Deny OPNsense firewalls, encrypted Inter-Cloud WireGuard S2S Mesh, dual-DC Active Directory, Internal PKI (AD CS + LDAPS :636), DFS/ABE/FSRM File Server, and domain-joined client01.',
  bullets: [
    {
      lead: 'Zero-overlap multi-cloud networking & WireGuard S2S:',
      text: 'Designed a 10.10.0.0/16 supernet with /26 VLSM subnetting across 3 clouds, Default-Deny OPNsense 26.7 firewalls with DHCRelay, and a live 10.99.0.0/24 WireGuard Hub-and-Spoke mesh linking GCP, Azure & debian-sysadmin.',
    },
    {
      lead: 'Nested hypervisors across 3 clouds:',
      text: 'Provisioned hosts on GCP (Proxmox VE), Azure (Windows Server 2025 Hyper-V), and AWS (Proxmox VE) with strict credit-saving shutdown habits.',
    },
    {
      lead: 'Redundant Windows Core, PKI, Files & Workstation:',
      text: 'Deployed dc01 + dc02 (AD DS, DNS, 50/50 DHCP Failover), ca01 (AD CS Enterprise Root CA + LDAPS :636), fs01 (SMB/AGDLP, DFS, ABE, FSRM, VSS), and client01 (GPO drive map & ABE verified).',
    },
    {
      lead: 'Public step-by-step documentation:',
      text: 'Logged every command, break-test, and real debugging incident (DHCP Failover option replication, AD Replication 58/1722/1908/8524, AD CS 0x80072082, OPNsense pf reload & WAN catch, DFS ABE UAC token) so anyone can follow along.',
    },
  ],
  tech: [
    'GCP',
    'Azure',
    'AWS',
    'Proxmox VE',
    'Hyper-V',
    'OPNsense 26.7',
    'Windows Server 2025',
    'Active Directory',
    'AD CS / PKI & LDAPS',
    'DFS / ABE / FSRM / VSS',
    'VLSM / 802.1Q',
    'WireGuard',
    'Linux',
  ],
};

export const CV_LANGUAGES = [
  { language: 'Macedonian', level: 'Native', pct: 100 },
  { language: 'English', level: 'Professional working proficiency', pct: 95 },
  { language: 'Slovenian', level: 'Basic working proficiency (comfortable & actively learning)', pct: 55 },
];

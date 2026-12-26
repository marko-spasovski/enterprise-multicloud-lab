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
    id: 'mail01-adcs-0x80094800-dovecot24-and-php85-roundcube',
    day: 15,
    daySlug: 'day-15',
    date: '2026-12-28',
    cloud: 'GCP',
    severity: 'High',
    category: 'Active Directory',
    title: 'AD CS 0x80094800 (CA01$ Missing Read), Dovecot 2.4 Maildir UID 770 & Ubuntu 26.04 PHP 8.5 Roundcube array_first() Collision',
    symptom:
      '(1) Submitting mail01.csr to ca01 with CorpWebServerSAN failed with 0x80094800 (CERTSRV_E_UNSUPPORTED_CERT_TYPE) even though the template was published in certsrv.msc. (2) Authenticated swaks SMTP :587 queued mail cleanly, yet Dovecot LMTP deferred delivery with Permission denied on /var/mail/vhosts/corp.slolearn.com. (3) Roundcube Webmail returned HTTP 500 with PHP Fatal error: Cannot redeclare function array_first() in bootstrap.php:308.',
    rootCause:
      '(1) Authenticated Users had been removed from CorpWebServerSAN\'s Security tab, stripping Read permission from ca01\'s own computer account (CORP\\CA01$) so the CA could not read the template from AD. (2) chown -R 770 was accidentally run instead of chmod -R 770, setting directory owner to numeric UID 770 instead of vmail (5000). (3) Ubuntu 26.04 ships PHP 8.5, which added a native array_first() function colliding with Roundcube\'s unguarded helper.',
    resolution:
      'Granted Authenticated Users Read-only (no Write/Enroll) on CorpWebServerSAN + restarted CertSvc to issue mail01.crt immediately; fixed /var/mail/vhosts ownership (chown -R vmail:vmail + chmod -R 770) and flushed the queue with postqueue -f; wrapped array_first() in bootstrap.php with if (!function_exists(\'array_first\')) and verified with php -l—unlocking end-to-end two-user corporate webmail.',
    takeaway:
      'Never strip Authenticated Users → Read from AD CS templates (the CA computer account needs Read to evaluate templates); always inspect journalctl/apache2 error logs first so permissions and PHP version regressions are fixed cleanly in seconds.',
    diagnosticSnippet: `# 1. Issue Multi-SAN cert after restoring Authenticated Users -> Read on CorpWebServerSAN:
certreq -submit -attrib "CertificateTemplate:CorpWebServerSAN" -config "ca01.corp.slolearn.com\\Corp-Slolearn-CA" C:\\temp\\mail01.csr C:\\temp\\mail01.crt

# 2. Fix vmail Maildir ownership & flush Postfix deferred queue:
sudo chown -R vmail:vmail /var/mail/vhosts && sudo chmod -R 770 /var/mail/vhosts
sudo postqueue -f

# 3. Verify Roundcube PHP 8.5 patch syntax:
php -l /usr/share/roundcube/program/lib/Roundcube/bootstrap.php`,
    snippetLang: 'bash',
    tags: ['AD CS 0x80094800', 'Postfix 3.10', 'Dovecot 2.4', 'LDAPS', 'Roundcube', 'PHP 8.5'],
  },
  {
    id: 'rhel01-empty-sudoers-and-selinux-haproxy-8404',
    day: 14,
    daySlug: 'day-14',
    date: '2026-12-27',
    cloud: 'GCP',
    severity: 'High',
    category: 'Firewall / Security',
    title: 'RHEL 10.3 Empty AD sudoers Drop-In & SELinux Enforcing Blocking HAProxy Port 8404 (unreserved_port_t vs. 8080 http_cache_port_t)',
    symptom:
      '(1) SSH login to rhel01 as AD user marko@corp.slolearn.com succeeded and `id` listed linux-ssh-admins@corp.slolearn.com, yet `sudo` rejected the user as "not in the sudoers file". (2) After configuring HAProxy 3.0.5 with a valid config and opening 8080/tcp & 8404/tcp in firewalld, `systemctl start haproxy` failed with "cannot bind socket (Permission denied) for [0.0.0.0:8404]".',
    rootCause:
      '(1) /etc/sudoers.d/linux-ssh-admins was 0 bytes (empty) with read-only 440 permissions from a Day 13 paste glitch. (2) SELinux in Enforcing mode blocked haproxy_t from binding TCP 8404 (denied { name_bind }): in RHEL policy, 8080 is pre-labeled http_cache_port_t (allowed for haproxy_t, NOT http_port_t), whereas 8404 falls under generic unreserved_port_t.',
    resolution:
      'Used break-glass `su - sysadmin` to `chmod +w`, write `%linux-ssh-admins@corp.slolearn.com ALL=(ALL:ALL) ALL`, restore `chmod 440`, and validate via `visudo -c`. For HAProxy, inspected the AVC denial with `ausearch -m avc -ts recent` and permanently labeled TCP 8404 with `semanage port -a -t http_port_t -p tcp 8404`—bringing HAProxy UP (L7OK/200 in 1ms) while keeping SELinux strictly Enforcing.',
    takeaway:
      'Never disable SELinux (`setenforce 0`) when a service fails to bind a non-standard port—read the AVC denial with `ausearch -m avc -ts recent` and apply the exact port context with `semanage port`. Always verify sudoers drop-ins are non-empty, mode 440, and pass `visudo -c`.',
    diagnosticSnippet: `# 1. Fix empty read-only AD sudoers drop-in via break-glass sysadmin:
sudo chmod +w /etc/sudoers.d/linux-ssh-admins
# Write: %linux-ssh-admins@corp.slolearn.com ALL=(ALL:ALL) ALL
sudo chmod 440 /etc/sudoers.d/linux-ssh-admins && sudo visudo -c

# 2. Catch SELinux blocking HAProxy on port 8404 & fix cleanly (SELinux stays Enforcing!):
sudo ausearch -m avc -ts recent
# avc: denied { name_bind } comm="haproxy" src=8404 scontext=...:haproxy_t tcontext=...:unreserved_port_t
sudo semanage port -a -t http_port_t -p tcp 8404
sudo systemctl start haproxy && getenforce   # Enforcing`,
    snippetLang: 'bash',
    tags: ['SELinux Enforcing', 'semanage', 'ausearch', 'HAProxy', 'sudoers', 'RHEL 10.3'],
  },
  {
    id: 'proxmox-asymmetric-routing-and-privsep-rbac',
    day: 12,
    daySlug: 'day-12',
    date: '2026-12-25',
    cloud: 'GCP',
    severity: 'High',
    category: 'Linux Networking',
    title: 'WireGuard Asymmetric Routing to Proxmox UI (10.10.255.1:8006) & Proxmox API Privilege Separation Empty []',
    symptom:
      'Over WireGuard, fw01 (10.99.0.1) replied to pings cleanly while Proxmox VE (10.10.255.1:8006) stayed CLOSED (HTTP_CODE:000). After restoring L3 reachability, the read-only Proxmox REST API token authenticated (HTTP 200) but returned an empty VM list ({"data":[]}).',
    rootCause:
      '(1) Because WG_MESH on fw01 has IPv4 type None, OPNsense forwarded 10.99.0.10 to proxmox-cluster-1 without SNAT; proxmox-cluster-1 had no route for 10.99.0.0/24 and sent SYN-ACK replies out ens4 instead of back to fw01 (10.10.255.2). (2) With --privsep 1 enabled on a Proxmox API token, effective permissions equal User ACL ∩ Token ACL—granting PVEAuditor only to the token while the user had zero ACLs hid all VMs.',
    resolution:
      'Added a static return route on proxmox-cluster-1 (ip route add 10.99.0.0/24 via 10.10.255.2 dev vmbr0) to immediately open 10.10.255.1:8006, then granted PVEAuditor to the lab-ro@pve user as well (pveum aclmod / -user lab-ro@pve -role PVEAuditor)—instantly listing live VMs and QEMU Guest Agent IPs in lab-status.',
    takeaway:
      'When a VPN gateway is reachable but a host behind its WAN transit link is not, check for missing return routes (asymmetric routing). On Proxmox VE, always grant roles to both User and Token when Privilege Separation is enabled.',
    diagnosticSnippet: `# 1. Fix asymmetric routing on proxmox-cluster-1:
ssh gcp-pve "sudo ip route add 10.99.0.0/24 via 10.10.255.2 dev vmbr0"

# 2. Fix Proxmox Privilege Separation (Effective = User ACL ∩ Token ACL):
ssh gcp-pve "sudo pveum aclmod / -user lab-ro@pve -role PVEAuditor"

# 3. Enable fw01 auto-start on boot + QEMU Guest Agent:
ssh gcp-pve "sudo qm set 100 --onboot 1 --agent enabled=1"`,
    snippetLang: 'bash',
    tags: ['Asymmetric Routing', 'Proxmox REST API', 'PVEAuditor', 'Privilege Separation', 'WireGuard'],
  },
  {
    id: 'dhcp-failover-missing-gateway-and-repadmin-ade-vs-adep',
    day: 11,
    daySlug: 'day-11',
    date: '2026-12-24',
    cloud: 'Azure',
    severity: 'High',
    category: 'Active Directory',
    title: 'Windows DHCP Failover Missing 003 Router (Replicate Scope) & repadmin /Ade vs. /AdeP Direction Trap',
    symptom:
      'On cold boot, dc01 remained stuck at 1/5 replication failure (8524 DNS lookup failure from Source DSA DC02) even after running repadmin /syncall /AdeP. Next, client01 automatically received 10.10.30.100/24 via fw02 DHCRelay, yet failed nslookup, LDAP :389, LDAPS :636, SMB :445, and ping 1.1.1.1.',
    rootCause:
      '(1) In repadmin /syncall, /P switches the operation from pull to push rather than doing both—leaving dc01\'s inbound failure cached. (2) Inspecting ipconfig /all on client01 revealed a missing Default Gateway: Windows DHCP Failover replicates active leases automatically, NOT Scope Options (003 Router, 006 DNS) until manually replicated.',
    resolution:
      'Ran both pull (repadmin /syncall /Ade) and push (/AdeP) to converge both DCs to 0/5. Added/verified 003 Router (10.10.30.1) on dc01\'s VLAN30 scope, clicked Replicate Scope to push options to dc02, and ran ipconfig /release && /renew on client01—immediately passing DNS, AD ports, SMB, and internet NAT.',
    takeaway:
      'Always pair /Ade (pull) with /AdeP (push) to clear bidirectional AD replication history—and always run Replicate Scope in Windows DHCP Failover after modifying Scope Options.',
    diagnosticSnippet: `# 1. Clear both inbound (pull) and outbound (push) AD replication on dc01:
repadmin /syncall /Ade
repadmin /syncall /AdeP
repadmin /replsummary   # 0 / 5 on both DC01 & DC02!

# 2. On client01 after setting 003 Router (10.10.30.1) + Replicate Scope on dc01:
ipconfig /release && ipconfig /renew
Test-NetConnection -ComputerName 10.10.10.10 -Port 636   # TcpTestSucceeded : True
Test-NetConnection -ComputerName 10.10.20.66 -Port 445   # TcpTestSucceeded : True`,
    snippetLang: 'powershell',
    tags: ['DHCP Failover', 'Option 003', 'repadmin', 'Error 8524', 'client01'],
  },
  {
    id: 'adcs-0x80072082-sconfig-83-and-ps-tokenizer',
    day: 10,
    daySlug: 'day-10',
    date: '2026-12-23',
    cloud: 'Azure',
    severity: 'Critical',
    category: 'Active Directory',
    title: 'AD CS Server Core Deployment: sconfig Error 83, 0x80072082 (Enterprise Admins) & PowerShell -ca.cert Quirk',
    symptom:
      'Deploying ca01 (Windows Server 2025 Core) hit three sequential blockers: sconfig failed setting static IP with WMI code 83 (ReleaseDHCPLease), Install-AdcsCertificationAuthority threw 0x80072082 (ERROR_DS_RANGE_CONSTRAINT), and certutil -ca.cert rejected arguments as "too many arguments, 1 needed".',
    rootCause:
      '(1) VLAN 10 has no DHCP server, so sconfig aborted trying to release a non-existent APIPA lease. (2) Installing an Enterprise CA writes to AD\'s Forest Configuration partition, requiring Enterprise Admins (CORP\\Administrator) rather than local/Domain Admin tokens. (3) PowerShell 5.1 splits unquoted flags containing a dot (-ca.cert -> -ca + .cert).',
    resolution:
      'Assigned static IP/DNS via New-NetIPAddress & Set-DnsClientServerAddress (-InterfaceIndex 5), signed in explicitly as CORP\\Administrator (verified via whoami /groups), installed EnterpriseRootCA cleanly, and quoted certutil "-ca.cert" to export DER + PEM certs. Auto-enrollment immediately activated LDAPS :636 on both DCs.',
    takeaway:
      'On headless Server Core, bypass sconfig WMI quirks with native NetTCPIP cmdlets, always verify Enterprise Admins membership before Enterprise CA setup, and quote dotted CLI flags in PowerShell 5.1.',
    diagnosticSnippet: `# 1. Bypass sconfig WMI Error 83 on static-only VLAN 10:
New-NetIPAddress -InterfaceIndex 5 -IPAddress 10.10.10.12 -PrefixLength 24 -DefaultGateway 10.10.10.1
Set-DnsClientServerAddress -InterfaceIndex 5 -ServerAddresses 10.10.10.10,10.10.10.11

# 2. Verify Enterprise Admins before Install-AdcsCertificationAuthority (fixes 0x80072082):
whoami && whoami /groups | findstr /i "Enterprise"

# 3. Quote dotted flag in PowerShell 5.1 & verify LDAPS :636:
certutil "-ca.cert" C:\\corp-root-ca.cer && certutil -encode C:\\corp-root-ca.cer C:\\corp-root-ca.crt
Test-NetConnection -ComputerName 10.10.10.10 -Port 636   # TcpTestSucceeded : True`,
    snippetLang: 'powershell',
    tags: ['AD CS', 'PKI', 'Error 0x80072082', 'sconfig Error 83', 'LDAPS 636'],
  },
  {
    id: 'fw02-opt2-filter-reload-and-dfs-abe-uac',
    day: 10,
    daySlug: 'day-10',
    date: '2026-12-23',
    cloud: 'Azure',
    severity: 'High',
    category: 'Firewall / Security',
    title: 'fw02 OPT2 Default-Deny DNS Block (configctl filter reload) & DFS ABE UAC Filtered Admin Token',
    symptom:
      'After adding OPT2 -> VLAN10_Identity (AD_Core_Ports) rules on fw02, fs01 (10.10.20.66) timed out on nslookup with OPNsense Live View logging OPT2 UDP :53 blocks. Later, opening \\\\corp.slolearn.com\\Shares in File Explorer as CORP\\adm-marko showed zero folders after enabling DFS ABE.',
    rootCause:
      '(1) New OPNsense 26.7 aliases and OPT2 rules required an explicit pf filter reload to compile into the active kernel ruleset (and ICMP ping remained intentionally blocked by Default-Deny). (2) Under Windows UAC, File Explorer runs with an un-elevated filtered token that strips the Domain Admins SID—causing DFS ABE to hide folders.',
    resolution:
      'Ran configctl filter reload + pfctl -nf /tmp/rules.debug on fw02 shell (immediately passing DNS :53 and LDAP :389 from fs01), and verified DFS ABE live by running dir \\\\corp.slolearn.com\\Shares in an elevated Admin PowerShell (instantly displaying IT, HR, and Public).',
    takeaway:
      'Inspect /tmp/rules.debug and run configctl filter reload whenever OPNsense UI rules disagree with Live View—and remember UAC strips Domain Admins inside File Explorer when testing DFS ABE.',
    diagnosticSnippet: `# 1. On fw02 OPNsense shell — force reload & inspect compiled pf rules:
configctl filter reload
pfctl -nf /tmp/rules.debug
grep -i "VLAN10_Identity" /tmp/rules.debug

# 2. On fs01 — verify allowed TCP/UDP ports (ICMP stays blocked!) & elevated DFS ABE:
Test-NetConnection -ComputerName 10.10.10.10 -Port 389   # TcpTestSucceeded : True
dir \\\\corp.slolearn.com\\Shares                           # IT, HR, Public visible when elevated!`,
    snippetLang: 'sh',
    tags: ['OPNsense 26.7', 'pf', 'configctl', 'DFS ABE', 'UAC'],
  },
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

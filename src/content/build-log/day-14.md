---
title: "Finishing rhel01 (AD sudoers Fix, LVM + XFS Online Extend, Cockpit :9090, HAProxy Load Balancer & SELinux Enforcing Break-Test)"
day: 14
date: "2026-12-27"
author: "Marko Spasovski"
environment: "debian-sysadmin (Local Debian 13 VM), proxmox-cluster-1 (GCP — Proxmox VE 9.3.1), fw01 (OPNsense 26.7), lnx01 (Ubuntu 26.04 LTS), rhel01 (RHEL 10.3), win-server-2025 (Azure — Windows Server 2025 Hyper-V), fw02, dc01, dc02, ca01"
host: "Local Ubuntu 26.04 VM (debian-sysadmin) + GCP n2-standard-8 (8 vCPU · 32 GB RAM · 100 GB Balanced PD) + Azure Standard_E4s_v3 (4 vCPU · 32 GB RAM · 256 GB Std SSD)"
note: "Completed rhel01 (10.10.20.11/26, RHEL 10.3) on GCP VLAN 20: diagnosed and fixed an empty 0-byte /etc/sudoers.d/linux-ssh-admins file for AD sudo access (ALL=(ALL:ALL) ALL deep dive), built LVM (vg_data/lv_appdata) + XFS on /dev/sdb (5 GB) with a persistent UUID /etc/fstab mount at /srv/appdata and live zero-downtime lvextend -r (3.0G → 5.0G), enabled socket-activated Cockpit (:9090) through firewalld, deployed HAProxy 3.0.5 (:8080 → lnx01:8080 Vaultwarden + :8404/stats), passed the Layer 3 SELinux Enforcing Break-Test cleanly (ausearch -m avc + semanage port -a -t http_port_t -p tcp 8404, contrasting 8080 http_cache_port_t vs. 8404 unreserved_port_t), and locked in the rhel01-ready Proxmox snapshot."
layer: "Layer 3"
cloud: "Multi-Cloud"
summary: "Completed rhel01 (RHEL 10.3): fixed empty AD sudoers drop-in, built LVM+XFS on /dev/sdb with live online expansion (3G → 5G), enabled Cockpit (:9090), deployed HAProxy (:8080 + :8404/stats), and solved a real SELinux Enforcing port-bind denial cleanly using ausearch and semanage."
tags:
  - "Layer 3"
  - "RHEL 10.3"
  - "LVM & XFS"
  - "SELinux Enforcing"
  - "HAProxy"
  - "Cockpit"
  - "firewalld"
  - "sudoers"
---

## 1. Multi-Cloud Startup Sequence (GCP + Azure Tier-0 Only)

Kept **AWS (`proxmox-cluster-2`)** stopped for all of Layer 3 and kept Azure `fs01` & `client01` stopped to conserve RAM and cloud credits.

```bash
# 1. Start GCP Proxmox host (fw01 VM 100 auto-starts) and Azure Hyper-V host (fw02 auto-starts)
gcloud compute instances start proxmox-cluster-1 --zone=europe-west3-c
az vm start -g RG-MULTICLOUD-LAB -n win-server-2025 --no-wait

# 2. Wait ~60-90s, bring up WireGuard and verify GCP Hub + Proxmox + Azure Spoke
sudo wg-quick up wg0 || (sudo wg-quick down wg0 && sudo wg-quick up wg0)
ping -c 2 10.99.0.1 && ping -c 2 10.10.255.1 && ping -c 2 10.99.0.3

# 3. Start GCP Linux VMs (lnx01 VM 101 & rhel01 VM 102)
ssh gcp-pve "sudo qm start 101 && sudo qm start 102"

# 4. Staggered Azure Tier-0 boot (dc01 first -> wait ~30-45s -> dc02 & ca01)
ssh azure-host 'powershell -NoProfile -Command "Start-VM -Name dc01"'
ssh azure-host 'powershell -NoProfile -Command "Start-VM -Name dc02, ca01"'

# 5. Verify full multi-cloud health
lab-status
```

---

## 2. Deep Dive Q&A #1 — Where & How Is LDAP Practically Used in Companies?

Think of **LDAP** (in most enterprises, **Microsoft Active Directory** speaking **LDAPS `:636`**) as the company's **centralized employee directory and access-control database**:

1. **Single Login Across Internal Tools:** Instead of creating separate local accounts on every server and app, tools like **Grafana, Wazuh SIEM, GitLab/Gitea, Jira, Postfix/Dovecot mail, FortiGate/OpenVPN, and Linux servers (`sssd`)** query AD over **LDAPS (`:636`)** to check whether the user is enabled, the password is valid, and which groups they belong to.
2. **Instant Onboarding & Offboarding (Biggest Business Reason):** When an employee leaves, IT disables **one account** in AD (`dc01`). Within seconds they lose access to Windows, Linux SSH, VPN, email, file shares, monitoring, and SIEM — without manually auditing dozens of individual servers.
3. **Role-Based Access Control (RBAC) via AD Groups:** Applications map AD groups directly to permissions:
   - `GG-IT` → Admin in Grafana & Cockpit
   - `GG-Security` → Analyst in Wazuh SIEM
   - `Linux-SSH-Admins` → SSH + `sudo` on `lnx01` / `rhel01`
4. **Least-Privilege Bind Accounts (`svc-*-ldap`):** In production, applications bind using a dedicated read-only service account to query users/groups — never `Administrator`.
5. **Centralized Config & PKI Lookup:** Enterprise certificates and configuration objects also live in LDAP (as demonstrated on Day 13 when pulling `Corp-Slolearn-CA` directly from AD LDAP).
6. **LDAP vs. OIDC/SAML in Modern Hybrid Environments:** Cloud/SaaS apps (Microsoft 365, Slack) use **OIDC/SAML** via Entra ID/Okta (typically synced from on-prem AD), while **LDAPS + Kerberos** remains the daily workhorse for on-prem/hybrid infrastructure, Linux servers, firewalls, printers, and self-hosted tools.

---

## 3. Deep Dive Q&A #2 — What Is LVM (`PV → VG → LV`) + XFS, and Why Do Companies Use It?

### The Problem Without LVM

Formatting a raw disk partition directly (`/dev/sdb1`) and mounting it at `/srv/appdata` is rigid — when production fills the disk, you cannot easily span it across another disk without downtime and data migration.

### How LVM Solves It (3 Flexible Layers)

```text
Raw Disks (/dev/sdb, /dev/sdc...)
   └── PV (Physical Volume)    → Registers raw disk with LVM (pvcreate)
         └── VG (Volume Group) → Pools one or more PVs into one storage bucket (vgcreate vg_data)
               └── LV (Logical Volume) → Carves flexible virtual partitions (lvcreate lv_appdata)
                     └── Filesystem (XFS / ext4) → Format & mount at /srv/appdata
```

### Why Companies Use LVM + XFS on RHEL

- **Zero-Downtime Live Expansion:** If `/srv/appdata` hits 95% during business hours, attach a new disk in Proxmox/VMware/cloud, add it to `vg_data` (`vgextend`), and grow `lv_appdata` (`lvextend -r`) **while the application stays online**.
- **OS vs. App Data Isolation:** Keeping application data on its own disk/VG (`/dev/sdb` → `/srv/appdata`) ensures a runaway app or log file cannot fill `/` and crash the operating system.
- **Why XFS?** Red Hat's default enterprise filesystem — high performance on large files/databases, strong journaling, and instant online expansion (`xfs_growfs`, invoked automatically by `lvextend -r`).
- **Classic Interview Gotcha:** **XFS can only grow online — it can NEVER be shrunk** (unlike `ext4`, which can be shrunk offline). Starting `lv_appdata` at **3 GB** and growing it live to **5 GB** demonstrates this safely.

---

## 4. Problem We Ran Into #1 — `marko@corp.slolearn.com is not in the sudoers file` on `rhel01`

Logged into `rhel01` over WireGuard as AD user `marko@corp.slolearn.com`:

```bash
ssh -l marko@corp.slolearn.com 10.10.20.11
```

Running `sudo` failed with:

```text
[sudo] password for marko@corp.slolearn.com:
marko@corp.slolearn.com is not in the sudoers file.
```

### Diagnosis & Fix

1. Ran `id` as `marko@corp.slolearn.com` — confirmed SSSD **did** resolve the AD group cleanly in lowercase:

```text
uid=1022801106(marko@corp.slolearn.com) gid=1022800513(domain users@corp.slolearn.com)
groups=1022800513(domain users@corp.slolearn.com),1022801109(gg-it@corp.slolearn.com),
1022801111(gg-security@corp.slolearn.com),1022801112(linux-ssh-admins@corp.slolearn.com),
1022801113(dl-share-it-rw@corp.slolearn.com),1022801115(dl-share-public-rw@corp.slolearn.com)
context=unconfined_u:unconfined_r:unconfined_t:s0-s0:c0.c1023
```

2. Switched to local break-glass admin (`su - sysadmin`) and inspected `/etc/sudoers.d/`:

```bash
su - sysadmin
sudo ls -la /etc/sudoers.d/
# -r--r-----. 1 root root 0 Dec 26 00:55 linux-ssh-admins
sudo cat /etc/sudoers.d/linux-ssh-admins
```

**Root Cause:** `/etc/sudoers.d/linux-ssh-admins` was **0 bytes (empty)** from the Day 13 paste glitch, and had read-only `440` (`-r--r-----`) permissions.

3. Temporarily added write permission (`+w`), wrote the sudoers rule in `nano`, restored strict `440` permissions, and validated syntax with `visudo -c`:

```bash
sudo chmod +w /etc/sudoers.d/linux-ssh-admins
sudo nano /etc/sudoers.d/linux-ssh-admins
```

Content written to `/etc/sudoers.d/linux-ssh-admins`:

```text
%linux-ssh-admins@corp.slolearn.com ALL=(ALL:ALL) ALL
```

```bash
sudo chmod 440 /etc/sudoers.d/linux-ssh-admins
sudo visudo -c
# /etc/sudoers: parsed OK
# /etc/sudoers.d/linux-ssh-admins: parsed OK
exit
```

Back in `marko@corp.slolearn.com`, `sudo` immediately worked.

### Deep Dive Q&A #3 — What Does `ALL=(ALL:ALL) ALL` Mean in `sudoers`? *(Not Samba)*

```text
%linux-ssh-admins@corp.slolearn.com   ALL = (ALL:ALL)   ALL
│                                     │      │   │      │
│                                     │      │   │      └─ Which COMMANDS (ALL = any command)
│                                     │      │   └──────── Run as which GROUP (ALL = any group)
│                                     │      └──────────── Run as which USER  (ALL = root or any user)
│                                     └─────────────────── On which HOSTS (ALL = any hostname)
└───────────────────────────────────────────────────────── % means a GROUP (without % = single user)
```

- Pure Linux **`sudo`** syntax (unrelated to Samba).
- In locked-down production environments, the final `ALL` can be restricted to specific binaries (e.g., `%web-ops ALL=(root) /usr/bin/systemctl restart nginx`).
- Always run **`sudo visudo -c`** after editing sudoers files to catch syntax errors before locking yourself out.

---

## 5. Building LVM + XFS on `/dev/sdb` (5 GB), Persistent UUID Mount & Online Extend (`3.0G` → `5.0G`)

### 1. Creating PV, VG, 3 GB LV & XFS Filesystem

```bash
sudo pvcreate /dev/sdb
sudo vgcreate vg_data /dev/sdb
sudo lvcreate -L 3G -n lv_appdata vg_data
sudo mkfs.xfs /dev/vg_data/lv_appdata
sudo pvs && sudo vgs && sudo lvs
```

Verified output:

```text
  PV         VG          Fmt  Attr PSize   PFree
  /dev/sda3  rhel_rhel01 lvm2 a--  <18.00g     0
  /dev/sdb   vg_data     lvm2 a--   <5.00g <2.00g
  VG          #PV #LV #SN Attr    VSize   VFree
  rhel_rhel01   1   2   0 wz--n-- <18.00g     0
  vg_data       1   1   0 wz--n--  <5.00g <2.00g
  LV         VG          Attr       LSize
  lv_appdata vg_data     -wi-a-----   3.00g
```

### 2. Persistent UUID Mount in `/etc/fstab`

```bash
sudo mkdir -p /srv/appdata
sudo blkid /dev/vg_data/lv_appdata
# /dev/vg_data/lv_appdata: UUID="c6109f5f-dfad-4fc3-a43e-e557f6f26a85" BLOCK_SIZE="512" TYPE="xfs"
sudo nano /etc/fstab
```

Added at the bottom of `/etc/fstab` *(6 fields: `UUID` · `Mount point` · `Filesystem` · `Options` · `dump (0=off)` · `fsck (0=skip for XFS)`)*:

```text
UUID=c6109f5f-dfad-4fc3-a43e-e557f6f26a85  /srv/appdata  xfs  defaults  0 0
```

Reloaded systemd and tested `/etc/fstab` cleanly with `mount -a` (always test before rebooting):

```bash
sudo systemctl daemon-reload
sudo mount -a
df -h /srv/appdata/
# /dev/mapper/vg_data-lv_appdata  3.0G   90M  2.9G   3% /srv/appdata
```

### 3. Live Online XFS Expansion (`3.0G` → `5.0G` Zero Downtime)

Created `/srv/appdata/text.txt` containing `lvm-xfs-test`, then extended the mounted LV + XFS filesystem live:

```bash
sudo nano /srv/appdata/text.txt
sudo lvextend -r -l +100%FREE /dev/vg_data/lv_appdata
cat /srv/appdata/text.txt
df -h /srv/appdata/
```

Verified output:

```text
  Size of logical volume vg_data/lv_appdata changed from 3.00 GiB (768 extents) to <5.00 GiB (1279 extents).
  Extending file system xfs to <5.00 GiB (5364514816 bytes) on vg_data/lv_appdata...
xfs_growfs /dev/vg_data/lv_appdata
data blocks changed from 786432 to 1309696
xfs_growfs done

/dev/mapper/vg_data-lv_appdata  5.0G  130M  4.9G   3% /srv/appdata
```

`text.txt` remained intact (`lvm-xfs-test`) with zero downtime.

---

## 6. Enabling Cockpit (`:9090`) & `firewalld` on `rhel01`

Cockpit is Red Hat's official web console using **systemd socket activation** (uses **0 MB RAM** until someone connects to `:9090`) and authenticates directly via PAM/SSSD (AD accounts).

```bash
sudo dnf install -y cockpit
sudo systemctl enable --now cockpit.socket
sudo firewall-cmd --permanent --add-service=cockpit
sudo firewall-cmd --reload
sudo firewall-cmd --list-all
sudo ss -tulpn | grep 9090
```

Verified in browser from `debian-sysadmin` at **`https://10.10.20.11:9090`**, signed in as **`marko@corp.slolearn.com`** with Administrative access enabled.

---

## 7. HAProxy Load Balancer, Deep Dive Q&As & Layer 3 SELinux Break-Test (`Enforcing`)

### Deep Dive Q&A #4 — What Is HAProxy & HAProxy vs. Nginx (`proxy01`)?

- **HAProxy (High Availability Proxy):** Enterprise Layer-4 (TCP) and Layer-7 (HTTP) load balancer providing traffic distribution (`roundrobin`, `leastconn`), automatic health checks (`check`), zero-downtime backend patching, and a live `/stats` dashboard.
- **HAProxy (`rhel01`, VLAN 20) vs. Nginx (`proxy01`, VLAN 50 DMZ):**
  - **Nginx (`proxy01`):** Edge reverse proxy — terminates HTTPS (`ca01` certs), enforces AD login (`auth_request`), and runs **ModSecurity WAF**.
  - **HAProxy (`rhel01`):** Dedicated internal load balancer — excels at health-checked server pools and raw Layer-4 TCP balancing (SQL, LDAPS, Kubernetes API `:6443`).

### 1. Installing HAProxy & Writing `/etc/haproxy/haproxy.cfg`

```bash
sudo dnf install -y haproxy policycoreutils-python-utils
sudo cp /etc/haproxy/haproxy.cfg /etc/haproxy/haproxy.cfg.bak
sudo truncate -s 0 /etc/haproxy/haproxy.cfg
sudo nano /etc/haproxy/haproxy.cfg
```

*(Note: `policycoreutils-python-utils` provides `semanage` for SELinux port/file context management.)*

Final 34-line `/etc/haproxy/haproxy.cfg`:

```text
global
    log         127.0.0.1 local2
    chroot      /var/lib/haproxy
    pidfile     /var/run/haproxy.pid
    maxconn     4000
    user        haproxy
    group       haproxy
    daemon

defaults
    mode                    http
    log                     global
    option                  httplog
    option                  dontlognull
    timeout connect         5s
    timeout client          30s
    timeout server          30s

# Layer-7 Frontend (balances traffic to Vaultwarden on lnx01 with health checks)
frontend corp_http_front
    bind *:8080
    default_backend corp_app_back

backend corp_app_back
    balance roundrobin
    option httpchk GET /
    server lnx01-vault 10.10.20.10:8080 check

# HAProxy Live Stats Dashboard (intentionally on non-standard port 8404 for SELinux test)
listen stats
    bind *:8404
    stats enable
    stats uri /stats
    stats refresh 5s
```

Validated syntax (HAProxy 3.0.5 on RHEL 10 prints nothing when `-c` succeeds with exit 0):

```bash
sudo haproxy -c -f /etc/haproxy/haproxy.cfg
wc -l /etc/haproxy/haproxy.cfg   # 34 lines
```

### Deep Dive Q&A #5 — Why Put HAProxy in Front of 1 Backend & Multi-Backend Config

- **With 1 server (`lnx01-vault`):** HAProxy acts as a **health-checked reverse proxy / single entry point** (common in production to gain live health checks + metrics immediately and scale out later without changing DNS or clients).
- **Adding a 2nd server for true round-robin load balancing** requires only one extra `server` line inside the same `backend` block:

```text
backend corp_app_back
    balance roundrobin
    option httpchk GET /
    server app01 10.10.20.10:8080 check
    server app02 10.10.20.15:8080 check
```

*(Supports `weight 2` for sending 2× traffic to a larger server, or `backup` for passive failover only when all active servers are `DOWN`.)*

### 2. Problem We Ran Into #2 (Intentional Layer 3 SELinux Break-Test) — SELinux Blocked Port `8404`

Opened `8080/tcp` and `8404/tcp` in `firewalld` and attempted to start HAProxy:

```bash
sudo firewall-cmd --permanent --add-port=8080/tcp
sudo firewall-cmd --permanent --add-port=8404/tcp
sudo firewall-cmd --reload
sudo systemctl enable --now haproxy
```

`ExecStartPre` (syntax check) **passed**, but `ExecStart` **failed** (`status=1/FAILURE`).

Inspected `journalctl` and the SELinux audit log (`ausearch`):

```bash
sudo journalctl -u haproxy -n 10 --no-pager
sudo ausearch -m avc -ts recent
```

Exact logs captured:

```text
# journalctl:
[ALERT] (3664) : Binding [/etc/haproxy/haproxy.cfg:31] for proxy stats: protocol tcpv4: cannot bind socket (Permission denied) for [0.0.0.0:8404].

# ausearch -m avc -ts recent:
type=AVC msg=audit(1798250293.118:811): avc:  denied  { name_bind } for  pid=3664 comm="haproxy" src=8404 scontext=system_u:system_r:haproxy_t:s0 tcontext=system_u:object_r:unreserved_port_t:s0 tclass=tcp_socket permissive=0
```

#### Critical SELinux Port-Label Rule Explained (`8080` vs. `8404`)

- **`scontext=system_u:system_r:haproxy_t:s0`:** Source process (`haproxy`).
- **`tcontext=system_u:object_r:unreserved_port_t:s0`:** Target port (`8404`).
- **`permissive=0`:** SELinux is in **`Enforcing`** mode, actively blocking `name_bind`.
- **Why port `8080` worked while port `8404` failed:**
  - In RHEL's default SELinux policy, **`http_port_t`** covers standard HTTP ports (`80, 81, 443, 488, 8008, 8009, 8443, 9000`) — **`8080` is NOT `http_port_t`**; it is pre-labeled **`http_cache_port_t`**, which `haproxy_t` is permitted to bind and connect to.
  - Port **`8404`** is not in `http_port_t` or `http_cache_port_t` — it falls under generic **`unreserved_port_t`**, which `haproxy_t` is strictly denied from binding.

### 3. Clean SELinux Fix (`semanage`) & Full Verification

Instead of disabling SELinux (`setenforce 0`), permanently labeled TCP `8404` as `http_port_t`:

```bash
sudo semanage port -l | grep http_port_t
sudo semanage port -a -t http_port_t -p tcp 8404
sudo systemctl start haproxy
sudo systemctl status haproxy --no-pager
getenforce   # Enforcing
```

### Deep Dive Q&A #6 — Verifying `:8080` vs. `:8404/stats`, Vaultwarden HTTPS Requirement & HAProxy UIs

- **`http://10.10.20.11:8404/stats`:** Loaded HAProxy's built-in live stats dashboard (`HAProxy 3.0.5`), showing:
  - `corp_http_front` → `OPEN`
  - `corp_app_back` → `lnx01-vault` → **`UP`** · **`L7OK/200 in 1ms`** (Layer-7 HTTP health check passed in 1 millisecond).
- **`http://10.10.20.11:8080`:** Reached Vaultwarden on `lnx01` through HAProxy and displayed:
  > *"Vaultwarden: You are not using a secure context which is required for the Subtle Crypto API to work. You need to enable HTTPS!"*
  - **Why this confirms end-to-end success:** Traffic traversed `debian-sysadmin` → WireGuard → `rhel01:8080` (HAProxy) → `lnx01:8080` (Vaultwarden). Modern browsers require HTTPS for the `Subtle Crypto API` used by Vaultwarden's client-side zero-knowledge encryption — which `proxy01` (`ca01` TLS at `https://vault.corp.slolearn.com`) provides in the next build.
- **HAProxy UI Options:** Open-source HAProxy ships `/stats` (plus `/stats;csv` and `/stats;json`). In production, teams manage `haproxy.cfg` via Git/Ansible and scrape metrics into **Prometheus + Grafana** (Layer 4); commercial **HAProxy Enterprise / Fusion** or third-party **ROXY-WI** provide full GUIs.

---

## 8. Snapshot, Snapshot Listing & Graceful Hub-and-Spoke Shutdown

From **`debian-sysadmin`**:

```bash
# 1. Snapshot rhel01 (VM 102) & list Proxmox snapshots
ssh gcp-pve "sudo qm snapshot 102 rhel01-ready --description 'RHEL 10.3 AD+CA+LVM/XFS+Cockpit+HAProxy+SELinux Enforcing'"
ssh gcp-pve "sudo qm listsnapshot 102"

# 2. Shutdown Azure FIRST (while GCP fw01 WireGuard Hub is still online)
ssh azure-host 'powershell -NoProfile -Command "Stop-VM -Name ca01, dc02"'
# Wait ~20s
ssh azure-host 'powershell -NoProfile -Command "Stop-VM -Name dc01, fw02"'
# Wait ~30s
az vm deallocate -g RG-MULTICLOUD-LAB -n win-server-2025 --no-wait

# 3. Shutdown GCP SECOND (fw01 VM 100 LAST)
ssh gcp-pve "sudo qm shutdown 102 && sudo qm shutdown 101 && sudo qm shutdown 100"
# Wait ~30s
gcloud compute instances stop proxmox-cluster-1 --zone=europe-west3-c

# 4. Tear down WireGuard & verify $0/hr stopped state
sudo wg-quick down wg0
lab-status
```

---

## 9. Complete Command Reference (Every Command Explained)

| Command | What It Does |
| :--- | :--- |
| `sudo chmod +w /etc/sudoers.d/linux-ssh-admins` & `sudo chmod 440 ...` | Temporarily makes a read-only sudoers file writable for editing, then restores mandatory `440` permissions |
| `sudo visudo -c` | Validates `/etc/sudoers` and all `/etc/sudoers.d/*` drop-in files for syntax errors |
| `sudo pvcreate /dev/sdb` | Initializes raw disk `/dev/sdb` as an LVM Physical Volume (PV) |
| `sudo vgcreate vg_data /dev/sdb` | Creates Volume Group `vg_data` backed by `/dev/sdb` |
| `sudo lvcreate -L 3G -n lv_appdata vg_data` | Carves a 3 GB Logical Volume (`lv_appdata`) out of `vg_data` |
| `sudo mkfs.xfs /dev/vg_data/lv_appdata` | Formats the Logical Volume with RHEL's default XFS filesystem |
| `sudo blkid /dev/vg_data/lv_appdata` | Prints the persistent filesystem UUID used in `/etc/fstab` |
| `sudo systemctl daemon-reload && sudo mount -a` | Reloads systemd mount units and mounts all `/etc/fstab` entries to verify zero syntax errors |
| `sudo lvextend -r -l +100%FREE /dev/vg_data/lv_appdata` | Extends `lv_appdata` to 100% of free VG space and (`-r`) runs `xfs_growfs` online with zero downtime |
| `sudo systemctl enable --now cockpit.socket` | Enables Cockpit (`:9090`) via systemd socket activation (0 MB RAM until accessed) |
| `sudo firewall-cmd --permanent --add-service=cockpit && sudo firewall-cmd --reload` | Permanently allows Cockpit through RHEL `firewalld` and applies immediately |
| `sudo haproxy -c -f /etc/haproxy/haproxy.cfg` | Validates HAProxy config syntax (HAProxy 3.x stays silent on exit 0) |
| `sudo ausearch -m avc -ts recent` | Searches the Linux audit log for recent SELinux AVC access denials |
| `sudo semanage port -a -t http_port_t -p tcp 8404` | Permanently labels TCP port `8404` as `http_port_t` in SELinux policy so HAProxy can bind it while `Enforcing` |
| `ssh gcp-pve "sudo qm listsnapshot 102"` | Lists all Proxmox snapshots for VM `102` (`rhel01`) |

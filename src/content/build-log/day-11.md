---
title: "Finishing client01 (DHCP Relay, AD Join, GPO, ABE), Inter-Cloud WireGuard S2S Mesh & Operations Playbook"
day: 11
date: "2026-12-24"
author: "Marko Spasovski"
environment: "win-server-2025 (Azure Poland Central — Hyper-V), dc01, dc02, fw02, fs01, client01, proxmox-cluster-1 (GCP — Proxmox VE), fw01 & debian-sysadmin"
host: "Azure Standard_E4s_v3 (4 vCPU · 32 GB RAM · 256 GB Std SSD) + GCP n2-standard-8 (8 vCPU · 32 GB RAM · 100 GB Balanced PD) + Local Debian 13 VM"
note: "Completed `client01` on Azure VLAN 30 (DHCP Relay lease, fixed missing `003 Router` DHCP Failover option replication, domain join via `sysdm.cpl`, `GPO-User-Map-CorpShares` auto-mapping `S:`, verified ABE isolation for `marko` vs. `anastasija`) AND brought up the encrypted Inter-Cloud WireGuard S2S Mesh (`10.99.0.0/24`) linking `debian-sysadmin` ↔ GCP `fw01` Hub ↔ Azure `fw02` Spoke — reaching Azure `dc01:636` LDAPS and `win-server-2025:3389` RDP privately across clouds on the first try!"
layer: "Layer 2"
cloud: "Multi-Cloud"
summary: "Finished client01 on Azure VLAN 30 (DHCP Failover option replication fix, AD join, GPO S: drive mapping & ABE verification), brought up the Inter-Cloud WireGuard S2S Mesh (10.99.0.0/24) across GCP, Azure & debian-sysadmin, and documented the Master IP Schema & Operations Playbook."
tags:
  - "WireGuard S2S"
  - "Multi-Cloud"
  - "client01 & GPO"
  - "DHCP Failover"
  - "OPNsense 26.7"
  - "Operations Playbook"
---

## 1. Staggered Cold Boot & AD Replication `/Ade` vs. `/AdeP` Deep Dive (`8524` → `0 / 5`)

Booted `win-server-2025` in Azure Portal and started Hyper-V VMs in staggered Tier-0 order (`fw02` → `dc01` → `dc02` → `ca01`, `fs01`, `client01`).

### Problem We Ran Into #1 — `repadmin /replsummary` Stuck on Error `8524` After Running Only `/AdeP`
Running `repadmin /replsummary` on `dc01` reported 1 cached failure (`Source DSA: DC02` → `Destination DSA: DC01`) with:
```text
(8524) The DSA operation is unable to proceed because of a DNS lookup failure.
```
Running `repadmin /syncall /AdeP` did **not** clear the failure on `dc01`.

**Root Cause & Fix:**
* In `repadmin /syncall`, **`/P` switches the direction from Pull to Push** — it does **not** perform both in one command!
  * `repadmin /syncall /AdeP` pushed from `dc01` → `dc02` (clearing `dc02`'s inbound side), leaving `dc01`'s inbound failure from `Source DSA: DC02` cached.
  * Running **`repadmin /syncall /Ade`** (without `/P`) forced `dc01` to **pull** all 5 AD partitions from `dc02`.
* **Commands Executed on `dc01`:**
  ```powershell
  repadmin /syncall /Ade
  repadmin /syncall /AdeP
  repadmin /replsummary
  ```
* **Result:** Both `DC01` and `DC02` immediately converged to **`0 / 5`** and **`0 / 5`** (`0%` error)! ✅

---

## 2. Completing `client01` (Windows 11 Education — VLAN 30)

### 1. OOBE Local Account Setup (Skipping Microsoft Account)
* On the Windows 11 Education OOBE network screen, selected **"I don't have internet"** → **"Continue with limited setup"**.
* Created local administrator account **`localadmin`** *(never `Administrator`, which collides with the built-in Windows account, and avoids colliding with AD `CORP\marko` / `CORP\adm-marko`)*.

### 2. DHCP Relay Proof & Problem We Ran Into #2 — Missing Default Gateway (`Option 003 Router`)
Once at the desktop, `ipconfig /all` confirmed **`client01` automatically pulled `10.10.30.100/24`** via `fw02` `DHCRelay` from our `dc01`/`dc02` 50/50 DHCP Failover pool!
* **Symptom:** `nslookup corp.slolearn.com`, `Test-NetConnection` (`389`, `636`, `445`), and `ping 1.1.1.1` **all failed** (and remember: ICMP `ping` to `10.10.10.10`/`10.10.10.11`/`10.10.20.66` stays intentionally blocked by `fw02` Default-Deny!).
* **Root Cause Found (`ipconfig /all`):** **Default Gateway was completely missing** on `client01`'s DHCP lease! Without `Option 003 Router` (`10.10.30.1`), `client01` had zero Layer 3 route off `10.10.30.0/24`.
* **Real-World Windows DHCP Failover Lesson:** Windows Server DHCP Failover automatically replicates **active leases** in real time, **NOT Scope Options** (`003 Router`, `006 DNS Servers`, `015 DNS Domain Name`)! Whenever you add or edit Scope Options on `dc01`, you must manually trigger **Replicate Scope** so `dc02` serves identical options in 50/50 Load Balance mode.

**Fix on `dc01` (`Tools → DHCP`):**
1. Expanded `dc01.corp.slolearn.com` → **IPv4** → **`Scope [10.10.30.0] VLAN30-Workstations`** → **Scope Options**.
2. Configured/verified all 3 Scope Options:
   * **`003 Router`:** `10.10.30.1`
   * **`006 DNS Servers`:** `10.10.10.10`, `10.10.10.11`
   * **`015 DNS Domain Name`:** `corp.slolearn.com`
3. Right-clicked **`Scope [10.10.30.0] VLAN30-Workstations`** → clicked **`Replicate Scope`** → **OK** *(synced options to `dc02`)*.

**Renewed Lease & Verified on `client01` (PowerShell):**
```powershell
ipconfig /release
ipconfig /renew
ipconfig /all
nslookup corp.slolearn.com
Test-NetConnection -ComputerName 10.10.10.10 -Port 389
Test-NetConnection -ComputerName 10.10.10.10 -Port 636
Test-NetConnection -ComputerName 10.10.20.66 -Port 445
ping -n 2 1.1.1.1
```
* Confirmed **Default Gateway: `10.10.30.1`**, DNS resolved `10.10.10.10`/`10.10.10.11`, all 3 TCP port tests returned **`TcpTestSucceeded : True`**, and internet NAT (`1.1.1.1`) succeeded! ✅

### 3. Rename & Domain Join via Classic `sysdm.cpl` GUI
*(Using `sysdm.cpl` renames AND domain-joins in a single reboot without triggering Windows 11 Settings' Entra ID flow.)*
1. Pressed **`Win + R`** → **`sysdm.cpl`** → **Computer Name** tab → **Change...**.
2. Set Computer name to **`client01`**, selected **Domain:** **`corp.slolearn.com`** → **OK** → authenticated with **`CORP\adm-marko`** → rebooted cleanly.
3. On **`dc01` ADUC**, moved **`CLIENT01`** from the default `Computers` container into **`Corp → Computers → Workstations`**.

### 4. Auto-Mapped DFS Drive GPO (`GPO-User-Map-CorpShares`) on `dc01` (`GPMC`)
1. Opened **Tools → Group Policy Management (`gpmc.msc`)** on `dc01`.
2. Right-clicked **`Corp → Users`** *(Drive Maps is a **User Configuration** policy — linking to `Corp → Users` targets standard users `marko` and `anastasija` without affecting `adm-marko` in `Corp → Admins`)* → **Create a GPO in this domain, and Link it here...** → named **`GPO-User-Map-CorpShares`**.
3. Edited **`GPO-User-Map-CorpShares`** → **`User Configuration → Preferences → Windows Settings → Drive Maps → New → Mapped Drive`**:
   * **Action:** **`Update`** *(best practice: creates if missing, updates if changed)*
   * **Location:** **`\\corp.slolearn.com\Shares`**
   * **Reconnect:** ✅ Checked
   * **Label as:** **`Corp Shares`**
   * **Drive Letter:** **`Use:` → `S`** → **OK**.

### 5. Verified Multi-User ABE Isolation, VSS Scope & RSAT/Tiering Concepts
* Signed into **`client01`** as **`CORP\marko`** (`GG-IT`) and **`CORP\anastasija`** (`GG-HR`):
  * **`S:` (`Corp Shares`)** auto-mapped via GPO for both users!
  * **DFS ABE verified end-to-end:** `marko` saw **`IT`** + **`Public`** (no `HR`); `anastasija` saw **`HR`** + **`Public`** (no `IT`). ✅
* **VSS Previous Versions Scope Clarified:**
  * VSS snapshots at the **NTFS volume block level** (`C:` on `fs01`), capturing file/folder contents **and** their historical NTFS ACLs (so unauthorized users still cannot view hidden folders in Previous Versions).
  * Restoring/copying a file restores **content** (inheriting current NTFS ACLs & live FSRM file screens), and **never** rolls back server-side SMB Share permissions (Registry), DFS/ABE config, FSRM rules, or AD GPOs.
* **RSAT & Tiered Admin Security Note (`client01`):**
  * Can launch RSAT snap-ins as another user via `Shift + Right-click → Run as different user` or CLI (`runas /user:CORP\adm-marko "mmc dsa.msc"`), **but** in production Tiered Admin models even `Run as different user` places Tier-0 credentials into Tier-2 `LSASS` memory — enterprises use a dedicated **PAW** or delegated Tier-2 helpdesk accounts.
  * Started installing `Rsat.ActiveDirectory.DS-LDS.Tools`, which queued behind first-boot Windows 11 Updates (`TiWorker` / DISM) for 10+ minutes — skipped/cancelled to avoid burning Azure credits since `dc01` already hosts full GUI ADUC/DNS/DHCP/GPMC + `RSAT-ADCS`.
* **Checkpoint:** Took Hyper-V Checkpoint of `client01` → **`client01-domain-joined-verified`**. ✅

---

## 3. Inter-Cloud WireGuard Site-to-Site Mesh (`10.99.0.0/24`)

Designed a **Hub-and-Spoke** encrypted WireGuard overlay (`MTU = 1380` to fit cleanly inside GCP `ens4`'s `1460` MTU) where **only GCP (`fw01`) exposes UDP `51820`** — both Azure (`fw02`) and `debian-sysadmin` connect outbound with `PersistentKeepalive = 25`, requiring zero inbound public ports on Azure or the local workstation.

### 1. GCP Ingress: VPC Firewall Rule + Persistent `proxmox-cluster-1` DNAT
1. Started **`proxmox-cluster-1`** in Google Cloud Console (`<GCP_PUBLIC_IP>`) and started VM **`100 (fw01)`** in Proxmox.
2. Created GCP VPC Firewall Rule (**VPC network → Firewall → Create firewall rule**):
   * **Name:** `allow-wireguard-51820` · **Direction:** `Ingress` · **Action:** `Allow`
   * **Source IPv4 ranges:** `0.0.0.0/0` *(WireGuard silently drops all unauthenticated packets with zero response)*
   * **Protocol & Port:** **`UDP 51820`**.
3. Added live + persistent **`iptables` DNAT** on `proxmox-cluster-1` (`ens4:51820` → `10.10.255.2:51820`) in `/etc/network/interfaces` under `vmbr0`:
   ```bash
   sudo iptables -t nat -A PREROUTING -i ens4 -p udp --dport 51820 -j DNAT --to-destination 10.10.255.2:51820
   ```
   Persisted inside `/etc/network/interfaces`:
   ```text
   auto vmbr0
   iface vmbr0 inet static
           address 10.10.255.1/30
           bridge-ports none
           bridge-stp off
           bridge-fd 0
           post-up   echo 1 > /proc/sys/net/ipv4/ip_forward
           post-up   iptables -t nat -A POSTROUTING -s '10.10.255.0/30' -o ens4 -j MASQUERADE
           post-down iptables -t nat -D POSTROUTING -s '10.10.255.0/30' -o ens4 -j MASQUERADE
           post-up   iptables -t nat -A PREROUTING -i ens4 -p udp --dport 51820 -j DNAT --to-destination 10.10.255.2:51820
           post-down iptables -t nat -D PREROUTING -i ens4 -p udp --dport 51820 -j DNAT --to-destination 10.10.255.2:51820
   ```

### 2. OPNsense 26.7 WireGuard Instances & Peers (`fw01` & `fw02`)
*(OPNsense 26.7 UI catches noted: flip the **`advanced mode`** toggle in the Edit Instance popup to reveal **`MTU`** (`1380`) and **`Disable routes`**; the **`Enable WireGuard`** checkbox lives directly on the main `VPN → WireGuard → Settings` page rather than a separate General tab; Peers can be linked directly to their Instance via the **`Instances`** dropdown inside the Peer popup!)*

* **`fw01` (GCP Hub — `VPN → WireGuard → Settings`):**
  * **Instance:** `wg0-gcp-hub` · Enabled ✅ · Listen Port **`51820`** · MTU **`1380`** · Tunnel Address **`10.99.0.1/24`** · `Disable routes` **unchecked** *(auto-creates kernel routes from Allowed IPs)*
  * **Peer 1 (`fw02-azure`):** Linked to `wg0-gcp-hub` · Public Key: `<FW02_PUBLIC_KEY>` · Allowed IPs: `10.99.0.3/32`, `10.10.10.0/24`, `10.10.20.64/26`, `10.10.30.0/24`, `10.10.253.0/30` · Endpoint/Keepalive blank
  * **Peer 2 (`debian-sysadmin`):** Linked to `wg0-gcp-hub` · Public Key: `<DEBIAN_PUBLIC_KEY>` · Allowed IPs: `10.99.0.10/32`
  * Checked **`Enable WireGuard` ✅** → **Apply**.

* **`fw02` (Azure Spoke — `VPN → WireGuard → Settings`):**
  * **Instance:** `wg0-azure-spoke` · Enabled ✅ · Listen Port `51820` · MTU **`1380`** · Tunnel Address **`10.99.0.3/24`** · `Disable routes` **unchecked**
  * **Peer 1 (`fw01-gcp-hub`):** Linked to `wg0-azure-spoke` · Public Key: `<FW01_PUBLIC_KEY>` · Allowed IPs: `10.99.0.0/24`, `10.10.20.0/26`, `10.10.50.0/24`, `10.10.20.128/26`, `10.10.40.0/24`, `10.10.255.0/30` · Endpoint: `<GCP_PUBLIC_IP>` · Port: `51820` · Keepalive: **`25`**
  * Checked **`Enable WireGuard` ✅** → **Apply**.

### 3. Clean WireGuard Key Generation & Config on `debian-sysadmin`
Stored keys cleanly inside root-only `/etc/wireguard/` (`700`) with `umask 077` so `private.key` is created `600` from millisecond zero, then deleted the duplicate `private.key` after embedding it into `wg0.conf`:
```bash
sudo apt update && sudo apt install -y wireguard-tools
sudo mkdir -p /etc/wireguard
sudo chmod 700 /etc/wireguard
sudo sh -c 'umask 077; wg genkey | tee /etc/wireguard/private.key | wg pubkey > /etc/wireguard/public.key'
sudo cat /etc/wireguard/public.key
```
Created `/etc/wireguard/wg0.conf` (`chmod 600`):
```ini
[Interface]
Address = 10.99.0.10/24
PrivateKey = <PRIVATE_KEY>
MTU = 1380

[Peer]
PublicKey = <FW01_PUBLIC_KEY>
Endpoint = <GCP_PUBLIC_IP>:51820
AllowedIPs = 10.99.0.0/24, 10.10.0.0/16
PersistentKeepalive = 25
```
```bash
sudo chmod 600 /etc/wireguard/wg0.conf
sudo rm -f /etc/wireguard/private.key
```

### 4. Assigning `WG_MESH` Interfaces & Firewall Rules (`fw01` & `fw02`)
* **On BOTH `fw01` and `fw02`:**
  1. **Interfaces → Assignments:** Added Device **`wg0`** with Description **`WG_MESH`** → **Save**.
  2. **Interfaces → `[WG_MESH]`:** Checked **`Enable Interface` ✅**, kept **IPv4 Configuration Type = `None`** *(WireGuard already owns `10.99.0.x/24`)* → **Save → Apply**.
* **Firewall Rules Added** *(Source Port always **`any`** on every rule!)*:

| Firewall | Interface | Action / Dir / Proto | Source | Destination | Dest Port | Description |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **`fw01`** | `WAN` | `Pass · in · IPv4 UDP` | `any` | `WAN address` | `51820` | Allow WireGuard UDP 51820 |
| **`fw01`** | `WG_MESH` | `Pass · in · IPv4 any` | `10.99.0.10/32` | `any` | `any` | Allow `debian-sysadmin` over WireGuard |
| **`fw01`** | `WG_MESH` | `Pass · in · IPv4 ICMP` | `10.99.0.3/32` | `10.99.0.1/32` | `any` | Allow `fw02` WireGuard health ping |
| **`fw02`** | `WG_MESH` | `Pass · in · IPv4 any` | `10.99.0.10/32` | `any` | `any` | Allow `debian-sysadmin` over WireGuard |
| **`fw02`** | `WG_MESH` | `Pass · in · IPv4 ICMP` | `10.99.0.1/32` | `10.99.0.3/32` | `any` | Allow `fw01` WireGuard health ping |
| **`fw02`** | `WG_MESH` | `Pass · in · IPv4 TCP/UDP` | `10.10.20.0/26` | `VLAN10_Identity` | `AD_Core_Ports` | Allow GCP VLAN20 AD/LDAPS to Azure VLAN10 |

### 5. First-Try End-to-End Multi-Cloud Verification (Using Nmap `ncat`)
Installed Nmap's modern **`ncat`** (`sudo apt install -y ncat`, which registers `/bin/nc` via `update-alternatives`) and verified every hop from `debian-sysadmin`:
```bash
sudo wg-quick up wg0
sudo wg show
ping -c 3 10.99.0.1
ping -c 3 10.99.0.3
nc -zv 10.10.10.10 636
nc -zv 10.10.253.1 3389
```
**Verified Live Output:**
```text
interface: wg0
  public key: <DEBIAN_PUBLIC_KEY>
  private key: (hidden)
  listening port: 39045

peer: <FW01_PUBLIC_KEY>
  endpoint: <GCP_PUBLIC_IP>:51820
  allowed ips: 10.99.0.0/24, 10.10.0.0/16
  latest handshake: 3 seconds ago
  transfer: 124 B received, 180 B sent
  persistent keepalive: every 25 seconds

# 1 hop to GCP fw01 Hub (ttl=64):
64 bytes from 10.99.0.1: icmp_seq=1 ttl=64 time=84.4 ms (3/3, 0% loss)

# 2 hops through GCP fw01 Hub -> Azure fw02 Spoke (ttl=63!):
64 bytes from 10.99.0.3: icmp_seq=1 ttl=63 time=87.2 ms (3/3, 0% loss)

# Cross-cloud LDAPS :636 to Azure dc01:
Ncat: Connected to 10.10.10.10:636.

# Cross-cloud Private RDP :3389 to Azure win-server-2025:
Ncat: Connected to 10.10.253.1:3389.
```

---

## 4. Master IP Schema (`corp.slolearn.com` — Complete Reference)

### A. WireGuard Mesh & Cloud `/30` Transit Links
| Network / Link | CIDR & Mask | Node / Interface | IP Address | Status |
| :--- | :--- | :--- | :--- | :--- |
| **WireGuard S2S Mesh** *(MTU 1380 · UDP 51820 on GCP Hub)* | `10.99.0.0/24`<br>`255.255.255.0` | `fw01` (GCP Hub)<br>`fw03` (AWS Spoke)<br>`fw02` (Azure Spoke)<br>`debian-sysadmin` (Admin) | `10.99.0.1`<br>`10.99.0.2`<br>`10.99.0.3`<br>`10.99.0.10` | ✅<br>📋<br>✅<br>✅ |
| **GCP WAN Transit** (`vmbr0`) | `10.10.255.0/30`<br>`255.255.255.252` | `proxmox-cluster-1` host<br>`fw01` WAN (`vtnet0`) | `10.10.255.1`<br>`10.10.255.2` | ✅<br>✅ |
| **AWS WAN Transit** (`vmbr0`) | `10.10.254.0/30`<br>`255.255.255.252` | `proxmox-cluster-2` host<br>`fw03` WAN | `10.10.254.1`<br>`10.10.254.2` | 📋<br>📋 |
| **Azure WAN Transit** (`vSwitch-WAN`) | `10.10.253.0/30`<br>`255.255.255.252` | `win-server-2025` host<br>`fw02` WAN (`hn0`) | `10.10.253.1`<br>`10.10.253.2` | ✅<br>✅ |

### B. Corporate VLANs (`10.10.0.0/16` Supernet — Zero Overlap)
| VLAN | Zone & Tier | Cloud / GW | Subnet (CIDR & Mask) | Usable Range | Broadcast |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **10** | Identity & PKI *(Tier-0)* | Azure `fw02` (`10.10.10.1`) | `10.10.10.0/24` (`255.255.255.0`) | `.10.1 – .10.254` | `.10.255` |
| **20** | Core Linux *(Tier-1)* | GCP `fw01` (`10.10.20.1`) | `10.10.20.0/26` (`255.255.255.192`) | `.20.1 – .20.62` | `.20.63` |
| **20** | File Storage *(Tier-1)* | Azure `fw02` (`10.10.20.65`) | `10.10.20.64/26` (`255.255.255.192`) | `.20.65 – .20.126` | `.20.127` |
| **20** | DevOps/Apps/PBS *(Tier-1)* | AWS `fw03` (`10.10.20.129`) | `10.10.20.128/26` (`255.255.255.192`) | `.20.129 – .20.190` | `.20.191` |
| **30** | Workstations *(Tier-2)* | Azure `fw02` (`10.10.30.1`) | `10.10.30.0/24` (`255.255.255.0`) | `.30.1 – .30.254` *(DHCP `.100–.200`)* | `.30.255` |
| **40** | Security / SIEM *(Tier-1)* | AWS `fw03` (`10.10.40.1`) | `10.10.40.0/24` (`255.255.255.0`) | `.40.1 – .40.254` | `.40.255` |
| **50** | DMZ / Edge *(Edge)* | GCP `fw01` (`10.10.50.1`) | `10.10.50.0/24` (`255.255.255.0`) | `.50.1 – .50.254` | `.50.255` |

### C. Complete 17-VM IP Inventory
| Hostname | Cloud | VLAN | IP Address | Role / Services | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`fw01`** | GCP | Trunk | `.255.2` / `.20.1` / `.50.1` / `10.99.0.1` | OPNsense HQ Firewall, WireGuard Hub | ✅ Live |
| **`fw02`** | Azure | Trunk | `.253.2` / `.10.1` / `.20.65` / `.30.1` / `10.99.0.3` | OPNsense Azure Firewall, `DHCRelay`, WG Spoke | ✅ Live |
| **`dc01`** | Azure | 10 | `10.10.10.10/24` | Primary AD DS, DNS, DHCP, FSMO, LDAPS `:636` | ✅ Live |
| **`dc02`** | Azure | 10 | `10.10.10.11/24` | Secondary AD DS (Core), DNS, DHCP Failover, LDAPS | ✅ Live |
| **`ca01`** | Azure | 10 | `10.10.10.12/24` | Enterprise Root CA (`Corp-Slolearn-CA`, Core) | ✅ Live |
| **`fs01`** | Azure | 20 | `10.10.20.66/26` | SMB, AGDLP/NTFS, DFS `\\corp.slolearn.com\Shares`, ABE, FSRM, VSS | ✅ Live |
| **`client01`** | Azure | 30 | `10.10.30.100/24` *(DHCP)* | Win 11 Education, Domain-joined, GPO `S:` | ✅ Live |
| **`lnx01`** | GCP | 20 | `10.10.20.10/26` | Ubuntu 24.04 · AD-joined, Prometheus/Grafana, Vaultwarden | 📋 L3 |
| **`rhel01`** | GCP | 20 | `10.10.20.11/26` | RHEL 9/10 · AD-joined, SELinux, LVM+XFS, HAProxy, Cockpit | 📋 L3 |
| **`mail01`** | GCP | 20 | `10.10.20.12/26` | Ubuntu 24.04 · Postfix, Dovecot, Roundcube | 📋 L3 |
| **`proxy01`** | GCP | 50 | `10.10.50.10/24` | RHEL 9/10 · Nginx TLS (`ca01`), `auth_request`, ModSecurity WAF | 📋 L3 |
| **`fw03`** | AWS | Trunk | `.254.2` / `.40.1` / `.20.129` / `10.99.0.2` | OPNsense AWS Firewall, WG Spoke | 📋 L4 |
| **`pbs01`** | AWS | 20 | `10.10.20.140/26` | Proxmox Backup Server `:8007` | 📋 L4 |
| **`siem01`** | AWS | 40 | `10.10.40.10/24` | Wazuh SIEM `:1514/:1515` | 📋 L5 |
| **`sec01`** | AWS | 40 | `10.10.40.20/24` | Purple-team / Security scanner | 📋 L5 |
| **`dev01`** | AWS | 20 | `10.10.20.130/26` | Docker, Gitea CI/CD, k3s, ArgoCD | 📋 L6 |
| **`app01`** | AWS | 20 | `10.10.20.131/26` | C# / ASP.NET Core (Kerberos SSO, OIDC, LDAPS) | 📋 L6 |

---

## 5. Daily Operations Playbook (Start, Connect & Shutdown from `debian-sysadmin`)

### 1. Daily Startup Sequence
1. **GCP Console:** Start **`proxmox-cluster-1`** first *(hosts the `fw01` WireGuard Hub)*.
2. **Azure Portal:** Start **`win-server-2025`** *(when AD/Windows is needed)* — wait ~60s for Windows + Hyper-V to boot.
3. **Start `fw01` on GCP from `debian-sysadmin`** *(or enable **Options → Start at boot: Yes** on VM `100` in Proxmox)*:
   ```bash
   ssh gcp-pve "sudo qm start 100"
   ```
4. **Bring Up WireGuard on `debian-sysadmin`:**
   ```bash
   sudo wg-quick up wg0
   sudo wg show
   ping -c 2 10.99.0.1
   ```
5. **Connect Privately Over WireGuard:**

| Target | Access Method from `debian-sysadmin` |
| :--- | :--- |
| **GCP Proxmox VE UI** | Browser → **`https://10.10.255.1:8006`** *(SSH fallback: `ssh gcp-ui` → `https://localhost:8006`)* |
| **GCP `fw01` OPNsense UI** | Browser → **`https://10.99.0.1`** *(fallback: `https://localhost:8443`)* |
| **Azure `fw02` OPNsense UI** | Browser → **`https://10.99.0.3`** *(once `fw02` is booted)* |
| **Azure `win-server-2025` Host** | **Remmina RDP** → **`10.10.253.1`** (`azureadmin`) *(once `fw02` is booted)* |
| **GCP Proxmox SSH** | `ssh gcp-pve` *(or `ssh markospasovski@10.10.255.1`)* |
| **Future GCP Linux VMs (Layer 3)** | Direct SSH over WireGuard (e.g., `ssh marko@10.10.20.10` — no 2-hop ProxyJump required!) |

*(Hyper-V Automation Note: Set **`fw02` → Settings → Automatic Start Action → Always start this virtual machine automatically** so Azure boots `fw02` and establishes the WireGuard tunnel automatically before you even RDP to `10.10.253.1`, allowing public Azure RDP `3389` to stay closed permanently!)*

6. **Staggered Azure VM Boot Order (Hyper-V Manager):**
   `fw02` → `dc01` *(wait ~30s)* → `dc02` *(wait ~20s)* → `ca01`, `fs01`, `client01`.

### 2. Clean End-of-Day Shutdown Sequence
1. **Azure Hyper-V:** Right-click **`Shut Down...`** *(never hard Turn Off on DCs/CA!)* in reverse order: `client01`, `fs01`, `ca01` → `dc02` → `dc01` → `fw02`.
2. **Azure Portal:** **Stop (Deallocate)** `win-server-2025`.
3. **GCP Proxmox:** Gracefully shut down Linux VMs, then `ssh gcp-pve "sudo qm shutdown 100"`.
4. **GCP Console:** **Stop** `proxmox-cluster-1`.
5. **`debian-sysadmin`:** Tear down the WireGuard tunnel:
   ```bash
   sudo wg-quick down wg0
   ```

---

## 6. Complete Command Reference (Every Command Explained)

| Command | What It Does |
| :--- | :--- |
| `repadmin /syncall /Ade` | Forces **pull** AD replication across all 5 partitions (clears `Destination DSA = local DC` errors like `8524`) |
| `repadmin /syncall /AdeP` | Switches `syncall` to **push** mode (notifies partner DCs to pull from this DC; does NOT pull) |
| `ipconfig /release` & `ipconfig /renew` | Releases a stale DHCP lease and requests a fresh lease with updated Scope Options (`003 Router`, `006 DNS`) |
| `sysdm.cpl` | Launches classic Windows System Properties GUI (allows renaming + domain joining in a single reboot) |
| `runas /user:CORP\adm-marko "mmc dsa.msc"` | Launches RSAT ADUC MMC snap-in under an alternate credential from a standard user desktop |
| `sudo iptables -t nat -A PREROUTING -i ens4 -p udp --dport 51820 -j DNAT --to-destination 10.10.255.2:51820` | Forwards inbound GCP WireGuard `UDP 51820` packets from `proxmox-cluster-1` (`ens4`) to `fw01` WAN (`10.10.255.2`) |
| `sudo sh -c 'umask 077; wg genkey \| tee /etc/wireguard/private.key \| wg pubkey > /etc/wireguard/public.key'` | Generates a WireGuard keypair inside `/etc/wireguard/` with strict `600` permissions from creation |
| `sudo wg-quick up wg0` / `sudo wg-quick down wg0` | Brings up or tears down the WireGuard tunnel and its split-tunnel routes (`10.99.0.0/24`, `10.10.0.0/16`) |
| `sudo wg show` | Displays active WireGuard peers, latest cryptographic handshake timestamp, endpoint, and RX/TX bytes |
| `sudo apt install -y ncat` | Installs the Nmap Project's modern `ncat` tool (also registers `/bin/nc` via `update-alternatives`) |
| `nc -zv 10.10.10.10 636` & `nc -zv 10.10.253.1 3389` | Zero-I/O TCP port probes verifying cross-cloud reachability to Azure `dc01` LDAPS and `win-server-2025` RDP |
| `ssh gcp-pve "sudo qm start 100"` / `"sudo qm shutdown 100"` | Starts or gracefully shuts down `fw01` (VM `100`) on GCP Proxmox from `debian-sysadmin` CLI |

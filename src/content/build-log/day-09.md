---
title: "Active Directory Core (dc01 & dc02), DNS, DHCP Failover, AGDLP & Real-World AD Replication Troubleshooting"
day: 9
date: "2026-12-22"
author: "Marko Spasovski"
environment: "win-server-2025 (Azure Poland Central \u2014 Hyper-V), dc01 & dc02"
host: "Azure Standard_E4s_v3 (4 vCPU \u00b7 32 GB RAM \u00b7 256 GB Std SSD)"
note: "Huge milestone \u2014 built a full redundant dual-DC Active Directory forest (`corp.slolearn.com`) with AD-integrated DNS, Reverse Lookup Zones, enterprise OU/AGDLP structure, DHCP + 50/50 Load-Balance Failover, and solved two real-world troubleshooting incidents (`fw02` Floating rules blocking `OPT1`, and `dc02` AD replication errors `58` / `1722` / `1908` caused by missing IPv4 DNS on `InterfaceIndex 6`)."
layer: "Layer 2"
cloud: "Azure"
summary: "Stood up dual-DC forest corp.slolearn.com with AD-integrated DNS, Reverse Zones, AGDLP OUs, 50/50 DHCP Failover, and fixed AD replication errors 58/1722/1908 caused by missing IPv4 DNS on InterfaceIndex 6."
tags:
  - "Active Directory"
  - "DNS"
  - "DHCP Failover"
  - "AGDLP"
  - "Windows Server 2025"
  - "AD Replication"
---

## 1. Architecture Decisions: GUI vs. Server Core & Resource Budget

Before building the Domain Controllers, we locked in the enterprise-grade design for Azure Layer 2:

* **`dc01` → Windows Server 2025 Standard (Desktop Experience / GUI) · `3 GB` static RAM:**
  * Chosen so we can learn AD DS promotion, **Active Directory Users and Computers (`ADUC`)**, **DNS Manager**, **DHCP Manager**, and **Group Policy Management (`GPMC`)** visually for the first time.
* **`dc02` & `ca01` → Windows Server 2025 Standard (Server Core) · `2 GB` static RAM each:**
  * Gives real enterprise experience deploying headless Server Core (`sconfig` + PowerShell) and managing Tier-0 servers remotely via RSAT GUI tools.
* **Hyper-V Resource Budget on `Standard_E4s_v3` (`4 vCPU · 32 GB RAM`):**
  * **RAM:** `fw02` (3) + `dc01` (3) + `dc02` (2) + `ca01` (2) + `fs01` (4) + `client01` (4) = **`18 GB` VMs** + `~4 GB` host = **`22 GB / 32 GB`** (10 GB free headroom).
  * **vCPU:** `2 vCPU` per VM (`12` assigned across `4` host vCPUs = **3:1 overcommit**, completely normal in Hyper-V because idle lab VMs sit at 1–5% CPU). Installed max **2 Windows VMs in parallel** to keep disk/CPU responsive during Windows Setup.
  * **Dynamic Memory:** Disabled (**Static RAM**) on both DCs — enterprise best practice so AD's `ntds.dit` database has stable dedicated memory.

---

## 2. Creating `dc01` & `dc02` in Hyper-V Manager

Both VMs were created in **Hyper-V Manager** (GUI) and installed in parallel from `C:\ISOs\` (Windows Server 2025 Standard ISO):

| Setting | **`dc01`** (Primary DC) | **`dc02`** (Secondary DC) |
| :--- | :--- | :--- |
| **VM Name & Location** | `dc01` (`C:\HyperV\VMs`) | `dc02` (`C:\HyperV\VMs`) |
| **Generation** | **Generation 2** (UEFI) | **Generation 2** (UEFI) |
| **Secure Boot** | **Enabled ✅** *(natively supported by Win Server 2025)* | **Enabled ✅** |
| **Startup RAM** | **`3072 MB`** *(Dynamic Memory unchecked)* | **`2048 MB`** *(Dynamic Memory unchecked)* |
| **vCPU** | **`2`** | **`2`** |
| **Virtual Switch** | **`vSwitch-Lab`** | **`vSwitch-Lab`** |
| **VLAN Identification** | **Access Mode → VLAN ID `10`** *(set directly in Hyper-V GUI)* | **Access Mode → VLAN ID `10`** |
| **Virtual Hard Disk** | `C:\HyperV\VHDs\dc01.vhdx` (**`32 GB`**) | `C:\HyperV\VHDs\dc02.vhdx` (**`32 GB`**) |
| **Windows Edition Selected** | **Windows Server 2025 Standard (Desktop Experience)** | **Windows Server 2025 Standard** *(Server Core)* |

*(Tip: To send Ctrl+Alt+Del inside Hyper-V VM Connect, click the **Ctrl+Alt+Delete** toolbar button or press **`Ctrl + Alt + End`**.)*

---

## 3. `dc01` Initial Network Config & Troubleshooting VLAN 10 Blocked on `fw02`

### 1. Configured Static IP on `dc01` (`Win + R` → `ncpa.cpl`)
Right-clicked **Ethernet** → **Properties** → **Internet Protocol Version 4 (TCP/IPv4)**:
* **IP address:** `10.10.10.10`
* **Subnet mask:** `255.255.255.0` (`/24`)
* **Default gateway:** `10.10.10.1` (`fw02` VLAN 10 SVI)
* **Preferred DNS:** `10.10.10.1` *(temporary until AD DS + DNS was installed)*

### 2. Problem We Ran Into #1 — `ping 1.1.1.1` & `nslookup google.com` Both Failed on `dc01`
Testing VLAN 10 → `fw02` → `AzureLabNAT` failed completely (`ping 1.1.1.1` and `nslookup google.com` both timed out).

**Systematic Layer 2 → Layer 3 Diagnostics:**
1. **Checked Layer 2 ARP on `dc01`:**
   ```powershell
   ipconfig
   ping -n 2 1.1.1.1
   arp -a
   ```
   * `arp -a` **showed `10.10.10.1` resolved to MAC `00-15-5d-00-04-02`** (`fw02`'s `vSwitch-Lab` trunk NIC!).
   * **Proved Layer 2 VLAN 10 tagging was 100% working!**
2. **Checked Hyper-V VLAN assignments on `win-server-2025`:**
   ```powershell
   Get-VMNetworkAdapterVlan
   ```
   ```text
   VMName VMNetworkAdapterName Mode     VlanList
   ------ -------------------- ----     --------
   dc01   Network Adapter      Access   10
   dc02   Network Adapter      Access   10
   fw02   Network Adapter      Untagged
   fw02   Network Adapter      Trunk    0,10,20,30
   ```
3. **Checked OPNsense `fw02` Live View (`Firewall → Log Files → Live View`):**
   ```text
   OPT1 | In  | 2026-12-22T21:25:10 | UDP | 0.0.0.0:68         | 255.255.255.255:67 | block | Default deny / state violation rule
   WAN  | Out | 2026-12-22T21:24:50 | UDP | 10.10.253.2:123    | 194.146.251.102:123| pass  | let out anything from firewall host itself
   OPT1 | In  | 2026-12-22T21:24:49 | TCP | 10.10.10.10:59567  | 10.10.10.1:53      | block | Default deny / state violation rule
   ```
   * *(Bonus confirmation: the `0.0.0.0:68 -> 255.255.255.255:67` DHCP broadcast on `OPT1` was `dc02` sitting on VLAN 10, proving `dc02`'s VLAN 10 tagging also worked!)*
4. **Root Cause & Fix on `fw02`:**
   * Opened **Firewall → Rules**, edited both Floating rules (`Allow DNS to fw02` and `Allow Internet Only`), verified:
     * **Interface:** `OPT1`, `OPT2`, `OPT3` selected (`3` interfaces)
     * **Direction:** `in`
     * **Quick:** **Checked ✅**
   * Clicked **Save** on both rules and clicked **`Apply`** at the bottom of the Firewall Rules page!
5. **Verified:** Re-ran `ping 1.1.1.1` and `nslookup google.com` on `dc01` → **both passed immediately!** ✅

### 3. Renamed `dc01` & Rebooted
* Opened **Server Manager → Local Server → Computer name → Change...** → renamed to **`dc01`** → **Restart Now**.
* *(Rule: Always rename a Domain Controller **before** installing AD DS!)*

---

## 4. Promoting `dc01` to Primary Domain Controller (`corp.slolearn.com`)

### 1. Installed Server Roles (**Server Manager → Manage → Add Roles and Features**)
* Installation Type: **Role-based or feature-based installation** → Target: `dc01` (`10.10.10.10`).
* **Server Roles checked** *(clicked **Add Features** on each popup to auto-include management tools)*:
  1. **Active Directory Domain Services**
  2. **DNS Server**
  3. **DHCP Server**
* **Features page:** Left untouched *(nothing extra needed — `ADUC`, `DNS`, `DHCP`, and `GPMC` were already auto-selected)* → **Install**.

### 2. AD DS Configuration Wizard (Every Screen & Decision Explained)
Clicked the **yellow Flag (Notifications)** icon in Server Manager → **Promote this server to a domain controller**:

1. **Deployment Configuration:**
   * Selected **Add a new forest** → Root domain name: **`corp.slolearn.com`**.
   * *Why both Forest and Domain are named `corp.slolearn.com`:* A Forest is the top-level security boundary (shared AD Schema, Global Catalog, automatic trusts) and is always named after its first domain (Forest Root Domain). Single-forest, single-domain is Microsoft's modern enterprise best practice — departments are organized with **OUs**, not extra child domains.
2. **Domain Controller Options:**
   * Forest functional level: **Windows Server 2025**
   * Domain functional level: **Windows Server 2025**
   * Capabilities: **DNS Server ✅**, **Global Catalog (GC) ✅**, **RODC** *(unchecked — primary DC must be writable; RODCs are only for physically insecure remote branches)*
   * Set a strong **DSRM (Directory Services Restore Mode)** password.
3. **DNS Options:**
   * Left **Create DNS delegation** **unchecked** (ignored yellow warning *"A delegation for this DNS server cannot be created"*).
   * *Why:* DNS Delegation tells an existing internal parent DNS server (like BIND/Infoblox hosting `slolearn.com`) to forward `*.corp.slolearn.com` queries to `dc01`. Since `dc01` is our very first internal DNS server and `corp.slolearn.com` is internal-only, leaving it unchecked is 100% expected.
4. **Additional Options:**
   * NetBIOS domain name auto-filled **`CORP`** → kept **`CORP`**.
   * *What NetBIOS is:* Legacy 1980s/90s flat max-15-character Windows naming system kept for backward compatibility and the `CORP\Administrator` login format. *(In hardened networks we keep the AD NetBIOS name, but later disable NetBIOS over TCP/IP broadcasting to block Responder credential-relay attacks.)*
5. **Paths (Kept Defaults):**
   * **Database & Log files folder:** `C:\Windows\NTDS` *(stores **`ntds.dit`** — the single ESE database file holding every user, group, computer, OU, and password hash in the company! Tier-0 crown jewel.)*
   * **SYSVOL folder:** `C:\Windows\SYSVOL` *(stores Group Policy Objects and logon scripts, replicated across all DCs).*
6. **Prerequisites Check:**
   * Green banner **"All prerequisite checks passed successfully"** appeared (yellow DNS delegation warning safely ignored) → clicked **Install**.
   * `dc01` automatically rebooted and came up as **`CORP\Administrator`**. ✅

---

## 5. Configuring DNS & DHCP on `dc01`

### 1. DNS Forwarder (**Tools → DNS**)
* Right-clicked **`DC01`** → **Properties** → **Forwarders** tab → confirmed **`10.10.10.1`** (`fw02` Unbound DNS).
* *Why `10.10.10.1` instead of `1.1.1.1`:* Enterprise best practice — `fw02` already allows port `53` to `This Firewall`. When we later harden outbound Internet rules to TCP `80/443` + UDP `123` only (blocking direct outbound port `53`), forwarding via `10.10.10.1` keeps working cleanly.
* *UI Quirk Noted:* Forwarder showed `<Unable to resolve>` alongside green **`Validated: OK`** — 100% normal because `10.10.10.1` answered DNS properly; it just has no reverse `PTR` record yet.

### 2. AD-Integrated Reverse Lookup Zones (**Tools → DNS**)
Right-clicked **Reverse Lookup Zones** → **New Zone...** → **Primary zone** *(Store in Active Directory ✅)* → **To all DNS servers in this domain** → **IPv4 Reverse Lookup Zone** → **Allow only secure dynamic updates**:
* Created **`10.10.10.in-addr.arpa`** (VLAN 10 — Identity & PKI)
* Created **`10.10.20.in-addr.arpa`** (VLAN 20 — Servers & Storage)
* Created **`10.10.30.in-addr.arpa`** (VLAN 30 — Workstations)
* Ran `ipconfig /registerdns` on `dc01` to immediately register `10.10.10.10` → `dc01.corp.slolearn.com`.

### 3. DNS Platforms & Record Types Learned
| Record | Job | Lab Usage |
| :--- | :--- | :--- |
| **`A` / `AAAA`** | Name → IP | `dc01.corp.slolearn.com` → `10.10.10.10` |
| **`PTR`** | IP → Name *(Reverse Lookup)* | `10.10.10.10` → `dc01.corp.slolearn.com` (Kerberos, `mail01`, `siem01`) |
| **`SRV`** | **Service Discovery** *(Critical for AD)* | How `client01` & `lnx01` locate DCs (`_ldap._tcp`, `_kerberos._tcp`) |
| **`CNAME`** | Alias (Name → Name) | `grafana.corp.slolearn.com` → `proxy01.corp.slolearn.com` |
| **`MX` / `TXT`** | Mail routing & SPF/DKIM/DMARC | Routes email to `mail01` and prevents spoofing |

*(DNS platforms covered: **BIND9**, **Unbound** on OPNsense, **CoreDNS** in Kubernetes, **Microsoft DNS** on Windows Server, and **Infoblox** enterprise DDI appliances.)*

### 4. DHCP Authorization & VLAN 30 Workstations Scope (**Tools → DHCP**)
1. Clicked **Server Manager → yellow Flag → Complete DHCP configuration → Commit** *(authorizes `dc01` in Active Directory so it is permitted to hand out leases)*.
2. Opened **Tools → DHCP** → `dc01.corp.slolearn.com` → **IPv4** → **New Scope...**:
   * **Name:** `VLAN30-Workstations`
   * **Range:** `10.10.30.100` – `10.10.30.200` (Length `/24`, Mask `255.255.255.0`)
   * **Lease Duration:** Default (8 days)
   * **Option `003 Router` (Gateway):** `10.10.30.1` (`fw02`)
   * **Option `015 Domain Name`:** `corp.slolearn.com`
   * **Option `006 DNS Servers`:** `10.10.10.10` *(updated to include `10.10.10.11` after `dc02` came online)*
   * **Activated Scope:** **Yes** ✅
   * *(Enterprise Architecture: `fw02` will run **DHCP Relay** on VLAN 30 to convert `client01`'s L2 DHCP broadcasts into unicast `UDP 67` packets forwarded to `dc01` & `dc02` on VLAN 10.)*

---

## 6. Enterprise AD Structure: OUs, Users, Service Accounts & AGDLP (**Tools → ADUC**)

### 1. Organizational Unit (OU) Hierarchy
*(OUs act like folders for clean organization and targeted Group Policy Objects — protect from accidental deletion kept checked on all OUs.)*
```text
corp.slolearn.com
 └── Corp
      ├── Admins
      ├── Users
      ├── Groups
      ├── ServiceAccounts
      └── Computers
           ├── Servers
           └── Workstations
```

### 2. Accounts Created
| OU | Account | Configuration & Role |
| :--- | :--- | :--- |
| `Corp → Admins` | **`adm-marko`** | Member of **`Domain Admins`** — dedicated admin account (avoids daily use of built-in `Administrator`) |
| `Corp → Users` | **`marko`** | Standard IT user (no admin rights) |
| `Corp → Users` | **`ana`** | Standard HR user (used to prove NTFS/ABE share isolation on `fs01`) |
| `Corp → ServiceAccounts` | **`svc-ldap-bind`** | First name `svc-ldap-bind`, blank Last name; **User cannot change password ✅**, **Password never expires ✅**, plain Domain User (**zero admin rights** — used for LDAPS `:636` binds from Linux/Nginx/Mail/Wazuh) |

### 3. AGDLP Security Groups Created (Inside `Corp → Groups`)
**AGDLP** = **A**ccount → **G**lobal Group (`GG-`, *WHO they are*) → **D**omain **L**ocal Group (`DL-`, *WHAT resource & permission*) → **P**ermission.

* **Global Security Groups (`Scope: Global`, `Type: Security`):**
  * **`GG-IT`** → member: `marko`
  * **`GG-HR`** → member: `ana`
  * **`GG-Security`** → member: `marko`
  * **`Linux-SSH-Admins`** → members: `adm-marko`, `marko`
* **Domain Local Security Groups (`Scope: Domain local`, `Type: Security`):**
  * **`DL-Share-IT-RW`** → member: `GG-IT`
  * **`DL-Share-HR-RW`** → member: `GG-HR`
  * **`DL-Share-Public-RW`** → members: `GG-IT`, `GG-HR`

### 4. AD Group & SID Concepts Learned
* **Security vs. Distribution:** Security groups have a **SID** and grant permissions (NTFS, SMB, GPO, LDAPS); Distribution groups have **no SID** and are email-only mailing lists.
* **Global vs. Domain Local vs. Universal:** Global holds users from this domain (roles); Domain Local grants permissions to local resources (and can accept Global groups from any trusted domain in a multi-domain forest); Universal bridges multiple domains in multi-domain forests.
* **SID (Security Identifier):** Permanent unique ID (e.g., `S-1-5-21-...-1105`) that Windows actually checks for permissions — renaming a user preserves their SID/access; deleting and recreating generates a brand-new SID.
* **Checkpoint:** Took Hyper-V Checkpoint of `dc01` → **`dc01-ad-dns-dhcp-ready`**.

---

## 7. Deploying & Promoting `dc02` (Windows Server 2025 Core)

### 1. Network & Hostname Configuration via `sconfig`
Logged into `dc02` (`Administrator`) where Windows Server Core opens **`sconfig`** automatically:
1. Pressed **`8` (Network settings)** → selected Ethernet adapter:
   * Pressed **`1` (Set network adapter address)** → **`S` (Static)**:
     * IP: **`10.10.10.11`**, Mask: **`255.255.255.0`**, Gateway: **`10.10.10.1`**
   * Pressed **`2` (Set DNS servers)**:
     * Preferred DNS: **`10.10.10.10`** (`dc01` — required so `dc02` can locate `corp.slolearn.com`)
   * Pressed **Enter** (blank) to return to Main Menu *(Note: in Windows Server 2025 `sconfig`, Option `4` is "Rename network adapter", not Return to Main Menu!)*.
2. Pressed **`2` (Computer name)** → entered **`dc02`** → **`Y`** to reboot.

### 2. Installing Roles & Promoting `dc02` via PowerShell (`sconfig` → `15`)
```powershell
# 1. Verify connectivity & DNS resolution to dc01
ping -n 2 10.10.10.10
nslookup corp.slolearn.com

# 2. Install AD DS, DNS, and DHCP roles + management tools
Install-WindowsFeature -Name AD-Domain-Services, DNS, DHCP -IncludeManagementTools

# 3. Promote dc02 as Secondary DC in corp.slolearn.com (prompts for CORP\Administrator + DSRM password)
Install-ADDSDomainController -DomainName "corp.slolearn.com" -Credential (Get-Credential "CORP\Administrator") -InstallDns:$true -CreateDnsDelegation:$false -Force
```
* `dc02` replicated initial AD/DNS data from `dc01` and rebooted cleanly into `corp.slolearn.com`.

---

## 8. Deep Real-World Troubleshooting — AD Replication (`58` → `1722` → `1908` → `0 / 5`!)

Immediately after `dc02` finished rebooting, running `repadmin /replsummary` on `dc01` hit a chain of real-world AD replication errors that we diagnosed systematically:

### Progression of Symptoms
1. **Error `58` on `dc01`:**
   ```text
   Experienced the following operational errors trying to retrieve replication information:
       58 - ef720b32-548d-49f5-8f86-f31a296445fb._msdcs.corp.slolearn.com
   ```
2. **`repadmin /syncall /AdeP` on `dc01`:**
   ```text
   Error contacting server CN=NTDS Settings,CN=DC02,... (network error): 1722 (0x6ba):
       The RPC server is unavailable.
   ```
3. **Ruled out Firewall & Name Resolution from `dc01`:**
   ```powershell
   Test-NetConnection -ComputerName 10.10.10.11 -Port 135   # TcpTestSucceeded : True!
   nslookup dc02.corp.slolearn.com                          # Returned 10.10.10.11!
   ```
4. **Partial Sync Progress (`3 / 5` → `2 / 5` → `1 / 5` fails) with Error `(1908)`:**
   ```text
   Source DSA       largest delta   fails/total %%   error
    DC01                18m:56s     1 /   5     20   (1908) Could not find the domain controller for this domain.
   Destination DSA
    DC02                18m:56s     1 /   5     20   (1908) Could not find the domain controller for this domain.
   Experienced the following operational errors trying to retrieve replication information:
       58 - dc01.corp.slolearn.com
   ```

### Root Cause Discovered on `dc02`!
Running `Get-DnsClientServerAddress | Where-Object ServerAddresses` on `dc02` revealed the exact culprit:
```text
InterfaceAlias              InterfaceIndex AddressFamily ServerAddresses
--------------              -------------- ------------- ---------------
Ethernet                                 6 IPv6          {fec0:0:0:ffff::1, fec0:0:0:ffff::2, fec0:0:0:ffff::3}
Loopback Pseudo-Interface 1              1 IPv6          {fec0:0:0:ffff::1, fec0:0:0:ffff::2, fec0:0:0:ffff::3}
```
* **`Ethernet` (`InterfaceIndex 6`) had ZERO IPv4 DNS servers configured** — only dummy IPv6 site-local defaults (`fec0:0:0:ffff::1`), so `dc02` could not resolve `dc01.corp.slolearn.com`!

### Exact Fix Executed on `dc02`
```powershell
# 1. Explicitly set IPv4 DNS on InterfaceIndex 6 (Partner dc01 first, self loopback second)
Set-DnsClientServerAddress -InterfaceIndex 6 -ServerAddresses ("10.10.10.10","127.0.0.1")

# 2. Verify IPv4 DNS applied
Get-DnsClientServerAddress -InterfaceIndex 6 -AddressFamily IPv4

# 3. Flush stale cache, register dc02 DNS records, force sync & verify
ipconfig /flushdns
ipconfig /registerdns
repadmin /syncall /Ade
repadmin /replsummary
```

### Verified Healthy Output on `dc02`
```text
CALLBACK MESSAGE: The following replication completed successfully:
    From: CN=NTDS Settings,CN=DC02,... To: CN=NTDS Settings,CN=DC01,...
CALLBACK MESSAGE: SyncAll Finished.
SyncAll terminated with no errors.

Source DSA       largest delta   fails/total %%
 DC02                   :09s     0 /   5      0
Destination DSA
 DC01                   :09s     0 /   5      0
```
* Full AD replication between `dc01` and `dc02` confirmed healthy! ✅

---

## 9. DHCP Failover, DNS Cross-Pointing, Checkpoints & Azure Freeze

1. **Authorized `dc02` DHCP in Active Directory (PowerShell on `dc01`):**
   ```powershell
   Add-DhcpServerInDC -DnsName "dc02.corp.slolearn.com" -IPAddress 10.10.10.11
   ```
2. **Updated VLAN 30 DHCP Scope DNS Option (`Tools → DHCP` on `dc01`):**
   * `Scope [10.10.30.0] VLAN30-Workstations` → **Scope Options → `006 DNS Servers`** → added **`10.10.10.11`** alongside `10.10.10.10`.
3. **Configured DHCP Failover (`dc01` ↔ `dc02`):**
   * Right-clicked **`Scope [10.10.30.0] VLAN30-Workstations`** → **Configure Failover...**.
   * Selected Partner Server: **`dc02.corp.slolearn.com` (`10.10.10.11`)**.
   * Mode: **Load balance (50% / 50%)** + Shared Secret (`<SHARED_SECRET>`) → **Finish** (all green **Successful**!). ✅
4. **Enterprise DNS Cross-Pointing *(Prevents DNS Islanding)*:**
   * **`dc01` (`ncpa.cpl`):** Preferred DNS = **`10.10.10.11`** (`dc02`), Alternate DNS = **`127.0.0.1`** (self).
   * **`dc02` (`InterfaceIndex 6`):** Preferred DNS = **`10.10.10.10`** (`dc01`), Alternate DNS = **`127.0.0.1`** (self).
5. **Checkpoints & Clean Cost-Control Shutdown:**
   * Took Hyper-V Checkpoints of **`dc01`** (`dc01-dual-dc-failover`) and **`dc02`** (`dc02-secondary-dc-failover`).
   * Gracefully shut down `dc01`, `dc02`, and `fw02`, then **Stopped/Deallocated `win-server-2025`** in Azure Portal.

---

## 10. Complete Command Reference (Every Command Explained)

| Command | What It Does |
| :--- | :--- |
| `Install-WindowsFeature -Name AD-Domain-Services, DNS, DHCP -IncludeManagementTools` | Installs AD DS, DNS, and DHCP server roles plus CLI/GUI management tools on Server Core |
| `Install-ADDSDomainController -DomainName "corp.slolearn.com" -Credential (Get-Credential "CORP\Administrator") -InstallDns:$true -CreateDnsDelegation:$false -Force` | Promotes a Server Core VM to an additional (Secondary) Domain Controller with DNS enabled |
| `repadmin /replsummary` | Shows a concise health summary of AD replication across all DCs (fails, total partitions, largest delta) |
| `repadmin /syncall /Ade` (or `/AdeP`) | Forces immediate AD replication across **A**ll partitions, identifying servers by **d**istinguished name, across the **e**nterprise (**P** = push) |
| `repadmin /kcc` | Forces the Knowledge Consistency Checker (KCC) to immediately recalculate AD replication topology |
| `netdom query fsmo` | Lists which Domain Controller holds each of the 5 FSMO roles (Schema, Domain Naming, PDC, RID, Infrastructure) |
| `Add-DhcpServerInDC -DnsName "dc02.corp.slolearn.com" -IPAddress 10.10.10.11` | Authorizes a Windows DHCP server in Active Directory so it is allowed to issue IP leases |
| `Test-NetConnection -ComputerName 10.10.10.11 -Port 135` | Tests TCP reachability on a specific port (port `135` = RPC Endpoint Mapper for AD replication) |
| `Get-DnsClientServerAddress \| Where-Object ServerAddresses` | Displays configured IPv4 and IPv6 DNS servers on every NIC (caught missing IPv4 DNS on `dc02`) |
| `Set-DnsClientServerAddress -InterfaceIndex 6 -ServerAddresses ("10.10.10.10","127.0.0.1")` | Sets static IPv4 Preferred & Alternate DNS servers on a specific NIC by InterfaceIndex |
| `Get-NetConnectionProfile` | Checks whether Windows Firewall classified the NIC as `DomainAuthenticated`, `Private`, or `Public` |
| `ipconfig /flushdns` & `ipconfig /registerdns` | Clears local DNS resolver cache and forces immediate dynamic registration of A/PTR/SRV records |
| `Restart-Service DNS, Netlogon` | Restarts DNS Server and Netlogon (forces re-registration of AD `_msdcs` SRV/GUID records) |
| `Get-VMNetworkAdapterVlan` | *(Hyper-V Host)* Verifies Access vs. Trunk VLAN mode and allowed VLAN IDs on all VMs |

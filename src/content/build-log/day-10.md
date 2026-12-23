---
title: "Internal PKI (ca01 AD CS), LDAPS :636, fw02 Inter-VLAN & DHCRelay, File Server (fs01 SMB, AGDLP, DFS, ABE, FSRM, VSS)"
day: 10
date: "2026-12-23"
author: "Marko Spasovski"
environment: "win-server-2025 (Azure Poland Central — Hyper-V), dc01, dc02, ca01, fw02, fs01 & client01"
host: "Azure Standard_E4s_v3 (4 vCPU · 32 GB RAM · 256 GB Std SSD)"
note: "Massive Layer 2 milestone — solved a cold-boot dual-DC AD replication race (`/Ade` vs. `/AdeP`), deployed our internal Enterprise Root CA (`ca01` Server Core) unlocking live LDAPS `:636` on both DCs + a hardened Multi-SAN WebServer template (`CorpWebServerSAN`) via remote RSAT, wired `fw02` Inter-VLAN rules + `DHCRelay` (and solved a `pf` rule-reload block with `configctl filter reload`), built a full enterprise Windows File Server (`fs01` with SMB, AGDLP/NTFS, DFS Namespace, DFS ABE, FSRM quotas/ransomware file screening, VSS, and live VHDX storage migration), and started `client01` (Win 11 Education with vTPM 2.0)."
layer: "Layer 2"
cloud: "Azure"
summary: "Deployed Enterprise Root CA (ca01) unlocking LDAPS :636 + CorpWebServerSAN template, configured fw02 Inter-VLAN rules & DHCRelay, built fs01 with AGDLP/NTFS, DFS, ABE, FSRM & VSS, and solved 8 real-world Windows/OPNsense troubleshooting catches."
tags:
  - "AD CS / PKI"
  - "LDAPS 636"
  - "DFS & ABE"
  - "FSRM & VSS"
  - "OPNsense DHCRelay"
  - "Windows Server 2025"
---

## 1. Cold-Boot Startup & Dual-DC AD Replication Race (`2 / 5` → `0 / 5`)

Booted `win-server-2025` in Azure Portal (keeping GCP `proxmox-cluster-1` and AWS `proxmox-cluster-2` stopped to save credits), started `fw02`, then booted `dc01` and `dc02` in Hyper-V Manager.

### Problem We Ran Into #1 — `2 / 5` Replication Fails (`1908`) Right After Cold Boot
Running our startup health check on `dc01`:
```powershell
repadmin /replsummary
netdom query fsmo
```
* `netdom query fsmo` confirmed all 5 FSMO roles cleanly on `dc01.corp.slolearn.com`.
* However, `repadmin /replsummary` reported **`2 / 5` fails** with error **`(1908) Could not find the domain controller for this domain`** across `dc01` and `dc02`.

**Step-by-Step Diagnosis & Fix:**
1. Ran pull sync on `dc01`:
   ```powershell
   repadmin /syncall /Ade
   repadmin /replsummary
   ```
   * Result: **`dc02` dropped to `0 / 5`**, while **`dc01` remained `2 / 5`**!
2. Added **`/P`** (**P**ush to replication partners) on `dc01`:
   ```powershell
   repadmin /syncall /AdeP
   repadmin /replsummary
   ```
   * Result: **Both `DC01` and `DC02` immediately converged to `0 / 5` and `0 / 5`!** ✅

**Why This Happened (3 Real-World AD Mechanics):**
1. **Cold-Boot DNS Cross-Pointing Race:** Because `dc01` uses `dc02` (`10.10.10.11`) as Preferred DNS and `dc02` uses `dc01` (`10.10.10.10`) as Preferred DNS, starting both DCs simultaneously from power-off causes whichever DC finishes booting 10–15 seconds earlier to attempt initial sync of all **5 AD partitions** (*Domain, Configuration, Schema, DomainDnsZones, ForestDnsZones*) before its partner's `DNS`/`NTDS` service finishes starting → 2 partitions logged `(1908)`.
2. **`repadmin /replsummary` Reports Cached History:** It does not execute a live probe — it displays the last recorded attempt per partition. If no AD changes occurred since boot, those stale errors remain until the next scheduled 15-minute replication poll.
3. **Pull (`/Ade`) vs. Push (`/AdeP`):** AD replication is **pull-based** by default. `repadmin /syncall /Ade` on `dc01` only forced `dc01` to **pull** from `dc02` (clearing one direction); adding **`/P`** notified `dc02` to pull all 5 partitions from `dc01` (clearing the reverse direction).
*(Operational tip: on future cold boots, start `fw02` → start `dc01` and wait ~30s → start `dc02` to avoid the boot race cleanly.)*

---

## 2. Architecture Deep Dive: Tiered Administration Model & Role Separation

### Tier-0 vs. Tier-1 vs. Tier-2 (and Informal "Tier-3")
Reviewed Microsoft's Active Directory Tiered Administration Model and why `ca01` sits on **VLAN 10** alongside `dc01` and `dc02`:

| Tier | Control Plane / Role | Lab Assets | Blast Radius if Compromised |
| :--- | :--- | :--- | :--- |
| **Tier 0** *(Most Critical)* | **Identity, PKI & Hypervisors** | `dc01`, `dc02`, **`ca01`**, `win-server-2025` (Hyper-V host!) | **Total enterprise takeover** — attacker can dump `ntds.dit`, forge Kerberos Golden Tickets, mint fake `Domain Admin` certs from `ca01`, or push ransomware via GPO. |
| **Tier 1** | **Enterprise Servers & Apps** | `fs01`, `lnx01`, `rhel01`, `mail01`, `siem01`, `app01`, `pbs01` | High data/service impact, **but** cannot escalate to AD if Tiering is enforced. |
| **Tier 2** | **User Workstations & Endpoints** | `client01`, laptops, standard users (`marko`, `ana`) | Single endpoint / phishing compromise (most likely attacker entry point). |
| *"Tier 3"* *(Informal)* | **Untrusted / External / BYOD** | Guest Wi-Fi, IoT, public internet, DMZ edge (`proxy01`) | Zero internal trust — isolated by Default-Deny firewall. |

* **Why `ca01` and the Hyper-V host are Tier-0:** Compromising `ca01` lets an attacker mint a trusted authentication certificate for `CORP\Administrator` (AD CS privilege escalation); compromising `win-server-2025` lets an attacker copy `dc01.vhdx` offline to extract `ntds.dit`. That is why `win-server-2025` is **never** domain-joined.
* **Golden Rule of Tiering (Never Log Downward):** Never sign into a Tier-2 workstation (`client01`) or Tier-1 server (`fs01`) with a Tier-0 `Domain Admin` account — Windows caches credentials (Kerberos TGT / NTLM hash) in `LSASS` memory, allowing malware on a Tier-2 PC to jump straight to Tier-0. Enterprises enforce separate per-tier admin accounts, GPO *Deny log on locally / via RDP* rules, and dedicated **PAW** (Privileged Access Workstation) machines.
* **Separation of Duties (`fs01` vs. IIS on `app01`):** Confirmed that **IIS + ASP.NET Core (Kerberos/Negotiate SSO + SPN)** is planned for **`app01` (`10.10.20.131/26`, AWS Layer 6)** — keeping **`fs01`** strictly a dedicated corporate File Server with minimal attack surface.

---

## 3. Deploying `ca01` (Windows Server 2025 Core — VLAN 10)

### 1. Hyper-V VM Configuration
| Setting | Value |
| :--- | :--- |
| **VM Name & Location** | `ca01` (`C:\HyperV\VMs`) |
| **Generation & Security** | **Generation 2** (UEFI) · **Secure Boot Enabled ✅** |
| **CPU & RAM** | `2 vCPU` · **`2048 MB` static RAM** *(Dynamic Memory unchecked)* |
| **Virtual Switch & VLAN** | **`vSwitch-Lab`** · **Access Mode → VLAN ID `10`** |
| **Virtual Hard Disk** | `C:\HyperV\VHDs\ca01.vhdx` (**`32 GB`**) |
| **Windows Edition** | **Windows Server 2025 Standard** *(Server Core — no GUI)* |

### 2. Switching Keyboard Layout to US on Server Core
Switched the Server Core keyboard layout cleanly to US English (`en-US`) in PowerShell (`sconfig` → `15`):
```powershell
Set-WinUserLanguageList en-US -Force
Get-WinUserLanguageList
# Optional: make US default for Welcome Screen & future user profiles
Copy-UserInternationalSettingsToSystem -WelcomeScreen $true -NewUser $true
```

### 3. Problem We Ran Into #2 — `sconfig` WMI Error `83` (`ReleaseDHCPLease`) & PowerShell `-` Typo
* When trying to set `ca01`'s static IP inside **`sconfig` → `8` (Network settings)**, Windows threw:
  ```text
  Failed to release DHCP lease, result code 83 (ReleaseDHCPLease)
  ```
* **Root Cause:** VLAN 10 has **no DHCP server** (Tier-0 is static-only), so `ca01` booted with an **APIPA (`169.254.x.x`)** address. When `sconfig` tries switching DHCP → Static via WMI, it calls `ReleaseDHCPLease()` first, which fails with WMI code **`83`** (no DHCP lease/server exists) and aborts.
* **Fix (Bypass `sconfig` via PowerShell `15`):**
  * Checked `Get-NetAdapter` → confirmed **`InterfaceIndex 5`**.
  * Hit a brief PowerShell parsing error (`A positional parameter cannot be found that accepts argument '-'`) caused by an accidental space/line break after a hyphen in the console; re-ran cleanly on one single line per command:
  ```powershell
  Get-NetAdapter
  New-NetIPAddress -InterfaceIndex 5 -IPAddress 10.10.10.12 -PrefixLength 24 -DefaultGateway 10.10.10.1
  Set-DnsClientServerAddress -InterfaceIndex 5 -ServerAddresses 10.10.10.10,10.10.10.11
  ipconfig /all
  nslookup corp.slolearn.com
  ```
  * Verified `nslookup corp.slolearn.com` resolved `10.10.10.10` and `10.10.10.11` cleanly! ✅

### 4. Rename & Domain Join *Before* Installing AD CS
*(Critical rule: you can **never** rename a Windows server after installing AD CS — always rename and domain-join first!)*
```powershell
Add-Computer -DomainName corp.slolearn.com -NewName ca01 -Credential (Get-Credential CORP\adm-marko) -Restart
```
* On **`dc01`**, opened **Server Manager → Tools → Active Directory Users and Computers (`ADUC`)** → default **`Computers`** container → right-clicked **`CA01`** → **Move...** → **`Corp → Computers → Servers`** → **OK**.
  *(Why move computers out of default `Computers`: it is a **Container**, not an **OU**, so you cannot link GPOs to it!)*

---

## 4. Installing & Configuring AD CS Enterprise Root CA (`Corp-Slolearn-CA`) & LDAPS `:636`

### Architecture Choice: Enterprise Root CA & Skipping Web Enrollment
* **Why *Enterprise* CA (not Standalone CA):** Integrates directly into Active Directory, unlocking **Certificate Templates**, **Auto-Enrollment** (which automatically issues DC certs to light up **LDAPS `:636`**), and automatic **Root CA trust** distributed via AD's Configuration partition. *(Single-tier lab equivalent of a production two-tier offline Root + online Subordinate Issuing CA.)*
* **Security Hardening (No `ADCS-Web-Enrollment`):** Intentionally installed only `ADCS-Cert-Authority` and **skipped** legacy HTTP `ADCS-Web-Enrollment` (`/certsrv`) to eliminate the notorious **ESC8 NTLM Relay** attack surface.

### 1. Installed AD CS Role on `ca01`
```powershell
Install-WindowsFeature -Name ADCS-Cert-Authority -IncludeManagementTools
```

### 2. Problem We Ran Into #3 — `0x80072082 (WIN32: 8322 ERROR_DS_RANGE_CONSTRAINT)`
Running `Install-AdcsCertificationAuthority` initially failed with:
```text
A value for the attribute was not in the acceptable range of values.
0x80072082 (WIN32: 8322 ERROR_DS_RANGE_CONSTRAINT)
```
* **Root Cause:** `0x80072082` is AD CS's wrapper error when an **Enterprise CA** AD prerequisite isn't met — specifically, installing an Enterprise CA writes into AD's Forest-wide `Configuration` partition (`CN=Public Key Services`), which strictly requires **Enterprise Admins** membership (not local `ca01\Administrator` and not `Domain Admins`-only `CORP\adm-marko`).
* **Diagnostic Commands:**
  ```powershell
  whoami
  (Get-CimInstance Win32_ComputerSystem).PartOfDomain
  whoami /groups | findstr /i "Enterprise"
  ```
* **Fix:** Ran `logoff`, pressed **Ctrl+Alt+End** → **Esc** → **Other user** → signed in explicitly as **`CORP\Administrator`** (member of `CORP\Enterprise Admins`), verified `whoami` = `corp\administrator`, and configured the Enterprise Root CA cleanly:
  ```powershell
  Install-AdcsCertificationAuthority -CAType EnterpriseRootCA -CACommonName "Corp-Slolearn-CA" -KeyLength 4096 -HashAlgorithmName SHA256 -CryptoProviderName "RSA#Microsoft Software Key Storage Provider" -ValidityPeriod Years -ValidityPeriodUnits 10 -Force
  ```
* Verified the CA service and local trust:
  ```powershell
  Get-Service CertSvc
  certutil -ping
  Get-ChildItem Cert:\LocalMachine\Root | Where-Object Subject -like "*Corp-Slolearn-CA*"
  ```

### 3. Problem We Ran Into #4 — PowerShell 5.1 Tokenizer Quirk on `certutil -ca.cert`
Running `certutil -ca.cert C:\corp-root-ca.cer` failed with **`too many arguments, 1 needed`**.
* **Root Cause:** Windows PowerShell 5.1 splits any unquoted token beginning with `-` that contains a `.` (`-ca.cert`) into two separate arguments (`-ca` and `.cert`).
* **Fix:** Quoted `"-ca.cert"`, exported DER `.cer`, and Base64-encoded to PEM `.crt` (ready for Layer 3 Ubuntu/RHEL `/usr/local/share/ca-certificates/`):
  ```powershell
  certutil "-ca.cert" C:\corp-root-ca.cer
  certutil -encode C:\corp-root-ca.cer C:\corp-root-ca.crt
  Get-Content C:\corp-root-ca.crt -TotalCount 3
  # Verified: -----BEGIN CERTIFICATE-----
  ```

### 4. Verified Auto-Enrollment & Live **LDAPS (`TCP 636`)** on `dc01` & `dc02`
On **`dc01`** and **`dc02`**, forced policy/cert auto-enrollment and verified LDAPS `:636` came alive automatically:
```powershell
gpupdate /force
certutil -pulse
Get-ChildItem Cert:\LocalMachine\My | Select-Object Subject, Issuer, NotAfter
Get-ChildItem Cert:\LocalMachine\Root | Where-Object Subject -like "*Corp-Slolearn-CA*" | Format-List Subject, Thumbprint, NotAfter
Test-NetConnection -ComputerName 10.10.10.10 -Port 636
Test-NetConnection -ComputerName 10.10.10.11 -Port 636
```
* Both **`10.10.10.10:636`** (`dc01`) and **`10.10.10.11:636`** (`dc02`) returned **`TcpTestSucceeded : True`**, and `dc01` automatically trusted `CN=Corp-Slolearn-CA` in `Cert:\LocalMachine\Root` via AD's Configuration partition! ✅

---

## 5. Remote RSAT Management & Multi-SAN WebServer Template (`CorpWebServerSAN`)

### 1. Installed `RSAT-ADCS` via Server Manager GUI on `dc01`
* **Why needed:** Microsoft provides **no native PowerShell cmdlet** to duplicate/customize AD CS Certificate Templates, `ca01` is headless Server Core, and installing `RSAT-ADCS` on Tier-0 `dc01` adds only the remote MMC snap-ins (`certtmpl.msc` & `certsrv.msc`) without installing a second CA.
* **Exact GUI Path on `dc01`:** **Server Manager → Manage → Add Roles and Features → Role-based → `dc01.corp.slolearn.com` → Server Roles (left AD CS UNCHECKED!) → Features → Remote Server Administration Tools → Role Administration Tools → Active Directory Certificate Services Tools ✅ → Install**.

### 2. Created `Corp WebServer SAN` Template (`Win + R` → `certtmpl.msc` on `dc01`)
Right-clicked built-in **`Web Server`** *(locked legacy v1 template)* → **Duplicate Template**:

* **Problem We Ran Into #5 — Cryptography Tab Locked to Legacy CSP (`Microsoft RSA SChannel`):**
  * Duplicating `Web Server` defaults the **Compatibility** tab to `Windows Server 2003` / `Windows XP`, forcing legacy 1990s **CSP** (CryptoAPI v1) instead of modern **CNG / KSP**.
  * **Fix:** Clicked the **Compatibility** tab first → changed **Certification Authority** to **`Windows Server 2016`** and **Certificate recipient** to **`Windows 10 / Windows Server 2016`** → immediately unlocked modern **Key Storage Provider (KSP)**!
* **Final Template Configuration:**
  * **General:** Display name **`Corp WebServer SAN`** (Template name **`CorpWebServerSAN`**), Validity **`2 years`**, Renewal **`6 weeks`**. Left **`Publish certificate in Active Directory` UNCHECKED** *(that option is only for user S/MIME email certs — web servers present certs directly during TLS handshakes, so publishing them in AD only bloats `ntds.dit`)*.
  * **Request Handling:** Checked **`Allow private key to be exported` ✅** *(essential so we can export `.pfx` → PEM `.crt`/`.key` for Nginx `proxy01`, `mail01`, `siem01`, and OPNsense)*.
  * **Cryptography:** Provider Category **`Key Storage Provider`**, Algorithm **`RSA`**, Minimum key size **`2048`**, kept **`Requests can use any provider available on the subject's computer`** selected *(supports both Windows KSP and Linux OpenSSL CSRs via `certreq -submit` without provider mismatch)*.
  * **Subject Name:** Verified **`Supply in the request`** *(required for multi-SAN HTTPS certs — modern browsers reject CN-only certs)*.
  * **Extensions → Application Policies:** Kept **`Server Authentication`** only *(no Client Authentication)*.
  * **Security:** Restricted **`Enroll`** strictly to **`Domain Admins`** and **`Enterprise Admins`** *(prevents **ESC1** AD CS privilege escalation!)*.

### 3. Published Template on `ca01` via Remote `certsrv.msc` & Checkpointed
1. On **`dc01`**, pressed **`Win + R` → `certsrv.msc`** → right-clicked **Certification Authority (Local)** → **Retarget Certification Authority...** → Another computer: **`ca01.corp.slolearn.com`** → **Finish**.
2. Expanded **`Corp-Slolearn-CA`** → right-clicked **Certificate Templates** → **New → Certificate Template to Issue** → selected **`Corp WebServer SAN`** → **OK**.
3. Verified on **`ca01`**:
   ```powershell
   Get-CATemplate | Where-Object Name -eq "CorpWebServerSAN"
   certutil -catemplates CorpWebServerSAN
   ```
   *(Noted harmless Windows PowerShell display quirk: `Get-CATemplate` prints an empty `Oid` column for newly duplicated templates, while the real OID is stored in AD and `certutil -catemplates` confirms the template is active.)*
4. Took Hyper-V Checkpoint of `ca01` → **`ca01-enterprise-pki-ready`**. ✅

---

## 6. `fw02` (Azure OPNsense 26.7) Inter-VLAN Rules & `DHCRelay`

Logged into **`https://10.10.253.2`** in Edge on `win-server-2025` *(Azure `fw02` — GCP `fw01` remains stopped)*:

### 1. Created 2 Aliases (**Firewall → Aliases → `+`**)
| Alias Name | Type | Content | Purpose |
| :--- | :--- | :--- | :--- |
| **`VLAN10_Identity`** | `Host(s)` | `10.10.10.10`, `10.10.10.11`, `10.10.10.12` | `dc01`, `dc02`, `ca01` |
| **`AD_Core_Ports`** | `Port(s)` | `53`, `88`, `123`, `135`, `389`, `445`, `464`, `636`, `3268`, `3269`, `49152:65535` | DNS, Kerberos, NTP, RPC, LDAP/S, SMB/GPO, Kerb Passwd, GC, Dynamic RPC |

### 2. Added Inter-VLAN Pass Rules (**Firewall → Rules**)
*(Key OPNsense 26.7 UI & VLSM detail: selected **`OPT2 network`** and **`OPT3 network`** — NEVER `OPT2 address` which only matches the gateway `.65`! Using `OPT2 network` automatically matches Azure's `/26` VLSM slice **`10.10.20.64/26`** instead of a mistaken `/24`.)*

| Interface | Action / Dir / Proto | Source | Destination | Dest Port | Description |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`OPT2`** *(VLAN 20)* | `Pass · in · IPv4 TCP/UDP` | **`OPT2 network`** | `VLAN10_Identity` | `AD_Core_Ports` | Allow VLAN20 (`fs01`) AD/DNS/PKI to VLAN10 |
| **`OPT3`** *(VLAN 30)* | `Pass · in · IPv4 TCP/UDP` | **`OPT3 network`** | `VLAN10_Identity` | `AD_Core_Ports` | Allow VLAN30 AD/DNS/GPO/PKI to VLAN10 |
| **`OPT3`** *(VLAN 30)* | `Pass · in · IPv4 TCP` | **`OPT3 network`** | `10.10.20.66/32` | `445` | Allow VLAN30 SMB/DFS to `fs01` |

### 3. Enabled **`Services → DHCRelay`** (OPNsense 26.7)
*(OPNsense 26.7 replaces legacy ISC DHCP with `DHCRelay`, `Kea DHCP`, and `Dnsmasq DHCP & DNS` — kept Kea and Dnsmasq disabled so Windows `dc01`/`dc02` 50/50 DHCP Failover serves VLAN 30 leases.)*
1. **Destinations tab → `+`:** Name **`AD_DHCP_Servers`**, Destination servers: **`10.10.10.10`, `10.10.10.11`** → **Save**.
2. **Relays tab → `+`:** Enabled ✅ · Interface: **`OPT3`** *(VLAN 30)* · Destination: **`AD_DHCP_Servers`** → **Save → Apply**.
3. Took Hyper-V Checkpoint of `fw02` → **`fw02-intervlan-dhcrelay`**. ✅

---

## 7. Deploying `fs01` (Windows File Server — SMB, AGDLP/NTFS, DFS, ABE, FSRM, VSS)

### 1. Hyper-V VM Configuration & Static IP (`/26` VLSM)
* **VM Specs:** `fs01`, Gen 2, Secure Boot ✅, `2 vCPU`, **`4096 MB` static RAM**, **`50 GB`** VHDX, `vSwitch-Lab` Access **VLAN `20`**, **Windows Server 2025 Standard (Desktop Experience / GUI)**.
* **Static IP (`Win + R` → `ncpa.cpl`):**
  * **IP address:** `10.10.20.66`
  * **Subnet mask:** **`255.255.255.192`** (`/26` — Azure VLAN 20 slice!)
  * **Default gateway:** `10.10.20.65` (`fw02` `OPT2`)
  * **Preferred DNS:** `10.10.10.10` · **Alternate DNS:** `10.10.10.11`

### 2. Problem We Ran Into #6 — `fs01` DNS Blocked on `fw02` (`OPT2 | In | 10.10.20.66 -> 10.10.10.10:53`)
Testing `nslookup corp.slolearn.com` on `fs01` timed out.
* **Diagnostics:**
  1. Verified L2 VLAN 20 (`arp -a` resolved `10.10.20.65`, `ping 1.1.1.1` passed).
  2. **`fw02` Live View** caught: `OPT2 | In | UDP | 10.10.20.66 -> 10.10.10.10:53 | block | Default deny / state violation rule`.
  3. Verified rule fields (`Pass`, `in`, `IPv4`, `TCP/UDP`, `OPT2 network`, `VLAN10_Identity`, `AD_Core_Ports`), verified **Firewall → Diagnostics → Aliases** loaded all 3 IPs, and verified **Interfaces → [OPT2]** was `10.10.20.65/26` (not `/32`).
  4. Dropped into **`fw02` Shell (`8`)** and ran a forced filter reload & syntax verification:
     ```sh
     configctl filter reload
     pfctl -nf /tmp/rules.debug
     grep -i "VLAN10_Identity" /tmp/rules.debug
     ```
* **Result:** `configctl filter reload` flushed the pending aliases & rules into `pf`, `pfctl -nf /tmp/rules.debug` returned zero syntax errors, and `grep` confirmed both `OPT2` and `OPT3` rules compiled cleanly.
* **Verified on `fs01`:**
  ```powershell
  nslookup corp.slolearn.com
  Test-NetConnection -ComputerName 10.10.10.10 -Port 389   # TcpTestSucceeded : True!
  ```
  *(Important reminder verified live: ICMP `ping` to `.10/.11/.12` stays intentionally blocked because our Default-Deny rule permits only `TCP/UDP` `AD_Core_Ports`, never ICMP!)*

### 3. Domain Join, ADUC Tidy-Up & File Server Roles
1. **Server Manager → Local Server → Computer name → Change...** → renamed to **`fs01`**, joined **`corp.slolearn.com`** as `CORP\adm-marko` → rebooted and signed in as **`CORP\adm-marko`**.
2. On **`dc01` ADUC**, moved **`FS01`** from `Computers` into **`Corp → Computers → Servers`**.
3. Installed 3 Server Roles on **`fs01`** (**Server Manager → Manage → Add Roles and Features → Server Roles → File and Storage Services → File and iSCSI Services**):
   1. **`File Server`**
   2. **`DFS Namespaces`**
   3. **`File Server Resource Manager`** *(with Management Tools)*

### 4. Department Folders & Enterprise AGDLP / NTFS Permissions
Created `C:\Shares\IT`, `C:\Shares\HR`, and `C:\Shares\Public`. For each folder (**Properties → Security → Advanced**):
* Kept **`adm-marko`** as **Owner** for now *(noted for clean record)*.
* Clicked **Disable inheritance** → **`Convert inherited permissions into explicit permissions on this object`** *(breaks inheritance from `C:\` so `BUILTIN\Users` Read can be removed without locking out `SYSTEM` or `Administrators`)*.
* **Removed** all **`Users (FS01\Users)`** rows and removed individual **`adm-marko`** from Permission entries *(clean AGDLP: groups only — `adm-marko` already has Full Control via `Domain Admins` → `Administrators`)*.
* Clicked **Add → Select a principal** (location: `corp.slolearn.com`) → assigned **`Modify`** *(NOT `Full control` — prevents users from altering ACLs or taking ownership!)* with **`Applies to: This folder, subfolders and files`** and **`Only apply these permissions to objects and/or containers within this container` UNCHECKED** so deeper subfolders inherit automatically:

| Folder | Removed | Added (AGDLP Domain Local Group) | NTFS Permission |
| :--- | :--- | :--- | :--- |
| **`C:\Shares\IT`** | `Users`, `adm-marko` | **`CORP\DL-Share-IT-RW`** | **Modify** |
| **`C:\Shares\HR`** | `Users`, `adm-marko` | **`CORP\DL-Share-HR-RW`** | **Modify** |
| **`C:\Shares\Public`** | `Users`, `adm-marko` | **`CORP\DL-Share-Public-RW`** | **Modify** |

### 5. SMB Shares (`IT`, `HR`, `Public`) with Share-Level ABE
In **Server Manager → File and Storage Services → Shares → TASKS → New Share...** (repeated for `IT`, `HR`, `Public`):
* **Profile:** `SMB Share - Quick`
* **Share location:** `C:\Shares\IT` / `HR` / `Public` *(Windows NTFS/SMB is case-insensitive)*
* **Other settings:** Checked **`Enable access-based enumeration` ✅**, kept **`Allow caching of share`** default, left `Encrypt data access` unchecked.
* **Permissions → Customize permissions... → `Share` tab:** Removed **`Everyone`** → added **`Authenticated Users`** with **`Change` ✅ + `Read` ✅** *(leave `Full control` unchecked)*.
  *(Enterprise Golden Rule: Effective network access = **MOST RESTRICTIVE** intersection of Share + NTFS! Leaving Share at Read-only would block all writes even with NTFS Modify.)*

### 6. DFS Namespace (`\\corp.slolearn.com\Shares`) + DFS ABE & UAC Token Proof
1. Opened **Server Manager → Tools → DFS Management** → right-clicked **Namespaces → New Namespace...**:
   * Server: **`fs01`** · Name: **`Shares`** · Type: **Domain-based namespace** with **`Enable Windows Server 2008 mode` ✅** *(required for DFS ABE)* → preview **`\\corp.slolearn.com\Shares`** → **Create**.
2. Added 3 DFS Folders under `\\corp.slolearn.com\Shares`:
   * **`IT`** → `\\fs01.corp.slolearn.com\IT`
   * **`HR`** → `\\fs01.corp.slolearn.com\HR`
   * **`Public`** → `\\fs01.corp.slolearn.com\Public`
3. Enabled **DFS Access-Based Enumeration (ABE)**:
   * Right-clicked `\\corp.slolearn.com\Shares` → **Properties → Advanced** → checked **`Enable access-based enumeration for this namespace` ✅**.
   * On each folder (`IT`, `HR`, `Public`) → **Properties → Advanced → Set explicit view permissions on the DFS folder → Configure view permissions...** → removed `Everyone` and added **Allow Read** for the matching `DL-Share-*-RW` group + **`Domain Admins`**.

#### Problem We Ran Into #7 — `\\corp.slolearn.com\Shares` Showed 0 Folders in File Explorer for `adm-marko`
* Opening `Win + R` → `\\corp.slolearn.com\Shares` in File Explorer as `CORP\adm-marko` showed an **empty folder** (no `IT`, `HR`, or `Public`).
* **Root Cause (Live Proof DFS ABE Works!):** Under **Windows UAC**, File Explorer always runs with an **un-elevated filtered token**, which **strips `Domain Admins` / `Administrators`**! Since `adm-marko` is not in `GG-IT` or `GG-HR`, DFS ABE hid all 3 folders!
* **Verified in Elevated Admin PowerShell on `fs01`:**
  ```powershell
  dir \\corp.slolearn.com\Shares
  # Immediately displayed: IT, HR, Public!
  ```

### 7. FSRM (Quotas & Active Ransomware File Screening) + VSS (Previous Versions)
1. **Hard Quota (`Tools → File Server Resource Manager`):**
   * **Quota Management → Quotas → Create Quota...** → Path **`C:\Shares\Public`** → Template **`100 MB Limit`** (Hard quota) → **Create**.
2. **Active Ransomware File Screen:**
   * **File Screening Management → File Groups → Create File Group...** → Name **`Ransomware_Extensions`**, Files to include: `*.locked`, `*.encrypted`, `*.wannacry`, `*.ransom`, `*.exe`.
   * **File Screens → Create File Screen...** → Path **`C:\Shares`** → **Define custom file screen properties → Custom Properties...** → **`Active screening` ✅** + **`Ransomware_Extensions` ✅** → **Create** *(save without template)*.
   * **Live Proof (Admin PowerShell on `fs01`):**
     ```powershell
     "Hello from fs01" | Out-File C:\Shares\Public\readme.txt       # Succeeded!
     "evil" | Out-File C:\Shares\Public\test.locked                 # Access Denied (Blocked by FSRM kernel filter even as Domain Admin!)
     ```
3. **VSS (Volume Shadow Copies):**
   * **File Explorer → This PC** → right-clicked **`Local Disk (C:)`** → **Configure Shadow Copies...** → selected `C:` → **Enable** → **Yes** → **Create Now** *(instant snapshot containing `readme.txt`)* → **OK**.

### 8. Hyper-V Storage Live Migration (`fs01.vhdx`) & Checkpoint
* `fs01.vhdx` was initially created inside `C:\HyperV\VMs` instead of `C:\HyperV\VHDs`.
* Moved it **live** *(before checkpointing so only a single `.vhdx` exists!)*: Hyper-V Manager → right-clicked **`fs01`** → **Move... → Move the virtual machine's storage → Move the virtual machine's data to different locations** → checked **ONLY `Virtual Hard Disks` ✅** *(leaving config, checkpoints, and Smart Paging in `C:\HyperV\VMs`)* → target **`C:\HyperV\VHDs`** → **Finish**.
* Took Hyper-V Checkpoint of `fs01` → **`fs01-smb-dfs-abe-fsrm-vss`**. ✅

---

## 8. Starting `client01` (Win 11 Education), TPM 2.0 Catch & Graceful Tier-0 Shutdown

1. **Created `client01` in Parallel:** Gen 2, `2 vCPU`, **`4096 MB` static RAM**, **`40 GB`** VHDX (`C:\HyperV\VHDs\client01.vhdx`), `vSwitch-Lab` Access **VLAN `30`**, **Windows 11 Education** ISO.
2. **Problem We Ran Into #8 — `This PC must support TPM 2.0`:**
   * Windows 11 Setup blocked installation until vTPM was enabled in Hyper-V.
   * **Fix:** Turned off `client01` → **Settings → Security** → checked **`Enable Secure Boot` ✅** *(Microsoft Windows template)* and **`Enable Trusted Platform Module` ✅** → booted cleanly into Windows 11 Education installation.
3. **Graceful Tier-0 Shutdown & Cost-Control Freeze:**
   * `ca01` had auto-locked its console screen — **never** use hard **"Turn Off"** on a Tier-0 CA or DC (risks corrupting the AD CS ESE database / `ntds.dit`).
   * Used Hyper-V Manager → right-click **`Shut Down...`** *(graceful Hyper-V Integration Services shutdown, works cleanly even when locked; PowerShell equivalent: `Stop-VM -Name "ca01"`)* across `client01`, `fs01`, `ca01`, `dc02`, `dc01`, and `fw02`.
   * **Stopped / Deallocated `win-server-2025`** in Azure Portal.

---

## 9. Complete Command Reference (Every Command Explained)

| Command | What It Does |
| :--- | :--- |
| `repadmin /syncall /AdeP` | Forces **push** + pull AD replication across **A**ll partitions by **d**istinguished name across the **e**nterprise (clears cold-boot replication lag on both DCs) |
| `Set-WinUserLanguageList en-US -Force` | Switches Server Core active keyboard layout cleanly to US English |
| `New-NetIPAddress -InterfaceIndex 5 -IPAddress 10.10.10.12 -PrefixLength 24 -DefaultGateway 10.10.10.1` | Assigns static IPv4 address + gateway directly via PowerShell, bypassing `sconfig` WMI error `83` (`ReleaseDHCPLease`) |
| `Set-DnsClientServerAddress -InterfaceIndex 5 -ServerAddresses 10.10.10.10,10.10.10.11` | Assigns Preferred & Alternate IPv4 DNS servers on a specific NIC |
| `Add-Computer -DomainName corp.slolearn.com -NewName ca01 -Credential (Get-Credential CORP\adm-marko) -Restart` | Renames a Windows Server Core machine and joins it to Active Directory in a single reboot |
| `Install-WindowsFeature -Name ADCS-Cert-Authority -IncludeManagementTools` | Installs the AD CS Certification Authority role (intentionally skipping legacy `ADCS-Web-Enrollment` to prevent ESC8) |
| `Install-AdcsCertificationAuthority -CAType EnterpriseRootCA -CACommonName "Corp-Slolearn-CA" -KeyLength 4096 -HashAlgorithmName SHA256 -CryptoProviderName "RSA#Microsoft Software Key Storage Provider" -ValidityPeriod Years -ValidityPeriodUnits 10 -Force` | Configures an AD-integrated Enterprise Root CA with modern RSA-4096 / SHA-256 / KSP cryptography |
| `certutil -ping` | Verifies the AD CS `CertSvc` service is running and responding to RPC requests |
| `certutil "-ca.cert" C:\corp-root-ca.cer` | Exports the Root CA certificate in DER binary format (quotes prevent PowerShell 5.1 splitting `-ca.cert`) |
| `certutil -encode C:\corp-root-ca.cer C:\corp-root-ca.crt` | Converts the DER Root CA cert to Base64 PEM (`-----BEGIN CERTIFICATE-----`) for Linux trust stores |
| `gpupdate /force` & `certutil -pulse` | Forces Group Policy refresh and immediate AD certificate auto-enrollment (lights up LDAPS `:636` on DCs) |
| `Test-NetConnection -ComputerName 10.10.10.10 -Port 636` | Verifies LDAPS (`TCP 636`) is actively listening and reachable on Domain Controllers |
| `Get-CATemplate` & `certutil -catemplates CorpWebServerSAN` | Lists and verifies certificate templates actively published on `ca01` |
| `configctl filter reload` & `pfctl -nf /tmp/rules.debug` | *(OPNsense Shell)* Forces full firewall/alias reload into `pf` and syntax-checks the compiled ruleset |
| `grep -i "VLAN10_Identity" /tmp/rules.debug` | *(OPNsense Shell)* Inspects the exact compiled `pf` rule lines referencing an alias |
| `dir \\corp.slolearn.com\Shares` | Verifies DFS Namespace visibility in elevated PowerShell (bypasses Explorer UAC filtered token) |
| `Stop-VM -Name "ca01"` | *(Hyper-V Host)* Gracefully shuts down a locked Windows VM via Integration Services without risking ESE DB corruption |

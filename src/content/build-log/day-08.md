---
title: "Azure Host Prep, Hyper-V Virtual Networking & fw02 (OPNsense 26.7 + ZFS)"
day: 8
date: "2026-12-21"
author: "Marko Spasovski"
environment: "win-server-2025 (Azure Poland Central \u2014 Hyper-V)"
host: "Azure Standard_E4s_v3 (4 vCPU \u00b7 32 GB RAM \u00b7 256 GB Std SSD)"
note: "Started Layer 2 on Azure! Did host prep manually via Windows GUI first to learn the underlying tools, deployed `fw02` (OPNsense 26.7 with ZFS on 3 GB static RAM), configured Hyper-V 802.1Q VLAN Trunking, troubleshot a WAN IP typo (`153` vs. `253`), and caught a critical Floating Rule WAN exposure (`*` vs. `3` interfaces) before checkpointing `fw02`."
layer: "Layer 2"
cloud: "Azure"
summary: "Built Hyper-V vSwitch-WAN + WinNAT and vSwitch-Lab 802.1Q trunk (-NativeVlanId 0), deployed fw02 with ZFS, resolved WAN IP typo, and caught a critical Floating Rule '*' WAN exposure."
tags:
  - "Azure"
  - "Hyper-V"
  - "WinNAT"
  - "OPNsense"
  - "802.1Q Trunk"
  - "Security Catch"
---

## 1. Azure Hyper-V Host Prep (`win-server-2025` — GUI First)

* **Admin Account:** Kept using `azureadmin` directly — it is already a local Administrator on the Hyper-V hypervisor host. The hypervisor host itself is **never** joined to the lab AD domain (`corp.slolearn.com`); all corporate user/admin accounts will be created inside Active Directory on `dc01`.
* **Extended `C:` Partition to 256 GiB:** Opened **Disk Management** → right-clicked `C:` on Disk 0 → **Extend Volume...** → claimed full unallocated space (~256 GB).
* **Verified Hyper-V Role:** Confirmed Hyper-V + Management Tools installed via **Server Manager**.
* **Created Clean Lab Folders:** `C:\ISOs`, `C:\HyperV\VMs`, `C:\HyperV\VHDs`.
* **Downloaded ISOs Directly on Azure into `C:\ISOs\`:**
  * **OPNsense 26.7** (`amd64` DVD `.iso`)
  * **Windows Server 2025 Standard** (single ISO includes both **Core** and **Desktop Experience / GUI** editions)
  * **Windows 11 Education** *(from Azure Education Hub — even better than Pro because it includes full Enterprise features: AD Join, GPO, RSAT, BitLocker, Credential Guard)*

---

## 2. Hyper-V Virtual Switches & Host NAT

Mirrored the GCP Proxmox architecture (`vmbr0` WAN NAT + `vmbr1` L2 VLAN switch) on Hyper-V using `10.10.253.0/30` for Azure's WAN transit link (GCP = `.255.0/30`, AWS = `.254.0/30`, Azure = `.253.0/30` — zero overlap):

1. **Created 2 Virtual Switches (Hyper-V Manager → Virtual Switch Manager):**
   * **`vSwitch-WAN`** (**Internal** switch) — transit link between `win-server-2025` host and `fw02` WAN.
   * **`vSwitch-Lab`** (**Private** switch) — pure Layer 2 VLAN switch for Azure lab VMs only (no IP on host).
2. **Assigned Host IP on `vSwitch-WAN` (`ncpa.cpl`):**
   * Opened `vEthernet (vSwitch-WAN)` → IPv4 Properties → Static IP **`10.10.253.1`**, Subnet Mask **`255.255.255.252`** (`/30`), no gateway/DNS.
3. **Enabled Host NAT (`AzureLabNAT`):**
   * Windows Server's built-in **WinNAT** has no GUI screen, so enabled it via Admin PowerShell:
     ```powershell
     New-NetNat -Name "AzureLabNAT" -InternalIPInterfaceAddressPrefix "10.10.253.0/30"
     ```

---

## 3. Deploying `fw02` (OPNsense 26.7 + ZFS) in Hyper-V

### 1. VM Configuration
* **Name & Location:** `fw02` (`C:\HyperV\VMs`, disk `C:\HyperV\VHDs\fw02.vhdx`, `16 GB`)
* **Generation:** **Generation 2** (UEFI) with **Secure Boot DISABLED** *(required for FreeBSD/OPNsense)*
* **CPU & RAM:** `2 vCPU`, **`3072 MB` static RAM** (Dynamic Memory **unchecked** — FreeBSD does not work cleanly with Hyper-V Dynamic Memory)
* **NICs:** NIC 1 → `vSwitch-WAN` (`hn0`), NIC 2 → `vSwitch-Lab` (`hn1`)

### Problem We Ran Into #1 — `ZFS requires at least 3000MB of RAM`
* Initially created `fw02` with `2048 MB` RAM, and OPNsense 26.7's ZFS installer blocked installation with *"requires at least 3000mb of ram"*.
* **Fix (No Shortcuts):** Turned off `fw02`, bumped static Startup RAM to **`3072 MB`** in Hyper-V Settings, booted back into the installer (`installer` / `opnsense`), and installed cleanly with **ZFS (Stripe on `da0`)**.
* *(Note on RAM Budget: `fw02` 3 GB + `dc01` GUI 3 GB + `dc02` Core 2 GB + `ca01` Core 2 GB + `fs01` GUI 4 GB + `client01` 4 GB = **18 GB VMs** + 4 GB host = **22 GB / 32 GB**, still 10 GB free.)*

### 2. Configuring 802.1Q Trunk Mode on `fw02`'s `vSwitch-Lab` NIC
Hyper-V Manager's GUI only lets you enter one single VLAN ID (Access mode). Putting `fw02`'s `vSwitch-Lab` NIC into **Trunk mode** for VLANs `10, 20, 30` required PowerShell:

```powershell
Get-VMNetworkAdapter -VMName "fw02" | Where-Object {$_.SwitchName -eq "vSwitch-Lab"} | Set-VMNetworkAdapterVlan -Trunk -AllowedVlanIdList "10,20,30" -NativeVlanId 0

# Verified output:
Get-VMNetworkAdapterVlan -VMName "fw02"
# VMName VMNetworkAdapterName Mode     VlanList
# ------ -------------------- ----     --------
# fw02   Network Adapter      Untagged
# fw02   Network Adapter      Trunk    0,10,20,30
```

* At the OPNsense Live CD prompt (`Select device to import configuration from or leave blank to exit`), pressed **Enter** to skip importing an old USB config, installed ZFS on `da0`, set the `root` password, removed/ejected the DVD ISO, and booted from disk.

---

## 4. `fw02` Console Setup & Troubleshooting WAN Connectivity

### 1. Console Interface & IP Setup
* **Option `1` (Assign interfaces):** Verified/assigned **`WAN = hn0`** (`vSwitch-WAN`) and **`LAN = hn1`** (`vSwitch-Lab`).
* **Option `2` (Set interface IP address):** Configured `WAN` (`hn0`):
  * Static IPv4: **`10.10.253.2/30`**
  * Upstream gateway: **`10.10.253.1`** *(Azure — NOT `10.10.255.1` which is GCP!)*
  * Use as default IPv4 gateway? **`Y`**
  * Use gateway as IPv4 name server? **`N`** *(Hyper-V host only does NAT, not DNS)* → entered **`1.1.1.1`**
  * Change Web GUI from HTTPS to HTTP? **`N`** *(always keep HTTPS)*

### Problem We Ran Into #2 — Neither `10.10.253.1` nor `1.1.1.1` Responded
After initial setup, pings from `fw02` shell to `10.10.253.1` and `1.1.1.1` both failed, and `ping 10.10.253.2` from `win-server-2025` timed out.

**Systematic Diagnostics:**
1. Checked Windows host NIC MACs, IP, and NAT:
   ```powershell
   Get-VMNetworkAdapter -VMName "fw02" | Select SwitchName, MacAddress
   # vSwitch-WAN -> 00155D000401
   # vSwitch-Lab -> 00155D000402

   Get-NetIPAddress -InterfaceAlias "vEthernet (vSwitch-WAN)" -AddressFamily IPv4
   # 10.10.253.1/30 (Manual, Preferred)

   Get-NetNat
   # AzureLabNAT -> 10.10.253.0/30, Active: True
   ```
2. Checked `ifconfig -a` inside `fw02`:
   * Confirmed `hn0` ended in `01` (`vSwitch-WAN`) and `hn1` ended in `02` (`vSwitch-Lab`) — NIC mapping was correct!
   * **Root Cause Found:** `hn0` had **`10.10.153.2`** instead of **`10.10.253.2`** (single-digit typo in the third octet!).
3. **Fix:** Re-ran **Option `2`** on `fw02` with `10.10.253.2/30` and gateway `10.10.253.1` → `ping -c 3 1.1.1.1` succeeded immediately! Ran `pfctl -d` temporarily and logged into **`https://10.10.253.2`** in Edge on `win-server-2025`.

---

## 5. `fw02` Web UI Configuration, Security Catch & Checkpoint

1. **Permanent WAN Web UI Access:**
   * Went to **Interfaces → [WAN]** → **unchecked `Block private networks`** *(required because `10.10.253.1` is an RFC 1918 private IP)* → **Save** → **Apply**.
   * Added WAN rule: `Pass | IPv4 TCP | Source: 10.10.253.1/32 | Dest: 10.10.253.2/32 | Port: 443 (https) | Allow Web UI from Azure Hyper-V Host` → **Save** → **Apply** *(re-enabled `pf` cleanly while keeping Web UI connected)*.
2. **Hostname & Domain:** Set `fw02` / `corp.slolearn.com` / DNS `1.1.1.1` under **System → Settings → General**.
3. **Created & Assigned Azure's 3 VLANs on `hn1` (`Interfaces → Devices → VLAN` + `Assignments`):**

   | Interface | VLAN Tag | Subnet (CIDR) | Gateway IP | Purpose |
   | :--- | :--- | :--- | :--- | :--- |
   | **`VLAN10`** | `10` | `10.10.10.0/24` | `10.10.10.1/24` | Identity & PKI (`dc01`, `dc02`, `ca01`) |
   | **`VLAN20`** | `20` | `10.10.20.64/26` | `10.10.20.65/26` | File Storage (`fs01` — Azure `/26` slice) |
   | **`VLAN30`** | `30` | `10.10.30.0/24` | `10.10.30.1/24` | Workstations (`client01`) |

4. **Created `Corp_VLANs` Alias & 2 Floating Rules:**
   * `Corp_VLANs` (`Network(s)`) = `10.10.0.0/16`
   * Rule 1 (`Allow DNS to fw02`): `Pass | IPv4 TCP/UDP | Source: any | Dest: This Firewall | Port: 53 (domain) | Quick ✅`
   * Rule 2 (`Allow Internet Only`): `Pass | IPv4 any | Source: any | Dest: ! Corp_VLANs | Quick ✅`

### Problem We Ran Into #3 — Security Catch: Floating Rules Applied to `*` (Including `WAN`!)
* Reviewing **Firewall → Rules** showed **`*`** in the first column (Interfaces) on both Floating rules:
  ```text
  * | IPv4 | TCP/UDP | * | * | This Firewall | domain | * | Allow DNS to fw02
  * | IPv4 | *       | * | * | ! Corp_VLANs  | *      | * | Allow Internet Only
  ```
* Leaving Interface unset (`*`) on a Floating rule applies it to **every interface — including `WAN`**, which would expose DNS and forwarding on WAN!
* **Fix:** Edited both Floating rules and explicitly selected **`VLAN10`, `VLAN20`, `VLAN30`** so the first column shows **`3`** (never `*`) → **Save** → **Apply**.

### 5. Checkpoint `fw02`
* In **Hyper-V Manager**, took a Checkpoint of `fw02` named **`fw02-base-vlans-clean`**.

---

## 6. Key Sysadmin & Network Engineer Terms Learned

* **Native VLAN & `-NativeVlanId 0`:** On an 802.1Q trunk carrying multiple VLANs, the Native VLAN is the single VLAN whose frames travel **untagged**. Setting `-NativeVlanId 0` on `fw02`'s Hyper-V trunk forces VLANs `10`, `20`, and `30` to always remain **explicitly tagged** so untagged frames never leak across VLANs (prevents VLAN hopping).
* **Access Port vs. Trunk Port Packet Flow:** Normal VMs (`dc01`, `fs01`, `client01`) use **Access ports** — Windows sends normal untagged frames and `vSwitch-Lab` adds/strips the VLAN tag transparently. Only routers/firewalls (`fw02`) use a **Trunk port** so one NIC can carry all 3 tagged VLANs.
* **ZFS vs. UFS:** FreeBSD filesystems (just like Windows uses NTFS/FAT32 and Linux uses ext4/XFS). **UFS** is lightweight/classic; **ZFS** is enterprise copy-on-write with data integrity checksums and Boot Environments (requires `3000+ MB` RAM in OPNsense 26.7).
* **RFC 1918:** The standard defining private (non-internet-routable) IPv4 ranges: `10.0.0.0/8`, `172.16.0.0/12`, and `192.168.0.0/16`. Must uncheck *Block private networks* on WAN whenever a firewall sits behind another private NAT link (`10.10.253.0/30`).
* **Floating Rule Interface Scope (`*` vs. `3`):** Always bind Floating rules to specific internal VLANs — leaving Interface as `*` inadvertently opens them on `WAN`.
* **Server Core vs. Desktop Experience (GUI) + RSAT:** Decided to build **`dc01` with GUI** for first-time visual learning of ADUC/DNS/DHCP/GPO, and **`dc02` + `ca01` on Server Core** to practice real enterprise headless administration via PowerShell and remote RSAT tools.

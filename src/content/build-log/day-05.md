---
title: "Configuring fw01 WAN, SSH Tunnel, 5 VLAN Gateways & Default-Deny Firewall Rules"
day: 5
date: "2026-12-18"
author: "Marko Spasovski"
environment: "debian-sysadmin virtual machine"
host: "ubuntu 26.04"
note: "Many things covered, including real troubleshooting of an IP conflict mistake I made \u2014 read the diagnostics and \"Learned\" sections carefully! IMPORTANT!"
layer: "Layer 1"
cloud: "GCP"
summary: "Diagnosed and fixed a WAN /30 IP conflict via ARP and ifconfig, secured permanent WAN Web UI access over SSH tunnel, built 5 VLAN SVIs, and enforced Default-Deny with !Corp_VLANs."
tags:
  - "OPNsense"
  - "VLAN"
  - "SVI"
  - "Default-Deny"
  - "ARP"
  - "Troubleshooting"
---

## 1. Changing the `root` Password & Verifying Interface Assignments

Logged into the `fw01` OPNsense console as `root` / `opnsense`, selected **`8` (Shell)**, and changed the `root` password.

Ensured **`vtnet0 = WAN`** and **`vtnet1 = LAN`** (if not, choose option **`1`** — *Assign interfaces*):
* Configure LAGGs? → **`n`**
* Configure VLANs? → **`n`**
* **WAN** interface name → **`vtnet0`**
* **LAN** interface name → **`vtnet1`**
* Optional 1 → press **Enter** (blank)
* Proceed? → **`y`**

**Learned:**
* **LAGGs (Link Aggregation Groups)** — also called LACP, NIC Teaming, or Port-Channel on Cisco — bundle 2 or more physical network cables/NICs into one combined link for two reasons:
  1. **Redundancy (failover):** If one cable or switch port fails, traffic automatically keeps flowing over the other cable(s).
  2. **Higher throughput:** Combining two 1 Gbps cables provides up to 2 Gbps of shared bandwidth across multiple connections.
* **VLANs:** Left as `n` here because we configure them later in the OPNsense Web UI.

---

## 2. Configuring the Static IP Address for `WAN` (`vtnet0`)

From the console menu, chose **`2`** (*Set interface IP address*):
```text
1 - LAN (vtnet1 - static)
2 - WAN (vtnet0 - dhcp, dhcp6)
```

Answered each prompt as follows:
* Configure IPv4 address WAN interface via DHCP? → **`n`**
* Enter the new WAN IPv4 address → **`10.10.255.2`**
* Subnet masks are entered as bit counts (CIDR notation, e.g., `255.255.255.0 = 24`, `255.255.0.0 = 16`, `255.0.0.0 = 8`).
  Enter the new WAN IPv4 subnet bit count (`1` to `32`) → **`30`**
* For a WAN, enter the new WAN IPv4 upstream gateway address (for a LAN, press ENTER for none) → **`10.10.255.1`**
* Do you want to use the gateway as the IPv4 name server, too? → **`n`**
* Enter the IPv4 name server or press ENTER for none → **`1.1.1.1`**
* Configure IPv6 address WAN interface via DHCP6? → **`n`**
* Enter the new WAN IPv6 address → press **Enter** (blank)
* Revert web GUI to HTTP? → **`n`**
* Do you want to generate a new self-signed web GUI certificate? → **`n`**
* Restore web GUI access defaults? → **`n`**

Then returned to the console menu, selected **`7` (Ping host)**, and pinged **`1.1.1.1`**.

**Learned:**
* **CIDR (Classless Inter-Domain Routing)** notation is the **`/number`** at the end of an IP address (e.g., `/30`, `/24`). Trick: **bigger number = smaller subnet (fewer IPs)**.

| CIDR | Subnet Mask | Total IPs | Usable Host IPs | Common Use |
| :--- | :--- | :--- | :--- | :--- |
| `/32` | `255.255.255.255` | `1` | `1` | Single exact host/route (e.g., GCP `10.156.0.3/32`) |
| `/30` | `255.255.255.252` | `4` | `2` | Point-to-point router link (`vmbr0` ↔ `fw01`) |
| `/28` | `255.255.255.240` | `16` | `14` | Small management / DMZ subnet |
| `/26` | `255.255.255.192` | `64` | `62` | Splitting a `/24` into 4 subnets |
| `/25` | `255.255.255.128` | `128` | `126` | Splitting a `/24` in half |
| `/24` | `255.255.255.0` | `256` | `254` | Standard VLAN / office LAN |
| `/16` | `255.255.0.0` | `65,536` | `65,534` | Whole company supernet (`10.10.0.0/16`) |

---

## 3. Problem We Ran Into — IP Conflict on WAN (`10.10.255.1` vs. `10.10.255.2`)

When trying to reach OPNsense (`10.10.255.2:443`) from `proxmox-cluster-1` and over the SSH tunnel, we got:
* `From 10.10.255.1 Destination Host Unreachable` (on `ping 10.10.255.2`)
* `channel 3: open failed: connect failed: No route to host` (on the SSH tunnel)

### Diagnostics We Ran (Step by Step)
1. Checked if OPNsense's web server (`lighttpd`) was listening inside **`fw01` Shell (`8`)**:
   ```sh
   sockstat -4 -l | grep lighttpd
   ```
   Output showed `lighttpd` listening on `*:443` and `*:80` — so the web server itself was running fine.

2. Checked Proxmox VM `100` (`fw01`) NIC wiring on **`proxmox-cluster-1`**:
   ```bash
   sudo qm config 100 | grep net
   ```
   Confirmed `net0` (`BC:24:11:F7:4C:CB`) was on `vmbr0` and `net1` (`BC:24:11:BB:F2:2D`) was on `vmbr1`.

3. Checked ARP table & tap interface on **`proxmox-cluster-1`**:
   ```bash
   ip neigh show dev vmbr0
   ip link show tap100i0
   ```
   Output showed `10.10.255.2 FAILED`, while IPv6 *did* see `fw01`'s MAC (`bc:24:11:f7:4c:cb`) — proving Layer 2 (`vmbr0` ↔ `tap100i0` ↔ `vtnet0`) was connected, and only IPv4 ARP for `.2` was failing.

4. Checked `vtnet0`'s actual IP inside **`fw01` Shell (`8`)**:
   ```sh
   ifconfig vtnet0
   ```
   **Root cause found:** `vtnet0` had `inet 10.10.255.1` — the **exact same IP as Proxmox `vmbr0`** (**IP conflict**!). Because `10.10.255.2` didn't exist on the network, Proxmox's ARP for `.2` failed.

### Fix
* Typed `exit` to return to the OPNsense menu → chose **`2`** (*Set interface IP address*) → **`WAN`** → set IPv4 to **`10.10.255.2`** with subnet **`30`** and upstream gateway **`10.10.255.1`**.

**Learned:**
* `Destination Host Unreachable` / `ip neigh` showing `FAILED` means **ARP failed** (the target IP isn't answering on Layer 2).
* Never assign the same IP to both ends of a `/30` link (`.1` = Proxmox `vmbr0`, `.2` = OPNsense `vtnet0`).

---

## 4. Accessing the OPNsense Web UI via SSH Tunnel

1. Temporarily disabled the firewall in **`fw01` Shell (`8`)** so OPNsense allows HTTPS on the private WAN link (`10.10.255.2` is private, not exposed to the internet):
   ```sh
   pfctl -d
   ```
2. From **`debian-sysadmin`**, forwarded local port `8443` through `proxmox-cluster-1` to OPNsense (`10.10.255.2:443`):
   ```bash
   ssh -L 8443:10.10.255.2:443 -i ~/.ssh/gcp-key markospasovski@<GCP_PUBLIC_IP>
   ```
   *(Or forward both Proxmox and OPNsense in one command: `ssh -L 8006:localhost:8006 -L 8443:10.10.255.2:443 -i ~/.ssh/gcp-key markospasovski@<GCP_PUBLIC_IP>`)*
3. Opened **`https://localhost:8443`** in Firefox, accepted the self-signed certificate warning, and logged in as **`root`** with the new root password.

---

## 5. General Settings (`System → Settings → General`)

* **Hostname:** `fw01`
* **Domain:** `corp.slolearn.com`
* **Time zone:** `Europe/Ljubljana`
* **DNS servers:** `1.1.1.1` and `8.8.8.8` (Gateway: `none` — uses default WAN gateway `10.10.255.1`)
* Clicked **Save**

**Gotcha:**
* Clicking **Save** reloaded OPNsense and re-enabled `pf`, which temporarily blocked `https://localhost:8443` again (`channel 3: open failed: No route to host`).
* **Fix:** Ran `pfctl -d` once more in **`fw01` Shell (`8`)**, refreshed the Web UI, and immediately added the permanent WAN rule below.

---

## 6. Permanent WAN Web UI Rule & Hardware Offloading

### 1. Unblock Private Networks on WAN (`Interfaces → [WAN]`)
* **Block private networks:** **Unchecked** *(required because `10.10.255.0/30` is an RFC 1918 private network)*
* **Block bogon networks:** **Unchecked**
* Clicked **Save** → **Apply**

### 2. Add Permanent WAN Allow Rule (`Firewall → Rules → +`)
* **Enabled:** Checked ✅
* **Categories:** *(empty)*
* **Description:** `Allow Web UI from Proxmox SSH tunnel`
* **Invert Interface:** Unchecked
* **Interface:** `WAN`
* **Quick:** Checked ✅
* **Action:** `Pass`
* **Direction:** `in`
* **Version:** `IPv4`
* **Protocol:** `TCP`
* **Invert Source:** Unchecked
* **Source:** `10.10.255.1/32`
* **Source Port:** `any`
* **Invert Destination:** Unchecked
* **Destination:** `WAN address` (`10.10.255.2/32`)
* **Destination Port:** `443` (HTTPS)
* **Log:** Checked ✅
* **Gateway:** `none`
* Clicked **Save** → **Apply** *(re-enables `pf` permanently while keeping `https://localhost:8443` working)*

### 3. Verify Hardware Offloading Disabled (`Interfaces → Settings`)
Confirmed all 3 checkboxes were already **checked** (crucial for Proxmox VirtIO + VLANs):
* **Disable hardware checksum offload:** Checked ✅
* **Disable hardware TCP segmentation offload:** Checked ✅
* **Disable hardware large receive offload:** Checked ✅

**Learned:**
* Firewall rules on the **same interface** are evaluated **top-to-bottom** (first matching `Quick` rule wins), so specific **Allow** rules always go above broader **Block** rules.

---

## 7. Creating the 5 VLAN Gateways (SVIs) on `vtnet1` (LAN Trunk)

### 1. Create VLAN Devices (`Interfaces → Devices → VLAN → +`)
Created 5 VLAN devices with **Device** left blank (auto-named `vlan01`–`vlan05`), **Parent = `vtnet1`**, **VLAN priority = `Best Effort (0, default)`**:

| Device | Parent | VLAN Tag | Description |
| :--- | :--- | :--- | :--- |
| `vlan01` | `vtnet1` | `10` | `VLAN10_Identity` |
| `vlan02` | `vtnet1` | `20` | `VLAN20_Servers` |
| `vlan03` | `vtnet1` | `30` | `VLAN30_Workstations` |
| `vlan04` | `vtnet1` | `40` | `VLAN40_SIEM` |
| `vlan05` | `vtnet1` | `50` | `VLAN50_DMZ` |

* Clicked **Apply**

### 2. Assign Interfaces (`Interfaces → Assignments → +`)
Added each VLAN device (leaving **Identifier** auto-assigned `opt1`–`opt5` and **Lock** unchecked):
* `opt1` — **Description:** `VLAN10` · **Device:** `vlan01` (Tag 10)
* `opt2` — **Description:** `VLAN20` · **Device:** `vlan02` (Tag 20)
* `opt3` — **Description:** `VLAN30` · **Device:** `vlan03` (Tag 30)
* `opt4` — **Description:** `VLAN40` · **Device:** `vlan04` (Tag 40)
* `opt5` — **Description:** `VLAN50` · **Device:** `vlan05` (Tag 50)
* Clicked **Apply**

### 3. Enable & Set Static Gateway IPs (`Interfaces → [VLAN10]` through `[VLAN50]`)
For each of the 5 interfaces:
* **Enable Interface:** Checked ✅
* **IPv4 Configuration Type:** `Static IPv4`
* **IPv4 Upstream Gateway:** `Auto-detect` / `none`
* **IPv4 Address:**
  * `VLAN10` → `10.10.10.1` / `24`
  * `VLAN20` → `10.10.20.1` / `24`
  * `VLAN30` → `10.10.30.1` / `24`
  * `VLAN40` → `10.10.40.1` / `24`
  * `VLAN50` → `10.10.50.1` / `24`
* Clicked **Save** → **Apply changes** on each

---

## 8. Firewall Alias & Default-Deny + Internet-Only Rules (`VLAN20` & `VLAN30`)

### 1. Create Alias (`Firewall → Aliases → +`)
* **Enabled:** Checked ✅
* **Name:** `Corp_VLANs`
* **Type:** `Network(s)`
* **Content:** `10.10.0.0/16`
* **Categories:** *(empty)*
* **Statistics:** Enabled ✅
* **Description:** `All internal corp VLANs`
* Clicked **Save** → **Apply**

### 2. Add Firewall Rules (`Firewall → Rules → +`)

**Rule 1 — Allow DNS to `fw01`**
* **Enabled:** Checked ✅
* **Description:** `Allow DNS to fw01`
* **Interface:** `VLAN20`, `VLAN30`
* **Quick:** Checked ✅
* **Action:** `Pass`
* **Direction:** `in`
* **Version:** `IPv4`
* **Protocol:** `TCP/UDP`
* **Source:** `any`
* **Source Port:** `any`
* **Destination:** `This Firewall` *(or `any`)*
* **Destination Port:** `53` (DNS)
* **Gateway:** `none`
* Clicked **Save**

**Rule 2 — Allow Internet ONLY (Keeps Inter-VLAN Default-Deny!)**
* **Enabled:** Checked ✅
* **Description:** `Allow Internet only (Block inter-VLAN)`
* **Interface:** `VLAN20`, `VLAN30`
* **Quick:** Checked ✅
* **Action:** `Pass`
* **Direction:** `in`
* **Version:** `IPv4`
* **Protocol:** `any`
* **Source:** `any`
* **Source Port:** `any`
* **Invert Destination:** Checked ✅ *(means **NOT**)*
* **Destination:** `Corp_VLANs` (`10.10.0.0/16`)
* **Destination Port:** `any`
* **Gateway:** `none`
* **Log:** Checked ✅
* Clicked **Save** → **Apply**

**Learned (Why this works):**
* Setting **Invert Destination (`!`) = `Corp_VLANs` (`10.10.0.0/16`)** lets VMs on VLAN 20 and VLAN 30 reach the internet (`1.1.1.1`, `apt`, etc.), while any traffic between internal VLANs (e.g., VLAN 30 → VLAN 20) does **not** match and falls through to OPNsense's **Default-Deny** rule.

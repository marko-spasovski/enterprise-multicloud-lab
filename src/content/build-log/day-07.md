---
title: "Finalizing fw01 on GCP Proxmox (Multi-Cloud v2.0, VLSM /26, Break-Tests & Snapshot)"
day: 7
date: "2026-12-20"
author: "Marko Spasovski"
environment: "debian-sysadmin virtual machine (XFCE) & proxmox-cluster-1 (GCP)"
host: "ubuntu 26.04"
note: "Completed Layer 1 on GCP! Aligned `fw01` to the Multi-Cloud v2.0 plan (removed VLAN 10/30/40, shrank VLAN 20 to `/26`), ran full Layer 1 firewall & VLAN break-tests, cleaned up all throwaway VMs & templates, verified zero orphaned disks, snapshotted `fw01`, and froze GCP before moving to Azure Layer 2."
layer: "Layer 1"
cloud: "GCP"
summary: "Aligned fw01 to Multi-Cloud v2.0 with VLSM /26 subnetting on VLAN 20, executed Default-Deny & VLAN 99 ARP break-tests, verified zero orphaned disks, and snapshotted fw01."
tags:
  - "VLSM"
  - "OPNsense"
  - "Break-Test"
  - "ARP"
  - "Proxmox Snapshots"
  - "Layer 1"
---

## 1. Aligning `fw01` (OPNsense 26.7) to Multi-Cloud v2.0

Under the **v2.0 Multi-Cloud Master Plan**, the 5 corporate VLANs are split across 3 cloud firewalls (`fw01` GCP, `fw02` Azure, `fw03` AWS) linked over WireGuard (`10.99.0.0/24`). Keeping unused VLANs 10, 30, and 40 on `fw01` would cause local route conflicts once WireGuard routes those subnets to Azure and AWS.

### 1. Deleting Unused VLANs (`VLAN10`, `VLAN30`, `VLAN40`) on `fw01`
Instead of only disabling them, we **deleted** them completely for a cleaner config with no stale tabs or bindings, using this exact OPNsense 26.7 order to avoid "device in use" errors:

1. **Remove references first:** Unchecked `VLAN10`, `VLAN30`, and `VLAN40` from OPNsense **Floating rules** (leaving only `VLAN20` and `VLAN50`), and ensured no DHCP/Group references remained.
2. **Unassign interfaces:** Went to **Interfaces → Assignments**, clicked the **trash icon** next to `VLAN10`, `VLAN30`, and `VLAN40` → **Save**.
3. **Delete VLAN devices:** Went to **Interfaces → Devices → VLAN** *(previously `Other Types → VLAN`)*, deleted VLAN tags `10`, `30`, and `40` → **Apply**.

### 2. Shrinking `VLAN20` from `/24` to `/26`
* Went to **Interfaces → [VLAN20]**.
* Changed Static IPv4 from `10.10.20.1 / 24` → **`10.10.20.1 / 26`** → **Save** → **Apply changes**.
* Kept **`VLAN50`** enabled at **`10.10.50.1 / 24`**.
* Kept the **`Corp_VLANs`** alias untouched at **`10.10.0.0/16`** so `! Corp_VLANs` continues to block all inter-VLAN traffic across all 3 clouds once WireGuard is connected.

### 3. Verified Final `fw01` Aliases & Firewall Rules
Confirmed in **Firewall → Aliases** (`/ui/firewall/alias`):
* `Corp_VLANs` = `10.10.0.0/16`
* Only `__lan_network`, `__lo0_network`, `__opt2_network` (`VLAN20 net`), `__opt5_network` (`VLAN50 net`), and `__wan_network` remain.

Confirmed in **Firewall → Rules** (`/ui/firewall/filter`):
```text
# Floating rules (applied to 2 interfaces: VLAN20 & VLAN50):
2 | IPv4 | TCP/UDP | * | * | This Firewall | domain | * | Allow DNS to fw01
2 | IPv4 | *       | * | * | ! Corp_VLANs  | *      | * | Allow Internet only (Block inter-VLAN)

# WAN rules:
WAN | IPv4 | TCP | 10.10.255.1/32 | * | 10.10.255.2/32 | https | * | Allow Web UI from Proxmox SSH tunnel
WAN | IPv4 | TCP | 10.10.255.1/32 | * | 10.10.255.2/32 | ssh   | * | Allow SSH from Proxmox
```

---

## 2. Where VLAN IPs Live & VLSM Subnetting (`/24` vs. `/26`)

### Where Each Network Layer Is Configured
| Component | Layer / Role | IP Configuration |
| :--- | :--- | :--- |
| **`vmbr0` (Proxmox)** | WAN transit link only | `10.10.255.1/30` (host) ↔ `10.10.255.2/30` (`fw01` WAN). **Never put VLAN IPs here.** |
| **`vmbr1` (Proxmox)** | **Layer 2** VLAN-aware switch | **No IP address at all.** Only assigns **VLAN Tags** (`20` or `50`) to each VM's NIC. |
| **`fw01` (OPNsense)** | **Layer 3** Gateway / Router | **Interfaces → [VLAN20]** = `10.10.20.1/26`, **[VLAN50]** = `10.10.50.1/24`. |
| **Guest VM OS** | Host static IP | Configured inside the VM (`/etc/network/interfaces`, Netplan, or `nmcli`) pointing gateway to `fw01`. |

### `/24` vs. `/26` Subnetting Breakdown
Formula: **Usable IPs** = <code>2<sup>(32 - CIDR)</sup> - 2</code> *(minus 1 for Network ID and 1 for Broadcast)*.

| CIDR | Subnet Mask | Total IPs | Usable IPs | Lab Example |
| :--- | :--- | :--- | :--- | :--- |
| **`/24`** | `255.255.255.0` | `256` | `254` | VLAN 50: `10.10.50.0/24` → `.50.1` – `.50.254` (`.0` net, `.255` bcast) |
| **`/26`** | `255.255.255.192` | `64` | `62` | VLAN 20 GCP: `10.10.20.0/26` → `.20.1` – `.20.62` (`.0` net, `.63` bcast) |

### How VLAN 20 (`10.10.20.0/24`) Splits Across All 3 Clouds (Zero Overlap)
| Cloud / Owner | Subnet (CIDR) | Network ID | Usable Range (62 IPs) | Gateway | Broadcast |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **GCP** (`fw01`) | `10.10.20.0/26` | `.20.0` | `.20.1` – `.20.62` | `.20.1` | `.20.63` |
| **Azure** (`fw02`) | `10.10.20.64/26` | `.20.64` | `.20.65` – `.20.126` | `.20.65` | `.20.127` |
| **AWS** (`fw03`) | `10.10.20.128/26` | `.20.128` | `.20.129` – `.20.190` | `.20.129` | `.20.191` |
| *(Spare)* | `10.10.20.192/26` | `.20.192` | `.20.193` – `.20.254` | — | `.20.255` |

### Planned GCP Layer 3 VMs (Deferred Until After Azure + WireGuard)
We did **not** build these yet — they will be built in Layer 3 on real Ubuntu 26.04 / RHEL 9–10 ISOs so they can join `dc01` (Azure) and pull `ca01` certs immediately:
* `lnx01` — VLAN 20 (`10.10.20.10/26`, Ubuntu 26.04 LVM)
* `rhel01` — VLAN 20 (`10.10.20.11/26`, RHEL 9/10)
* `mail01` — VLAN 20 (`10.10.20.12/26`, Ubuntu 26.04)
* `proxy01` — VLAN 50 (`10.10.50.10/24`, RHEL 9/10)

---

## 3. Layer 1 Verification & VLAN Break-Test (`srv01` & `dmz01`)

Used the existing Debian linked clones **`srv01`** (VM `210`, VLAN 20, `10.10.20.10/26`) and **`dmz01`** (VM `510`, VLAN 50, `10.10.50.10/24`) to run all 4 Layer 1 verification tests:

1. **Internet NAT + DNS (Both VMs):** Confirmed `ping -c 3 1.1.1.1` and `curl -I https://deb.debian.org` succeeded on both VLAN 20 and VLAN 50. ✅
2. **Default-Deny (Inter-VLAN Block):** Ran `ping -c 3 10.10.20.10` from `dmz01` (`10.10.50.10`) → 100% packet loss and logged as `block` (`Default deny`) in OPNsense **Firewall → Log Files → Live View**. ✅
3. **Explicit Allow Rule:**
   * Added a temporary Pass rule in **Firewall → Rules** on **Interface: `VLAN50`** *(not `LAN` or `WAN` — OPNsense evaluates rules **inbound** on the interface where traffic enters the firewall!)*:
     * `Pass | IPv4 | ICMP | Source: 10.10.50.10/32 | Dest: 10.10.20.10/32 | Log: checked` → **Save & Apply**.
   * Re-ran `ping -c 3 10.10.20.10` from `dmz01` → succeeded and logged as `pass`. ✅
   * Deleted the temporary ICMP rule and clicked **Apply**.
4. **VLAN Break-Test (L2 Isolation & ARP Diagnosis):**
   * Changed `dmz01`'s Proxmox NIC VLAN tag from `50` → `99`.
   * Flushed ARP table (`sudo ip neigh flush all`) and attempted `ping -c 3 10.10.50.1` while inspecting `ip neigh` (`INCOMPLETE` / `FAILED`) and `tcpdump` (unanswered ARP requests). ✅

### Problem We Ran Into — Could Not Ping `10.10.50.1` After Changing VLAN Tag Back to `50`
* After restoring `dmz01`'s Proxmox NIC VLAN tag back to **`50`**, running `ping 10.10.50.1` still failed!
* **Root Cause:** Our `fw01` Floating rules only allow **DNS (`:53`)** to `This Firewall` and **Internet (`! Corp_VLANs`)**. Because `10.10.50.1` is inside `Corp_VLANs` (`10.10.0.0/16`), **`fw01` blocks ICMP pings to its own gateway IP by Default-Deny** — even when VLAN 50 is 100% healthy!
* **Verification:**
  ```bash
  ip neigh            # Showed 10.10.50.1 resolved to fw01's MAC (REACHABLE/STALE) -> L2 ARP works!
  ping -c 3 1.1.1.1   # Succeeded -> L3 routing & NAT through 10.10.50.1 work!
  ```
* **Learned:** Never rely solely on pinging a firewall's own gateway IP to verify L2 VLAN health when Default-Deny blocks ICMP to `This Firewall`. Check `ip neigh` (proves L2 ARP) and an explicitly allowed destination like `1.1.1.1` (proves L3 routing + NAT).

---

## 4. Proxmox VM Cleanup, Linked Clone Removal & Storage Verification

Removed all obsolete v1.0 VMs (`110` `dc01`, `310` `ws01`, `410` `siem01`), throwaway test VMs (`210` `srv01`, `510` `dmz01`), and the `test-srv` Debian template so only **`fw01` (VM `100`)** remains on GCP.

### Problems We Ran Into
1. **Destroy popup `Input error. This field is required.`:**
   * Proxmox requires typing the **VM ID** (e.g., `510`) into the confirmation box at the top of the **More → Remove** dialog before the Remove button unlocks.
2. **Linked Clone Deletion Order:**
   * Because `510` (`dmz01`) and `210` (`srv01`) were **linked clones** of `test-srv`, all linked clones must be deleted **first**, and the **`test-srv` template deleted last** (Proxmox blocks template deletion while clones depend on its base disk).
3. **Forgetting to check `Purge` & `Destroy unreferenced disks` on `110`, `310`, `410`:**
   * Proxmox **always** destroys attached/referenced disks automatically; those checkboxes only clean up detached/unused disks and scheduled jobs.
4. **`pvesm: command not found` over SSH:**
   * Running `pvesm` as `markospasovski` failed because `/usr/sbin` is not in a non-root user's `$PATH` on Debian/Proxmox.
   * **Fix:** Ran with `sudo`:
     ```bash
     sudo pvesm list local
     ```
   * **Verified Clean Storage Output:**
     ```text
     Volid                                     Format  Type             Size VMID
     local:100/vm-100-disk-0.qcow2             qcow2   images    17179869184 100
     local:iso/debian-13.8.0-amd64-netinst.iso iso     iso         794820608
     local:iso/OPNsense-26.7-dvd-amd64.iso     iso     iso        2101714944
     ```
   * Confirmed **zero orphaned disks** — only `fw01` (`100`) and the two ISOs remain!

---

## 5. `fw01` Snapshot & GCP Cost-Control Freeze

1. **Took Proxmox Snapshot of `fw01` (UI):**
   * Selected **`100 (fw01)` → Snapshots → Take Snapshot**.
   * Named **`l1-v2-clean`** with **Include RAM unchecked** *(native `qcow2` snapshot — faster, smaller, and stored directly inside `vm-100-disk-0.qcow2` on GCP; no need to download it)*.
2. **Shut Down `fw01` & Stopped GCP Host:**
   * Gracefully shut down `fw01` in Proxmox.
   * Stopped `proxmox-cluster-1` in Google Cloud Console to pause compute billing while working on Azure Layer 2.

---

## 6. Key Sysadmin & Network Engineer Terms Learned

* **VLSM (Variable Length Subnet Masking):** Dividing a network (like `10.10.20.0/24`) into smaller, non-overlapping subnets (`/26` = 62 usable hosts each) so multiple cloud sites can share a logical VLAN tier without routing conflicts over WireGuard.
* **Layer 2 VLAN-Aware Bridge (`vmbr1`) vs. Layer 3 SVI (`fw01`):** A Proxmox VLAN-aware bridge only switches tagged Ethernet frames at Layer 2 and holds **no IP addresses**; OPNsense holds the Layer 3 gateway IPs (SVIs) and routes between VLANs.
* **OPNsense Inbound Rule Model:** Firewall rules are placed on the interface where traffic **enters** the firewall (`Direction: in`). Traffic from `dmz01` (`10.10.50.10`) → `srv01` (`10.10.20.10`) is evaluated on **`VLAN50`**, not `LAN` or `WAN`.
* **Layer 2 ARP vs. Layer 3 Firewall Drop:** `ip neigh` resolving a gateway's MAC address (`REACHABLE`/`STALE`) proves Layer 2 VLAN tagging works even if Layer 3 ICMP pings to that gateway are blocked by Default-Deny.
* **Linked Clone Dependency Order:** In Proxmox, a base template cannot be destroyed while any linked clone still references its disk — always destroy clones before the template.
* **`/usr/sbin` & Non-Root `$PATH`:** Admin binaries (`pvesm`, `qm`, `usermod`) live in `/usr/sbin` and require `sudo` (or full path) when logged in as a standard user on Debian/Proxmox.
* **`qcow2` Disk-Only Snapshots:** Unchecking **Include RAM** captures a clean disk + VM config checkpoint without saving gigabytes of memory state.

---
title: "Testing OPNsense, VM Templates, 2-Hop SSH ProxyJump & Static GCP IPs"
day: 6
date: "2026-12-19"
author: "Marko Spasovski"
environment: "debian-sysadmin virtual machine (XFCE) & proxmox-cluster-1 (GCP)"
host: "ubuntu 26.04"
note: "Many things covered, including real troubleshooting of firewall rules, Debian networking, SSH ProxyJump, and keyrings \u2014 read the \"Problem we ran into\" and \"Learned\" sections carefully!"
layer: "Layer 1"
cloud: "GCP"
summary: "Debugged blocked DNS on VLAN20, prepared clean machine-id-stripped Proxmox templates, solved Debian ip addr flush stale IP issues, and built passwordless 2-hop SSH ProxyJump."
tags:
  - "OPNsense"
  - "DNS"
  - "Templates"
  - "SSH ProxyJump"
  - "Debian"
  - "Troubleshooting"
---

## 1. Troubleshooting DNS Blocked on `VLAN20` (`Default deny / state violation rule`)

### Problem We Ran Into
In OPNsense **Firewall → Log Files → Live View**, `test-srv` (`10.10.20.10`) on `VLAN20` was flooding the logs every 5 seconds with blocked DNS packets:

```text
Interface | Dir | Timestamp           | Proto | Source             | Destination    | Action | Rule
VLAN20    | In  | 2026-12-19T20:28:54 | UDP   | 10.10.20.10:47700  | 10.10.20.1:53  | block  | Default deny / state violation rule
VLAN20    | In  | 2026-12-19T20:28:53 | UDP   | 10.10.20.10:55431  | 10.10.20.1:53  | block  | Default deny / state violation rule
VLAN20    | In  | 2026-12-19T20:28:49 | UDP   | 10.10.20.10:47700  | 10.10.20.1:53  | block  | Default deny / state violation rule
VLAN20    | In  | 2026-12-19T20:28:48 | UDP   | 10.10.20.10:55431  | 10.10.20.1:53  | block  | Default deny / state violation rule
VLAN20    | In  | 2026-12-19T20:28:43 | UDP   | 10.10.20.10:49188  | 10.10.20.1:53  | block  | Default deny / state violation rule
```

**Root Cause Found:**
Checking **Firewall → Rules** (`/ui/firewall/filter` — OPNsense 26.x unified rules UI), our first Floating rule (`Allow DNS to fw01`) was misconfigured:

```text
# BROKEN RULE:
Interfaces: 2 | IPv4 | TCP/UDP | Source: * | Dest: ! Corp_VLANs | Port: * | Allow DNS to fw01
```

* Because **Destination** was set to **`! Corp_VLANs`** *(inverted = anything NOT in `10.10.0.0/16`)*, and `10.10.20.1` (`fw01`) **is inside** `Corp_VLANs`, DNS requests to `10.10.20.1:53` never matched `Allow DNS to fw01`.
* They also didn't match `Allow Internet only (! Corp_VLANs)`, so they fell straight through to OPNsense's implicit **Default deny** rule.
* Because DNS clients retry every ~5 seconds when they get no answer, it spammed the firewall logs.

### Fix on OPNsense (`fw01`)
1. Go to **Firewall → Rules** (`/ui/firewall/filter`).
2. Click **Edit (pencil)** on **`Allow DNS to fw01`** under **Floating rules** and change:
   * **Destination / Invert:** **Unchecked**
   * **Destination:** `This Firewall` *(matches `10.10.10.1`–`10.10.50.1` on `fw01`)*
   * **Destination port:** `domain` / `53` *(so only DNS is opened to `fw01`, not all ports)*
   * **Quick:** Checked ✅
3. Keep `Allow DNS to fw01` **above** `Allow Internet only (Block inter-VLAN)`.
4. Click **Save** → **Apply**.

```text
# FIXED FLOATING RULE:
Interfaces: 2 | IPv4 | TCP/UDP | Source: * | Dest: This Firewall | Port: domain (53) | Allow DNS to fw01
```

*(Note on OPNsense 26.x UI: Interfaces are no longer separate links in the left sidebar under `Firewall → Rules`. To add a rule for a specific VLAN, click **`+` Add** on `/ui/firewall/filter` and choose the interface in the **Interface** dropdown.)*

### Verification on `test-srv`
* Tried `resolvectl status` → got `command not found` (minimal Debian uses `/etc/resolv.conf` directly, not `systemd-resolved`).
* Checked DNS config and tested resolution & IPv4 connectivity:
  ```bash
  cat /etc/resolv.conf
  # Output:
  # search corp.slolearn.com
  # nameserver 10.10.20.1

  getent hosts google.com    # Returned IPv6 addresses -> DNS via 10.10.20.1 works!
  ping -4 -c 2 google.com    # 100% received -> IPv4 DNS + Internet NAT work!
  ```

---

## 2. Preparing `test-srv` as a Clean Proxmox VM Template

Before cloning `test-srv` into multiple VLAN servers, we prepared it so every clone comes with **SSH** and **`sudo`** pre-configured.

### 1. Install & Enable OpenSSH Server
```bash
sudo apt update && sudo apt install -y openssh-server
sudo systemctl enable --now ssh
sudo systemctl status ssh   # Confirmed: active (running)
```

### 2. Install `sudo` and Add User to `sudo` Group
As `root` on Debian:
```bash
apt install -y sudo
usermod -aG sudo marko
# (If "usermod: command not found" after using `su` instead of `su -`, run: /usr/sbin/usermod -aG sudo marko)
```

**Problem we ran into:**
* Even after adding the user to `sudo`, running `sudo` gave `marko is not in the sudoers file`.
* Checking `groups marko` from `root` showed `sudo`, while the logged-in user's shell did not.
* **Why:** `groups <username>` reads `/etc/group` (updated on disk), but an **already-open login session** keeps the old group list until you log out and log back in.
* **Fix:** Typed `exit` to log out and logged back in → `sudo` worked immediately.

### 3. Clear `machine-id` and Power Off Before Converting to Template
Checked existing IDs on `test-srv`:
```bash
cat /etc/machine-id
# 66ed34ac02ff42ea85c4ede958de6e12
cat /var/lib/dbus/machine-id
# 66ed34ac02ff42ea85c4ede958de6e12
```

Cleared both **right before shutting down** (do NOT boot the VM again before converting to template, because `systemd` regenerates `/etc/machine-id` on boot):
```bash
sudo truncate -s 0 /etc/machine-id && sudo rm -f /var/lib/dbus/machine-id && sudo systemctl poweroff
```

* In Proxmox Web UI: Right-clicked `test-srv` → **Convert to Template**.

**Learned:**
* If you clone a Linux VM without clearing `/etc/machine-id`, all clones share the same DUID and can request the **exact same DHCP IP** from the router.

---

## 3. Enabling SSH Access to VLAN VMs via `fw01` (ProxyJump)

### Why Proxmox Couldn't Ping `10.10.20.10` Directly
* `proxmox-cluster-1` sits on `fw01`'s **WAN** transit link (`10.10.255.1/30`).
* `10.10.20.10` is **behind** OPNsense on `VLAN20`.
* Proxmox has no route to `10.10.20.0/24`, and `fw01` blocks unsolicited inbound WAN traffic by default.
* **Solution:** Jump through `fw01` (`10.10.255.2`), which *is* connected to all VLANs (`10.10.10.1`–`10.10.50.1`).

### 1. Add Permanent WAN SSH Rule on OPNsense (`fw01`)
In **Firewall → Rules**, cloned `Allow Web UI from Proxmox SSH tunnel` and modified:
* **Action:** `Pass` | **Interface:** `WAN` | **Direction:** `in` | **Protocol:** `IPv4 TCP`
* **Source:** `10.10.255.1/32`
* **Destination:** `10.10.255.2/32`
* **Destination port:** `22` *(In OPNsense 26.x UI, port is a single box: type `22` for a single port, or `start-end` like `8000-8010` for a range)*
* **Description:** `Allow SSH from Proxmox`
* Clicked **Save** → **Apply**.

Resulting WAN rules:
```text
WAN | IPv4 | TCP | 10.10.255.1/32 | * | 10.10.255.2/32 | https | * | Allow Web UI from Proxmox SSH tunnel
WAN | IPv4 | TCP | 10.10.255.1/32 | * | 10.10.255.2/32 | ssh   | * | Allow SSH from Proxmox
```

### 2. Enable Secure Shell on OPNsense (`fw01`)
**Problem we ran into:**
Testing `ssh -J root@10.10.255.2 markospasovski@10.10.20.10` from `proxmox-cluster-1` gave:
```text
markospasovski@proxmox-cluster-1:~$ ssh -J root@10.10.255.2 markospasovski@10.10.20.10
root@10.10.255.2: Permission denied (publickey).
Connection closed by UNKNOWN port 65535
```
* Reaching `10.10.255.2` proved the WAN firewall rule worked, but OPNsense rejected password login by default.
* **Fix:** Went to **System → Settings → Administration → Secure Shell**, checked:
  * **Enable Secure Shell** ✅
  * **Permit root user login** ✅
  * **Permit password login** ✅ *(temporarily until SSH key auth was added)*
  * Clicked **Save**.

### 3. Confirmed Working Jump into `test-srv`
```text
markospasovski@test-srv:~$ ip addr
1: lo: <LOOPBACK,UP,LOWER_UP> mtu 65536 qdisc noqueue state UNKNOWN group default qlen 1000
    inet 127.0.0.1/8 scope host lo
2: ens18: <BROADCAST,MULTICAST,UP,LOWER_UP> mtu 1500 qdisc fq_codel state UP group default qlen 1000
    link/ether bc:24:11:98:6b:cf brd ff:ff:ff:ff:ff:ff
    inet 10.10.20.10/24 brd 10.10.20.255 scope global ens18
       valid_lft forever preferred_lft forever

markospasovski@test-srv:~$ cat /etc/resolv.conf
search corp.slolearn.com
nameserver 10.10.20.1
```
*(Notice `valid_lft forever` — confirms the IP is **static**, so clones must have their IP changed before running simultaneously!)*

---

## 4. Deploying & Configuring All 5 VLAN VMs

### 1. Verified All 5 VLANs on OPNsense (`Interfaces → Assignments`)
| Identifier | Name | Device | VLAN Tag | Subnet | Gateway |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `opt1` | `VLAN10` | `vlan01` (`VLAN10_Identity`) | `10` | `10.10.10.0/24` | `10.10.10.1` |
| `opt2` | `VLAN20` | `vlan02` (`VLAN20_Servers`) | `20` | `10.10.20.0/24` | `10.10.20.1` |
| `opt3` | `VLAN30` | `vlan03` (`VLAN30_Workstations`) | `30` | `10.10.30.0/24` | `10.10.30.1` |
| `opt4` | `VLAN40` | `vlan04` (`VLAN40_SIEM`) | `40` | `10.10.40.0/24` | `10.10.40.1` |
| `opt5` | `VLAN50` | `vlan05` (`VLAN50_DMZ`) | `50` | `10.10.50.0/24` | `10.10.50.1` |

* Updated both OPNsense **Floating rules** (`Allow DNS to fw01` and `Allow Internet only`) to apply to all **5 VLAN interfaces** (instead of `2`) → **Save** → **Apply**.

### 2. Cloned 5 VMs from Template (Linked Clones)
Used **VM ID = VLAN + Host** and **Name = Role** convention:

| VM ID | Name | Proxmox VLAN Tag | Static IP | Gateway & DNS |
| :--- | :--- | :--- | :--- | :--- |
| `110` | `dc01` | `10` | `10.10.10.10/24` | `10.10.10.1` |
| `210` | `srv01` | `20` | `10.10.20.10/24` | `10.10.20.1` |
| `310` | `ws01` | `30` | `10.10.30.10/24` | `10.10.30.1` |
| `410` | `siem01` | `40` | `10.10.40.10/24` | `10.10.40.1` |
| `510` | `dmz01` | `50` | `10.10.50.10/24` | `10.10.50.1` |

* **Gotcha (`210 invalid format` in Proxmox Clone dialog):** Caused by a hidden leading/trailing space when copy-pasting or typing in the wrong field. Clearing the box and typing `210` manually fixed it.
* Updated **Hardware → Network Device → VLAN Tag** on each VM before booting.

### 3. Manual Network & Hostname Config on Each VM (`nano`)
On each clone (example below for `ws01` on VLAN 30 — replaced `30` with `10`, `20`, `40`, `50` accordingly):

1. **Edit `/etc/network/interfaces`** (`sudo nano /etc/network/interfaces`):
   ```text
   iface ens18 inet static
       address 10.10.30.10/24
       gateway 10.10.30.1
       dns-nameservers 10.10.30.1
       dns-search corp.slolearn.com
   ```
2. **Edit `/etc/resolv.conf`** (`sudo nano /etc/resolv.conf`):
   ```text
   search corp.slolearn.com
   nameserver 10.10.30.1
   ```
   *(Updated DNS in **both** `/etc/network/interfaces` and `/etc/resolv.conf` so `resolvconf` never overwrites it back to `10.10.20.1` on reboot.)*
3. **Update Hostname & `/etc/hosts`**:
   ```bash
   sudo hostnamectl set-hostname ws01
   sudo nano /etc/hosts
   ```
   Updated the `127.0.1.1` line to match:
   ```text
   127.0.1.1   ws01.corp.slolearn.com ws01
   ```
   *(Gotcha: `sudo nano /etc/hosts` printed `Temporary failure in name resolution` right after `hostnamectl` — completely harmless! It happens because `sudo` looks up the new hostname in `/etc/hosts` before you've updated it, and disappears immediately after saving `/etc/hosts`.)*
4. **Apply New IP Without Rebooting:**
   * **Problem we ran into:** Running `systemctl restart networking` alone left the old static IP stuck on `ens18` in `ip addr`.
   * **Fix:** Flush the old address first, then restart networking:
     ```bash
     sudo ip addr flush dev ens18 && sudo systemctl restart networking
     ```
5. Verified all 5 VMs with `ip addr` and `ping -4 -c 2 google.com` ✅.

---

## 5. Reserving Static IPs on GCP (`proxmox-cluster-1`)

Promoted `proxmox-cluster-1`'s IPs to **Static** in **Google Cloud Console → VPC network → IP addresses** (`europe-west3-c`):

| Resource Name | IP Address | Access Type | Type | Region | Cost |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `proxmox-cluster-1` | `<GCP_PUBLIC_IP>` | External | Static IPv4 | `europe-west3` | `$0.005/hr` (`$0.12/day`, `~$3.65/mo`) |
| `proxmox-cluster-1-internal` | `10.156.0.3` | Internal | Static IPv4 | `europe-west3` | `$0` (Free) |

**GCP IP Pricing Rules to Remember:**
* While a standard VM is **running**, ephemeral and static external IPv4s cost the **exact same** (`$0.005/hr`).
* While the VM is **stopped**, an attached static IP still bills `$0.005/hr` (`$0.12/day`).
* If you **delete** the VM and forget to release the static IP (unassigned/idle), GCP charges **double**: `$0.01/hr` (`$0.24/day`, `~$7.30/mo`). Always release unused static IPs!

---

## 6. Passwordless 2-Hop SSH & UI Forwarding from `debian-sysadmin`

### 1. Added `gcp-key.pub` to OPNsense (`fw01`)
On `debian-sysadmin`:
```bash
cat ~/.ssh/gcp-key.pub
```
Pasted into OPNsense Web UI → **System → Access → Users → `root` → Authorized keys** → **Save**.
*(Important: Never rely on `ssh-copy-id` for OPNsense — OPNsense overwrites `/root/.ssh/authorized_keys` from its XML config on reboot unless saved in the Web UI.)*

### 2. Created `~/.ssh/config` on `debian-sysadmin`
```bash
nano ~/.ssh/config
chmod 600 ~/.ssh/config
```

```sshconfig
Host gcp-*
    IdentityFile ~/.ssh/gcp-key
    IdentitiesOnly yes
    AddKeysToAgent yes

# Hop 1: Proxmox host (kept clean for ProxyJump)
Host gcp-pve
    HostName <GCP_PUBLIC_IP>
    User markospasovski

# Dedicated UI tunnel (avoids "Address already in use" warnings on ProxyJump sessions)
Host gcp-ui
    HostName <GCP_PUBLIC_IP>
    User markospasovski
    LocalForward 8006 127.0.0.1:8006
    LocalForward 8443 10.10.255.2:443

# Hop 2: OPNsense firewall
Host gcp-fw01
    HostName 10.10.255.2
    User root
    ProxyJump gcp-pve

# Hop 3: All 5 VLAN VMs (2-hop jump: Proxmox -> fw01 -> VM)
Host gcp-dc01 gcp-srv01 gcp-ws01 gcp-siem01 gcp-dmz01
    User markospasovski
    ProxyJump gcp-pve,gcp-fw01

Host gcp-dc01
    HostName 10.10.10.10

Host gcp-srv01
    HostName 10.10.20.10

Host gcp-ws01
    HostName 10.10.30.10

Host gcp-siem01
    HostName 10.10.40.10

Host gcp-dmz01
    HostName 10.10.50.10
```

* **To open both Web UIs:** run `ssh gcp-ui` (or `ssh -fN gcp-ui` in the background), then browse to:
  * Proxmox: `https://localhost:8006`
  * OPNsense: `https://localhost:8443`

### 3. Pushed `gcp-key.pub` to All 5 VMs
**Problem we ran into:**
Accidentally ran the bash `for` loop while still inside `fw01` (`root@fw01:~ #`), which uses `csh`:
```text
root@fw01:~ # for h in gcp-dc01 gcp-srv01 gcp-ws01 gcp-siem01 gcp-dmz01; do ssh-copy-id -i ~/.ssh/gcp-key.pub $h; done
for: Command not found.
h: Undefined variable.
```
* **Fix:** Typed `exit` to return to `markospasovski@debian-sysadmin:~$`, then ran:
  ```bash
  for h in gcp-dc01 gcp-srv01 gcp-ws01 gcp-siem01 gcp-dmz01; do ssh-copy-id -i ~/.ssh/gcp-key.pub $h; done
  ```
* Verified only our intended key was added on all 5 VMs:
  ```bash
  for h in gcp-dc01 gcp-srv01 gcp-ws01 gcp-siem01 gcp-dmz01; do
      echo "=== $h ==="
      ssh $h "cat ~/.ssh/authorized_keys"
  done
  ```

### 4. Solving Multiple Passphrase Prompts (SSH Keyring / Agent)
**Problem we ran into:**
Because each hop (`gcp-pve` → `gcp-fw01` → `dmz01`) unlocked `gcp-key` separately, SSH prompted for the passphrase 4 times:
```text
markospasovski@debian-sysadmin:~$ ssh gcp-dmz01
Enter passphrase for key '/home/markospasovski/.ssh/gcp-key':
Enter passphrase for key '/home/markospasovski/.ssh/gcp-key':
Enter passphrase for key '/home/markospasovski/.ssh/gcp-key':
Enter passphrase for key '/home/markospasovski/.ssh/gcp-key':
Linux dmz01 6.12.122+deb13-amd64 #1 SMP PREEMPT_DYNAMIC Debian 6.12.122-1 (2026-12-15) x86_64
Last login: Sat Dec 19 20:58:10 2026 from 10.10.20.1
markospasovski@dmz01:~$ exit
logout
Connection to 10.10.50.10 closed.
```

#### Option 1 (Used on `debian-sysadmin` XFCE): GNOME Keyring (Auto-Unlocks on Login Across Reboots)
1. Install GNOME Keyring + PAM integration:
   ```bash
   sudo apt update && sudo apt install -y gnome-keyring libpam-gnome-keyring seahorse
   ```
2. In XFCE: **Applications → Settings → Session and Startup → Advanced** → check **"Launch GNOME services on startup"**.
3. Ensure `AddKeysToAgent yes` is in `~/.ssh/config` under `Host gcp-*`.
4. Log out of XFCE and log back in, run `ssh gcp-dmz01` once, and check **"Automatically unlock this key whenever I'm logged in"** in the popup.
5. Verify with `echo $SSH_AUTH_SOCK` (should point to `.../keyring/ssh` or `.../gcr/ssh`).

#### Option 2 (For Headless / CLI-Only Linux Servers): `keychain` (Unlock Once per Reboot)
```bash
sudo apt install -y keychain
echo 'eval $(keychain --eval --quiet ~/.ssh/gcp-key)' >> ~/.bashrc
source ~/.bashrc
```
*(Prompts for the passphrase once per reboot and shares the `ssh-agent` across all terminal tabs and SSH sessions.)*

---

## 7. Key Sysadmin & Network Engineer Terms Learned

* **Floating Rules (OPNsense):** Firewall rules that can apply to multiple interfaces at once (e.g., all 5 VLANs) instead of duplicating the same rule on every VLAN tab.
* **Quick (Firewall Rule Flag):** Stops rule evaluation immediately on the first match. Always keep `Quick` checked on specific allow/block rules so later rules don't override them.
* **Default Deny / State Violation:** OPNsense's implicit final rule that drops any packet that didn't match an explicit `Pass` rule (or doesn't belong to an existing stateful connection).
* **`ProxyJump` (`ssh -J`):** Chains SSH connections transparently through one or more jump hosts (`debian-sysadmin` → `gcp-pve` → `gcp-fw01` → `VLAN VM`) without leaving private keys on intermediate servers.
* **`LocalForward` (`ssh -L`):** Creates an encrypted tunnel from a port on your local machine (`localhost:8443`) through an SSH server to a private internal IP:port (`10.10.255.2:443`).
* **`/etc/machine-id`:** Unique 32-character hex ID used by `systemd` and DHCP clients (as part of the DUID). Must be truncated before turning a Linux VM into a template so clones don't collide on DHCP leases.
* **Linked Clone vs. Full Clone (Proxmox):** A **Linked Clone** shares the read-only base disk of the template and only stores differences (instant creation, minimal disk space — ideal for labs). A **Full Clone** copies the entire disk independently.
* **SSH Key Separation:** Using different SSH keys for different trust zones (e.g., cloud hypervisor vs. internal lab VMs). In production, always separate keys; in a personal lab on one box, one key is fine for simplicity.
* **`ip addr flush`:** Clears active IP addresses from a Linux NIC immediately. Needed on Debian `ifupdown` before `systemctl restart networking` so stale static IPs don't stay attached.

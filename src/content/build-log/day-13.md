---
title: "Layer 3 Kickoff: Linux Core on GCP (lnx01 Ubuntu 26.04 AD Join, Vaultwarden, SFTP Chroot & rhel01 RHEL 10.3 AD Join, SELinux, CA Trust)"
day: 13
date: "2026-12-26"
author: "Marko Spasovski"
environment: "debian-sysadmin (Local Debian 13 VM), proxmox-cluster-1 (GCP — Proxmox VE 9.3.1), fw01 (OPNsense 26.7), lnx01 (Ubuntu 26.04 LTS), rhel01 (RHEL 10.3), win-server-2025 (Azure — Windows Server 2025 Hyper-V), fw02, dc01, dc02, ca01"
host: "Local Ubuntu 26.04 VM (debian-sysadmin) + GCP n2-standard-8 (8 vCPU · 32 GB RAM · 100 GB Balanced PD) + Azure Standard_E4s_v3 (4 vCPU · 32 GB RAM · 256 GB Std SSD)"
note: "Launched Layer 3 (Linux Core on GCP integrated with Azure AD & Enterprise CA over WireGuard), deployed and snapshotted lnx01 (Ubuntu 26.04 LTS: live LVM expansion, fw01+fw02 dual-firewall rules, Windows Server 2025 AD join via --membership-software=samba + AD replication conflict forensics, Linux-SSH-Admins RBAC, Corp-Slolearn-CA trust via AD LDAP, Vaultwarden Docker Compose, and hardened SFTP Chroot jail), and deployed, AD-joined, CA-trusted, and snapshotted rhel01 (RHEL 10.3, SELinux Enforcing, --cpu host, 2nd 5 GB disk staged for LVM+XFS)."
layer: "Layer 3"
cloud: "Multi-Cloud"
summary: "Started Layer 3 on GCP Proxmox: deployed lnx01 (Ubuntu 26.04 LTS) with cross-cloud AD join, Windows Server 2025 Kerberos & CNF replication conflict forensics, Vaultwarden, and hardened SFTP Chroot, plus deployed and AD-joined rhel01 (RHEL 10.3, SELinux Enforcing)."
tags:
  - "Layer 3"
  - "Ubuntu 26.04"
  - "RHEL 10.3"
  - "Active Directory Join"
  - "SSSD & Kerberos"
  - "SELinux Enforcing"
  - "Vaultwarden"
  - "SFTP Chroot"
---

## 1. Lab Startup, WireGuard Refresh, `fw01` Auto-Boot & Proxmox Locale Fix

### Refreshing WireGuard (`wg0`) on `debian-sysadmin`

To bounce the WireGuard tunnel cleanly and verify status:

```bash
sudo wg-quick down wg0 && sudo wg-quick up wg0
lab-status
```

### Credit-Saving Cloud Startup Strategy

- **GCP (`proxmox-cluster-1`):** Booted first while downloading ISOs and installing `lnx01` (saving Azure credits until AD join).
- **Azure (`win-server-2025`):** Booted in parallel once `lnx01` started installing.
- **AWS (`proxmox-cluster-2`):** Kept **STOPPED** for all of Layer 3.

```bash
gcloud compute instances start proxmox-cluster-1 --zone=europe-west3-c
```

### Transit vs. Tunnel IP Clarification (`10.99.0.1` vs. `10.10.255.1`)

| IP Address | Role | What Pinging It Proves |
| :--- | :--- | :--- |
| **`10.99.0.1`** | `fw01` WireGuard Hub interface (`10.99.0.0/24`) | The WireGuard tunnel from `debian-sysadmin` (`10.99.0.10`) to `fw01` is up. |
| **`10.10.255.1`** | GCP Proxmox host (`proxmox-cluster-1`) on `vmbr0` (`10.10.255.0/30` transit link: Proxmox `.1` ↔ `fw01` WAN `.2`) | `fw01` is routing VPN traffic to the hypervisor (Proxmox Web UI `https://10.10.255.1:8006`). |

### Problem We Ran Into #1: `fw01` (VM 100) Was Stopped After GCP Boot

Both `10.99.0.1` and `10.10.255.1` failed to ping after booting `proxmox-cluster-1`. Checking directly via `gcloud compute ssh`:

```bash
gcloud compute ssh proxmox-cluster-1 --zone=europe-west3-c --command="sudo qm list"
```

VM `100` (`fw01`) was `stopped`. Enabled auto-boot (`onboot: 1` in `/etc/pve/qemu-server/100.conf`) and started it:

```bash
gcloud compute ssh proxmox-cluster-1 --zone=europe-west3-c --command="sudo qm set 100 --onboot 1 && sudo qm start 100"
```

After ~60 seconds for OPNsense to finish booting:

```bash
ping -c 3 10.99.0.1 && ping -c 3 10.10.255.1
```

Both replied cleanly.

### Problem We Ran Into #2: Perl `Setting locale failed` Warning on Proxmox

Every `sudo qm` / `sudo pvesm` command printed:

```text
perl: warning: Setting locale failed.
    LC_NUMERIC = "sl_SI.UTF-8" ...
    LANG = "C.UTF-8"
```

- **Root Cause:** The local workstation (`debian-sysadmin`) forwards Slovenian `LC_*` variables (`sl_SI.UTF-8`) over SSH, and GCP's minimal Debian Proxmox image does not ship the `locales` package or `/etc/locale.gen` — only `C.UTF-8`. Because Proxmox CLI tools (`qm`, `pvesm`) are written in Perl, Perl warned on every run.
- **Fix (permanent in `~/.bashrc`):**

```bash
echo 'export LC_ALL=C.UTF-8' >> ~/.bashrc && export LC_ALL=C.UTF-8
sudo qm list
```

---

## 2. Checking GCP Proxmox Storage & Downloading Ubuntu 26.04 + RHEL 10.3 ISOs

Checked storage pools and existing ISOs on `proxmox-cluster-1`:

```bash
sudo pvesm status
ls -lh /var/lib/vz/template/iso/
```

- `local` (`dir` storage): **85.9 GiB available** (`12.33%` used).
- Removed the unused `debian-13.8.0-amd64-netinst.iso` and downloaded **Ubuntu 26.04 LTS Server** (`Resolute Raccoon`) directly from Canonical's release server:

```bash
sudo rm -f /var/lib/vz/template/iso/debian-13.8.0-amd64-netinst.iso
ISO_NAME=$(curl -s https://releases.ubuntu.com/26.04/SHA256SUMS | grep -oE 'ubuntu-26\.04(\.[0-9]+)?-live-server-amd64\.iso' | head -n1)
echo "Downloading: $ISO_NAME"
sudo wget -P /var/lib/vz/template/iso/ "https://releases.ubuntu.com/26.04/$ISO_NAME"
```

### Downloading RHEL 10.3 Boot ISO (`rhel-10.3-x86_64-boot.iso`)

- **Why the 1 GB Boot ISO instead of the 12 GB Full DVD ISO?**
  - The 12 GB DVD ISO is built for air-gapped data centers and bundles GNOME desktop, LibreOffice, and thousands of unused RPMs.
  - The ~894 MB Boot ISO boots the Anaconda installer; signing in with a free **Red Hat Developer Subscription for Individuals** (16 free RHEL instances) pulls only the ~500 MB of Minimal Server packages straight from Red Hat's CDN — faster, up-to-date, and saves ~11 GB of GCP disk for VM snapshots.
- **Handling Authenticated Red Hat Downloads:** Direct `wget` against `developers.redhat.com/content-gateway/...` returns a login redirect. Starting the download in a logged-in browser, opening Downloads (`Ctrl+J`) → **Copy Download Link** yields a temporary signed CDN URL, which must be wrapped in **single quotes** (`'...'`) so `&` characters do not background the bash command:

```bash
sudo wget -O /var/lib/vz/template/iso/rhel-10.3-x86_64-boot.iso '<SIGNED_REDHAT_CDN_URL>'
```

Verified ISO directory:

```text
total 5.6G
-rw-r--r-- 1 root root 2.0G Jul 13 15:28 OPNsense-26.7-dvd-amd64.iso
-rw-r--r-- 1 root root 894M Nov  9 13:58 rhel-10.3-x86_64-boot.iso
-rw-r--r-- 1 root root 2.8G Apr 20  2026 ubuntu-26.04-live-server-amd64.iso
```

- **Critical RHEL 10 Proxmox Requirement:** RHEL 10 requires an **`x86-64-v3`** CPU instruction set; Proxmox VMs running RHEL 10 must use `--cpu host` (GCP `n2-standard-8` supports `x86-64-v3` natively; Proxmox's default `x86-64-v2-AES` refuses to boot RHEL 10).

---

## 3. Deploying `lnx01` (VM 101 — Ubuntu 26.04 LTS on GCP VLAN 20)

### Creating & Starting VM 101 on `proxmox-cluster-1`

```bash
sudo qm create 101 \
  --name lnx01 \
  --ostype l26 \
  --cpu host \
  --cores 2 \
  --memory 4096 \
  --scsihw virtio-scsi-single \
  --scsi0 local:20,format=qcow2 \
  --ide2 local:iso/ubuntu-26.04-live-server-amd64.iso,media=cdrom \
  --boot order=scsi0\;ide2 \
  --net0 virtio,bridge=vmbr1,tag=20 \
  --agent enabled=1

sudo qm start 101
```

| Flag | Purpose |
| :--- | :--- |
| `--cpu host` | Exposes GCP's real CPU instruction set directly to the guest VM. |
| `--scsi0 local:20,format=qcow2` | Thin-provisioned 20 GB disk supporting Proxmox snapshots on `dir` storage. |
| `--boot order=scsi0\;ide2` | Falls through to CD-ROM on first boot when disk is empty, then boots from disk automatically after install. |
| `--net0 virtio,bridge=vmbr1,tag=20` | Connects `lnx01` to VLAN-aware bridge `vmbr1` with **802.1Q VLAN Tag 20** (`10.10.20.0/26`, gateway `10.10.20.1`). |
| `--agent enabled=1` | Enables Proxmox ↔ guest VM communication for graceful shutdowns and IP reporting. |

Reference command for deleting a Proxmox VM cleanly:

```bash
sudo qm stop <VMID>
sudo qm destroy <VMID> --purge
```

### Ubuntu 26.04 Installer Choices & Architectural Rationale

Opened Proxmox Web UI (`https://10.10.255.1:8006`) → `101 (lnx01)` → **Console**:

- **Network (`ens18`, Manual IPv4):** Subnet `10.10.20.0/26`, Address `10.10.20.10`, Gateway `10.10.20.1`, temporary DNS `1.1.1.1` (while Azure `dc01` was still off), Search domain `corp.slolearn.com`. Reaching the Ubuntu archive mirror confirmed VLAN 20 already had outbound internet through `fw01`.
- **Storage:** Entire disk + **LVM group enabled**, **Encryption UNCHECKED**.
  - **Why leave guest LUKS unchecked on cloud servers?** Guest LUKS pauses every reboot waiting for a manual console passphrase, breaking unattended startups and SSH. In cloud/enterprise deployments, encryption at rest is handled at the **storage/hypervisor layer** (GCP automatically encrypts persistent disks at rest with AES-256).
- **Profile:** Server name `lnx01`, local break-glass username **`sysadmin`**.
  - **Why `sysadmin` instead of a personal username?** Linux NSS checks local `/etc/passwd` (`files`) before Active Directory (`sss`). Keeping the local break-glass username separate prevents UID/group collisions with AD accounts.
- **SSH & Snaps:** Checked **Install OpenSSH server**, left **Import SSH identity = No**, and left all **Featured Server Snaps unchecked** (avoid Snap Docker; use native APT packages).

### LVM Architecture & Live Online Root Extension

- **LVM (Logical Volume Manager)** adds three flexible layers between raw disk and filesystem:
  1. **PV (Physical Volume):** Raw disk partition (`/dev/sda3`).
  2. **VG (Volume Group):** Storage pool (`ubuntu-vg`, 18.22 GiB total, 8.22 GiB free).
  3. **LV (Logical Volume):** Virtual partition carved from the VG (`ubuntu-lv`, mounted at `/`).
- **Why Ubuntu allocates only ~50% (~10 GB) by default:** Growing an LV online takes 1 second with zero downtime, whereas shrinking a filesystem is risky (and impossible on XFS). Spare VG space lets admins either expand `/` or carve out separate volumes (`/var/log`, `/srv`).

SSH'd into `lnx01`, inspected LVM, extended `/` live from `9.8G` → `18G` (`-r` automatically invoked online `resize2fs`), removed old kernel headers, and installed `qemu-guest-agent`:

```bash
ssh sysadmin@10.10.20.10
lsblk && sudo vgs && sudo lvs && df -h /
sudo lvextend -r -l +100%FREE /dev/ubuntu-vg/ubuntu-lv
df -h /
sudo apt update && sudo apt autoremove -y
sudo apt install -y qemu-guest-agent
sudo systemctl enable --now qemu-guest-agent
```

`df -h /` expanded live from `9.8G` → `18G` (`14G` available, 19% used; kernel `7.0.0-56-generic`). `qemu-guest-agent.service` is a `static` systemd unit activated automatically by udev when Proxmox exposes the virtio-serial channel.

---

## 4. Booting Azure Tier-0 (`win-server-2025` → `dc01`, `dc02`, `ca01`)

Started Azure from `debian-sysadmin` while `lnx01` installed:

```bash
az group list -o table
az vm list -o table
RG=$(az vm list --query "[?name=='win-server-2025'].resourceGroup" -o tsv)
az vm start -g "$RG" -n win-server-2025 --no-wait
az vm list -d -o table
```

- `--no-wait` returns the terminal prompt immediately while Azure allocates and boots the VM in the background.
- `-d` (`--show-details`) adds the live `PowerState` column (`VM starting` → `VM running`).

Connected to Azure Hyper-V host (`10.10.253.1`) over WireGuard (`fw02` `10.99.0.3` auto-started) via `ssh azure-host` → `powershell` and stagger-booted Tier-0 (leaving `fs01` and `client01` off to save RAM):

```powershell
Get-VM
Start-VM -Name dc01
# Wait ~45 seconds for primary AD + DNS
Start-VM -Name dc02, ca01
```

*(Note: `Enter-PSSession -VMName dc01 -Credential CORP\Administrator` can hang on interactive credential prompts over Windows OpenSSH; use RDP to `10.10.10.10:3389` over WireGuard for `dc01` GUI inspection.)*

Verified reachability from `debian-sysadmin`:

```bash
nc -zv -w 2 10.10.10.10 636   # succeeded
nc -zv -w 2 10.10.20.10 22    # succeeded
```

---

## 5. Problem We Ran Into #3: Cross-Cloud Dual-Firewall Block (`fw01` + `fw02`)

Before joining AD, we tested cross-cloud reachability from **`lnx01` (`10.10.20.10`)** to **`dc01` (`10.10.10.10`)**:

```bash
ping -c 2 10.10.20.1    # 100% loss
ping -c 2 10.99.0.1     # REPLIED in 0.27ms (fw01 WireGuard Hub)
ping -c 2 10.99.0.3     # 100% loss (fw02 WireGuard Spoke)
ping -c 2 10.10.10.10   # 100% loss (dc01)
```

### Diagnosis via OPNsense Live View & Dual-Firewall Fix

1. Verified **`fw02` (`https://10.99.0.3`) → VPN → WireGuard → Peers → `fw01`** already included `10.10.20.0/26` and `10.10.50.0/24` in **Allowed IPs**.
2. Inspected **`fw01` (`https://10.99.0.1`) → Firewall → Log Files → Live View** filtered by `10.10.20.10`:

```text
VLAN20 | In | ICMP | 10.10.20.10 -> 10.10.10.10 | block | Default deny / state violation rule
```

3. **Added Pass rule on `fw01` (`https://10.99.0.1`) → Firewall → Rules → VLAN20:**
   - **Action:** `Pass` | **Interface (rule):** `VLAN20` | **Interface (origin):** *(blank — used only for floating/outbound rules)* | **Direction:** `in` | **Protocol:** `any` | **Source:** `VLAN20 net` (`10.10.20.0/26`) | **Destination:** `10.10.10.0/24` | **Description:** `Allow GCP VLAN20 Servers to Azure AD/CA (10.10.10.0/24)` → **Save & Apply**.
   - *(VLAN 20 internal servers require DNS 53, Kerberos 88/464, LDAP/LDAPS 389/636, NTP 123, SMB 445, and RPC; VLAN 50 DMZ `proxy01` will be strictly restricted to TCP 636 only.)*
4. Re-testing showed packets now crossed `fw01` → WireGuard → and were blocked on **`fw02` (`10.99.0.3`) Live View** (since `fw02`'s WireGuard rule previously only permitted `10.99.0.0/24`).
5. **Added matching Pass rule on `fw02` (`https://10.99.0.3`) → Firewall → Rules → WireGuard:**
   - **Action:** `Pass` | **Interface (rule):** WireGuard interface | **Direction:** `in` | **Protocol:** `any` | **Source:** `10.10.20.0/26` | **Destination:** `10.10.10.0/24` | **Description:** `Allow GCP VLAN20 to Azure AD/CA` → **Save & Apply**.
6. Verified cross-cloud ping and AD DNS (`24 ms` RTT across GCP → WireGuard → Azure):

```bash
ping -c 2 10.10.10.10
dig @10.10.10.10 _ldap._tcp.corp.slolearn.com SRV +short
```

---

## 6. Switching `lnx01` Netplan DNS to `dc01`/`dc02`

Updated `/etc/netplan/00-installer-config.yaml` with `sudo nano /etc/netplan/00-installer-config.yaml`:

```yaml
      nameservers:
        addresses:
        - 10.10.10.10
        - 10.10.10.11
        search:
        - corp.slolearn.com
```

Applied Netplan and verified internal AD SRV resolution:

```bash
sudo netplan apply
resolvectl status
dig _ldap._tcp.corp.slolearn.com SRV +short
```

```text
0 100 389 dc01.corp.slolearn.com.
0 100 389 dc02.corp.slolearn.com.
```

### Linux Networking Stack Comparison & `127.0.0.53` Explained

| Distribution | Network Manager | DNS Architecture |
| :--- | :--- | :--- |
| **Ubuntu Server (`lnx01`, `mail01`)** | **Netplan** (`/etc/netplan/*.yaml`) | Feeds `systemd-resolved` local DNS stub (`127.0.0.53` in `/etc/resolv.conf`); inspect real upstream DNS with `resolvectl status`. |
| **Debian (`proxmox-cluster-1`)** | Classic `ifupdown` (`/etc/network/interfaces`) | Reads `/etc/resolv.conf` directly. |
| **RHEL 10 (`rhel01`, `proxy01`)** | **NetworkManager** (`nmcli`) | Managed per-connection via NetworkManager. |

---

## 7. Joining `lnx01` to Active Directory & Windows Server 2025 Forensics

Installed the AD/Kerberos/SSSD stack on `lnx01` (`DEBIAN_FRONTEND=noninteractive` suppresses `krb5-user`'s interactive `debconf` realm popup so `realmd` configures `/etc/krb5.conf` cleanly):

```bash
sudo DEBIAN_FRONTEND=noninteractive apt install -y realmd sssd sssd-tools libnss-sss libpam-sss adcli samba-common-bin oddjob oddjob-mkhomedir packagekit krb5-user
```

### Problem We Ran Into #4: `adcli` Failed on Windows Server 2025 (`KRB5KRB_AP_ERR_MODIFIED`)

Running `sudo realm join -U Administrator corp.slolearn.com` failed. Inspecting `sudo journalctl REALMD_OPERATION=r3478.5029 --no-pager`:

```text
* Created computer account: CN=LNX01,CN=Computers,DC=corp,DC=slolearn,DC=com
* Trying to set computer password with Kerberos
! Couldn't set password for computer account: LNX01$: Message stream modified
```

- **Root Cause:** Windows Server 2025 enforces stricter cryptographic/machine-password policies on Kerberos `kpasswd` (port `464`). `adcli` hits a known protocol incompatibility setting the auto-generated 120-character machine password, causing `dc01` to reject the handshake with `KRB5KRB_AP_ERR_MODIFIED` (*"Message stream modified"* — standard Kerberos error when key/encryption validation fails, not actual packet tampering).
- **Clean Enterprise Fix (without weakening DC GPOs):** Use `realmd`'s other official join backend **`--membership-software=samba`** (`net ads join` via MS-SAMR — the same protocol Windows machines use) while keeping **`sssd`** for 100% of Linux logins, NSS, and PAM (Samba is not left running as a daemon).

### Problem We Ran Into #5: `000021C7` SPN Constraint Violation & `\0ACNF:` AD Replication Conflict Object

Running `--membership-software=samba` failed with:

```text
AD LDAP ERROR: 19 (Constraint violation): 000021C7: AtrErr: DSID-03200E8B, problem 1005 (CONSTRAINT_ATT_TYPE), data 0, Att 90303 (servicePrincipalName)
```

1. **Fixed NetBIOS 15-Character Limit & `/etc/hosts`:** `hostname` had been set to `lnx01.corp.slolearn.com` (23 chars > 15-char NetBIOS limit). Changed to short hostname `lnx01` and added the FQDN to `/etc/hosts`:

```bash
sudo hostnamectl set-hostname lnx01
# /etc/hosts:
# 127.0.1.1 lnx01.corp.slolearn.com lnx01
```

2. **Active Directory Forensics (`net ads search`):** `000021C7` is `ERROR_DS_SPN_VALUE_NOT_UNIQUE_IN_FOREST`. Queried AD directly from `lnx01`:

```bash
net ads search "(servicePrincipalName=*lnx01*)" distinguishedName sAMAccountName servicePrincipalName -U Administrator -S 10.10.10.10 --option="realm=CORP.SLOLEARN.COM" --option="workgroup=CORP" --option="security=ads"
```

Discovered a hidden **AD Replication Conflict Object (`\0ACNF:`)**:

```text
distinguishedName: CN=LNX01\0ACNF:3d3f553f-9a6b-4a9f-888b-0b815c888ad1,CN=Computers,DC=corp,DC=slolearn,DC=com
sAMAccountName: $DUPLICATE-643
servicePrincipalName: host/lnx01.corp.slolearn.com
```

Because two rapid join attempts created `LNX01` on `dc01` and `dc02` before intra-site replication completed, AD's conflict resolver renamed the duplicate to `CN=LNX01\0ACNF:<GUID>` (`$DUPLICATE-643`) with `host/lnx01.corp.slolearn.com` still attached.

3. **Removed the `\0ACNF:` Conflict Object via Kerberos GSSAPI `ldapdelete`:**

```bash
sudo apt install -y ldap-utils
kinit Administrator@CORP.SLOLEARN.COM
ldapdelete -H ldap://10.10.10.10 -Y GSSAPI 'CN=LNX01\0ACNF:3d3f553f-9a6b-4a9f-888b-0b815c888ad1,CN=Computers,DC=corp,DC=slolearn,DC=com'
```

4. Waited ~15 seconds for `dc01` → `dc02` replication, then joined cleanly:

```bash
sudo realm join --membership-software=samba --computer-name=LNX01 -U Administrator corp.slolearn.com
realm list && id Administrator@corp.slolearn.com
```

### Locking SSH to `Linux-SSH-Admins`, Auto Home Dirs & `sudo`

Verified `Linux-SSH-Admins` (`marko@corp.slolearn.com`, `adm-marko@corp.slolearn.com`) and `GG-IT` via `getent group`, then locked down AD access:

```bash
sudo pam-auth-update --enable mkhomedir
sudo realm deny --all
sudo realm permit -g 'Linux-SSH-Admins@corp.slolearn.com'
echo '%linux-ssh-admins@corp.slolearn.com ALL=(ALL:ALL) ALL' | sudo tee /etc/sudoers.d/linux-ssh-admins
sudo chmod 440 /etc/sudoers.d/linux-ssh-admins
sudo visudo -c
```

Verified real cross-cloud AD SSH from `debian-sysadmin`:

```bash
ssh -l marko@corp.slolearn.com 10.10.20.10
pwd            # /home/marko@corp.slolearn.com
sudo whoami    # root
```

*Operational Best Practice:* Perform daily administration as your named AD account (`marko@corp.slolearn.com`) so every `sudo` command is audited in `/var/log/auth.log`, keeping local `sysadmin` strictly for break-glass emergencies.

---

## 8. Architecture Deep Dive: How LDAP, Kerberos, NSS, PAM & SSSD Work Together

- **LDAP (TCP/UDP 389):** Directory query protocol — asks AD *"Does `marko` exist? What groups is he in? What is the Root CA cert?"*
- **LDAPS (TCP 636):** LDAP encrypted inside TLS (signed by `ca01`).
- **Kerberos (TCP/UDP 88):** Authentication protocol — verifies credentials and issues encrypted, time-limited tickets (TGT) from `dc01`.

**Step-by-step login flow for `ssh -l marko@corp.slolearn.com 10.10.20.10` (`marko` is NOT in `/etc/passwd`):**

1. `sshd` queries Linux's user-lookup layer (**NSS** / `libnss-sss`).
2. `sssd` queries `dc01` over WireGuard + **LDAP** → confirms `marko` exists and belongs to `Linux-SSH-Admins`.
3. **PAM (`libpam-sss`) → `sssd`** verifies the password via **Kerberos** and enforces `realm permit` (blocking any AD user outside `Linux-SSH-Admins`).
4. `pam_mkhomedir` auto-creates `/home/marko@corp.slolearn.com` on first login.
5. `sudo` matches `%linux-ssh-admins@corp.slolearn.com` in `/etc/sudoers.d/linux-ssh-admins` → grants `root`.

---

## 9. Installing `Corp-Slolearn-CA` Root Trust on `lnx01`

Pulled the Enterprise Root CA certificate directly from Active Directory's `Public Key Services` LDAP container (matching how Windows domain-joined hosts auto-trust the Enterprise CA), converted DER → PEM, and rebuilt Ubuntu's trust store:

```bash
ldapsearch -H ldap://10.10.10.10 -Y GSSAPI \
  -b "CN=Certification Authorities,CN=Public Key Services,CN=Services,CN=Configuration,DC=corp,DC=slolearn,DC=com" \
  "(objectClass=certificationAuthority)" cACertificate -o ldif-wrap=no \
  | awk '/^cACertificate:: /{print $2}' | base64 -d \
  | openssl x509 -inform DER -outform PEM \
  | sudo tee /usr/local/share/ca-certificates/corp-root-ca.crt > /dev/null

openssl x509 -in /usr/local/share/ca-certificates/corp-root-ca.crt -noout -subject -issuer -dates
sudo update-ca-certificates
echo | openssl s_client -connect dc01.corp.slolearn.com:636 -servername dc01.corp.slolearn.com 2>/dev/null | grep "Verify return code"
```

```text
subject=DC=com, DC=slolearn, DC=corp, CN=Corp-Slolearn-CA
1 added, 0 removed; done.
Verify return code: 0 (ok)
```

---

## 10. Deploying Vaultwarden (Docker Compose) & Hardened SFTP Chroot on `lnx01`

### Vaultwarden (Self-Hosted Enterprise Password Manager)

- **Role:** Zero-knowledge AES-256 encrypted vault for infrastructure secrets (firewall passwords, API tokens, break-glass credentials), stateful Docker Compose volume storage, and future HTTPS backend (`https://vault.corp.slolearn.com` → `10.10.20.10:8080`) behind `proxy01`.
- **Clean Shutdown & Auto-Start:** `systemctl enable docker` + `restart: unless-stopped` ensures Docker cleanly stops and flushes the container on VM shutdown and automatically starts it on boot.

```bash
sudo apt install -y docker.io docker-compose-v2
sudo systemctl enable --now docker
sudo mkdir -p /opt/vaultwarden
sudo nano /opt/vaultwarden/compose.yaml
```

```yaml
services:
  vaultwarden:
    image: vaultwarden/server:latest
    container_name: vaultwarden
    restart: unless-stopped
    environment:
      DOMAIN: "https://vault.corp.slolearn.com"
      SIGNUPS_ALLOWED: "true"
    volumes:
      - ./vw-data:/data
    ports:
      - "8080:80"
```

```bash
cd /opt/vaultwarden && sudo docker compose up -d
sudo docker compose ps
curl -sI http://127.0.0.1:8080 | head -n 5
```

Verified `HTTP/1.1 200 OK` on `:8080`.

### Hardened SFTP Chroot Jail (`vendor01`)

Isolates external/vendor SFTP accounts inside `/srv/sftp/<user>` with zero shell access and zero SSH tunneling:

```bash
sudo groupadd sftpusers
sudo useradd -m -g sftpusers -s /usr/sbin/nologin vendor01
sudo passwd vendor01

sudo mkdir -p /srv/sftp/vendor01/uploads
sudo chown root:root /srv/sftp /srv/sftp/vendor01
sudo chmod 755 /srv/sftp /srv/sftp/vendor01
sudo chown vendor01:sftpusers /srv/sftp/vendor01/uploads
sudo chmod 750 /srv/sftp/vendor01/uploads
```

- **Why `root:root` + `755` on `/srv/sftp/vendor01`?** OpenSSH strictly refuses to chroot into any directory writable by the user; writable uploads must live in a dedicated subdirectory (`uploads/`).

Created `/etc/ssh/sshd_config.d/99-sftp-chroot.conf`:

```text
Match Group sftpusers
    ChrootDirectory /srv/sftp/%u
    ForceCommand internal-sftp
    AllowTcpForwarding no
    X11Forwarding no
    PermitTunnel no
```

Validated and reloaded SSH (`sudo sshd -t && sudo systemctl reload ssh`), then verified from `debian-sysadmin`:
- `ssh vendor01@10.10.20.10` → Blocked (`This service allows sftp connections only.`).
- `sftp vendor01@10.10.20.10` → Connected, `pwd` = `/`, `cd ..` stayed jailed at `/`, `cd /home` → `No such file or directory`, `cd uploads/` succeeded.

### Proxmox Snapshot for `lnx01`

```bash
sudo qm snapshot 101 lnx01-ready --description "Ubuntu 26.04 AD-joined, CA trusted, Vaultwarden, SFTP Chroot"
```

---

## 11. Deploying `rhel01` (VM 102 — RHEL 10.3 on GCP VLAN 20)

### Creating & Installing `rhel01` on `proxmox-cluster-1`

```bash
sudo qm create 102 \
  --name rhel01 \
  --ostype l26 \
  --cpu host \
  --cores 2 \
  --memory 4096 \
  --scsihw virtio-scsi-single \
  --scsi0 local:20,format=qcow2 \
  --scsi1 local:5,format=qcow2 \
  --ide2 local:iso/rhel-10.3-x86_64-boot.iso,media=cdrom \
  --boot order=scsi0\;ide2 \
  --net0 virtio,bridge=vmbr1,tag=20 \
  --agent enabled=1

sudo qm start 102
```

- **`--cpu host`:** Mandatory for RHEL 10 (`x86-64-v3`).
- **`--scsi1 local:5,format=qcow2`:** Untouched 2nd 5 GB disk (`/dev/sdb`) reserved for manual LVM + XFS + live online extend.

### Anaconda Installer Configuration

1. **Network & Host Name (FIRST):** `ens18` Manual IPv4 `10.10.20.11/26`, GW `10.10.20.1`, DNS `10.10.10.10, 10.10.10.11`, Search `corp.slolearn.com`, Host Name **`rhel01`**.
2. **Connect to Red Hat:** Signed in with free Red Hat Developer account (System Purpose left Not Specified) → unlocked BaseOS + AppStream CDN repositories.
3. **Software Selection:** Minimal Install.
4. **Installation Destination:** Selected **ONLY `sda` (20 GiB)**; left `sdb` (5 GiB) unchecked.
5. **Time & Date:** `Europe/Ljubljana` with Network Time (`chronyd`) ON.
6. **User Settings:** Created **`sysadmin`** (`wheel` administrator); left **Root Account locked** (Red Hat security default).

### SELinux `Enforcing` Explained

- Standard Linux permissions (`chmod`/`chown`) enforce Discretionary Access Control (user ownership).
- **SELinux** enforces **Mandatory Access Control (MAC)**: every process (`nginx`, `haproxy`, `sshd`), file, and port receives a security label/context (e.g., `httpd_sys_content_t`, `http_port_t`). Even if a web process is compromised and permissions are `777`, SELinux blocks unauthorized file reads or port binds.
- **Modes:** `Enforcing` (blocks + logs — production standard), `Permissive` (logs only — debugging), `Disabled` (avoid in enterprise RHEL).

### Base Packages, First-Try AD Join & CA Trust on `rhel01`

SSH'd in via `ssh sysadmin@10.10.20.11`, verified `getenforce` = `Enforcing`, installed base + AD packages, added `10.10.20.11 rhel01.corp.slolearn.com rhel01` to `/etc/hosts`, and joined `corp.slolearn.com` cleanly on the first attempt:

```bash
getenforce
sudo dnf install -y nano openssl qemu-guest-agent realmd sssd sssd-tools adcli samba-common-tools oddjob oddjob-mkhomedir krb5-workstation openldap-clients
sudo systemctl enable --now qemu-guest-agent

sudo realm join --membership-software=samba --computer-name=RHEL01 -U Administrator corp.slolearn.com
sudo realm deny --all
sudo realm permit -g 'Linux-SSH-Admins@corp.slolearn.com'
echo '%linux-ssh-admins@corp.slolearn.com ALL=(ALL:ALL) ALL' | sudo tee /etc/sudoers.d/linux-ssh-admins
sudo chmod 440 /etc/sudoers.d/linux-ssh-admins && sudo visudo -c
```

### RHEL 10 Kerberos FQDN Requirement & `Corp-Slolearn-CA` Trust

- **`kinit`:** Requests and caches a Kerberos Ticket-Granting Ticket (TGT) from `dc01` so a local session (`sysadmin`) can authenticate via `-Y GSSAPI` without plaintext passwords (`sssd` handles this automatically for AD logins; view cached tickets with `klist`).
- **RHEL 10 Kerberos strictness:** `ldapsearch -H ldap://10.10.10.10 -Y GSSAPI` failed with `Server not found in Kerberos database` because Kerberos SPNs are registered by **FQDN** (`ldap/dc01.corp.slolearn.com`), not IP address. Switching to `ldap://dc01.corp.slolearn.com` succeeded immediately.
- **RHEL vs. Ubuntu CA Trust Path:** RHEL stores custom anchors in `/etc/pki/ca-trust/source/anchors/*.crt` and rebuilds with `sudo update-ca-trust extract` (vs. Ubuntu's `/usr/local/share/ca-certificates/` + `update-ca-certificates`).

```bash
kinit Administrator@CORP.SLOLEARN.COM
ldapsearch -H ldap://dc01.corp.slolearn.com -Y GSSAPI -b "CN=Certification Authorities,CN=Public Key Services,CN=Services,CN=Configuration,DC=corp,DC=slolearn,DC=com" "(objectClass=certificationAuthority)" cACertificate -o ldif-wrap=no | awk '/^cACertificate:: /{print $2}' | base64 -d | openssl x509 -inform DER -outform PEM | sudo tee /etc/pki/ca-trust/source/anchors/corp-root-ca.crt > /dev/null
sudo update-ca-trust extract
echo | openssl s_client -connect dc01.corp.slolearn.com:636 -servername dc01.corp.slolearn.com 2>/dev/null | grep "Verify return code"
```

```text
Verify return code: 0 (ok)
```

### Proxmox Snapshot for `rhel01`

```bash
sudo qm snapshot 102 rhel01-ad-ca-ready --description "RHEL 10.3 AD-joined, SELinux Enforcing, CA trusted"
```

---

## 12. Hub-and-Spoke Graceful Shutdown Order & Off-Site Backup Architecture

### Multi-Cloud Hub-and-Spoke Shutdown Order

Because `ssh azure-host` (`10.10.253.1`) routes **through `fw01` (VM 100 on GCP)** as the WireGuard Hub, shutting down GCP first cuts SSH access to Azure. Correct order:

1. **Azure FIRST:**
   ```powershell
   Stop-VM -Name ca01, dc02
   # Wait ~20 seconds
   Stop-VM -Name dc01, fw02
   ```
   Wait ~30 seconds for `dc01` to finish shutting down gracefully inside Hyper-V, then deallocate from `debian-sysadmin`:
   ```bash
   RG=$(az vm list --query "[?name=='win-server-2025'].resourceGroup" -o tsv)
   az vm deallocate -g "$RG" -n win-server-2025
   ```
2. **GCP SECOND:**
   ```bash
   sudo qm shutdown 102 && sudo qm shutdown 101 && sudo qm shutdown 100
   ```
   Once all VMs are stopped:
   ```bash
   gcloud compute instances stop proxmox-cluster-1 --zone=europe-west3-c
   ```

### Off-Site 3-2-1 Backup Strategy (Google Drive via `rclone`)

- **Proxmox VMs (GCP/AWS):** `vzdump --all --compress zstd --mode snapshot` produces portable ~1.5–3 GB `.vma.zst` archives (restorable on any Proxmox host via `qmrestore`), synced off-site with `rclone copy` (optionally encrypted via `rclone crypt`).
- **Azure Hyper-V VMs:** `Export-VM` while VMs are **Off** (eliminating AD USN-rollback risk on Domain Controllers), synced off-site via `rclone.exe copy`.
- **Cost Control:** Take milestone off-site backups at Layer 3 and Layer 4 completion (~15–20 GB compressed ≈ $1–$2 cloud egress) rather than daily full cloud egress dumps.

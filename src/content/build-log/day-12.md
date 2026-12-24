---
title: "Multi-Cloud CLI Tooling, lab-status Dashboard, Proxmox & Azure Automation, Layer 2 Completion, NetBox IPAM/DCIM & Networking Deep Dive"
day: 12
date: "2026-12-25"
author: "Marko Spasovski"
environment: "debian-sysadmin (Local Debian 13 VM), proxmox-cluster-1 (GCP — Proxmox VE 9.3.1), fw01 (OPNsense 26.7), win-server-2025 (Azure — Windows Server 2025 Hyper-V), fw02, dc01, dc02, ca01, fs01, client01"
host: "Local Ubuntu 26.04 VM (debian-sysadmin) + GCP n2-standard-8 (8 vCPU · 32 GB RAM · 100 GB Balanced PD) + Azure Standard_E4s_v3 (4 vCPU · 32 GB RAM · 256 GB Std SSD)"
note: "Architected Live Operational Status (lab-status CLI) vs. Source of Truth (NetBox v4.7), enabled live GCP Proxmox (PVEAuditor + os-qemu-guest-agent) and Azure Hyper-V (Windows OpenSSH) VM/IP reporting, persisted asymmetric-routing fixes on both GCP and Azure, locked down Azure public RDP (3389 -> Deny), verified Layer 2 dc01->dc02 failover, snapshotted fw01 & fw02, and deployed + REST-API-seeded NetBox v4.7 with all 4 Sites, 5 VLANs, 13 Prefixes, DHCP pool, 3 Clusters, and 17 VMs."
layer: "Layer 2"
cloud: "Multi-Cloud"
summary: "Completed Layer 2 verification & Azure RDP lockdown, built the live GCP+Azure lab-status dashboard, solved Linux & Windows asymmetric routing, deployed & REST-API-seeded NetBox v4.7 IPAM/DCIM, and documented the full multi-cloud switching, VLSM, and WireGuard architecture."
tags:
  - "Multi-Cloud CLI"
  - "Proxmox REST API"
  - "Asymmetric Routing"
  - "Windows OpenSSH"
  - "NetBox IPAM"
  - "VLSM & VLANs"
  - "Layer 2 Complete"
---


## 1. Architecture Design: Live Operations CLI vs. Source of Truth (NetBox)

Before installing tooling, we separated two distinct enterprise responsibilities that are often conflated:

| Need | Right Tool | Why |
| :--- | :--- | :--- |
| **Live Operational State** ("Are GCP/Azure/AWS ON or OFF? Is WireGuard up? What are my private/external/WG IPs? Which VMs are running right now?") | **`lab-status` CLI script** on `debian-sysadmin` (`gcloud` + `az` + `aws` + `wg` + Proxmox REST API + Hyper-V OpenSSH) | NetBox is **not** a live cloud power-state monitor or WireGuard handshake checker. A lightweight CLI script gives instant 3-second credit-safety visibility with zero RAM overhead. |
| **Source of Truth — IPAM & DCIM** ("What subnets/VLANs exist? Which IPs are free to assign next? Where is the DHCP pool? How is the topology wired?") | **NetBox** (Docker Compose on `debian-sysadmin`, `$0` cloud cost) | Tracks prefixes (`10.10.0.0/16`, VLSM `/26` slices, `10.99.0.0/24`), DHCP IP Range (`10.10.30.100–.200`), clickable *Next Available IP*, 17-VM inventory, topology, and Ansible dynamic inventory in Layer 6. |
| **24/7 Web Monitoring & Alerting** | **Prometheus + Grafana / Uptime Kuma** | Scheduled for **Layer 4** on `lnx01`. |

### Enterprise Methods Evaluated for Pulling Live VMs Over WireGuard
1. **Proxmox VE (`proxmox-cluster-1` at `10.10.255.1` & future AWS `proxmox-cluster-2` at `10.10.254.1`):**
   * **Option A (Chosen — Most Enterprise):** Read-only **Proxmox REST API Token** (`PVEAuditor` role) querying `/api2/json/cluster/resources?type=vm` and `/api2/json/nodes/{node}/qemu/{vmid}/agent/network-get-interfaces` with `curl` + `jq`. Zero SSH required.
   * **Option B (Quick CLI):** `ssh gcp-pve "sudo qm list"` or `sudo pvesh get /nodes/proxmox-cluster-1/qemu --output-format json`.
   * **Option C (Layer 4 Web UI):** Proxmox Datacenter Manager (PDM) on `debian-sysadmin`.
2. **Azure Windows Server 2025 Hyper-V (`win-server-2025` at `10.10.253.1`):**
   * **Option A (Chosen — Cleanest from Linux):** Built-in **Windows OpenSSH Server** over WireGuard (`10.10.253.1:22`, blocked from public internet by Azure NSG) with SSH key authentication (`Get-VM`, `Get-VMNetworkAdapter`, and future `Get-DhcpServerv4Lease` from `dc01`).
   * **Option B:** WinRM / PowerShell Remoting (`5985`/`5986`, used later by Layer 6 Ansible).
   * **Option C:** Windows Admin Center (WAC).
3. **Future Layer 6 Automation:** A Python script on a `systemd` timer can poll Proxmox API + Hyper-V SSH + `dc01` DHCP leases over WireGuard and auto-sync VM states and discovered IPs into NetBox via its REST API.

---

## 2. Auditing & Installing Prerequisites on `debian-sysadmin` (Debian 13)

### 1. Prerequisite Audit
Checked which CLI tools were already present on `debian-sysadmin`:
```bash
for cmd in gcloud az aws wg docker jq curl; do
  printf "%-8s -> " "$cmd"
  command -v "$cmd" || echo "NOT INSTALLED"
done
docker compose version 2>/dev/null || echo "docker compose -> NOT INSTALLED"
```
**Result:**
```text
gcloud   -> /usr/bin/gcloud
az       -> NOT INSTALLED
aws      -> NOT INSTALLED
wg       -> /usr/bin/wg
docker   -> NOT INSTALLED
jq       -> NOT INSTALLED
curl     -> /usr/bin/curl
```

### 2. Installed `jq`, `unzip`, and Docker Engine + Compose v2 Plugin (Official Debian Repo)
Installed from Docker's official GPG-signed APT repository (rather than distro `docker.io`) so we get the modern `docker compose` v2 plugin required for NetBox:
```bash
# 1. Install jq, unzip (needed for AWS CLI v2), and HTTPS APT repo prerequisites
sudo apt update && sudo apt install -y jq unzip ca-certificates gnupg

# 2. Add Docker's official GPG signing key
sudo install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/debian/gpg | sudo gpg --dearmor -o /etc/apt/keyrings/docker.gpg
sudo chmod a+r /etc/apt/keyrings/docker.gpg

# 3. Add Docker's official APT repository for Debian 13
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/debian $(. /etc/os-release && echo "$VERSION_CODENAME") stable" | sudo tee /etc/apt/sources.list.d/docker.list > /dev/null

# 4. Install Docker Engine + modern 'docker compose' plugin
sudo apt update && sudo apt install -y docker-ce docker-ce-cli containerd.io docker-compose-plugin

# 5. Allow non-root docker usage & apply group immediately
sudo usermod -aG docker "$USER"
newgrp docker
docker --version && docker compose version && jq --version
```

### 3. Installed AWS CLI v2 & Azure CLI (`az`)
```bash
# 1. AWS CLI v2 (official standalone bundle — avoids outdated v1)
cd /tmp
curl -fsSL "https://awscli.amazonaws.com/awscli-exe-linux-x86_64.zip" -o awscliv2.zip
unzip -q awscliv2.zip
sudo ./aws/install
rm -rf /tmp/aws /tmp/awscliv2.zip

# 2. Azure CLI (official Microsoft Debian repo script)
curl -sL https://aka.ms/InstallAzureCLIDeb | sudo bash

# 3. Verify both
aws --version && az version --output table
```

### 4. Authenticated All 3 Cloud CLIs (GCP, Azure, AWS)
* **GCP (`gcloud`):** Already authenticated (`gcloud auth list` & `gcloud compute instances list`).
* **Azure (`az`):** Authenticated via `az login --use-device-code` and verified live power state with `az vm list -d -o table` *(the `-d` flag includes `PowerState`, distinguishing `VM running` vs. `VM deallocated` for credit safety)*.
* **AWS (`aws`):** Used modern browser-based **`aws login`** (AWS CLI v2 short-lived temporary credentials — no static secret keys on disk) vs. classic `aws configure` (IAM user with `AmazonEC2ReadOnlyAccess`). Authenticated and verified:
  ```bash
  aws login
  aws configure set region eu-central-1
  aws sts get-caller-identity
  aws ec2 describe-instances --region eu-central-1 \
    --query 'Reservations[].Instances[].{Name:Tags[?Key==`Name`]|[0].Value,ID:InstanceId,State:State.Name,IP:PublicIpAddress}' \
    --output table
  ```

---

## 3. Building the `lab-status` Multi-Cloud Operations Dashboard

Created `~/Documents/Scripts/lab-status.sh` (`set -euo pipefail`), made it executable, and symlinked it into `/usr/local/bin/lab-status` so it runs globally from any directory:

```bash
chmod +x ~/Documents/Scripts/lab-status.sh
sudo ln -sf ~/Documents/Scripts/lab-status.sh /usr/local/bin/lab-status
```

### Secure Token Storage (`~/.config/lab-status.env`)
Kept Proxmox API tokens out of the script and out of Git by storing them in a user-only `600` environment file (`~/.config/lab-status.env`):
```bash
mkdir -p ~/.config
chmod 600 ~/.config/lab-status.env
```
Contents of `~/.config/lab-status.env`:
```ini
PVE_GCP_TOKEN="lab-ro@pve!status=<API_TOKEN>"
# Future AWS Proxmox token (when Layer 4 AWS proxmox-cluster-2 is online):
# PVE_AWS_TOKEN="lab-ro@pve!status=<API_TOKEN>"
```
*(Catch noted: pasting indented `cat <<'EOF'` blocks breaks heredoc termination when leading spaces precede `EOF` — creating the file directly with `nano` or unindented lines avoids that.)*

### Complete `~/Documents/Scripts/lab-status.sh` Script (Final Fixed Version)
```bash
#!/usr/bin/env bash
set -euo pipefail

# Colors for quick visual scanning
GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
NC='\033[0m'

header() { echo -e "\n${CYAN}=== $1 ===${NC}"; }

# Load optional API tokens (chmod 600 ~/.config/lab-status.env)
ENV_FILE="${HOME}/.config/lab-status.env"
if [[ -f "$ENV_FILE" ]]; then
  # shellcheck disable=SC1090
  source "$ENV_FILE"
fi

# 1. Local & External IPs (debian-sysadmin)
header "LOCAL WORKSTATION (debian-sysadmin)"
echo -n "Private IP(s):  "
ip -4 -brief addr show scope global | awk '{print $1 "=" $3}' | paste -sd '  ' -
echo -n "External IP:    "
curl -s --max-time 3 https://ifconfig.me || echo "unreachable"
echo ""

# 2. WireGuard Status
header "WIREGUARD MESH (wg0)"
WG_UP=false
if ip link show wg0 &>/dev/null; then
  WG_UP=true
  WG_IP=$(ip -4 -brief addr show wg0 | awk '{print $3}')
  echo -e "State:          ${GREEN}ACTIVE${NC} (${WG_IP})"
  sudo wg show wg0 | grep -E "endpoint|latest handshake|transfer" || true
else
  echo -e "State:          ${RED}DOWN${NC}  (start with: sudo wg-quick up wg0)"
fi

# 3. Cloud Host Power States (Credit-Safety Check)
header "GCP (proxmox-cluster-1)"
gcloud compute instances list \
  --format="table(name,zone.basename(),status,networkInterfaces[0].accessConfigs[0].natIP:label=EXTERNAL_IP)" \
  2>/dev/null || echo -e "${YELLOW}GCP check failed (run: gcloud auth login)${NC}"

header "AZURE (win-server-2025)"
az vm list -d \
  --query "[].{Name:name,RG:resourceGroup,State:powerState,PublicIP:publicIps}" \
  -o table 2>/dev/null || echo -e "${YELLOW}Azure check failed (run: az login)${NC}"

header "AWS (proxmox-cluster-2 · eu-central-1)"
aws ec2 describe-instances --region eu-central-1 \
  --query 'Reservations[].Instances[].{Name:Tags[?Key==`Name`]|[0].Value,ID:InstanceId,State:State.Name,PublicIP:PublicIpAddress}' \
  --output table 2>/dev/null || echo -e "${YELLOW}AWS check failed (run: aws login)${NC}"

# 4. Internal Lab Reachability (only runs when WireGuard is UP)
if $WG_UP; then
  header "INTERNAL LAB PROBES (over WireGuard)"
  check_ping() {
    if ping -c 1 -W 2 "$2" &>/dev/null; then
      printf "  %-24s %-18s ${GREEN}UP${NC}\n" "$1" "$2"
    else
      printf "  %-24s %-18s ${RED}DOWN${NC}\n" "$1" "$2"
    fi
  }
  check_tcp() {
    if nc -z -w 2 "$2" "$3" &>/dev/null; then
      printf "  %-24s %-18s ${GREEN}OPEN${NC}\n" "$1" "$2:$3"
    else
      printf "  %-24s %-18s ${RED}CLOSED${NC}\n" "$1" "$2:$3"
    fi
  }

  check_ping "fw01 (GCP Hub)"       "10.99.0.1"
  check_ping "fw02 (Azure Spoke)"   "10.99.0.3"
  check_tcp  "GCP Proxmox UI"       "10.10.255.1" "8006"
  check_tcp  "Azure dc01 LDAPS"     "10.10.10.10" "636"
  check_tcp  "Azure Host RDP"       "10.10.253.1" "3389"

  # 5. Live GCP Proxmox VMs (via Read-Only REST API Token + QEMU Guest Agent IPs)
  header "GCP PROXMOX VMs (10.10.255.1 · REST API)"
  if [[ -n "${PVE_GCP_TOKEN:-}" && "${PVE_GCP_TOKEN}" != *"PASTE-YOUR-SECRET"* ]]; then
    PVE_JSON=$(curl -sk --max-time 3 \
      -H "Authorization: PVEAPIToken=${PVE_GCP_TOKEN}" \
      "https://10.10.255.1:8006/api2/json/cluster/resources?type=vm" 2>/dev/null || true)
    if [[ -n "$PVE_JSON" ]] && echo "$PVE_JSON" | jq -e '.data' &>/dev/null; then
      printf "  %-6s %-16s %-10s %-8s %s\n" "VMID" "NAME" "STATUS" "MAX_RAM" "IPs"
      echo "$PVE_JSON" | jq -r '.data | sort_by(.vmid)[] | [.vmid, .node, .name, .status, (((.maxmem // 0)/1073741824)|round|tostring + "GB")] | @tsv' \
        | while IFS=$'\t' read -r vmid node name status ram; do
            ips="-"
            if [[ "$status" == "running" ]]; then
              AGENT_JSON=$(curl -sk --max-time 2 \
                -H "Authorization: PVEAPIToken=${PVE_GCP_TOKEN}" \
                "https://10.10.255.1:8006/api2/json/nodes/${node}/qemu/${vmid}/agent/network-get-interfaces" 2>/dev/null || true)
              if [[ -n "$AGENT_JSON" ]] && echo "$AGENT_JSON" | jq -e '.data.result' &>/dev/null; then
                FOUND_IPS=$(echo "$AGENT_JSON" | jq -r '[.data.result[]? | ."ip-addresses"[]? | select(."ip-address-type"=="ipv4" and ."ip-address" != "127.0.0.1") | ."ip-address"] | unique | join(", ")' 2>/dev/null || true)
                [[ -n "$FOUND_IPS" ]] && ips="$FOUND_IPS"
              fi
              printf "  %-6s %-16s ${GREEN}%-10s${NC} %-8s %s\n" "$vmid" "$name" "$status" "$ram" "$ips"
            else
              printf "  %-6s %-16s ${RED}%-10s${NC} %-8s %s\n" "$vmid" "$name" "$status" "$ram" "$ips"
            fi
          done
    else
      echo -e "  ${YELLOW}Proxmox API unreachable or invalid token${NC}"
    fi
  else
    echo -e "  ${YELLOW}Skipped — set PVE_GCP_TOKEN in ~/.config/lab-status.env${NC}"
  fi

  # 6. Live Azure Hyper-V VMs + IPv4s (via Windows OpenSSH over WireGuard)
  header "AZURE HYPER-V VMs (10.10.253.1 · OpenSSH)"
  if nc -z -w 2 10.10.253.1 22 &>/dev/null; then
    ssh -o BatchMode=yes -o ConnectTimeout=3 -o StrictHostKeyChecking=accept-new \
      azureadmin@10.10.253.1 \
      'powershell -NoProfile -Command "Get-VM | Sort-Object Name | ForEach-Object { $ips = (Get-VMNetworkAdapter -VM $_ | Select-Object -ExpandProperty IPAddresses | Where-Object { $_ -notlike \"*:*\" }) -join \", \"; [PSCustomObject]@{Name=$_.Name; State=$_.State; RAM_GB=[math]::Round($_.MemoryAssigned/1GB,1); IPs=$ips} } | Format-Table -AutoSize"' \
      2>/dev/null || echo -e "  ${YELLOW}SSH auth failed (check C:\\ProgramData\\ssh\\administrators_authorized_keys)${NC}"
  else
    echo -e "  ${YELLOW}Skipped — 10.10.253.1:22 not reachable (Azure stopped or OpenSSH not enabled yet)${NC}"
  fi
fi
echo ""
```

---

## 4. Proxmox Read-Only API Token (`PVEAuditor`), Persistence & Troubleshooting

### Creating the Read-Only Proxmox API Token (CLI or Web UI)
* **Web UI (`https://10.10.255.1:8006`):**
  1. **Datacenter → Permissions → Users → Add:** `lab-ro` · Realm `pve`.
  2. **Datacenter → Permissions → API Tokens → Add:** User `lab-ro@pve`, Token ID `status`, **Privilege Separation ✅** → copy Secret UUID.
  3. **Datacenter → Permissions → Add → API Token Permission:** Path `/`, Token `lab-ro@pve!status`, Role `PVEAuditor`.
  4. **Datacenter → Permissions → Add → User Permission:** Path `/`, User `lab-ro@pve`, Role `PVEAuditor` *(required when Privilege Separation is enabled — see Problem #3 below)*.
* **Equivalent 4 CLI Commands on Proxmox (also reusable identically on AWS `proxmox-cluster-2` later):**
  ```bash
  sudo pveum user add lab-ro@pve --comment "Read-only lab status user"
  sudo pveum user token add lab-ro@pve status --privsep 1
  sudo pveum aclmod / -token 'lab-ro@pve!status' -role PVEAuditor
  sudo pveum aclmod / -user lab-ro@pve -role PVEAuditor
  ```

---

### Problem We Ran Into #1 — `HTTP_CODE:000` & `sudo wg show` Reported `0 B received`
Initial `curl` and `lab-status` returned `HTTP_CODE:000`, `10.99.0.1` timed out, and `sudo wg show` printed:
```text
peer: <FW01_WG_PUBKEY>
  endpoint: <GCP_PUBLIC_IP>:51820
  allowed ips: 10.99.0.0/24, 10.10.0.0/16
  transfer: 0 B received, 3.04 KiB sent
  persistent keepalive: every 25 seconds
```
* **Root Cause:** `proxmox-cluster-1` was running (on `<GCP_PUBLIC_IP>`), **but VM `100` (`fw01` WireGuard Hub) was still stopped** — `fw01` did not have `Start at boot` enabled yet.
* **Fix (Start `fw01` + Enable Auto-Start on Boot):**
  ```bash
  ssh gcp-pve "sudo qm set 100 --onboot 1 && sudo qm start 100"
  ```
* **Verified:** `ping 10.99.0.1` immediately replied (`3/3`, `48–81 ms`, `0% loss`) and `lab-status` showed `fw01 (GCP Hub) 10.99.0.1 UP`! ✅

---

### Problem We Ran Into #2 — Asymmetric Routing on GCP: `fw01 (10.99.0.1)` UP, Yet `10.10.255.1:8006` CLOSED
Even after `fw01` came online and `10.99.0.1` pinged cleanly, `lab-status` still showed:
```text
  fw01 (GCP Hub)           10.99.0.1          UP
  GCP Proxmox UI           10.10.255.1:8006   CLOSED
```
* **Root Cause (Classic Asymmetric Routing):**
  1. `debian-sysadmin` (`10.99.0.10`) sent TCP SYN to `10.10.255.1:8006` over `wg0` → `fw01` (`10.99.0.1`).
  2. Because `WG_MESH` on `fw01` has IPv4 type `None`, OPNsense did **not** SNAT `10.99.0.10` when forwarding out `WAN` (`10.10.255.2`) to `proxmox-cluster-1` (`10.10.255.1`).
  3. `proxmox-cluster-1` received the SYN from `10.99.0.10`, had **no route** for `10.99.0.0/24`, and sent the SYN-ACK out GCP's `ens4` default gateway instead of back to `10.10.255.2`!
* **Fix (Live + Persistent L3 Return Route on `proxmox-cluster-1`):**
  ```bash
  ssh gcp-pve "sudo ip route add 10.99.0.0/24 via 10.10.255.2 dev vmbr0"
  ```
  Persisted inside `/etc/network/interfaces` on `proxmox-cluster-1` under `iface vmbr0 inet static`:
  ```text
          post-up   ip route add 10.99.0.0/24 via 10.10.255.2 dev vmbr0
          post-down ip route del 10.99.0.0/24 via 10.10.255.2 dev vmbr0
  ```
* **Verified:** `GCP Proxmox UI 10.10.255.1:8006` immediately flipped from **`CLOSED` → `OPEN`** and survives reboots! ✅

---

### Problem We Ran Into #3 — Proxmox REST API Returned Empty List (`{"data":[]}`) Despite Valid Token
Once `10.10.255.1:8006` opened, `lab-status` authenticated cleanly (HTTP `200`, valid JSON) but printed an empty table with zero VMs:
```text
=== GCP PROXMOX VMs (10.10.255.1 · REST API) ===
  VMID   NAME               STATUS     MAX_RAM
```
* **Root Cause (Proxmox RBAC Privilege Separation):**
  * When **`--privsep 1` (Privilege Separation)** is enabled on an API token, Proxmox computes:
    `Effective Permission = User ACL ∩ Token ACL`
  * Just like Windows **Share ∩ NTFS** permissions, granting `PVEAuditor` only to the token (`lab-ro@pve!status`) while the user (`lab-ro@pve`) had zero permissions on `/` resulted in an empty intersection — so Proxmox silently filtered out all VMs!
* **Fix (Grant `PVEAuditor` to the User as Well):**
  ```bash
  ssh gcp-pve "sudo pveum aclmod / -user lab-ro@pve -role PVEAuditor"
  ```
* **Result:** `100 fw01 running` appeared immediately in `lab-status`! ✅

---

### Enabling Live Guest IPs on `fw01` (`os-qemu-guest-agent`) & GCP Snapshot
* **Why `/cluster/resources?type=vm` doesn't show guest IPs:** It returns hypervisor-level metadata only (`vmid`, `node`, `name`, `status`, `maxmem`). Querying `/api2/json/nodes/${node}/qemu/${vmid}/agent/network-get-interfaces` requires `qemu-guest-agent` running inside the guest + the virtual serial channel enabled in Proxmox.
* **OPNsense 26.7 Gotchas Solved:**
  1. `os-qemu-guest-agent` (`1.3`) is a **Tier 3 (community) plugin** — hidden by default until you click **"Show community plugins"** in **System → Firmware → Plugins**.
  2. Installing the plugin does **not** auto-start the service — after refreshing OPNsense UI, navigate to **Services → QEMU Guest Agent → Enable ✅ → Apply** *(persists `qemu_guest_agent_enable="YES"` cleanly in `config.xml`)*.
  3. On `proxmox-cluster-1`, enabled the agent channel and performed **one cold stop/start** so QEMU attaches the virtio-serial device:
     ```bash
     ssh gcp-pve "sudo qm set 100 --agent enabled=1 && sudo qm shutdown 100 && sudo qm start 100"
     ```
* **Verified Live Output in `lab-status`:**
  ```text
  === GCP PROXMOX VMs (10.10.255.1 · REST API) ===
    VMID   NAME             STATUS     MAX_RAM  IPs
    100    fw01             running    3GB      10.10.20.1, 10.10.255.2, 10.10.50.1, 10.99.0.1, 192.168.1.1
  ```
* **Snapshot Locked In:**
  ```bash
  ssh gcp-pve "sudo qm snapshot 100 fw01-wireguard-hub-ready --description 'WireGuard hub + persistent GCP route + guest agent'"
  ```

---

## 5. Azure `win-server-2025` Automation (OpenSSH, Auto-Start `fw02`), RDP Lockdown & Layer 2 Completion

### 1. Dedicated Per-Cloud SSH Key (`~/.ssh/azure-key`) & `~/.ssh/config`
Generated a dedicated Ed25519 key for Azure (`-N ""` empty passphrase so `lab-status` runs non-interactively with `BatchMode=yes` over the private WireGuard tunnel):
```bash
ssh-keygen -t ed25519 -f ~/.ssh/azure-key -C "debian-sysadmin-to-azure" -N ""
cat ~/.ssh/azure-key.pub
```
Added `Host azure-host` in `~/.ssh/config`:
```sshconfig
Host azure-host
    HostName 10.10.253.1
    User azureadmin
    IdentityFile ~/.ssh/azure-key
    IdentitiesOnly yes
```

### 2. Enabled `fw02` Automatic Start + Windows OpenSSH Server on `win-server-2025`
In **Admin PowerShell** on `win-server-2025`:
```powershell
# 1. Auto-start fw02 on every Azure host boot & start Layer 2 VMs in staggered Tier-0 order
Set-VM -Name fw02 -AutomaticStartAction Start
Start-VM -Name fw02
Start-Sleep -Seconds 30
Start-VM -Name dc01
Start-Sleep -Seconds 30
Start-VM -Name dc02
Start-Sleep -Seconds 20
Start-VM -Name ca01, fs01, client01

# 2. Install & enable built-in Windows OpenSSH Server (accessible ONLY over WireGuard)
Add-WindowsCapability -Online -Name OpenSSH.Server~~~~0.0.1.0
Start-Service sshd
Set-Service -Name sshd -StartupType Automatic
Get-NetFirewallRule -Name *OpenSSH-Server*

# 3. Authorize debian-sysadmin's azure-key.pub (mandatory administrators_authorized_keys + strict ACLs)
$pubKey = "<SSH_PUBLIC_KEY>"
Set-Content -Path "C:\ProgramData\ssh\administrators_authorized_keys" -Value $pubKey -Encoding ascii
icacls.exe "C:\ProgramData\ssh\administrators_authorized_keys" /inheritance:r /grant "Administrators:F" /grant "SYSTEM:F"
```
**Critical Windows OpenSSH Gotcha:** Accounts in the local `Administrators` group (`azureadmin`) ignore `%USERPROFILE%\.ssh\authorized_keys` and **must** use `C:\ProgramData\ssh\administrators_authorized_keys` with inherited permissions stripped (`Administrators:F` and `SYSTEM:F` only).

---

### Problem We Ran Into #4 — Same Asymmetric Routing on Azure (`10.10.253.1:3389` & `:22` CLOSED While `dc01:636` OPEN)
Once `fw02` booted, `lab-status` showed `fw02 (10.99.0.3)` **UP** and `Azure dc01 LDAPS (10.10.10.10:636)` **OPEN**, yet **both** `10.10.253.1:3389` and `10.10.253.1:22` on the `win-server-2025` host itself were **CLOSED**.
* **Root Cause:** Exact same asymmetric routing as GCP — `win-server-2025` had no route for `10.99.0.0/24` back to `fw02` WAN (`10.10.253.2`), so it sent SYN-ACKs out Azure's primary Ethernet default gateway!
* **Fix (Persistent Windows Static Route via `New-NetRoute`):**
  ```powershell
  $ifIndex = (Get-NetIPAddress -IPAddress 10.10.253.1).InterfaceIndex
  New-NetRoute -DestinationPrefix "10.99.0.0/24" -InterfaceIndex $ifIndex -NextHop "10.10.253.2"
  ```
  *(Note: `New-NetRoute` writes to Windows' `PersistentStore` by default, surviving every reboot.)*
* **Verified:** Both `10.10.253.1:3389` and `10.10.253.1:22` immediately flipped to **OPEN**! ✅

---

### Problem We Ran Into #5 — Bash Single-Quote Escaping Bug (`\$` in `lab-status.sh`) & `~/.ssh/config` Ownership
1. **`lab-status` printed `SSH auth failed` even though `ssh -v azureadmin@10.10.253.1 "hostname"` succeeded (`win-server-2025`, exit 0):**
   * **Root Cause:** Inside Bash single quotes `'...'`, `\$ips` and `\$_` are **not** unescaped — Bash sent literal backslashes to PowerShell, causing a PowerShell syntax error (`exit 1`), which triggered the `|| echo "SSH auth failed"` fallback.
   * **Fix:** Removed the backslashes before `$` in `~/Documents/Scripts/lab-status.sh`:
     ```bash
     sed -i 's/\\\$/$/g' ~/Documents/Scripts/lab-status.sh
     ```
2. **`ssh azure-host` returned `Could not resolve hostname azure-host`:**
   * **Root Cause:** `~/.ssh/config` had been edited with `sudo nano`, leaving it owned by `root:root` (`600`), so `cat ~/.ssh/config` returned `Permission denied` and `ssh` silently skipped it.
   * **Fix:**
     ```bash
     sudo chown markospasovski:markospasovski ~/.ssh/config && chmod 600 ~/.ssh/config
     ```

### Verified Full Multi-Cloud `lab-status` Output (GCP + Azure Live VMs & IPv4s)
```text
=== INTERNAL LAB PROBES (over WireGuard) ===
  fw01 (GCP Hub)           10.99.0.1          UP
  fw02 (Azure Spoke)       10.99.0.3          UP
  GCP Proxmox UI           10.10.255.1:8006   OPEN
  Azure dc01 LDAPS         10.10.10.10:636    OPEN
  Azure Host RDP           10.10.253.1:3389   OPEN

=== GCP PROXMOX VMs (10.10.255.1 · REST API) ===
  VMID   NAME             STATUS     MAX_RAM  IPs
  100    fw01             running    3GB      10.10.20.1, 10.10.255.2, 10.10.50.1, 10.99.0.1, 192.168.1.1

=== AZURE HYPER-V VMs (10.10.253.1 · OpenSSH) ===

Name       State RAM_GB IPs
----       ----- ------ ---
ca01     Running      2 10.10.10.12
client01 Running      4 10.10.30.100
dc01     Running      3 10.10.10.10
dc02     Running      2 10.10.10.11
fs01     Running      4 10.10.20.66
fw02     Running      3 10.10.253.2, 192.168.1.1
```

### 3. Locked Down Azure Public RDP (`3389` → Deny), Checkpointed `fw02` & Passed Layer 2 Failover Break-Test
* **Public RDP Lockdown Verified:**
  ```bash
  az network nsg rule update -g RG-MULTICLOUD-LAB --nsg-name win-server-2025-nsg -n RDP --access Deny
  nc -zv -w 3 <AZURE_PUBLIC_IP> 3389   # Ncat: TIMEOUT. (Public RDP blocked!)
  nc -zv -w 3 10.10.253.1 3389         # Ncat: Connected to 10.10.253.1:3389. (Private WireGuard RDP open!)
  ```
* **Hyper-V Checkpoint via SSH (`fw02-wg-ready`):**
  ```bash
  ssh azure-host 'powershell -Command "Checkpoint-VM -Name fw02 -SnapshotName fw02-wg-ready"'
  ssh azure-host 'powershell -Command "Get-VMSnapshot -VMName fw02"'
  ```
* **Layer 2 Break-Test 1 (`dc01` Failover → `dc02`):**
  1. Suspended `dc01` via CLI (`ssh azure-host 'powershell -Command "Suspend-VM -Name dc01"'`).
  2. Verified `dc01` (`10.10.10.10:636`) timed out while **`dc02` (`10.10.10.11`)** continued serving **LDAPS (`:636`)** and **DNS (`:53`)** across WireGuard (`bind9-dnsutils` provides `nslookup`/`dig` on Debian):
     ```bash
     nslookup corp.slolearn.com 10.10.10.11
     # Server:  10.10.10.11
     # Address: 10.10.10.11#53
     # Name:    corp.slolearn.com -> 10.10.10.11, 10.10.10.10
     ```
  3. Resumed `dc01` (`Resume-VM -Name dc01`), gracefully shut down all 6 Azure VMs in reverse order, deallocated `win-server-2025` to stop Azure billing, and confirmed NSG `RDP` rule set back to `Deny`. *(Also noted `az vm run-command invoke` as Azure's zero-RDP emergency management channel via the Azure VM Agent.)*

---

## 6. Deploying & Seeding NetBox v4.7 (Docker Compose on `debian-sysadmin` — `$0` Cost)

### 1. Docker Compose Deployment (`~/netbox`)
Cloned the official `netbox-docker` (`release` branch) on `debian-sysadmin`:
```bash
mkdir -p ~/netbox && cd ~/netbox
git clone -b release https://github.com/netbox-community/netbox-docker.git .
```
Created `~/netbox/docker-compose.override.yml`:
```yaml
services:
  netbox:
    ports:
      - "8000:8080"
    environment:
      SUPERUSER_NAME: admin
      SUPERUSER_EMAIL: admin@corp.slolearn.com
      SUPERUSER_PASSWORD: <PASSWORD>
      SKIP_SUPERUSER: "false"
```
Started the stack (`netbox`, `netbox-worker`, `postgres:18-alpine`, `valkey:9.1-alpine` × 2):
```bash
docker compose pull
docker compose up -d
```

### Problem We Ran Into #6 — First-Boot Migration Timeout (`unhealthy` at `121.5s`) & Override File Catches
1. **First-boot `netbox-netbox-1 is unhealthy` after `121.5s`:** Initial PostgreSQL migrations for NetBox v4.7 (`dcim`, `ipam`, `circuits`, `tenancy`, `django_rq`) take slightly longer than Docker's 120s healthcheck window. Once `docker compose logs netbox` showed `Started worker-1..4` and `GET /login/ 200`, re-running `docker compose up -d` immediately marked `netbox` **Healthy** and started `netbox-worker`.
2. **Empty `PORTS` in `docker ps`:** Initially edited `docker-compose.override.yml.example` instead of `docker-compose.override.yml`, and had a 1-letter typo (`environments:` instead of `environment:`). Fixed cleanly with `cp`, `chown`, `sed -i 's/environments:/environment:/'`, and `docker compose up -d` → NetBox live at **`http://localhost:8000`**! ✅

### 2. Idempotent NetBox REST API Seeder (`~/Documents/Scripts/seed-netbox.py`)
Generated a **NetBox v2 API Token** (`Write enabled ✅` → `Bearer <API_TOKEN>`) in the NetBox UI (`admin → API Tokens → + Add a token`) and built a zero-dependency Python 3 stdlib seeder **`~/Documents/Scripts/seed-netbox.py`** that idempotently populates the entire **`corp.slolearn.com`** Source of Truth:
* **4 Sites:** `GCP-HQ`, `Azure-Branch`, `AWS-Branch`, `Local-Admin`
* **9 Color-Coded VM Roles:** `Firewall`, `Identity-Tier0`, `Storage-Tier1`, `Linux-Tier1`, `DMZ-Edge`, `Workstation-Tier2`, `Security-SIEM`, `DevOps-App`, `Backup-PBS`
* **5 VLANs:** `10`, `20` (multi-cloud), `30`, `40`, `50`
* **13 Prefixes:** `10.10.0.0/16` & `10.10.20.0/24` containers, all VLANs, all three `/26` VLSM slices, all three `/30` WAN transit links, and `10.99.0.0/24` WireGuard mesh
* **DHCP IP Range:** `10.10.30.100/24 – 10.10.30.200/24`
* **3 Hypervisor Clusters:** `proxmox-cluster-1` (Proxmox VE), `win-server-2025` (Hyper-V), `proxmox-cluster-2` (Proxmox VE)
* **All 17 VMs** (`Active` for the 7 live Layer 1–2 VMs, `Planned` for the 10 Layer 3–6 VMs) with vCPU, RAM, Disk, Interfaces, IP Addresses, and Primary IPv4 links + **4 Host/Workstation transit/mesh IPs** (`10.10.255.1`, `10.10.254.1`, `10.10.253.1`, `10.99.0.10`).

**Run Command (Token Passed via Env Var — Never Hardcoded):**
```bash
export NETBOX_TOKEN="Bearer <API_TOKEN>"
python3 ~/Documents/Scripts/seed-netbox.py
```

---

## 7. Comprehensive Multi-Cloud Networking, Switching, VLSM & WireGuard Deep Dive

### 1. Full Multi-Cloud Topology Map (Interfaces, Virtual Switches & IPs)
```text
                       [ INTERNET / PUBLIC IPs ]
                                  │
           ┌──────────────────────┼──────────────────────┐
           │ (UDP 51820 ONLY)     │ (Outbound only)      │ (Outbound only)
           ▼                      │                      │
  ┌────────────────────┐          │             ┌────────────────────┐
  │ GCP: proxmox-1     │          │             │ Azure: win-2025    │
  │ ens4: 10.156.0.3   │          │             │ Eth: Azure VNet    │
  │ Pub: <GCP_PUBLIC>  │          │             │ Pub: <AZURE_PUBLIC>│
  │   (DNAT 51820──┐)  │          │             │ (NSG: ALL DENIED)  │
  │                ▼   │          │             │                    │
  │ vmbr0: 10.10.255.1 │          │             │ vSwitch-WAN:       │
  │   (/30 Transit)    │          │             │   10.10.253.1 (/30)│
  │        │           │          │             │        │           │
  │  ┌─────▼─────┐     │          │             │  ┌─────▼─────┐     │
  │  │   fw01    │◄────┼──WireGuard 10.99.0.0/24┼─►│   fw02    │     │
  │  │ WAN .255.2│     │  .1 (Hub)     .3 (Spoke)  │ WAN .253.2│     │
  │  │ wg0 .99.1 │◄────┼───┐                    │  │ wg0 .99.3 │     │
  │  │ LAN Trunk │     │   │                    │  │ LAN Trunk │     │
  │  └─────┬─────┘     │   │                    │  └─────┬─────┘     │
  │        │ (vtnet1)  │   │                    │        │ (hn1)     │
  │  ┌─────▼────────┐  │   │                    │  ┌─────▼────────┐  │
  │  │ vmbr1 (L2)   │  │   │                    │  │vSwitch-VLANs │  │
  │  │ VLAN-Aware   │  │   │                    │  │ (Hyper-V L2) │  │
  │  └──┬───────┬───┘  │   │                    │  └─┬────┬────┬──┘  │
  │     │       │      │   │                    │    │    │    │     │
  │  VLAN 20  VLAN 50  │   │                    │  V10  V20  V30     │
  │  .20.0/26 .50.0/24 │   │                    │  .10  .20  .30     │
  │  lnx01    proxy01  │   │                    │  dc01 fs01 cli01   │
  │  rhel01            │   │                    │  dc02              │
  │  mail01            │   │                    │  ca01              │
  └────────────────────┘   │                    └────────────────────┘
                           │
               ┌───────────┴────────────┐
               │ debian-sysadmin (Local)│
               │ enp1s0: 192.168.122.154│
               │ wg0:    10.99.0.10/24  │
               └────────────────────────┘
  (AWS proxmox-cluster-2 mirrors GCP: vmbr0 10.10.254.0/30, fw03 10.99.0.2,
   VLAN 20 10.10.20.128/26, VLAN 40 10.10.40.0/24)
```

### 2. Layer 2 — Two Virtual Switches Inside Every Cloud Host
1. **WAN Transit Switch (`vmbr0` on Proxmox / `vSwitch-WAN` on Hyper-V):**
   * Plain untagged point-to-point `/30` link (`255.255.255.252`, exact 2 usable IPs) between the **cloud host (`.1`)** and **OPNsense WAN (`.2`)**:
     * GCP: `10.10.255.0/30` (`10.10.255.1` ↔ `10.10.255.2`)
     * AWS: `10.10.254.0/30` (`10.10.254.1` ↔ `10.10.254.2`)
     * Azure: `10.10.253.0/30` (`10.10.253.1` ↔ `10.10.253.2`)
2. **Internal VLAN Switch (`vmbr1` `bridge-vlan-aware yes` / `vSwitch-VLANs`):**
   * Acts as a virtual **802.1Q managed switch**.
   * **Access Ports (VMs):** Each VM NIC is tagged with one VLAN ID (`10`, `20`, `30`, `40`, or `50`). The hypervisor stamps/strips 802.1Q headers transparently — the guest OS sees standard Ethernet.
   * **Trunk Port (Firewall LAN `vtnet1` / `hn1`):** Carries multiple tagged VLANs into OPNsense, which creates **SVIs (VLAN sub-interfaces)** (`vtnet1.20`, `vtnet1.50`, `hn1.10`, `hn1.20`, `hn1.30`) acting as each VLAN's Layer 3 default gateway.
   * **Security Isolation:** Even though `client01` (VLAN 30) and `dc01` (VLAN 10) share the same `vSwitch-VLANs`, Layer 2 isolates them completely — every inter-VLAN packet is forced through OPNsense's Default-Deny firewall rules.

### 3. Layer 3 — VLSM Subnetting (`10.10.0.0/16`) & Zero-Overlap Routing
Routers require **zero overlapping subnets** across clouds. Because **VLAN 20 (Servers)** spans all 3 clouds, `10.10.20.0/24` (256 IPs) is sliced into four **`/26`** blocks (`255.255.255.192`, 64 IPs total = 62 usable hosts each):

| Block | CIDR | Network ID | Gateway | Usable Host Range | Broadcast | Owner & VMs |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| Slice 1 | `10.10.20.0/26` | `.20.0` | `.20.1` (`fw01`) | `.20.1 – .20.62` | `.20.63` | **GCP** (`lnx01 .10`, `rhel01 .11`, `mail01 .12`) |
| Slice 2 | `10.10.20.64/26` | `.20.64` | `.20.65` (`fw02`) | `.20.65 – .20.126` | `.20.127` | **Azure** (`fs01 .66`) |
| Slice 3 | `10.10.20.128/26` | `.20.128` | `.20.129` (`fw03`) | `.20.129 – .20.190` | `.20.191` | **AWS** (`dev01 .130`, `app01 .131`, `pbs01 .140`) |
| Slice 4 | `10.10.20.192/26` | `.20.192` | — | `.20.193 – .20.254` | `.20.255` | *Reserved / Free* |

### 4. WireGuard S2S Mesh (`10.99.0.0/24`), `AllowedIPs`, `MTU = 1380` & End-to-End Packet Trace
* **Hub-and-Spoke:** Only GCP `fw01` (`10.99.0.1`) accepts inbound `UDP 51820` (via GCP VPC Firewall + `proxmox-cluster-1` `iptables PREROUTING DNAT`). Azure `fw02` (`10.99.0.3`), AWS `fw03` (`10.99.0.2`), and `debian-sysadmin` (`10.99.0.10`) all dial **outbound** with `PersistentKeepalive = 25`.
* **`AllowedIPs` Dual Role:** (1) **Outbound routing** — determines which subnets route into `wg0` toward that peer; (2) **Inbound cryptokey ACL** — drops any decrypted packet whose source IP does not match the peer's `AllowedIPs`.
* **Why `MTU = 1380`:** GCP's `ens4` uses MTU `1460` (not `1500`). Subtracting ~60–80 bytes of WireGuard UDP + ChaCha20 overhead (`1460 - 80 = 1380`) prevents silent fragmentation and TLS stalls.
* **Why Both Cloud Hosts Needed a Static Return Route (`10.99.0.0/24`):** VMs behind `fw01`/`fw02` already use the firewall as their default gateway, so replies automatically return through WireGuard. The **hypervisor hosts themselves** (`10.10.255.1` and `10.10.253.1`) default-route to the cloud internet gateway, so adding `10.99.0.0/24 → .2` on both hosts closed the asymmetric routing triangle.
* **7-Hop Cross-Cloud Packet Trace (Layer 3 `lnx01` → Azure `dc01:636`):**
  1. `lnx01` (`10.10.20.10`) sends to its default gateway `fw01` (`10.10.20.1`) over `vmbr1` tagged VLAN 20.
  2. `fw01` permits TCP `636` to `dc01`, matches `10.10.10.0/24` in `fw02`'s `AllowedIPs`, and encrypts into `wg0`.
  3. Packet travels over UDP `51820` through `proxmox-cluster-1` → Internet → Azure.
  4. `win-server-2025` forwards the established UDP reply to `fw02` WAN (`10.10.253.2`).
  5. `fw02` decrypts on `wg0` and matches `WG_MESH` rule (`10.10.20.0/26 → VLAN10_Identity AD_Core_Ports`).
  6. `fw02` forwards out `hn1.10` (`10.10.10.1`) onto `vSwitch-VLANs` tagged VLAN 10 → `dc01` (`10.10.10.10:636`).
  7. `dc01` replies to `10.10.20.10` via its default gateway `fw02` (`10.10.10.1`), which statefully returns it through WireGuard to `fw01` → `lnx01`.

---

## 8. Future AWS Proxmox Mirror Reference (`proxmox-cluster-2` · `10.10.254.1:8006` — Layer 4)
Once `fw03` (`10.99.0.2`) links AWS into the WireGuard mesh:
1. Persist return route on `proxmox-cluster-2` (`vmbr0`): `ip route add 10.99.0.0/24 via 10.10.254.2 dev vmbr0`.
2. Create identical `PVEAuditor` user + token on `proxmox-cluster-2`:
   ```bash
   sudo pveum user add lab-ro@pve --comment "Read-only lab status user"
   sudo pveum user token add lab-ro@pve status --privsep 1
   sudo pveum aclmod / -token 'lab-ro@pve!status' -role PVEAuditor
   sudo pveum aclmod / -user lab-ro@pve -role PVEAuditor
   ```
3. Add `PVE_AWS_TOKEN="lab-ro@pve!status=<API_TOKEN>"` to `~/.config/lab-status.env` and duplicate the Proxmox API block in `lab-status.sh` targeting `10.10.254.1:8006`.

---

## 9. Complete Command Reference (Every Command Explained)

| Command | What It Does |
| :--- | :--- |
| `sudo usermod -aG docker "$USER" && newgrp docker` | Grants current user non-root Docker access and activates the group immediately |
| `aws login` & `aws sts get-caller-identity` | Modern browser-based AWS CLI v2 auth using short-lived credentials (no static IAM secret keys) |
| `az login --use-device-code` & `az vm list -d -o table` | Authenticates Azure CLI and lists VMs including live `PowerState` (`running` vs. `deallocated`) |
| `sudo ln -sf ~/Documents/Scripts/lab-status.sh /usr/local/bin/lab-status` | Symlinks `lab-status.sh` into `$PATH` so `lab-status` runs from any directory |
| `chmod 600 ~/.config/lab-status.env` | Locks API token file to owner read/write only (`-rw-------`) |
| `ssh gcp-pve "sudo qm set 100 --onboot 1 && sudo qm start 100"` | Configures `fw01` to auto-start with GCP Proxmox and starts it immediately |
| `ssh gcp-pve "sudo ip route add 10.99.0.0/24 via 10.10.255.2 dev vmbr0"` | Fixes asymmetric routing so `proxmox-cluster-1` routes replies to `debian-sysadmin` back through `fw01` |
| `sudo pveum user token add lab-ro@pve status --privsep 1` | Creates a privilege-separated Proxmox API token (`Effective = User ACL ∩ Token ACL`) |
| `sudo pveum aclmod / -user lab-ro@pve -role PVEAuditor` | Grants read-only `PVEAuditor` to the user so privilege-separated API token queries return VMs |
| `ssh gcp-pve "sudo qm set 100 --agent enabled=1 && sudo qm shutdown 100 && sudo qm start 100"` | Enables Proxmox QEMU Guest Agent channel on VM `100` with cold restart for live guest IP reporting |
| `ssh gcp-pve "sudo qm snapshot 100 fw01-wireguard-hub-ready --description '...'"` | Snapshots `fw01` on GCP Proxmox after WireGuard, persistent route, and guest agent setup |
| `ssh-keygen -t ed25519 -f ~/.ssh/azure-key -C "debian-sysadmin-to-azure" -N ""` | Generates a dedicated passwordless Ed25519 automation key for private Azure OpenSSH access |
| `sudo chown markospasovski:markospasovski ~/.ssh/config && chmod 600 ~/.ssh/config` | Restores user ownership and strict `600` permissions on `~/.ssh/config` so `ssh` reads host aliases |
| `Set-VM -Name fw02 -AutomaticStartAction Start` | Configures Azure Hyper-V to boot `fw02` automatically so WireGuard connects without public RDP |
| `Add-WindowsCapability -Online -Name OpenSSH.Server~~~~0.0.1.0` | Installs Microsoft's built-in OpenSSH Server on Windows Server 2025 |
| `icacls.exe "C:\ProgramData\ssh\administrators_authorized_keys" /inheritance:r /grant "Administrators:F" /grant "SYSTEM:F"` | Applies mandatory strict ACLs for admin SSH key login on Windows OpenSSH |
| `New-NetRoute -DestinationPrefix "10.99.0.0/24" -InterfaceIndex $ifIndex -NextHop "10.10.253.2"` | Adds persistent return route on `win-server-2025` fixing Azure asymmetric routing |
| `sed -i 's/\\\$/$/g' ~/Documents/Scripts/lab-status.sh` | Fixes Bash single-quote `\$` escaping bug so PowerShell runs cleanly over SSH |
| `az network nsg rule update -g RG-MULTICLOUD-LAB --nsg-name win-server-2025-nsg -n RDP --access Deny` | Locks down public Azure RDP `3389` via CLI (private RDP `10.10.253.1` stays open over WireGuard) |
| `az vm run-command invoke -g RG-MULTICLOUD-LAB -n win-server-2025 --command-id RunPowerShellScript --scripts "Get-VM \| Select-Object Name, State"` | Runs PowerShell inside Azure VM via Azure VM Agent with zero RDP/WireGuard required |
| `ssh azure-host 'powershell -Command "Suspend-VM -Name dc01"'` / `"Resume-VM -Name dc01"` | Pauses/resumes `dc01` to verify Layer 2 AD DNS & LDAPS failover to `dc02` |
| `az vm deallocate -g RG-MULTICLOUD-LAB -n win-server-2025 --no-wait` | Deallocates Azure VM from CLI to stop hourly compute billing |
| `docker compose pull && docker compose up -d` | Pulls and starts NetBox v4.7 + PostgreSQL 18 + Valkey stack on `debian-sysadmin` |
| `python3 ~/Documents/Scripts/seed-netbox.py` | Idempotently seeds all Sites, VLANs, Prefixes, DHCP Range, Clusters, 17 VMs & IPs into NetBox via REST API |

---
title: "Multi-Cloud CLI Tooling (Docker, AWS v2, Azure CLI), lab-status Dashboard, Proxmox REST API (PVEAuditor) & Asymmetric Routing Fix"
day: 12
date: "2026-12-25"
author: "Marko Spasovski"
environment: "debian-sysadmin (Local Debian 13 VM), proxmox-cluster-1 (GCP — Proxmox VE 9.3.1), fw01 (OPNsense 26.7)"
host: "Local Ubuntu 26.04 VM (debian-sysadmin) + GCP n2-standard-8 (8 vCPU · 32 GB RAM · 100 GB Balanced PD)"
note: "Architected the separation between Live Operational Status (`lab-status` CLI) and Source of Truth / IPAM (NetBox), installed Docker Engine + Compose v2, `jq`, AWS CLI v2 (`aws login`), and Azure CLI (`az login`) on `debian-sysadmin`, built a full multi-cloud `lab-status` Bash dashboard with read-only Proxmox REST API (`PVEAuditor`) + live QEMU Guest Agent IP reporting and Azure Hyper-V OpenSSH integration, and solved three real-world troubleshooting incidents (`fw01` stopped / `--onboot 1`, asymmetric routing `10.99.0.0/24` on `proxmox-cluster-1`, and Proxmox API Privilege Separation `User ACL ∩ Token ACL` returning empty `[]`)."
layer: "Layer 2"
cloud: "Multi-Cloud"
summary: "Installed Docker Engine + Compose v2, AWS CLI v2, and Azure CLI on debian-sysadmin, built the multi-cloud lab-status CLI dashboard with read-only Proxmox REST API (PVEAuditor) + QEMU Guest Agent live IPs and Azure Hyper-V OpenSSH support, and resolved asymmetric routing + Proxmox Privilege Separation RBAC issues."
tags:
  - "Multi-Cloud CLI"
  - "Proxmox REST API"
  - "Asymmetric Routing"
  - "PVEAuditor RBAC"
  - "QEMU Guest Agent"
  - "Windows OpenSSH"
---

## 1. Architecture Design: Live Operations CLI vs. Source of Truth (NetBox)

Before installing tooling, we separated two distinct enterprise responsibilities that are often conflated:

| Need | Right Tool | Why |
| :--- | :--- | :--- |
| **Live Operational State** ("Are GCP/Azure/AWS ON or OFF? Is WireGuard up? What are my private/external/WG IPs? Which VMs are running right now?") | **`lab-status` CLI script** on `debian-sysadmin` (`gcloud` + `az` + `aws` + `wg` + Proxmox REST API + Hyper-V OpenSSH) | NetBox is **not** a live cloud power-state monitor or WireGuard handshake checker. A lightweight CLI script gives instant 3-second credit-safety visibility with zero RAM overhead. |
| **Source of Truth — IPAM & DCIM** ("What subnets/VLANs exist? Which IPs are free to assign next? Where is the DHCP pool? How is the topology wired?") | **NetBox** (Docker Compose on `debian-sysadmin`, `$0` cloud cost) | Tracks prefixes (`10.10.0.0/16`, VLSM `/26` slices, `10.99.0.0/24`), DHCP IP Range (`10.10.30.100–.200`), clickable *Next Available IP*, 17-VM inventory, topology (`netbox-topology-views`), and Ansible dynamic inventory in Layer 6. |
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
* **AWS (`aws`):** Discussed modern browser-based **`aws login`** (AWS CLI v2 short-lived temporary credentials — no static secret keys on disk, and no AWS AI skill required) vs. classic `aws configure` (IAM user with `AmazonEC2ReadOnlyAccess`). Authenticated and verified:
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

### Complete `~/Documents/Scripts/lab-status.sh` Script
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
      'powershell -NoProfile -Command "Get-VM | Sort-Object Name | ForEach-Object { \$ips = (Get-VMNetworkAdapter -VM \$_ | Select-Object -ExpandProperty IPAddresses | Where-Object { \$_ -notlike \"*:*\" }) -join \", \"; [PSCustomObject]@{Name=\$_.Name; State=\$_.State; RAM_GB=[math]::Round(\$_.MemoryAssigned/1GB,1); IPs=\$ips} } | Format-Table -AutoSize"' \
      2>/dev/null || echo -e "  ${YELLOW}SSH auth failed (check C:\\ProgramData\\ssh\\administrators_authorized_keys)${NC}"
  else
    echo -e "  ${YELLOW}Skipped — 10.10.253.1:22 not reachable (Azure stopped or OpenSSH not enabled yet)${NC}"
  fi
fi
echo ""
```

---

## 4. Proxmox Read-Only API Token (`PVEAuditor`) & Three Real-World Troubleshooting Wins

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

### Problem We Ran Into #2 — Asymmetric Routing: `fw01 (10.99.0.1)` UP, Yet `10.10.255.1:8006` CLOSED
Even after `fw01` came online and `10.99.0.1` pinged cleanly, `lab-status` still showed:
```text
  fw01 (GCP Hub)           10.99.0.1          UP
  GCP Proxmox UI           10.10.255.1:8006   CLOSED
```
* **Root Cause (Classic Asymmetric Routing):**
  1. `debian-sysadmin` (`10.99.0.10`) sent TCP SYN to `10.10.255.1:8006` over `wg0` → `fw01` (`10.99.0.1`).
  2. Because `WG_MESH` on `fw01` has IPv4 type `None`, OPNsense did **not** SNAT `10.99.0.10` when forwarding out `WAN` (`10.10.255.2`) to `proxmox-cluster-1` (`10.10.255.1`).
  3. `proxmox-cluster-1` received the SYN from `10.99.0.10`, had **no route** for `10.99.0.0/24`, and sent the SYN-ACK out GCP's `ens4` default gateway instead of back to `10.10.255.2`!
* **Fix (True L3 Return Route on `proxmox-cluster-1`):**
  ```bash
  ssh gcp-pve "sudo ip route add 10.99.0.0/24 via 10.10.255.2 dev vmbr0"
  ```
  *Note: To persist across reboots, add under `iface vmbr0 inet static` in `/etc/network/interfaces` on `proxmox-cluster-1`:*
  ```text
          post-up   ip route add 10.99.0.0/24 via 10.10.255.2 dev vmbr0
          post-down ip route del 10.99.0.0/24 via 10.10.255.2 dev vmbr0
  ```
* **Verified:** `GCP Proxmox UI 10.10.255.1:8006` immediately flipped from **`CLOSED` → `OPEN`**! ✅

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
  *(Noted harmless `perl: warning: Setting locale failed` over SSH caused by forwarding `sl_SI.UTF-8` from `debian-sysadmin` to `proxmox-cluster-1`.)*
* **Result:** `100 fw01 running` appeared immediately in `lab-status`! ✅

---

### Adding Live Guest IPs via QEMU Guest Agent (`/agent/network-get-interfaces`)
* **Why `/cluster/resources?type=vm` doesn't show guest IPs:** It returns hypervisor-level metadata only (`vmid`, `node`, `name`, `status`, `maxmem`).
* **Solution:** Updated `lab-status.sh` to query `/api2/json/nodes/${node}/qemu/${vmid}/agent/network-get-interfaces` for every running VM (using the same `PVEAuditor` token — `VM.Audit` is already included), extracting all non-loopback IPv4 addresses or displaying `-` if `qemu-guest-agent` isn't enabled yet.
* **To enable live IP reporting on `fw01` (OPNsense 26.7):**
  1. OPNsense UI (`https://10.99.0.1`) → **System → Firmware → Plugins** → install **`os-qemu-guest-agent`**.
  2. On `proxmox-cluster-1`:
     ```bash
     ssh gcp-pve "sudo qm set 100 --agent enabled=1"
     ```
     *(Requires one full stop/start of `fw01` to attach the virtual serial channel.)*
* **On all future Layer 3 Linux VMs (`lnx01`, `rhel01`, `mail01`, `proxy01`):** Install `qemu-guest-agent` and enable **Options → QEMU Guest Agent** in Proxmox so `lab-status` reports their live IPs automatically.

---

## 5. Complete Reference Guides (Azure OpenSSH & AWS Proxmox Mirror)

### A. Azure Windows Server 2025 OpenSSH Server (`win-server-2025` · `10.10.253.1:22`)
Run in **Admin PowerShell** on `win-server-2025` (accessible only over WireGuard; Azure NSG blocks public TCP `22`):
```powershell
# 1. Install built-in Windows OpenSSH Server
Add-WindowsCapability -Online -Name OpenSSH.Server~~~~0.0.1.0

# 2. Start service and set to auto-start on boot
Start-Service sshd
Set-Service -Name sshd -StartupType Automatic

# 3. Verify Windows Firewall rule allows TCP 22
Get-NetFirewallRule -Name *OpenSSH-Server*
```
**Critical Windows OpenSSH Gotcha (Local `Administrators` Group):**
Accounts in the local `Administrators` group (like `azureadmin`) **ignore** `%USERPROFILE%\.ssh\authorized_keys` — they **must** use `C:\ProgramData\ssh\administrators_authorized_keys` with strict ACLs (`Administrators` + `SYSTEM` only):
```powershell
# Print public key on debian-sysadmin first: cat ~/.ssh/id_ed25519.pub
$pubKey = "<SSH_PUBLIC_KEY>"
Set-Content -Path "C:\ProgramData\ssh\administrators_authorized_keys" -Value $pubKey -Encoding ascii
icacls.exe "C:\ProgramData\ssh\administrators_authorized_keys" /inheritance:r /grant "Administrators:F" /grant "SYSTEM:F"
```
**Verify from `debian-sysadmin` over WireGuard:**
```bash
# List all Hyper-V VMs + State + RAM:
ssh azureadmin@10.10.253.1 'powershell -NoProfile -Command "Get-VM | Select Name,State,@{N=\"RAM_GB\";E={[math]::Round(\$_.MemoryAssigned/1GB,1)}} | Format-Table -AutoSize"'

# List live Hyper-V VM IPv4 addresses (via Hyper-V Integration Services):
ssh azureadmin@10.10.253.1 'powershell -NoProfile -Command "Get-VMNetworkAdapter * | Select VMName,@{N=\"IPs\";E={(\$_.IPAddresses | Where-Object {$_ -notlike \"*:*\"}) -join \", \"}} | Format-Table -AutoSize"'
```
*(Bonus: Once OpenSSH is enabled on `dc01` as well, live VLAN 30 DHCP leases can be queried via `Get-DhcpServerv4Lease -ScopeId 10.10.30.0`.)*

### B. Future AWS Proxmox (`proxmox-cluster-2` · `10.10.254.1:8006` — Layer 4)
Once `fw03` (`10.99.0.2`) links AWS into the WireGuard mesh:
1. Add persistent return route on `proxmox-cluster-2` (`vmbr0`): `ip route add 10.99.0.0/24 via 10.10.254.2 dev vmbr0`.
2. Create the identical `PVEAuditor` user + token on `proxmox-cluster-2`:
   ```bash
   sudo pveum user add lab-ro@pve --comment "Read-only lab status user"
   sudo pveum user token add lab-ro@pve status --privsep 1
   sudo pveum aclmod / -token 'lab-ro@pve!status' -role PVEAuditor
   sudo pveum aclmod / -user lab-ro@pve -role PVEAuditor
   ```
3. Add `PVE_AWS_TOKEN="lab-ro@pve!status=<API_TOKEN>"` to `~/.config/lab-status.env` and duplicate the Proxmox API block in `lab-status.sh` targeting `10.10.254.1:8006`.

---

## 6. Complete Command Reference (Every Command Explained)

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
| `curl -sk -H "Authorization: PVEAPIToken=${PVE_GCP_TOKEN}" "https://10.10.255.1:8006/api2/json/cluster/resources?type=vm"` | Queries Proxmox REST API for all VMs/LXCs without SSH |
| `ssh gcp-pve "sudo qm set 100 --agent enabled=1"` | Enables Proxmox QEMU Guest Agent channel on VM `100` for live guest IP reporting |
| `Add-WindowsCapability -Online -Name OpenSSH.Server~~~~0.0.1.0` | Installs Microsoft's built-in OpenSSH Server on Windows Server 2025 |
| `icacls.exe "C:\ProgramData\ssh\administrators_authorized_keys" /inheritance:r /grant "Administrators:F" /grant "SYSTEM:F"` | Applies mandatory strict ACLs for admin SSH key login on Windows OpenSSH |

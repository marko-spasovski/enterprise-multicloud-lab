---
title: "Creating the Proxmox VE Host on GCP (proxmox-cluster-1)"
day: 1
date: "2026-12-14"
author: "Marko Spasovski"
environment: "debian-sysadmin virtual machine"
host: "ubuntu 26.04"
note: "IMPORTANT: Nested virtualization is not enabled by default on GCP VMs \u2014 we need to enable it via `gcloud` and restart/reconfigure the VM."
layer: "Layer 1"
cloud: "GCP"
summary: "Provisioned n2-standard-8 on GCP (Debian 13), resolved X.509 64-char CN hostname limits, installed Proxmox VE 9.3.1, and enabled nested virtualization via gcloud."
tags:
  - "GCP"
  - "Proxmox VE"
  - "Debian 13"
  - "Nested KVM"
  - "SSH"
---

## 1. Creating `proxmox-cluster-1` in GCP Compute Engine

1. Created a VM using machine type **`n2-standard-8`** (`8 vCPU (4 cores)`, `32 GB RAM`, and `100 GB` **Balanced Persistent Disk**). For the OS, chose **Debian 13 (Trixie)** and named the machine **`proxmox-cluster-1`**.

### Five Disk Types When Creating a GCP Virtual Machine

| Feature | Standard PD (`pd-standard`) | Balanced PD (`pd-balanced`) | SSD PD (`pd-ssd`) | Extreme PD (`pd-extreme`) | Hyperdisk Throughput (`hyperdisk-throughput`) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Backing / Latency** | HDD (higher latency) | SSD (low, single-digit ms) | SSD (low, single-digit ms) | SSD (lowest PD latency) | HDD-like (10–30 ms) |
| **Performance Scaling** | Tied to disk size (0.75 R / 1.5 W IOPS/GiB) | Tied to disk size (6 IOPS/GiB + 3k baseline) | Tied to disk size (30 IOPS/GiB + 6k baseline) | Configurable IOPS (independent of size) | Configurable throughput (independent of size) |
| **Max IOPS** | 7,500 R / 15,000 W | Up to 80,000 | Up to 100,000 | Up to 120,000 (provisionable) | Up to 9,600 (4 IOPS per MiB/s) |
| **Max Throughput** | 1,200 MB/s R / 400 MB/s W | Up to 1,200 MB/s | Up to 1,200 MB/s | Up to 2,400–4,000 MB/s | Up to 2,400 MiB/s (provisionable) |
| **Volume Size** | 10 GiB – 64 TiB | 10 GiB – 64 TiB | 10 GiB – 64 TiB | 500 GiB – 64 TiB | 2 TiB – 32 TiB |
| **Boot Disk** | Yes | Yes (default) | Yes | No | No |
| **Regional (2-zone) HA** | Yes | Yes | Yes | No (zonal only) | No (zonal only) |
| **Relative Cost** | Lowest | Medium (~40% less than SSD) | High | Highest (size + IOPS) | Low–Medium (size + throughput) |
| **Best For** | Backups, logs, sequential I/O | General-purpose VMs, boot disks, labs | Production DBs, low-latency apps | SAP HANA, Oracle, SQL Server | Hadoop, Spark, Kafka, large sequential data |

---

## 2. SSH Key Setup & Root Password

2. To create the SSH key, I needed to install `openssh-client` locally on `debian-sysadmin` (since I work on this lab from here). `openssh-client` provides commands like `ssh-keygen`, `ssh-copy-id`, and `ssh-agent`, and lets us connect to other machines over SSH.
   * `openssh-server` lets other machines connect **to us**; `openssh-client` lets us connect **to other machines**.

3. Created an SSH key and added `gcp-key.pub` into the VM settings in the GCP GUI. By default, GCP places temporary SSH keys that expire, so I removed them and added only this public key. Passphrase set to `<PASSPHRASE>`:
   ```bash
   ssh-keygen -t ed25519 -f ~/.ssh/gcp-key -C "markospasovski"
   ```

4. Set the `root` password on `proxmox-cluster-1` using `sudo passwd root` (set to `<PASSWORD>`).

---

## 3. Configuring `/etc/hosts`, `/etc/resolv.conf` & Verifying Hostname/DNS

5. Edited `/etc/hosts` from the default GCP-generated file:
   ```text
   127.0.0.1	localhost
   ::1		localhost ip6-localhost ip6-loopback
   ff02::1		ip6-allnodes
   ff02::2		ip6-allrouters

   10.156.0.3 proxmox-cluster-1.local proxmox-cluster-1

   169.254.169.254 metadata.google.internal # Added by Google - MDS
   10.156.0.3 proxmox-cluster-1.europe-west3-c.c.<GCP_PROJECT_ID>.internal proxmox-cluster-1 # Added by Google - Hostname
   ```
   Edited into:
   ```text
   127.0.0.1	localhost
   ::1		localhost ip6-localhost ip6-loopback
   ff02::1		ip6-allnodes
   ff02::2		ip6-allrouters

   10.156.0.3 proxmox-cluster-1.local proxmox-cluster-1

   169.254.169.254 metadata.google.internal # Added by Google - MDS
   ```
   * **Why:** Under the X.509 SSL/TLS certificate standard, the Common Name (`CN=`) field has a maximum length cap of **64 characters**. The default GCP internal FQDN (Fully Qualified Domain Name) exceeds this limit and causes problems generating certificates for the Proxmox Web UI later, so we use `<hostname>.local` (even though `.local` can be any owned domain or custom suffix).

6. Edited `/etc/resolv.conf` — actually removed it and recreated it as a static file, because the default `/etc/resolv.conf` is a symlink to `/run/systemd/resolve/resolv.conf`:
   ```text
   # This is /run/systemd/resolve/resolv.conf managed by man:systemd-resolved(8).
   # Do not edit.
   #
   # This file might be symlinked as /etc/resolv.conf. If you're looking at
   # /etc/resolv.conf and seeing this text, you have followed the symlink.
   #
   # This is a dynamic resolv.conf file for connecting local clients directly to
   # all known uplink DNS servers. This file lists all configured search domains.
   #
   # Third party programs should typically not access this file directly, but only
   # through the symlink at /etc/resolv.conf. To manage man:resolv.conf(5) in a
   # different way, replace this symlink by a static file or a different symlink.
   #
   # See man:systemd-resolved.service(8) for details about the supported modes of
   # operation for /etc/resolv.conf.

   nameserver 169.254.169.254
   search europe-west3-c.c.<GCP_PROJECT_ID>.internal c.<GCP_PROJECT_ID>.internal google.internal
   ```
   Edited it to:
   ```text
   nameserver 169.254.169.254
   search local
   ```
   * **Why:** The SSL certificate combines the **hostname** from `/etc/hosts` (`proxmox-cluster-1`) with the `search` domain here, so keeping `local` in `/etc/resolv.conf` and `.local` on the FQDN in `/etc/hosts` keeps it well under 64 characters and ensures everything works cleanly.

7. Verified hostname, FQDN, and DNS:
   ```bash
   hostname -f
   hostname --ip-address
   ping -c 2 google.com
   ```
   Output:
   ```text
   markospasovski@proxmox-cluster-1:~$ hostname -f
   proxmox-cluster-1.local

   markospasovski@proxmox-cluster-1:~$ hostname --ip-address
   10.156.0.3

   markospasovski@proxmox-cluster-1:~$ ping -c 2 google.com
   PING google.com (192.178.183.139) 56(84) bytes of data.
   64 bytes from lcfraw-in-f139.1e100.net (192.178.183.139): icmp_seq=1 ttl=115 time=0.798 ms
   64 bytes from lcfraw-in-f139.1e100.net (192.178.183.139): icmp_seq=2 ttl=115 time=0.680 ms

   --- google.com ping statistics ---
   2 packets transmitted, 2 received, 0% packet loss, time 1001ms
   rtt min/avg/max/mdev = 0.680/0.739/0.798/0.059 ms
   ```

8. *(Post-install verification step — run after Proxmox VE is installed in steps 9–15 below)* Verify certificate generation, `pveproxy`, and port `8006`:
   ```bash
   sudo pvecm updatecerts --force
   sudo systemctl restart pveproxy
   curl -k -I https://localhost:8006
   ```
   To access `https://localhost:8006` locally in a browser, port `8006` needs to be forwarded with `ssh -L 8006:localhost:8006` when connecting to the Proxmox VM.

---

## 4. Installing Proxmox VE on Debian 13 (Trixie)

9. *(Note: This step is performed before step 8; step 8 is for verifying certificate generation after Proxmox is installed.)* Added the Proxmox VE No-Subscription repository:
   ```bash
   sudo tee /etc/apt/sources.list.d/proxmox.sources > /dev/null << 'EOF'
   Types: deb
   URIs: http://download.proxmox.com/debian/pve
   Suites: trixie
   Components: pve-no-subscription
   Signed-By: /usr/share/keyrings/proxmox-archive-keyring.gpg
   EOF
   ```

10. Downloaded and verified the Proxmox GPG key:
    ```bash
    sudo wget https://enterprise.proxmox.com/debian/proxmox-archive-keyring-trixie.gpg \
      -O /usr/share/keyrings/proxmox-archive-keyring.gpg

    sha256sum /usr/share/keyrings/proxmox-archive-keyring.gpg
    ```

11. Updated the system:
    ```bash
    sudo apt update && sudo apt full-upgrade -y
    ```

12. Installed the Proxmox VE kernel and rebooted:
    ```bash
    sudo apt install -y proxmox-default-kernel
    sudo systemctl reboot
    ```

13. Installed Proxmox VE packages:
    ```bash
    sudo apt install -y proxmox-ve postfix open-iscsi chrony
    ```

14. Removed the stock Debian kernel and `os-prober`:
    ```bash
    sudo apt remove -y linux-image-amd64 'linux-image-6.12*'
    sudo update-grub
    sudo apt remove -y os-prober
    ```

15. Disabled the Proxmox Enterprise repository (it is added automatically during install, but returns `401 Unauthorized` without a subscription):
    ```bash
    ls /etc/apt/sources.list.d/
    # Remove or rename the pve-enterprise file if present, e.g.:
    sudo rm -f /etc/apt/sources.list.d/pve-enterprise.list /etc/apt/sources.list.d/pve-enterprise.sources
    sudo apt update
    ```

16. Opened `https://localhost:8006` using `ssh -L 8006:localhost:8006` and logged in with username `root`, the root password we set up, and **Linux PAM Standard Authentication**.

17. Useful verification commands (`uname -r` checks the running kernel, `fastfetch` summarizes system details):
    ```text
    markospasovski@proxmox-cluster-1:~$ uname -r
    7.0.14-35-pve
    markospasovski@proxmox-cluster-1:~$ fastfetch
             .://:`              `://:.             markospasovski@proxmox-cluster-1
           `hMMMMMMd/          /dMMMMMMh`           --------------------------------
            `sMMMMMMMd:      :mMMMMMMMs`            OS: Proxmox VE 9.3.1 x86_64
    `-/+oo+/:`.yMMMMMMMh-  -hMMMMMMMy.`:/+oo+/-`    Host: Google Compute Engine
    `:oooooooo/`-hMMMMMMMyyMMMMMMMh-`/oooooooo:`    Kernel: Linux 7.0.14-35-pve
      `/oooooooo:`:mMMMMMMMMMMMMm:`:oooooooo/`      Uptime: 1 hour, 11 mins
        ./ooooooo+- +NMMMMMMMMN+ -+ooooooo/.        Packages: 947 (dpkg)
          .+ooooooo+-`oNMMMMNo`-+ooooooo+.          Shell: bash 5.2.37
            -+ooooooo/.`sMMs`./ooooooo+-            Terminal: /dev/pts/0
              :oooooooo/`..`/oooooooo:              CPU: Intel(R) Xeon(R) (8) @ 2.80 GHz
              :oooooooo/`..`/oooooooo:              Memory: 1.92 GiB / 31.34 GiB (6%)
            -+ooooooo/.`sMMs`./ooooooo+-            Swap: Disabled
          .+ooooooo+-`oNMMMMNo`-+ooooooo+.          Disk (/): 5.69 GiB / 98.19 GiB (6%) - ext4
        ./ooooooo+- +NMMMMMMMMN+ -+ooooooo/.        Local IP (ens4): 10.156.0.3/32
      `/oooooooo:`:mMMMMMMMMMMMMm:`:oooooooo/`      Locale: C.UTF-8
    `:oooooooo/`-hMMMMMMMyyMMMMMMMh-`/oooooooo:`
    `-/+oo+/:`.yMMMMMMMh-  -hMMMMMMMy.`:/+oo+/-`
            `sMMMMMMMm:      :dMMMMMMMs`
           `hMMMMMMd/          /dMMMMMMh`
             `://:`              `://:`
    ```

---

## 5. Checking & Enabling Nested Virtualization on GCP

18. Checked if virtualization is active (from inside the VM over SSH):
    ```bash
    grep -E -c '(vmx|svm)' /proc/cpuinfo
    grep '^flags' /proc/cpuinfo | grep -c vmx  # Accurate count — the first command matches duplicate fields and can show 16 instead of 8
    ls -l /dev/kvm
    ```

19. Enabling nested virtualization on GCP machines (supported on select Intel and AMD machine series such as N2/N2D — not all series like E2 — and disabled by default on GCP VMs):
    ```bash
    # First select the GCP project when prompted using your <GCP_PROJECT_ID>

    # Export the VM configuration
    gcloud compute instances export proxmox-cluster-1 \
      --destination=vm.yaml \
      --zone=europe-west3-c

    # Open vm.yaml and add (or update) this section:
    # advancedMachineFeatures:
    #   enableNestedVirtualization: true
    nano vm.yaml

    # OR append it directly:
    printf '\nadvancedMachineFeatures:\n  enableNestedVirtualization: true\n' >> vm.yaml

    # Apply the change (restarts the VM)
    gcloud compute instances update-from-file proxmox-cluster-1 \
      --source=vm.yaml \
      --most-disruptive-allowed-action=RESTART \
      --zone=europe-west3-c
    ```

---

## 6. SSH Connection & Port-Forwarding Command

Command to connect and forward local port `8006` to the Proxmox Web UI:
```bash
ssh -L 8006:localhost:8006 -i ~/.ssh/gcp-key markospasovski@<GCP_PUBLIC_IP>
```
*(Passphrase for `gcp-key`: `<PASSPHRASE>`)*

---
title: "Creating the Proxmox VE Host on AWS (proxmox-cluster-2)"
day: 2
date: "2026-12-15"
author: "Marko Spasovski"
environment: "debian-sysadmin virtual machine"
host: "ubuntu 26.04"
note: "Followed notes from Day 1, but `/etc/hosts` and `/etc/resolv.conf` differ on AWS. Also need to figure out AWS IAM best practices since this is currently done with the `marko-admin` account."
layer: "Layer 1"
cloud: "AWS"
summary: "Launched m8i.2xlarge on AWS EC2 with native nested virtualization, configured /etc/hosts and systemd-resolved, installed Proxmox VE 9.3.1, and forwarded Web UI to local port 8007."
tags:
  - "AWS"
  - "EC2"
  - "Proxmox VE"
  - "Nested KVM"
  - "SSH Tunnel"
---

## 1. Launching `proxmox-cluster-2` in AWS EC2

Went into **AWS EC2** and configured the instance:
* **Name:** `proxmox-cluster-2`
* **Amazon Machine Image (AMI):** `Debian`
* **Instance type:** `m8i.2xlarge`
* **SSH Key:** Created `aws.pem`, placed it in `~/.ssh/`, and set `chmod 400` *(initially set `644`, which SSH rejects — private keys must be `400`)*
* **Storage:** `100 GB` — `gp3`
* **Security Group:** Restricted SSH (port `22`) to my IP only
* **Nested virtualization:** **Enabled** *(conveniently exposed directly in the AWS GUI, unlike GCP)*
* Everything else left at default.

---

## 2. Connecting via SSH & Verifying Nested Virtualization

The default SSH user on the AWS Debian AMI is `admin`, so we connect with:
```bash
ssh -i aws-key.pem admin@<AWS_PUBLIC_IP>
```

Checked if virtualization is active (from inside the VM over SSH):
```bash
grep -E -c '(vmx|svm)' /proc/cpuinfo
grep '^flags' /proc/cpuinfo | grep -c vmx  # Accurate vCPU count
ls -l /dev/kvm
```

Output:
```text
admin@ip-172-31-7-49:~$ grep '^flags' /proc/cpuinfo | grep -c vmx
8
```

---

## 3. Configuring Hostname, `/etc/hosts` & `/etc/resolv.conf`

The default AWS Debian `/etc/hosts` and `/etc/resolv.conf` are minimal/plain:
```text
admin@ip-172-31-7-49:~$ cat /etc/hosts
127.0.0.1	localhost
::1		localhost ip6-localhost ip6-loopback
ff02::1		ip6-allnodes
ff02::2		ip6-allrouters

admin@ip-172-31-7-49:~$ cat /etc/resolv.conf
# This is /run/systemd/resolve/stub-resolv.conf managed by man:systemd-resolved(8).
# Do not edit.
#
# This file might be symlinked as /etc/resolv.conf. If you're looking at
# /etc/resolv.conf and seeing this text, you have followed the symlink.
#
# This is a dynamic resolv.conf file for connecting local clients to the
# internal DNS stub resolver of systemd-resolved. This file lists all
# configured search domains.
#
# Run "resolvectl status" to see details about the uplink DNS servers
# currently in use.
#
# Third party programs should typically not access this file directly, but only
# through the symlink at /etc/resolv.conf. To manage man:resolv.conf(5) in a
# different way, replace this symlink by a static file or a different symlink.
#
# See man:systemd-resolved.service(8) for details about the supported modes of
# operation for /etc/resolv.conf.

nameserver 127.0.0.53
options edns0 trust-ad
search .
```

Set the hostname:
```bash
sudo hostnamectl set-hostname proxmox-cluster-2
```

Added the private IP and FQDN/hostname into `/etc/hosts` (`> /dev/null` suppresses echoing the piped text back to stdout):
```bash
sudo tee -a /etc/hosts > /dev/null << 'EOF'
172.31.7.49 proxmox-cluster-2.local proxmox-cluster-2
EOF
```

Tested hostname resolution (should print the FQDN, private IP address, and short hostname):
```text
admin@ip-172-31-7-49:~$ hostname -f
proxmox-cluster-2.local

admin@ip-172-31-7-49:~$ hostname --ip-address
172.31.7.49

admin@ip-172-31-7-49:~$ hostname
proxmox-cluster-2
```

Pinged `google.com` to confirm DNS resolution works and network routing is intact:
```text
admin@ip-172-31-7-49:~$ ping -c 2 google.com
PING google.com (142.251.14.139) 56(84) bytes of data.
64 bytes from pm-in-f139.1e100.net (142.251.14.139): icmp_seq=1 ttl=112 time=0.977 ms
64 bytes from pm-in-f139.1e100.net (142.251.14.139): icmp_seq=2 ttl=112 time=1.19 ms

--- google.com ping statistics ---
2 packets transmitted, 2 received, 0% packet loss, time 1001ms
rtt min/avg/max/mdev = 0.977/1.084/1.192/0.107 ms
```

---

## 4. Installing Proxmox VE & Verifying the Installation

Followed steps `8` through `15` from Day 1 and verified the running Proxmox kernel and system specs:

```text
admin@proxmox-cluster-2:~$ uname -r
7.0.14-35-pve

admin@proxmox-cluster-2:~$ fastfetch
         .://:`              `://:.             admin@proxmox-cluster-2
       `hMMMMMMd/          /dMMMMMMh`           -----------------------
        `sMMMMMMMd:      :mMMMMMMMs`            OS: Proxmox VE 9.3.1 x86_64
`-/+oo+/:`.yMMMMMMMh-  -hMMMMMMMy.`:/+oo+/-`    Host: m8i.2xlarge
`:oooooooo/`-hMMMMMMMyyMMMMMMMh-`/oooooooo:`    Kernel: Linux 7.0.14-35-pve
  `/oooooooo:`:mMMMMMMMMMMMMm:`:oooooooo/`      Uptime: 5 mins
    ./ooooooo+- +NMMMMMMMMN+ -+ooooooo/.        Packages: 949 (dpkg)
      .+ooooooo+-`oNMMMMNo`-+ooooooo+.          Shell: bash 5.2.37
        -+ooooooo/.`sMMs`./ooooooo+-            Terminal: /dev/pts/0
          :oooooooo/`..`/oooooooo:              CPU: Intel(R) Xeon(R) 6975P-C (8) @ 3.06 GHz
          :oooooooo/`..`/oooooooo:              GPU: Amazon.com, Inc. Device 1111 (VGA compatible)
        -+ooooooo/.`sMMs`./ooooooo+-            Memory: 1.78 GiB / 30.82 GiB (6%)
      .+ooooooo+-`oNMMMMNo`-+ooooooo+.          Swap: Disabled
    ./ooooooo+- +NMMMMMMMMN+ -+ooooooo/.        Disk (/): 4.72 GiB / 98.19 GiB (5%) - ext4
  `/oooooooo:`:mMMMMMMMMMMMMm:`:oooooooo/`      Local IP (enp39s0): 172.31.7.49/20
`:oooooooo/`-hMMMMMMMyyMMMMMMMh-`/oooooooo:`    Locale: C.UTF-8
`-/+oo+/:`.yMMMMMMMh-  -hMMMMMMMy.`:/+oo+/-`
        `sMMMMMMMm:      :dMMMMMMMs`
       `hMMMMMMd/          /dMMMMMMh`
         `://:`              `://:`
```

---

## 5. SSH Port Forwarding & Setting the Root Password

Forwarded the AWS Proxmox Web UI onto local port **`8007`** (since port **`8006`** is already used by GCP Proxmox):
```bash
ssh -L 8007:localhost:8006 -i aws-key.pem admin@<AWS_PUBLIC_IP>
```

I initially forgot to set a `root` password (required for Proxmox Web UI Linux PAM login), so I set it now:
```bash
sudo passwd root
```

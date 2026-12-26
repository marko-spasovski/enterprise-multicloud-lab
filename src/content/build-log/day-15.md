---
title: "Building mail01 (Ubuntu 26.04 AD Join, ca01 Multi-SAN TLS, AD CS 0x80094800 Fix, Postfix 3.10 + Dovecot 2.4 LDAPS, Roundcube PHP 8.5 Fix & ufw)"
day: 15
date: "2026-12-28"
author: "Marko Spasovski"
environment: "debian-sysadmin (Local Debian 13 VM), proxmox-cluster-1 (GCP — Proxmox VE 9.3.1), fw01 (OPNsense 26.7), mail01 (Ubuntu 26.04 LTS), win-server-2025 (Azure — Windows Server 2025 Hyper-V), fw02, dc01, dc02, ca01"
host: "Local Ubuntu 26.04 VM (debian-sysadmin) + GCP n2-standard-8 (8 vCPU · 32 GB RAM · 100 GB Balanced PD) + Azure Standard_E4s_v3 (4 vCPU · 32 GB RAM · 256 GB Std SSD)"
note: "Deployed mail01 (10.10.20.12/26, VM 103, Ubuntu 26.04 LTS on GCP VLAN 20) end-to-end: expanded LVM root (10G → 14.2G), fixed /etc/hosts FQDN shadowing, joined AD (--membership-software=samba) with Linux-SSH-Admins RBAC and Corp-Slolearn-CA trust, added A/MX/PTR DNS records and AD mail attributes on dc01, solved a real-world AD CS 0x80094800 denial (CA01$ missing Authenticated Users → Read on CorpWebServerSAN) to issue a Multi-SAN TLS cert, built Postfix 3.10.6 (25/587 STARTTLS + SASL) and Dovecot 2.4.2 (993 IMAPS + LMTP, new 2.4 syntax) authenticating against dc01/dc02 over LDAPS :636, diagnosed and fixed mail attribute mismatch, master.cf #submission, and chown 770 Maildir permissions, deployed Roundcube Webmail (SQLite3 + Apache2 HTTPS :443), patched Ubuntu 26.04's PHP 8.5 array_first() collision in bootstrap.php, verified two-user corporate webmail, hardened ufw, and locked in the mail01-ready Proxmox snapshot."
layer: "Layer 3"
cloud: "Multi-Cloud"
summary: "Deployed mail01 (Ubuntu 26.04) with AD join, ca01 Multi-SAN TLS (fixing AD CS 0x80094800), Postfix 3.10 + Dovecot 2.4 LDAPS :636, Roundcube HTTPS (patching PHP 8.5 array_first() collision), ufw, and mail01-ready snapshot."
tags:
  - "Layer 3"
  - "Ubuntu 26.04"
  - "Postfix 3.10"
  - "Dovecot 2.4"
  - "Roundcube"
  - "AD CS PKI"
  - "LDAPS"
  - "UFW"
---

## 1. Multi-Cloud Startup Sequence (GCP + Azure Tier-0 Only)

Kept **AWS (`proxmox-cluster-2`)**, Azure `fs01`/`client01`, and GCP `lnx01`/`rhel01` stopped to conserve RAM and cloud credits while building `mail01`.

```bash
# 1. Start GCP Proxmox (fw01 VM 100 auto-starts) and Azure Hyper-V (fw02 auto-starts)
gcloud compute instances start proxmox-cluster-1 --zone=europe-west3-c
az vm start -g RG-MULTICLOUD-LAB -n win-server-2025 --no-wait

# 2. Wait ~60-90s, bring up WireGuard and verify GCP Hub, Proxmox host, and Azure Spoke
sudo wg-quick up wg0 || (sudo wg-quick down wg0 && sudo wg-quick up wg0)
ping -c 2 10.99.0.1 && ping -c 2 10.10.255.1 && ping -c 2 10.99.0.3

# 3. Stagger-boot Azure Tier-0 (dc01 first -> wait ~30-45s -> dc02 & ca01)
ssh azure-host 'powershell -NoProfile -Command "Start-VM -Name dc01"'
ssh azure-host 'powershell -NoProfile -Command "Start-VM -Name dc02, ca01"'

# 4. Verify full multi-cloud health
lab-status
```

---

## 2. Creating & Installing `mail01` (VM `103` — Ubuntu 26.04 LTS on GCP VLAN 20)

Created VM `103` on `proxmox-cluster-1` using the already-staged `ubuntu-26.04-live-server-amd64.iso`:

```bash
ssh gcp-pve "sudo qm create 103 \
  --name mail01 \
  --ostype l26 \
  --cpu host \
  --cores 2 \
  --memory 2048 \
  --scsihw virtio-scsi-single \
  --scsi0 local:16,format=qcow2 \
  --ide2 local:iso/ubuntu-26.04-live-server-amd64.iso,media=cdrom \
  --boot order=scsi0\;ide2 \
  --net0 virtio,bridge=vmbr1,tag=20 \
  --agent enabled=1 && sudo qm start 103"
```

*(Reference command for cleanly removing a Proxmox VM: `ssh gcp-pve "sudo qm stop 103 && sudo qm destroy 103 --purge"`.)*

### Ubuntu 26.04 Installer Choices (`https://10.10.255.1:8006` → `103 (mail01)` → Console)
- **Network (`ens18`, Manual IPv4):** Subnet `10.10.20.0/26`, Address `10.10.20.12`, Gateway `10.10.20.1`, DNS `10.10.10.10,10.10.10.11`, Search `corp.slolearn.com`.
- **Storage:** Entire 16 GB disk + **LVM group enabled**, LUKS encryption **unchecked**.
- **Profile:** Server name **`mail01`** (short hostname keeps NetBIOS ≤ 15 chars), local break-glass username **`sysadmin`**.
- **SSH & Snaps:** Checked **Install OpenSSH server**, left all Featured Server Snaps unchecked.

Verified SSH from `debian-sysadmin`:

```bash
ssh sysadmin@10.10.20.12
```

---

## 3. LVM Expansion, `qemu-guest-agent`, `/etc/hosts` Fix, AD Join & `Corp-Slolearn-CA` Trust

### 1. Expanding Root LVM (`10G` → `14.2G`) & Installing `qemu-guest-agent`
`lsblk` showed Ubuntu allocated `10G` of the `14.2G` `sda3` LVM PV to `/` (leaving `4.2G` unallocated in `ubuntu-vg`):

```text
NAME                      MAJ:MIN RM  SIZE RO TYPE MOUNTPOINTS
sda                         8:0    0   16G  0 disk
├─sda1                      8:1    0    1M  0 part
├─sda2                      8:2    0  1.8G  0 part /boot
└─sda3                      8:3    0 14.2G  0 part
  └─ubuntu--vg-ubuntu--lv 252:0    0   10G  0 lvm  /
sr0                        11:0    1  2.7G  1 rom
```

Expanded `/` live and enabled `qemu-guest-agent`:

```bash
sudo vgs
sudo lvextend -r -l +100%FREE /dev/ubuntu-vg/ubuntu-lv
df -h /

sudo apt update && sudo apt install -y qemu-guest-agent
sudo systemctl enable --now qemu-guest-agent
```

### 2. Problem We Ran Into #1 — `hostname -f` Returned `mail01` Instead of `mail01.corp.slolearn.com`
After adding `10.10.20.12 mail01.corp.slolearn.com mail01` to `/etc/hosts`, `hostname -f` still returned `mail01`.
- **Root Cause:** Ubuntu's default `127.0.1.1 mail01` on line 2 shadowed the new entry below it (`hostname -f` stops at the first match).
- **Fix:** Removed `127.0.1.1 mail01` in `sudo nano /etc/hosts`:

```text
127.0.0.1 localhost
10.10.20.12 mail01.corp.slolearn.com mail01
```

Verified `hostname -f` returned **`mail01.corp.slolearn.com`**.

### 3. Active Directory Join, SSH RBAC & `sudoers`
```bash
dig _ldap._tcp.corp.slolearn.com SRV +short

sudo DEBIAN_FRONTEND=noninteractive apt install -y \
  realmd sssd sssd-tools libnss-sss libpam-sss adcli \
  samba-common-bin oddjob oddjob-mkhomedir packagekit krb5-user ldap-utils

sudo realm join --membership-software=samba --computer-name=MAIL01 -U Administrator corp.slolearn.com

sudo pam-auth-update --enable mkhomedir
sudo realm deny --all
sudo realm permit -g 'Linux-SSH-Admins@corp.slolearn.com'
sudo nano /etc/sudoers.d/linux-ssh-admins
```

Content of `/etc/sudoers.d/linux-ssh-admins`:

```text
%linux-ssh-admins@corp.slolearn.com ALL=(ALL:ALL) ALL
```

```bash
sudo chmod 440 /etc/sudoers.d/linux-ssh-admins
sudo visudo -c
```

### 4. Pulling & Trusting `Corp-Slolearn-CA` Root Certificate
```bash
kinit Administrator@CORP.SLOLEARN.COM

ldapsearch -H ldap://dc01.corp.slolearn.com -Y GSSAPI \
  -b "CN=Certification Authorities,CN=Public Key Services,CN=Services,CN=Configuration,DC=corp,DC=slolearn,DC=com" \
  "(objectClass=certificationAuthority)" cACertificate -o ldif-wrap=no \
  | awk '/^cACertificate:: /{print $2}' | base64 -d \
  | openssl x509 -inform DER -outform PEM > /tmp/corp-root-ca.crt

sudo mv /tmp/corp-root-ca.crt /usr/local/share/ca-certificates/corp-root-ca.crt
sudo update-ca-certificates

echo | openssl s_client -connect dc01.corp.slolearn.com:636 -servername dc01.corp.slolearn.com 2>/dev/null | grep "Verify return code"
# Verify return code: 0 (ok)
```

Verified AD SSH login from `debian-sysadmin`:

```bash
ssh -l marko@corp.slolearn.com 10.10.20.12
sudo whoami   # root
```

---

## 4. Internal DNS (`A`/`MX`/`PTR`), AD `mail` Attributes & `ca01` Multi-SAN TLS Certificate

### 1. Generated Multi-SAN Key & CSR on `mail01`
Created `/tmp/mail01-csr.cnf` with `nano`:

```ini
[req]
default_bits       = 2048
prompt             = no
default_md         = sha256
distinguished_name = dn
req_extensions     = v3_req

[dn]
CN = mail.corp.slolearn.com
O  = Corp Slolearn
C  = SI

[v3_req]
subjectAltName = @alt_names
keyUsage = digitalSignature, keyEncipherment
extendedKeyUsage = serverAuth

[alt_names]
DNS.1 = mail.corp.slolearn.com
DNS.2 = mail01.corp.slolearn.com
IP.1  = 10.10.20.12
```

```bash
sudo openssl req -new -newkey rsa:2048 -nodes \
  -keyout /etc/ssl/private/mail01.key \
  -out /tmp/mail01.csr \
  -config /tmp/mail01-csr.cnf

sudo chmod 600 /etc/ssl/private/mail01.key
cat /tmp/mail01.csr
```

### 2. DNS Manager & ADUC on `dc01` (GUI)
- **DNS Manager (`Tools → DNS` → `corp.slolearn.com`):**
  1. Enabled **Update associated pointer (PTR) record** on the existing auto-registered `mail01` (`10.10.20.12`) `A` record.
  2. Added **`mail`** `A` record (`10.10.20.12`), leaving **Create associated pointer (PTR) record** and **Allow any authenticated user to update DNS records with the same owner name** **UNCHECKED** (blocks ADIDNS spoofing).
  3. Added **`MX`** record on zone root (`corp.slolearn.com`): FQDN `mail.corp.slolearn.com`, Priority `10`.
- **ADUC (`Tools → Active Directory Users and Computers`):**
  1. Populated the **E-mail (`mail`)** attribute in `Corp → Users` for `marko` (`marko.spasovski@corp.slolearn.com`) and the HR user.
  2. Moved **`LNX01`**, **`RHEL01`**, and **`MAIL01`** from the default `Computers` container into **`Corp → Computers → Servers`**.

### 3. Problem We Ran Into #2 — AD CS `0x80094800 (CERTSRV_E_UNSUPPORTED_CERT_TYPE)` & `certsrv.msc` `0x424`
Submitting `mail01.csr` on `dc01`:

```powershell
New-Item -ItemType Directory -Path C:\temp -Force | Out-Null
notepad C:\temp\mail01.csr
certreq -submit -attrib "CertificateTemplate:CorpWebServerSAN" -config "ca01.corp.slolearn.com\Corp-Slolearn-CA" C:\temp\mail01.csr C:\temp\mail01.crt
```

`ca01` denied the request with **`0x80094800` (*The requested certificate template is not supported by this CA*)** even though `CorpWebServerSAN` appeared under `certsrv.msc` → `Certificate Templates`.
- *(Additional catches: `certsrv.msc` on `dc01` throws `0x424` until retargeted to `ca01.corp.slolearn.com`; non-elevated PowerShell strips `Domain Admins` via UAC token filtering.)*
- **Root Cause (`certtmpl.msc` → `Corp WebServer SAN` → `Security` tab):**
  - Only `Domain Admins` and `Enterprise Admins` were present — **`Authenticated Users`** had been removed.
  - Because `ca01`'s computer account (`CORP\CA01$`) relies on **`Authenticated Users → Read`** to read the template object from AD's Configuration partition, AD denied `CA01$` read access and `ca01` returned `0x80094800`.
- **Fix:**
  1. Added **`Authenticated Users`** with **`Read` ONLY** (leaving `Write`, `Enroll`, and `Autoenroll` unchecked to preserve ESC1 hardening).
  2. In `certsrv.msc`: **All Tasks → Stop Service**, waited 2s → **All Tasks → Start Service**.
  3. Re-ran `certreq -submit` in elevated PowerShell → **`Certificate retrieved (Issued)`** immediately.

### 4. Installed & Verified `mail01.crt` on `mail01`
Saved the signed PEM certificate into `/etc/ssl/certs/mail01.crt` via `sudo nano /etc/ssl/certs/mail01.crt` and verified:

```bash
openssl verify /etc/ssl/certs/mail01.crt
# /etc/ssl/certs/mail01.crt: OK
openssl x509 -in /etc/ssl/certs/mail01.crt -noout -subject -issuer -ext subjectAltName
dig +short MX corp.slolearn.com
dig +short A mail.corp.slolearn.com
```

---

## 5. Installing & Configuring Postfix `3.10.6` + Dovecot `2.4.2` with AD LDAPS (`:636`)

### 1. Installed Mail Stack & Created `vmail` (`UID/GID 5000`)
```bash
sudo DEBIAN_FRONTEND=noninteractive apt install -y \
  postfix postfix-ldap \
  dovecot-core dovecot-imapd dovecot-lmtpd dovecot-ldap \
  swaks
```
*(Postfix debconf: **Internet Site**, System mail name: `corp.slolearn.com`.)*

Checked installed versions (Ubuntu 26.04 ships **Dovecot 2.4.2**, which uses new 2.4 config syntax):

```bash
dovecot --version       # 2.4.2 (0962ed2104)
postconf mail_version   # mail_version = 3.10.6
```

Created dedicated virtual mailbox owner `vmail` (`5000:5000`) so AD users do not require Linux SSH accounts for email:

```bash
sudo groupadd -g 5000 vmail
sudo useradd -g vmail -u 5000 vmail -d /var/mail/vhosts -s /usr/sbin/nologin
sudo mkdir -p /var/mail/vhosts/corp.slolearn.com
sudo chown -R vmail:vmail /var/mail/vhosts
sudo chmod -R 770 /var/mail/vhosts
```

### 2. Configured Postfix (`ldap-users.cf`, `main.cf`, `master.cf`)
Created `/etc/postfix/ldap-users.cf` with `nano` (space-separated `server_host` URIs for dual-DC HA):

```ini
server_host = ldaps://dc01.corp.slolearn.com:636 ldaps://dc02.corp.slolearn.com:636
version = 3
bind = yes
bind_dn = svc-ldap-bind@corp.slolearn.com
bind_pw = <PASSWORD>
search_base = OU=Users,OU=Corp,DC=corp,DC=slolearn,DC=com
query_filter = (&(objectClass=user)(mail=%s)(!(userAccountControl:1.2.840.113556.1.4.803:=2)))
result_attribute = mail
```

```bash
sudo chown root:postfix /etc/postfix/ldap-users.cf
sudo chmod 640 /etc/postfix/ldap-users.cf
```

### 3. Problem We Ran Into #3 — `postmap -q marko@corp.slolearn.com` Returned `0 match(es)`
`sudo postmap -v -q marko@corp.slolearn.com ldap:/etc/postfix/ldap-users.cf` confirmed **LDAPS `:636` bind succeeded**, yet found `0 match(es)`.
- **Diagnosis (`ldapsearch`):**
  ```bash
  ldapsearch -H ldaps://dc01.corp.slolearn.com:636 \
    -D "svc-ldap-bind@corp.slolearn.com" -W \
    -b "OU=Corp,DC=corp,DC=slolearn,DC=com" \
    "(sAMAccountName=marko)" dn mail userPrincipalName
  ```
  ```text
  dn: CN=Marko MS. Spasovski,OU=Users,OU=Corp,DC=corp,DC=slolearn,DC=com
  userPrincipalName: marko@corp.slolearn.com
  mail: marko.spasovski@corp.slolearn.com
  ```
- **Resolution:** Querying `marko.spasovski@corp.slolearn.com` with `postmap -q` immediately returned `marko.spasovski@corp.slolearn.com`.

Configured `/etc/postfix/main.cf` (backed up to `main.cf.bak`, edited with `nano`):

```ini
smtpd_banner = $myhostname ESMTP
biff = no
append_dot_mydomain = no
compatibility_level = 3.6

myhostname = mail01.corp.slolearn.com
mydomain = corp.slolearn.com
myorigin = $mydomain
alias_maps = hash:/etc/aliases
alias_database = hash:/etc/aliases

mydestination = localhost
virtual_mailbox_domains = corp.slolearn.com
virtual_mailbox_maps = ldap:/etc/postfix/ldap-users.cf
virtual_transport = lmtp:unix:private/dovecot-lmtp

inet_interfaces = all
inet_protocols = ipv4
mynetworks = 127.0.0.0/8 10.10.20.0/26
mailbox_size_limit = 0
recipient_delimiter = +

smtpd_tls_cert_file = /etc/ssl/certs/mail01.crt
smtpd_tls_key_file = /etc/ssl/private/mail01.key
smtpd_tls_security_level = may
smtpd_tls_auth_only = yes
smtpd_tls_protocols = >=TLSv1.2
smtp_tls_security_level = may
smtp_tls_CApath = /etc/ssl/certs

smtpd_sasl_type = dovecot
smtpd_sasl_path = private/auth
smtpd_sasl_auth_enable = yes
smtpd_recipient_restrictions = permit_sasl_authenticated, permit_mynetworks, reject_unauth_destination
```

Enabled **`submission` (`:587`)** in `/etc/postfix/master.cf` (backed up to `master.cf.bak`):

```text
submission inet n       -       n       -       -       smtpd
  -o syslog_name=postfix/submission
  -o smtpd_tls_security_level=encrypt
  -o smtpd_sasl_auth_enable=yes
  -o smtpd_recipient_restrictions=permit_sasl_authenticated,reject
```

### 4. Configured Dovecot `2.4.2` (`/etc/dovecot/dovecot.conf`)
Backed up `/etc/dovecot/dovecot.conf` to `dovecot.conf.bak` and wrote a clean Dovecot 2.4 config:

```ini
dovecot_config_version = 2.4.0
dovecot_storage_version = 2.4.0

protocols = imap lmtp

mail_driver = maildir
mail_path = /var/mail/vhosts/%{user | domain}/%{user | username}/Maildir
mail_uid = vmail
mail_gid = vmail

namespace inbox {
  inbox = yes
  mailbox Drafts {
    auto = subscribe
    special_use = \Drafts
  }
  mailbox Sent {
    auto = subscribe
    special_use = \Sent
  }
  mailbox Trash {
    auto = subscribe
    special_use = \Trash
  }
  mailbox Junk {
    auto = subscribe
    special_use = \Junk
  }
}

ssl = required
ssl_server_cert_file = /etc/ssl/certs/mail01.crt
ssl_server_key_file = /etc/ssl/private/mail01.key
ssl_min_protocol = TLSv1.2

service imap-login {
  inet_listener imap {
    port = 0
  }
  inet_listener imaps {
    port = 993
    ssl = yes
  }
}

service lmtp {
  unix_listener /var/spool/postfix/private/dovecot-lmtp {
    mode = 0600
    user = postfix
    group = postfix
  }
}

service auth {
  unix_listener /var/spool/postfix/private/auth {
    mode = 0660
    user = postfix
    group = postfix
  }
}

auth_mechanisms = plain login
auth_username_format = %{user | lower}

ldap_uris = ldaps://dc01.corp.slolearn.com:636 ldaps://dc02.corp.slolearn.com:636
ldap_auth_dn = svc-ldap-bind@corp.slolearn.com
ldap_auth_dn_password = <PASSWORD>
ldap_base = OU=Users,OU=Corp,DC=corp,DC=slolearn,DC=com
ldap_scope = subtree

passdb ldap {
  ldap_bind = yes
  ldap_filter = (&(objectClass=user)(mail=%{user})(!(userAccountControl:1.2.840.113556.1.4.803:=2)))
  fields {
    user = %{ldap:mail}
  }
}

userdb static {
  fields {
    uid = vmail
    gid = vmail
    home = /var/mail/vhosts/%{user | domain}/%{user | username}
  }
}
```

```bash
sudo chown root:dovecot /etc/dovecot/dovecot.conf
sudo chmod 640 /etc/dovecot/dovecot.conf
sudo doveconf -n
sudo systemctl restart dovecot
```

### 5. Problem We Ran Into #4 — `doveadm auth test` Returned `code=temp_fail` (`data 52e`)
- `sudo journalctl -u dovecot -n 20 --no-pager` showed `Invalid credentials, 80090308 ... data 52e` on `svc-ldap-bind@corp.slolearn.com`.
- **Fix:** Corrected `ldap_auth_dn_password` in `/etc/dovecot/dovecot.conf`, restarted Dovecot, and verified:
  ```bash
  sudo doveadm auth test marko.spasovski@corp.slolearn.com
  # passdb: marko.spasovski@corp.slolearn.com auth succeeded
  ```

---

## 6. End-to-End CLI Mail Test (`swaks`) & Two Delivery Fixes

### 1. Problem We Ran Into #5 — `swaks` Got `Connection refused` on Port `587`
- `ss -tulpn` showed `:25` and `:993` listening, but not `:587`.
- `grep -n -A5 submission /etc/postfix/master.cf` revealed line 19 still had `#submission` commented out.
- **Fix:** Removed `#` on line 19, ran `sudo systemctl restart postfix`, and verified `:25`, `:587`, and `:993` all listening.

### 2. Sent Authenticated STARTTLS Email via `swaks`
```bash
swaks \
  --to marko.spasovski@corp.slolearn.com \
  --from marko.spasovski@corp.slolearn.com \
  --server mail.corp.slolearn.com \
  --port 587 \
  --tls \
  --auth-user marko.spasovski@corp.slolearn.com \
  --header "Subject: Corp Lab Mail Test #1" \
  --body "Hello from Postfix 3.10 + Dovecot 2.4 + AD LDAPS!"
```
Returned **`250 2.0.0 Ok: queued`**.

### 3. Problem We Ran Into #6 — Maildir Not Created (`dir owned by 770:5000 mode=0755`)
- `sudo journalctl -u postfix -u dovecot -n 20 --no-pager` caught:
  ```text
  Error: mkdir(/var/mail/vhosts/corp.slolearn.com/marko.spasovski/Maildir) failed: Permission denied
  (euid=5000(vmail) egid=5000(vmail) missing +w perm: /var/mail/vhosts/corp.slolearn.com, dir owned by 770:5000 mode=0755)
  ```
- **Root Cause:** `chown -R 770` had been run instead of `chmod -R 770`, changing directory ownership to UID `770`.
- **Fix & Queue Flush:**
  ```bash
  sudo chown -R vmail:vmail /var/mail/vhosts
  sudo chmod -R 770 /var/mail/vhosts
  sudo postqueue -f
  sleep 2
  sudo ls -la /var/mail/vhosts/corp.slolearn.com/marko.spasovski/Maildir/new/
  ```
  Both deferred messages immediately delivered into `Maildir/new/` owned by `vmail:vmail`. Verified IMAPS `:993` TLS chain returned `Verify return code: 0 (ok)`.

---

## 7. Deploying Roundcube Webmail (SQLite3 + Apache2 HTTPS) & Ubuntu 26.04 PHP 8.5 Fix

*(Architecture note: Apache2 + `mod_php` + SQLite3 on `mail01` gives native Ubuntu Roundcube integration while `proxy01` will run Nginx in VLAN 50 DMZ next — providing hands-on coverage of HAProxy on `rhel01`, Apache2 on `mail01`, and Nginx on `proxy01`.)*

### 1. Installed Roundcube + Apache2 & Configured TLS
```bash
sudo DEBIAN_FRONTEND=noninteractive apt install -y \
  apache2 libapache2-mod-php \
  roundcube roundcube-sqlite3 php-sqlite3 php-intl php-mbstring php-xml
```

Added to `/etc/roundcube/config.inc.php` with `nano`:

```php
$config['imap_host'] = 'ssl://mail.corp.slolearn.com:993';
$config['smtp_host'] = 'tls://mail.corp.slolearn.com:587';
$config['smtp_user'] = '%u';
$config['smtp_pass'] = '%p';
$config['product_name'] = 'Corp Slolearn Webmail';
```

Enabled Apache2 SSL (`:443`) using `mail01.crt` / `mail01.key` in `/etc/apache2/sites-available/default-ssl.conf`:

```bash
sudo a2enmod ssl
sudo nano /etc/apache2/sites-available/default-ssl.conf
# SSLCertificateFile      /etc/ssl/certs/mail01.crt
# SSLCertificateKeyFile   /etc/ssl/private/mail01.key
sudo a2ensite default-ssl
sudo apache2ctl configtest
sudo systemctl restart apache2
```

### 2. Problem We Ran Into #7 — `404 Not Found` on `https://10.10.20.12/roundcube`
- **Root Cause:** `/etc/apache2/conf-enabled/roundcube.conf` ships with `# Alias /roundcube /var/lib/roundcube/public_html` commented out by default.
- **Fix:** Uncommented `Alias /roundcube /var/lib/roundcube/public_html` and ran `sudo apache2ctl configtest && sudo systemctl reload apache2`.

### 3. Problem We Ran Into #8 — `500 Internal Server Error` (Ubuntu 26.04 PHP 8.5 `array_first()` Collision)
`/var/log/apache2/error.log` logged:

```text
PHP Fatal error: Cannot redeclare function array_first() in /usr/share/roundcube/program/lib/Roundcube/bootstrap.php on line 308
```

- **Root Cause:** Ubuntu 26.04 ships **PHP 8.5**, which added a built-in `array_first()` function, colliding with Roundcube's unguarded helper in `bootstrap.php:308`.
- **Fix:** Wrapped `function array_first($array)` in `sudo nano +308 /usr/share/roundcube/program/lib/Roundcube/bootstrap.php` inside `if (!function_exists('array_first')) { ... }` and verified with `php -l /usr/share/roundcube/program/lib/Roundcube/bootstrap.php` (`No syntax errors detected`).

### 4. Verified Two-User Corporate Webmail
Signed into **`https://10.10.20.12/roundcube`** as **`marko.spasovski@corp.slolearn.com`**, confirmed **"Corp Lab Mail Test #1"** in Inbox, composed and sent an email to the HR AD user, and verified receipt in the HR user's Roundcube Inbox.

---

## 8. Host Firewall (`ufw`) & Proxmox Snapshot (`mail01-ready`)

```bash
# On mail01
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow 22/tcp
sudo ufw allow 25/tcp
sudo ufw allow 587/tcp
sudo ufw allow 993/tcp
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw --force enable
sudo ufw status numbered
```

From **`debian-sysadmin`**:

```bash
ssh gcp-pve "sudo qm snapshot 103 mail01-ready --description 'Ubuntu 26.04 AD-joined, ca01 TLS, Postfix 3.10 + Dovecot 2.4 LDAPS, Roundcube, ufw'"
ssh gcp-pve "sudo qm listsnapshot 103"
```

---

## 9. Complete Command Reference (Every Command Explained)

| Command | What It Does |
| :--- | :--- |
| `sudo qm create 103 --name mail01 ... --net0 virtio,bridge=vmbr1,tag=20` | Creates `mail01` (2 vCPU, 2 GB RAM, 16 GB disk) on GCP Proxmox VLAN 20 |
| `sudo qm stop 103 && sudo qm destroy 103 --purge` | Stops and permanently deletes a Proxmox VM and its disks |
| `sudo lvextend -r -l +100%FREE /dev/ubuntu-vg/ubuntu-lv` | Expands Ubuntu's root LV and ext4 filesystem online into remaining VG space |
| `sudo realm join --membership-software=samba --computer-name=MAIL01 -U Administrator corp.slolearn.com` | Joins `mail01` to Windows Server 2025 Active Directory via Samba backend |
| `sudo openssl req -new -newkey rsa:2048 -nodes -keyout /etc/ssl/private/mail01.key -out /tmp/mail01.csr -config /tmp/mail01-csr.cnf` | Generates a 2048-bit RSA private key and Multi-SAN CSR (`mail`, `mail01`, `10.10.20.12`) |
| `certreq -submit -attrib "CertificateTemplate:CorpWebServerSAN" -config "ca01.corp.slolearn.com\Corp-Slolearn-CA" C:\temp\mail01.csr C:\temp\mail01.crt` | Submits the Linux CSR to Enterprise Root CA `ca01` using the `CorpWebServerSAN` template |
| `openssl verify /etc/ssl/certs/mail01.crt` | Validates the issued certificate against the system `Corp-Slolearn-CA` trust store |
| `sudo postmap -v -q marko.spasovski@corp.slolearn.com ldap:/etc/postfix/ldap-users.cf` | Verifies Postfix's live LDAPS `:636` user lookup against `dc01`/`dc02` |
| `sudo doveconf -n` | Validates and prints active Dovecot 2.4 configuration |
| `sudo doveadm auth test marko.spasovski@corp.slolearn.com` | Tests Dovecot's live AD LDAPS `:636` password authentication |
| `swaks --to ... --from ... --server mail.corp.slolearn.com --port 587 --tls --auth-user ...` | Sends an end-to-end STARTTLS + SASL authenticated test email via CLI |
| `sudo postqueue -f` | Flushes Postfix's deferred mail queue for immediate redelivery |
| `php -l /usr/share/roundcube/program/lib/Roundcube/bootstrap.php` | Lints PHP syntax after patching the PHP 8.5 `array_first()` collision |
| `sudo ufw --force enable && sudo ufw status numbered` | Enables and verifies host-level firewall rules on `mail01` |

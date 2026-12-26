# Enterprise Multi-Cloud Lab (`corp.slolearn.com`)

**Live Documentation & Portfolio:** [https://markospasovski.slolearn.com](https://markospasovski.slolearn.com)  
**Author:** Marko Spasovski — Systems, Network & Multi-Cloud Infrastructure Engineer

---

## Overview

This repository hosts the live architecture documentation, interactive multi-cloud topology explorer, troubleshooting postmortems, 102-topic curriculum tracker, and complete daily build logs for **`corp.slolearn.com`** — a hands-on enterprise lab spanning **Google Cloud (GCP)**, **Microsoft Azure**, and **Amazon Web Services (AWS)**.

### Lab Highlights (Master Plan v2.0 · Active Build: Day 15 / Layer 3 Linux Core)

| Dimension | Specification |
| :--- | :--- |
| **Multi-Cloud Compute** | 3 Clouds · 20 vCPUs · 96 GB RAM (`proxmox-cluster-1` GCP, `win-server-2025` Azure, `proxmox-cluster-2` AWS) |
| **Planned Fleet** | 17 VMs budgeted cleanly under 32 GB RAM per cloud host |
| **Network Design** | Zero-overlap `10.10.0.0/16` supernet · 5 segmented VLANs · `/26` VLSM slices on VLAN 20 · WireGuard S2S Mesh (`10.99.0.0/24`) |
| **Security Posture** | Default-Deny OPNsense 26.7 firewalls (`fw01`, `fw02`, `fw03`) with `!Corp_VLANs` isolation and Tier-0/1/2 separation |
| **Current Live State** | Layer 0, Layer 1 & Layer 2 Complete · **Layer 3 ~75% Complete on GCP (`lnx01` Ubuntu 26.04, `rhel01` RHEL 10.3 & `mail01` Ubuntu 26.04 Complete & Snapshotted — AD-joined, `ca01` Multi-SAN TLS, Vaultwarden, SFTP Chroot, LVM+XFS live extend, Cockpit `:9090`, HAProxy, SELinux `Enforcing` break-test passed, Postfix 3.10 + Dovecot 2.4 LDAPS `:636` & Roundcube HTTPS)** · WireGuard S2S Mesh, `lab-status` Ops CLI & NetBox v4.7 Live |

---

## Site Pages

- **`/`** — Hero status, live lab Bento metrics, interactive **Multi-Cloud Topology & VLAN Explorer**, Layer 0–6 tracker, and featured troubleshooting wins
- **`/architecture`** — Filterable **VLSM & VLAN Plan**, **17-VM Inventory & RAM Budget**, **Default-Deny Firewall Matrix**, and **AD / AGDLP / DNS / DHCP Failover** blueprint
- **`/troubleshooting`** — Deep-dive postmortems from Days 1–12 (Asymmetric routing `10.99.0.0/24` on `proxmox-cluster-1` & Proxmox RBAC Privilege Separation `User ACL ∩ Token ACL`, DHCP Failover missing `003 Router` / `Replicate Scope`, `repadmin /Ade` vs `/AdeP` `8524`, AD CS `0x80072082` & `sconfig` Error `83`, `fw02` `OPT2` `configctl filter reload` & DFS ABE UAC token, AD Replication `58`/`1722`/`1908`, OPNsense Floating Rule `*` WAN catch, `!Corp_VLANs` DNS block, Debian `ip addr flush`, and VLAN break-test ARP diagnostics)
- **`/build-log`** — Complete, unedited daily lab logs (`day-01` through `day-15`) with syntax-highlighted commands, one-click copy, sidebar Table of Contents, and Prev/Next Day navigation
- **`/roadmap`** — Interactive filterable 102-topic study roadmap (`All` / `Core ★` / `Completed` / `Remaining`)
- **Bilingual UI (`EN` / `SL`)** — Instant, persistent English / Slovenian language toggle across the entire site

---

## Tech Stack & Deployment

- **Framework:** [Astro 5](https://astro.build) + [React 19](https://react.dev) + [Tailwind CSS v4](https://tailwindcss.com)
- **Content:** Astro Content Collections (`src/content/build-log/day-01.md` – `day-15.md`)
- **Deployment:** Automated GitHub Pages deployment via [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) (`withastro/action@v3` + `actions/deploy-pages@v4`) to custom domain `markospasovski.slolearn.com` (`public/CNAME`).

### Local Development

```bash
npm install
npm run dev      # Start local dev server at http://localhost:4321
npm run build    # Run astro check (TypeScript) + production static build
npm run preview  # Preview production dist/ bundle locally
```

---

## Security & Redaction Policy

All public IP addresses, cloud project IDs, passphrases, passwords, shared secrets, and private keys are redacted (`<GCP_PUBLIC_IP>`, `<AWS_PUBLIC_IP>`, `<PASSWORD>`, `<PASSPHRASE>`, `<SHARED_SECRET>`, `<GCP_PROJECT_ID>`). Only RFC 1918 private lab addresses (`10.10.0.0/16`, `10.99.0.0/24`, `10.156.0.3`, `172.31.7.49`) are published.

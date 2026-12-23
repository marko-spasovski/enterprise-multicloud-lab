---
title: "Creating the Windows Server 2025 Hyper-V Host on Azure (win-server-2025)"
day: 3
date: "2026-12-16"
author: "Marko Spasovski"
environment: "debian-sysadmin virtual machine"
host: "ubuntu 26.04"
note: "We have ~50 days left on Azure for Students credits ($90) until they expire (roughly end of January)."
layer: "Layer 2"
cloud: "Azure"
summary: "Provisioned Standard_E4s_v3 (32 GB RAM, 256 GB SSD) in Azure Poland Central, extended the C: partition via Resize-Partition, verified nested virtualization, and installed Hyper-V."
tags:
  - "Azure"
  - "Windows Server 2025"
  - "Hyper-V"
  - "PowerShell"
  - "Nested Virtualization"
---

## 1. Creating `win-server-2025` in the Azure Portal

In **Azure → Virtual Machines**, selected **Create → Azure virtual machine** with the following settings:

* **Basics**
  * **Subscription:** `Azure for Students`
  * **Resource Group:** Created new resource group `rg-multicloud-lab`
  * **Virtual Machine Name** *(max 15 characters)*: `win-server-2025`
  * **Region:** `Poland Central` (`Europe Poland (Central)`)
  * **Size:** `Standard_E4s_v3` — `32 GB RAM` and `4 vCPU` *(Azure for Students quota is `6 vCPU` max)*
  * **Administrator Account:** `azureadmin` with password `<PASSWORD>`
  * **Inbound port rules:** `Allow selected ports` → selected only **`RDP (3389)`**
* **Disks**
  * **OS disk type:** `Standard SSD`
  * **OS disk size:** `256 GB (E15)`
  * **Delete with VM:** Checked ✅
  * **Key management:** `Platform-managed key`
* **Networking**
  * **Delete NIC when VM is deleted:** Checked ✅
  * **Enable accelerated networking:** Checked ✅

Left all other settings at default and created the VM.

---

## 2. Extending the `C:` OS Partition to 256 GB

Because we provisioned a larger OS disk than the default image size (`127 GB`), Windows initially shows `127 GB` on `C:` and leaves the remainder as unallocated space.

### Option 1: Via PowerShell (Run as Administrator)
```powershell
$maxSize = (Get-PartitionSupportedSize -DriveLetter C).SizeMax
Resize-Partition -DriveLetter C -Size $maxSize
```

### Option 2: Via GUI (Disk Management)
1. Right-click **Start** → **Disk Management** (`diskmgmt.msc`).
2. Right-click **`C:`** → **Extend Volume...** → **Next** → **Next** → **Finish**.

---

## 3. Verifying Nested Virtualization & Installing Hyper-V

Tested whether hardware virtualization is enabled on the Azure VM:
```powershell
Get-CimInstance -ClassName Win32_Processor | Select-Object Name, NumberOfLogicalProcessors, VirtualizationFirmwareEnabled
```

Connected via **RDP** using **Remmina**, then installed the **Hyper-V** role along with its management tools and restarted the host:
```powershell
Install-WindowsFeature -Name Hyper-V -IncludeManagementTools -Restart
```

// Pure storage-chooser model: service catalogue, requirement filters and workload grading.
// EBS limits are AWS's published per-volume maximums (gp3 raised Sept 2025). File services and instance
// store scale with configuration, so the lab doesn't apply a fixed number to them. Unit tested.

export const SERVICES = {
  gp3: { name: 'EBS gp3', kind: 'block', protocols: ['block'], shared: false, multiAz: false, persistent: true, boot: true, iops: 80000, mibs: 2000,
    note: 'General-purpose SSD. Baseline 3,000 IOPS and 125 MiB/s at any size; provision up to 80,000 IOPS and 2,000 MiB/s independently of capacity. One AZ.' },
  io2: { name: 'EBS io2 Block Express', kind: 'block', protocols: ['block'], shared: true, multiAz: false, persistent: true, boot: true, iops: 256000, mibs: 4000,
    note: 'Provisioned-IOPS SSD: up to 256,000 IOPS, 4,000 MB/s and 64 TiB, sub-millisecond latency. Multi-Attach to up to 16 Nitro instances in the same AZ.' },
  st1: { name: 'EBS st1', kind: 'block', protocols: ['block'], shared: false, multiAz: false, persistent: true, boot: false, iops: 500, mibs: 500,
    note: 'Throughput-optimised HDD for large, sequential, frequently accessed data. Cannot be a boot volume.' },
  sc1: { name: 'EBS sc1', kind: 'block', protocols: ['block'], shared: false, multiAz: false, persistent: true, boot: false, iops: 250, mibs: 250,
    note: 'Cold HDD: lowest-cost block storage for infrequently accessed sequential data. Cannot be a boot volume.' },
  instanceStore: { name: 'Instance store', kind: 'block', protocols: ['block'], shared: false, multiAz: false, persistent: false, boot: false, iops: null, mibs: null,
    note: 'NVMe disks physically attached to the host: the highest IOPS and lowest latency, but data is lost when the instance stops, hibernates or terminates.' },
  efs: { name: 'Amazon EFS', kind: 'file', protocols: ['nfs'], shared: true, multiAz: true, persistent: true, boot: false, iops: null, mibs: null,
    note: 'Elastic NFS file system for Linux: thousands of EC2 instances, containers and Lambda functions across AZs (Regional), with Standard, Infrequent Access and Archive classes.' },
  fsxWindows: { name: 'FSx for Windows File Server', kind: 'file', protocols: ['smb'], shared: true, multiAz: true, persistent: true, boot: false, iops: null, mibs: null,
    note: 'Native Windows file shares over SMB with Active Directory integration, NTFS permissions and DFS namespaces; Multi-AZ option.' },
  fsxLustre: { name: 'FSx for Lustre', kind: 'file', protocols: ['lustre'], shared: true, multiAz: false, persistent: true, boot: false, iops: null, mibs: null,
    note: 'Parallel file system for HPC and ML: hundreds of GB/s, sub-millisecond latency; links to S3 to load and write back datasets. Scratch or persistent; single AZ.' },
  fsxOntap: { name: 'FSx for NetApp ONTAP', kind: 'file', protocols: ['nfs', 'smb', 'iscsi'], shared: true, multiAz: true, persistent: true, boot: false, iops: null, mibs: null,
    note: 'Managed NetApp ONTAP: NFS, SMB and iSCSI from one system, snapshots, cloning, SnapMirror replication; Multi-AZ option.' },
  fsxZfs: { name: 'FSx for OpenZFS', kind: 'file', protocols: ['nfs'], shared: true, multiAz: true, persistent: true, boot: false, iops: null, mibs: null,
    note: 'Managed OpenZFS over NFS: low latency, snapshots and clones — for migrating ZFS or Linux file servers.' },
  s3: { name: 'Amazon S3', kind: 'object', protocols: ['https'], shared: true, multiAz: true, persistent: true, boot: false, iops: null, mibs: null,
    note: 'Object storage over HTTPS APIs — not a mountable block device or POSIX file system.' },
};

export const PROTOCOLS = { any: 'Any', block: 'Block device', nfs: 'NFS', smb: 'SMB', iscsi: 'iSCSI', lustre: 'Lustre client', https: 'HTTPS API (objects)' };

/** filters: { kind, protocol, shared, multiAz, persistent, boot, iops, mibs } — 'any' / 0 means no requirement. */
export function filterServices(f) {
  return Object.entries(SERVICES).map(([id, s]) => {
    const why = [];
    if (f.kind !== 'any' && s.kind !== f.kind) why.push(`${s.kind} storage`);
    if (f.protocol !== 'any' && !s.protocols.includes(f.protocol)) why.push(`no ${PROTOCOLS[f.protocol]}`);
    if (f.shared === 'yes' && !s.shared) why.push('attaches to one instance');
    if (f.multiAz === 'yes' && !s.multiAz) why.push('lives in one AZ');
    if (f.persistent === 'yes' && !s.persistent) why.push('ephemeral');
    if (f.boot === 'yes' && !s.boot) why.push('not bootable');
    if (s.iops != null && f.iops > s.iops) why.push(`max ${s.iops.toLocaleString('en-US')} IOPS per volume`);
    if (s.mibs != null && f.mibs > s.mibs) why.push(`max ${s.mibs.toLocaleString('en-US')} MiB/s per volume`);
    return { id, ...s, ok: !why.length, why };
  });
}

export const defaultFilters = () => ({ kind: 'any', protocol: 'any', shared: 'any', multiAz: 'any', persistent: 'any', boot: 'any', iops: 0, mibs: 0 });

export const WORKLOADS = [
  { id: 'w1', text: 'Boot and application volume for a fleet of web servers with moderate I/O, at the lowest SSD cost.', accept: ['gp3'], why: '**gp3** is the default SSD: 3,000 IOPS baseline at any size and cheaper per GB than gp2.' },
  { id: 'w2', text: 'A clustered database needing 200,000 IOPS at sub-millisecond latency, with one shared block volume attached to several nodes in the same AZ.', accept: ['io2'], why: 'Only **io2 Block Express** reaches 256,000 IOPS and supports **Multi-Attach** (up to 16 Nitro instances in one AZ). gp3 tops out at 80,000 IOPS.' },
  { id: 'w3', text: 'Home directories shared by 200 Linux instances spread across three Availability Zones.', accept: ['efs'], why: '**EFS** is a Regional NFS file system mounted concurrently from every AZ. EBS volumes live in one AZ.' },
  { id: 'w4', text: 'Windows file shares that authenticate with Active Directory and use DFS namespaces.', accept: ['fsxWindows', 'fsxOntap'], why: '**FSx for Windows File Server** is the native SMB + AD answer. FSx for ONTAP also serves SMB with AD, but the exam keyword “Windows/DFS” points to FSx for Windows.' },
  { id: 'w5', text: 'An HPC job that reads a 200 TB dataset from S3 at hundreds of GB/s and writes scratch results.', accept: ['fsxLustre'], why: '**FSx for Lustre** is a parallel file system that links to an S3 bucket and delivers hundreds of GB/s.' },
  { id: 'w6', text: 'Temporary cache and scratch space needing the highest possible IOPS; losing the data when the instance stops is fine.', accept: ['instanceStore'], why: '**Instance store** is physically attached NVMe — fastest, but ephemeral.' },
  { id: 'w7', text: 'Big-data log processing with large sequential reads on frequently accessed data, as cheaply as possible on block storage.', accept: ['st1'], why: '**st1** throughput-optimised HDD suits large sequential workloads at low cost per GB.' },
  { id: 'w8', text: 'Lift-and-shift of an on-premises NetApp filer serving NFS, SMB and iSCSI, keeping SnapMirror replication.', accept: ['fsxOntap'], why: '**FSx for NetApp ONTAP** is multi-protocol (NFS, SMB, iSCSI) and supports SnapMirror.' },
  { id: 'w9', text: 'Lambda functions that need to read the same 5 GB machine-learning model files from a shared file system.', accept: ['efs'], why: 'Lambda can mount **EFS** file systems; EBS and FSx for Lustre can’t be mounted by Lambda.' },
  { id: 'w10', text: 'Rarely accessed sequential data that must stay on a block volume at the lowest possible cost.', accept: ['sc1'], why: '**sc1** Cold HDD is the cheapest EBS volume type for infrequently accessed data.' },
];

export function gradeWorkloads(answers) {
  return WORKLOADS.map((w) => ({ ...w, got: answers[w.id] || null, pass: w.accept.includes(answers[w.id]) }));
}

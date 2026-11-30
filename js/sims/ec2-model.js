// Pure EC2 launch model: instance catalogue, AMI/architecture compatibility, console-style warnings
// and scenario grading. Unit tested in tests/aws-sims.test.mjs.

export const AMIS = [
  { id: 'al2023', name: 'Amazon Linux 2023', os: 'linux', arch: ['x86_64', 'arm64'] },
  { id: 'ubuntu2404', name: 'Ubuntu Server 24.04 LTS', os: 'linux', arch: ['x86_64', 'arm64'] },
  { id: 'win2025', name: 'Microsoft Windows Server 2025', os: 'windows', arch: ['x86_64'] },
];

// family: general | burstable | compute | memory | storage | accelerated
export const INSTANCE_TYPES = [
  { id: 't3.micro', family: 'burstable', vcpu: 2, mem: 1, arch: 'x86_64', note: 'Burstable CPU credits; dev/test, tiny sites.' },
  { id: 't3.large', family: 'burstable', vcpu: 2, mem: 8, arch: 'x86_64', note: 'Burstable general purpose.' },
  { id: 'm7i.large', family: 'general', vcpu: 2, mem: 8, arch: 'x86_64', note: 'Balanced compute/memory (Intel).' },
  { id: 'm7g.large', family: 'general', vcpu: 2, mem: 8, arch: 'arm64', note: 'Balanced, Graviton (ARM) — better price-performance for compatible software.' },
  { id: 'c7i.xlarge', family: 'compute', vcpu: 4, mem: 8, arch: 'x86_64', note: 'Compute optimised (Intel): batch, encoding, HPC.' },
  { id: 'c7g.xlarge', family: 'compute', vcpu: 4, mem: 8, arch: 'arm64', note: 'Compute optimised, Graviton.' },
  { id: 'r7i.large', family: 'memory', vcpu: 2, mem: 16, arch: 'x86_64', note: 'Memory optimised (Intel): in-memory DBs, caches.' },
  { id: 'r7g.xlarge', family: 'memory', vcpu: 4, mem: 32, arch: 'arm64', note: 'Memory optimised, Graviton.' },
  { id: 'i4i.large', family: 'storage', vcpu: 2, mem: 16, arch: 'x86_64', note: 'Storage optimised: local NVMe instance store, very high IOPS.' },
  { id: 'g5.xlarge', family: 'accelerated', vcpu: 4, mem: 16, arch: 'x86_64', note: 'NVIDIA GPU: ML inference, graphics.' },
];

export const INBOUND_RULES = [
  { id: 'ssh-any', label: 'SSH (22) from 0.0.0.0/0', port: 22, world: true },
  { id: 'ssh-office', label: 'SSH (22) from office 203.0.113.0/24', port: 22, world: false },
  { id: 'rdp-any', label: 'RDP (3389) from 0.0.0.0/0', port: 3389, world: true },
  { id: 'http-any', label: 'HTTP (80) from 0.0.0.0/0', port: 80, world: true },
  { id: 'https-any', label: 'HTTPS (443) from 0.0.0.0/0', port: 443, world: true },
  { id: 'redis-app', label: 'Custom TCP (6379) from sg-app', port: 6379, world: false },
];

export const ROLES = [
  { id: 'none', label: 'No IAM instance profile', ssm: false },
  { id: 'app-s3-read', label: 'app-s3-read — S3 read on app bucket + SSM core', ssm: true },
  { id: 'batch-s3-rw', label: 'batch-s3-rw — S3 read/write on render bucket + SSM core', ssm: true },
  { id: 'admin', label: 'AdministratorAccess', ssm: true },
];

export function defaultConfig() {
  return {
    name: '', ami: 'al2023', type: 't3.micro', keyPair: 'new-key', subnet: 'public', publicIp: true,
    rules: ['ssh-any'], volumeType: 'gp3', volumeSize: 8, encrypted: false,
    role: 'none', imdsv2: false, purchase: 'on-demand', placement: 'none', userData: '',
  };
}

export const typeOf = (id) => INSTANCE_TYPES.find((t) => t.id === id);
export const amiOf = (id) => AMIS.find((a) => a.id === id);

/** Hard errors that would make the launch fail. */
export function launchErrors(c) {
  const errs = [];
  const t = typeOf(c.type), a = amiOf(c.ami);
  if (!a.arch.includes(t.arch)) errs.push(`${a.name} has no ${t.arch} image — ${t.id} needs an ${t.arch} AMI.`);
  if (a.os === 'windows' && c.volumeSize < 30) errs.push('Windows Server AMIs need a root volume of at least 30 GiB.');
  if (c.volumeSize < 8) errs.push('Root volume must be at least 8 GiB for this AMI.');
  if (['st1', 'sc1'].includes(c.volumeType)) errs.push(`${c.volumeType} (HDD) volumes can't be used as a boot volume.`);
  if (c.publicIp && c.subnet === 'private') errs.push('A public IP is pointless in a private subnet (no route to an internet gateway).');
  return errs;
}

/** Console-style warnings: launchable, but risky. */
export function launchWarnings(c) {
  const w = [];
  const worldAdmin = c.rules.filter((r) => ['ssh-any', 'rdp-any'].includes(r));
  if (worldAdmin.length) w.push('Rules with source 0.0.0.0/0 allow all IP addresses to reach SSH/RDP. Prefer Session Manager or a restricted source.');
  if (c.keyPair === 'none' && !ROLES.find((r) => r.id === c.role).ssm) w.push('No key pair and no SSM-enabled role: you won’t be able to connect to this instance.');
  if (!c.encrypted) w.push('Root volume is not encrypted.');
  if (!c.imdsv2) w.push('IMDSv1 is allowed. Require IMDSv2 (session tokens) to protect instance credentials from SSRF.');
  if (c.role === 'admin') w.push('AdministratorAccess on an instance violates least privilege.');
  if (c.volumeType === 'gp2') w.push('gp3 is cheaper than gp2 and decouples IOPS from size.');
  return w;
}

const hasWorldAdmin = (c) => c.rules.some((r) => ['ssh-any', 'rdp-any'].includes(r));

export const SCENARIOS = {
  web: {
    title: 'Production web server',
    brief: 'Launch the web server for a public website. It must serve HTTPS to the internet. Admins connect only through Systems Manager Session Manager — no SSH/RDP open to the world. The root volume must be encrypted. The app reads images from an S3 bucket without stored access keys. Protect instance metadata from SSRF. It must never be interrupted by AWS reclaiming capacity.',
    checks: [
      { label: 'Reachable from the internet (public subnet + public IP)', test: (c) => c.subnet === 'public' && c.publicIp, hint: 'Public subnet and auto-assign public IP (or put it behind an ALB).' },
      { label: 'HTTPS (443) open to the internet', test: (c) => c.rules.includes('https-any'), hint: 'Add an HTTPS rule from 0.0.0.0/0.' },
      { label: 'No SSH/RDP open to 0.0.0.0/0', test: (c) => !hasWorldAdmin(c), hint: 'Remove world-open SSH/RDP; use Session Manager.' },
      { label: 'Session Manager access possible', test: (c) => ROLES.find((r) => r.id === c.role).ssm, hint: 'Attach a role that includes SSM permissions.' },
      { label: 'Least-privilege S3 read via an instance role (no keys)', test: (c) => c.role === 'app-s3-read', hint: 'app-s3-read, not AdministratorAccess.' },
      { label: 'Root volume encrypted', test: (c) => c.encrypted, hint: 'Tick "Encrypted" on the root volume.' },
      { label: 'IMDSv2 required', test: (c) => c.imdsv2, hint: 'Advanced details → Metadata version: V2 only.' },
      { label: 'Not interruptible (On-Demand)', test: (c) => c.purchase === 'on-demand', hint: 'Spot can be reclaimed with a 2-minute warning.' },
    ],
  },
  batch: {
    title: 'Nightly render batch job',
    brief: 'A nightly, compute-heavy image-rendering job that checkpoints to S3 and can restart if interrupted. Minimise cost. It needs no inbound access at all and must not be directly reachable from the internet. It reads source files from and writes results to S3.',
    checks: [
      { label: 'Compute-optimised instance family', test: (c) => typeOf(c.type).family === 'compute', hint: 'Choose a C-family type.' },
      { label: 'Spot purchasing (fault-tolerant + cheapest)', test: (c) => c.purchase === 'spot', hint: 'Spot gives the deepest discount for interruptible work.' },
      { label: 'No inbound rules', test: (c) => c.rules.length === 0, hint: 'Batch workers only make outbound calls.' },
      { label: 'Private subnet, no public IP', test: (c) => c.subnet === 'private' && !c.publicIp, hint: 'Use a private subnet (outbound via NAT / S3 gateway endpoint).' },
      { label: 'S3 read/write via instance role', test: (c) => c.role === 'batch-s3-rw', hint: 'batch-s3-rw.' },
    ],
  },
  cache: {
    title: 'Self-managed in-memory cache',
    brief: 'A self-managed Redis-compatible cache needing a high memory-to-vCPU ratio. Run it in a private subnet, reachable only from the app tier’s security group on 6379. The team wants Graviton for price-performance on Linux. Data at rest must be encrypted.',
    checks: [
      { label: 'Memory-optimised family', test: (c) => typeOf(c.type).family === 'memory', hint: 'R family.' },
      { label: 'Graviton (arm64) with a Linux AMI', test: (c) => typeOf(c.type).arch === 'arm64' && amiOf(c.ami).os === 'linux', hint: 'r7g with Amazon Linux or Ubuntu.' },
      { label: 'Private subnet, no public IP', test: (c) => c.subnet === 'private' && !c.publicIp, hint: 'Caches never face the internet.' },
      { label: 'Only 6379 from sg-app', test: (c) => c.rules.length === 1 && c.rules[0] === 'redis-app', hint: 'Single rule referencing the app security group.' },
      { label: 'Encrypted volume', test: (c) => c.encrypted, hint: 'Tick "Encrypted".' },
    ],
  },
};

export function grade(c, scenarioId) {
  const sc = SCENARIOS[scenarioId];
  const errors = launchErrors(c);
  const results = sc.checks.map((k) => ({ label: k.label, pass: k.test(c), hint: k.hint }));
  return { errors, results, passed: !errors.length && results.every((r) => r.pass) };
}

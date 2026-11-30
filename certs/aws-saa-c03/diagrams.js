// Declarative diagram specs (rendered by js/render/diagram.js). Reference them from chapter blocks:
//   { type: 'diagram', id: 'vpc-architecture', caption: '…' }

export default {
  'global-infra': {
    size: [720, 300],
    groups: [{ x: 20, y: 20, w: 480, h: 260, label: 'Region (e.g. us-east-1)', cls: 'accent' }],
    nodes: [
      { id: 'aza', x: 40, y: 60, w: 140, h: 200, label: 'AZ  a', sub: '1+ data centers', info: 'An **Availability Zone** is one or more discrete data centers with redundant power, networking and connectivity. AZs in a Region are physically separated (kilometres apart) but linked by low-latency private fibre.' },
      { id: 'azb', x: 200, y: 60, w: 140, h: 200, label: 'AZ  b', sub: '1+ data centers', info: 'Deploying across **at least two AZs** is the baseline for high availability. A single AZ failure should not take your application down.' },
      { id: 'azc', x: 360, y: 60, w: 120, h: 200, label: 'AZ  c', sub: '1+ data centers', info: 'Most Regions have three or more AZs. Services like S3 Standard and DynamoDB automatically store data across multiple AZs.' },
      { id: 'edge', x: 530, y: 30, w: 170, h: 50, label: 'Edge locations', sub: 'CloudFront · Route 53', cls: 'warn', info: '**Edge locations** (points of presence) cache content close to users for CloudFront and answer DNS for Route 53. Far more numerous than Regions.' },
      { id: 'lz', x: 530, y: 110, w: 170, h: 50, label: 'Local Zones', sub: 'metro extension', cls: 'good', info: '**Local Zones** extend a Region into a metro area for single-digit-millisecond latency to nearby users (e.g. media rendering, gaming).' },
      { id: 'wl', x: 530, y: 190, w: 170, h: 50, label: 'Wavelength / Outposts', sub: '5G edge · on-premises', cls: 'box', info: '**Wavelength** embeds AWS compute in telecom 5G networks. **Outposts** are AWS-managed racks in *your* data center for low-latency or data-residency needs.' },
    ],
  },

  'cross-account-role': {
    size: [720, 230],
    groups: [
      { x: 10, y: 20, w: 250, h: 190, label: 'Account A (111111111111)', cls: 'dash' },
      { x: 330, y: 20, w: 380, h: 190, label: 'Account B (222222222222)', cls: 'dash' },
    ],
    nodes: [
      { id: 'app', x: 40, y: 90, w: 180, h: 54, label: 'App / user', sub: 'has sts:AssumeRole permission', info: 'The caller needs an identity policy allowing `sts:AssumeRole` on the target role ARN.' },
      { id: 'role', x: 360, y: 90, w: 150, h: 54, label: 'IAM role', sub: 'trust policy → Account A', cls: 'accent', info: 'The role’s **trust policy** names who may assume it (Account A). Its **permissions policy** says what the assumed session can do. No long-term keys are shared.' },
      { id: 'bucket', x: 560, y: 90, w: 130, h: 54, label: 'S3 bucket', cls: 'good', info: 'The session uses **temporary credentials** from STS (they expire automatically) to access resources in Account B.' },
    ],
    edges: [{ from: 'app', to: 'role', label: 'AssumeRole' }, { from: 'role', to: 'bucket', label: 'temp creds' }],
  },

  's3-waterfall': {
    size: [760, 130],
    nodes: [
      { id: 'std', x: 10, y: 40, w: 130, h: 50, label: 'Standard', sub: 'frequent', cls: 'accent', info: 'Default class. Highest storage price, no retrieval fee, no minimum duration.' },
      { id: 'ia', x: 160, y: 40, w: 130, h: 50, label: 'Standard-IA', sub: '30-day min', info: 'Cheaper storage, per-GB retrieval fee. Objects must be in Standard ≥30 days before a lifecycle transition here.' },
      { id: 'gir', x: 310, y: 40, w: 130, h: 50, label: 'Glacier IR', sub: '90-day min · ms', info: 'Archive data you still need in milliseconds, accessed about once a quarter.' },
      { id: 'gfr', x: 460, y: 40, w: 140, h: 50, label: 'Glacier Flexible', sub: '90-day min · min–hrs', info: 'Retrieval options: expedited (minutes), standard (hours), bulk (cheapest, longer).' },
      { id: 'gda', x: 620, y: 40, w: 130, h: 50, label: 'Deep Archive', sub: '180-day min · 12h+', cls: 'warn', info: 'Lowest-cost storage. Retrieval within ~12 hours (standard) or ~48 hours (bulk). Think compliance retention for years.' },
    ],
    edges: [{ from: 'std', to: 'ia' }, { from: 'ia', to: 'gir' }, { from: 'gir', to: 'gfr' }, { from: 'gfr', to: 'gda' }],
    texts: [{ x: 10, y: 20, text: 'Lifecycle transitions flow one way: warmer → colder (cheaper storage, slower / costlier retrieval)' }],
  },

  'vpc-architecture': {
    size: [780, 450],
    groups: [
      { x: 10, y: 50, w: 630, h: 390, label: 'Region', cls: 'dash' },
      { x: 25, y: 80, w: 600, h: 350, label: 'VPC 10.0.0.0/16', cls: 'accent' },
      { x: 40, y: 140, w: 280, h: 280, label: 'AZ a', cls: 'dash' },
      { x: 330, y: 140, w: 280, h: 280, label: 'AZ b', cls: 'dash' },
      { x: 50, y: 165, w: 260, h: 100, label: 'Public subnet 10.0.1.0/24', cls: 'good' },
      { x: 340, y: 165, w: 260, h: 100, label: 'Public subnet 10.0.2.0/24', cls: 'good' },
      { x: 50, y: 280, w: 260, h: 135, label: 'Private subnet 10.0.11.0/24', cls: 'box' },
      { x: 340, y: 280, w: 260, h: 135, label: 'Private subnet 10.0.12.0/24', cls: 'box' },
    ],
    nodes: [
      { id: 'inet', x: 665, y: 60, w: 100, h: 40, label: 'Internet', cls: 'box', info: 'Traffic from the internet can only reach resources in subnets whose route table sends 0.0.0.0/0 to an Internet Gateway — and only if security groups/NACLs allow it.' },
      { id: 'igw', x: 255, y: 92, w: 140, h: 38, label: 'Internet Gateway', cls: 'warn', info: 'Horizontally scaled, highly available, one per VPC. A subnet is **public** because its route table has a route to the IGW — nothing else.' },
      { id: 'alb', x: 190, y: 200, w: 270, h: 40, label: 'Application Load Balancer', cls: 'accent', info: 'An internet-facing ALB has nodes in public subnets in **multiple AZs** and forwards to targets in private subnets.' },
      { id: 'nata', x: 60, y: 200, w: 110, h: 40, label: 'NAT gateway', cls: 'warn', info: 'Lets private-subnet instances start **outbound** connections (patches, APIs) without being reachable from the internet. A zonal NAT gateway lives in one AZ — use one per AZ for resilience.' },
      { id: 'natb', x: 480, y: 200, w: 110, h: 40, label: 'NAT gateway', cls: 'warn', info: 'Second NAT gateway so AZ b keeps outbound access if AZ a fails, and to avoid cross-AZ data charges.' },
      { id: 'ec2a', x: 60, y: 305, w: 110, h: 42, label: 'EC2 (app)', sub: 'Auto Scaling', info: 'App servers in private subnets: no public IPs. Inbound only from the ALB’s security group.' },
      { id: 'ec2b', x: 350, y: 305, w: 110, h: 42, label: 'EC2 (app)', sub: 'Auto Scaling', info: 'The Auto Scaling group spans both AZs and replaces unhealthy instances.' },
      { id: 'rdsa', x: 180, y: 362, w: 110, h: 40, label: 'RDS primary', cls: 'good', info: 'RDS Multi-AZ: the primary synchronously replicates to a standby in another AZ. Failover updates the DNS endpoint automatically.' },
      { id: 'rdsb', x: 470, y: 362, w: 110, h: 40, label: 'RDS standby', cls: 'dash', info: 'The Multi-AZ (instance) standby is **not readable** — it exists for failover. Use read replicas for read scaling.' },
      { id: 's3', x: 665, y: 285, w: 100, h: 44, label: 'Amazon S3', cls: 'good', info: 'A **gateway VPC endpoint** (free) adds a route-table entry so private instances reach S3 without the NAT gateway or internet.' },
    ],
    edges: [
      { from: 'inet', to: 'igw', both: true },
      { from: 'igw', to: 'alb' },
      { from: 'alb', to: 'ec2a' },
      { from: 'alb', to: 'ec2b' },
      { from: 'ec2a', to: 'nata', dashed: true },
      { from: 'rdsa', to: 'rdsb', label: 'sync', dashed: true },
      { from: 'ec2b', to: 's3', dashed: true },
    ],
  },

  'sns-sqs-fanout': {
    size: [720, 270],
    nodes: [
      { id: 'prod', x: 20, y: 110, w: 120, h: 50, label: 'Order service', sub: 'publishes once', info: 'The producer publishes one message and knows nothing about who consumes it — loose coupling.' },
      { id: 'sns', x: 200, y: 110, w: 120, h: 50, label: 'SNS topic', cls: 'warn', info: '**SNS** pushes each message to every subscription (SQS, Lambda, HTTPS, email, SMS). Subscription filter policies can route subsets.' },
      { id: 'q1', x: 390, y: 30, w: 140, h: 50, label: 'SQS: billing', cls: 'accent', info: 'Each consumer gets its own **SQS queue**, so it can process at its own pace, retry, and survive downtime (messages wait in the queue).' },
      { id: 'q2', x: 390, y: 110, w: 140, h: 50, label: 'SQS: shipping', cls: 'accent', info: 'A **dead-letter queue** captures messages that fail repeatedly (maxReceiveCount) for later inspection.' },
      { id: 'q3', x: 390, y: 190, w: 140, h: 50, label: 'SQS: analytics', cls: 'accent', info: 'Adding a new consumer = add a queue + subscription. The producer does not change.' },
      { id: 'c1', x: 580, y: 30, w: 120, h: 50, label: 'Lambda', cls: 'good' },
      { id: 'c2', x: 580, y: 110, w: 120, h: 50, label: 'EC2 workers', cls: 'good', info: 'Scale workers with an Auto Scaling policy on queue depth (ApproximateNumberOfMessagesVisible / backlog per instance).' },
      { id: 'c3', x: 580, y: 190, w: 120, h: 50, label: 'Firehose → S3', cls: 'good' },
    ],
    edges: [
      { from: 'prod', to: 'sns' }, { from: 'sns', to: 'q1' }, { from: 'sns', to: 'q2' }, { from: 'sns', to: 'q3' },
      { from: 'q1', to: 'c1' }, { from: 'q2', to: 'c2' }, { from: 'q3', to: 'c3' },
    ],
  },

  'dr-spectrum': {
    size: [760, 170],
    nodes: [
      { id: 'br', x: 10, y: 50, w: 170, h: 60, label: 'Backup & restore', sub: 'RPO/RTO: hours', cls: 'good', info: 'Back up data (AWS Backup, snapshots, S3 CRR) to another Region; rebuild infrastructure from IaC after a disaster. Cheapest, slowest.' },
      { id: 'pl', x: 200, y: 50, w: 170, h: 60, label: 'Pilot light', sub: 'RPO/RTO: 10s of min', cls: 'box', info: 'Core data is **live-replicated** (e.g. database replica) but app servers are off/not provisioned. Turn on and scale out during recovery.' },
      { id: 'ws', x: 390, y: 50, w: 170, h: 60, label: 'Warm standby', sub: 'RPO/RTO: minutes', cls: 'warn', info: 'A **scaled-down but fully functional** copy runs in the DR Region and can take traffic immediately, then scales up.' },
      { id: 'aa', x: 580, y: 50, w: 170, h: 60, label: 'Multi-site active/active', sub: 'RPO/RTO: ~0', cls: 'bad', info: 'Full production capacity serves traffic in multiple Regions simultaneously (Route 53 / Global Accelerator, DynamoDB global tables, Aurora Global Database). Most expensive.' },
    ],
    edges: [{ from: 'br', to: 'pl' }, { from: 'pl', to: 'ws' }, { from: 'ws', to: 'aa' }],
    texts: [{ x: 10, y: 140, text: '← cheaper, slower recovery' }, { x: 750, y: 140, text: 'costlier, faster recovery →', anchor: 'end' }],
  },
};

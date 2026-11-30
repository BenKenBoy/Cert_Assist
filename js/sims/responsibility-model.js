// Shared responsibility sorter: data + grading. Pure — unit tested.
// owner: 'aws' | 'customer' | 'shared'

const I = (id, text, owner, why) => ({ id, text, owner, why });

export const RESPONSIBILITY_SETS = {
  ec2: {
    title: 'Amazon EC2 (infrastructure as a service)',
    intro: 'You rent virtual servers. AWS runs the facilities, hardware and hypervisor; everything from the guest operating system up is yours.',
    items: [
      I('e1', 'Physical security of the data center', 'aws', 'Facilities, guards and hardware are always AWS — an **inherited** control.'),
      I('e2', 'Patching the guest operating system on the instance', 'customer', 'On EC2 you own the OS. (Systems Manager Patch Manager can automate it, but it’s still your job.)'),
      I('e3', 'Configuring the instance’s security group rules', 'customer', 'Network access settings are customer configuration.'),
      I('e4', 'Patching the hypervisor that runs the instance', 'aws', 'The virtualisation layer is part of the cloud itself.'),
      I('e5', 'Installing antivirus and application software on the instance', 'customer', 'Anything you install is yours.'),
      I('e6', 'Encrypting data stored on the EBS volume', 'customer', 'AWS provides encryption features; choosing and enabling them is the customer’s decision.'),
      I('e7', 'Replacing a failed physical disk in the host server', 'aws', 'Hardware maintenance belongs to AWS.'),
      I('e8', 'Patch management overall', 'shared', 'A **shared control**: AWS patches infrastructure; customers patch their guest OS and applications.'),
    ],
  },
  rds: {
    title: 'Amazon RDS (managed database)',
    intro: 'AWS manages the database server, its operating system and the engine software. You manage access, data and settings.',
    items: [
      I('r1', 'Patching the operating system of the database host', 'aws', 'RDS is managed: AWS patches the OS (you pick the maintenance window).'),
      I('r2', 'Applying database engine patches', 'aws', 'AWS applies engine patches; you choose when, via the maintenance window and version settings.'),
      I('r3', 'Creating database users and granting their permissions', 'customer', 'Who can query your data is your decision.'),
      I('r4', 'Restricting network access with security groups', 'customer', 'Network configuration is still yours on managed services.'),
      I('r5', 'Choosing to enable encryption at rest', 'customer', 'Encryption is a customer choice (made at creation time for RDS).'),
      I('r6', 'Operating the underlying storage hardware', 'aws', 'Hardware is always AWS.'),
      I('r7', 'Configuration management', 'shared', 'A **shared control**: AWS configures its infrastructure; you configure your database settings and parameter groups.'),
    ],
  },
  serverless: {
    title: 'AWS Lambda and Amazon S3 (serverless)',
    intro: 'No servers or operating systems for you to see. You still own your code, data and permissions.',
    items: [
      I('l1', 'Patching the operating system and runtime that Lambda functions run on', 'aws', 'Lambda manages the execution environment, including the OS and managed runtimes.'),
      I('l2', 'The security of the function’s code and its third-party libraries', 'customer', 'Your code and dependencies are yours.'),
      I('l3', 'The IAM permissions granted to the function’s execution role', 'customer', 'Least privilege for roles is always the customer’s job.'),
      I('l4', 'Making sure an S3 bucket is not publicly readable', 'customer', 'Bucket policies, Block Public Access and data classification are customer settings.'),
      I('l5', 'The durability of S3 storage infrastructure', 'aws', 'AWS designs and operates S3’s storage infrastructure.'),
      I('l6', 'Classifying which data is sensitive', 'customer', 'Data is always the customer’s responsibility.'),
      I('l7', 'Security awareness training', 'shared', 'A **shared control**: AWS trains its employees; you train yours.'),
    ],
  },
};

export function gradeSort(set, answers) {
  const results = set.items.map((it) => ({ ...it, chosen: answers[it.id], correct: answers[it.id] === it.owner }));
  const correct = results.filter((r) => r.correct).length;
  return { results, correct, total: results.length, pass: correct === results.length };
}

// Diagram specs for AWS Certified Cloud Practitioner. Several are shared with the SAA-C03 package —
// cert packages are plain data, so reuse is just an import.

import saa from '../aws-saa-c03/diagrams.js';

// "Who manages what" across service models, generated as a grid.
const LAYERS = ['Applications', 'Data', 'Runtime / middleware', 'Operating system', 'Virtualization', 'Servers, storage, network'];
const MODELS = [
  { name: 'On-premises', yours: [1, 1, 1, 1, 1, 1], info: 'You buy, run and secure everything, including the building.' },
  { name: 'IaaS (e.g. EC2)', yours: [1, 1, 1, 1, 0, 0], info: 'The provider runs physical infrastructure and virtualization; you manage the OS and everything above it. Most flexibility, most work.' },
  { name: 'PaaS (e.g. Elastic Beanstalk)', yours: [1, 1, 0, 0, 0, 0], info: 'The provider also manages the OS and runtime; you deploy code and manage data.' },
  { name: 'SaaS (e.g. Amazon Connect)', yours: [0, 1, 0, 0, 0, 0], info: 'A complete application the provider runs. You still own your data, user access and settings — data is always the customer\u2019s responsibility.' },
];
const serviceModels = { size: [760, 410], nodes: [], texts: [] };
MODELS.forEach((m, c) => {
  const x = 20 + c * 185;
  serviceModels.texts.push({ x: x + 85, y: 22, text: m.name, cls: 'title', anchor: 'middle' });
  LAYERS.forEach((layer, r) => {
    const customer = !!m.yours[r];
    serviceModels.nodes.push({ id: `m${c}l${r}`, x, y: 36 + r * 56, w: 170, h: 46, label: layer, sub: customer ? 'you manage' : 'provider manages', cls: customer ? 'accent' : 'good', info: `${m.name}: ${m.info}` });
  });
});
serviceModels.texts.push({ x: 380, y: 400, text: 'Blue = you manage · Green = provider manages', anchor: 'middle' });

export default {
  'global-infra': saa['global-infra'],
  'vpc-architecture': saa['vpc-architecture'],
  's3-waterfall': saa['s3-waterfall'],
  'sns-sqs-fanout': saa['sns-sqs-fanout'],
  'dr-spectrum': saa['dr-spectrum'],
  'service-models': serviceModels,
};

// Installed certification packages. To add a certification:
//   1. copy certs/_template/ to certs/<your-cert-id>/
//   2. fill in cert.js and its sections
//   3. add a loader line below
//   4. run `npm run validate`
// See docs/ADDING_A_CERTIFICATION.md.

export const CERTS = [
  () => import('./aws-clf-c02/cert.js'),
  () => import('./aws-saa-c03/cert.js'),
  () => import('./security-plus/cert.js'),
  () => import('./databricks-de-associate/cert.js'),
  () => import('./databricks-da-associate/cert.js'),
];

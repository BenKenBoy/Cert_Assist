// Pure, in-memory model of the S3 behaviours the exam cares about. No DOM — unit tested.

export const STORAGE_CLASSES = [
  { id: 'STANDARD', name: 'S3 Standard', minDays: 0, note: 'Frequent access, ≥3 AZs, ms latency.' },
  { id: 'INTELLIGENT_TIERING', name: 'S3 Intelligent-Tiering', minDays: 0, note: 'Unknown/changing access; auto-moves between tiers. Small monitoring fee.' },
  { id: 'STANDARD_IA', name: 'S3 Standard-IA', minDays: 30, note: 'Infrequent access, ms retrieval, per-GB retrieval fee, 30-day min.' },
  { id: 'ONEZONE_IA', name: 'S3 One Zone-IA', minDays: 30, note: 'Like Standard-IA but a single AZ — re-creatable data only.' },
  { id: 'GLACIER_IR', name: 'S3 Glacier Instant Retrieval', minDays: 90, note: 'Archive accessed ~quarterly, ms retrieval, 90-day min.' },
  { id: 'GLACIER', name: 'S3 Glacier Flexible Retrieval', minDays: 90, note: 'Archive; minutes–12 h retrieval, 90-day min.' },
  { id: 'DEEP_ARCHIVE', name: 'S3 Glacier Deep Archive', minDays: 180, note: 'Cheapest; 12–48 h retrieval, 180-day min.' },
];
const ORDER = STORAGE_CLASSES.map((c) => c.id);

/** Names already "taken" globally — demonstrates that bucket names are unique across ALL accounts. */
export const TAKEN_NAMES = new Set(['test', 'my-bucket', 'images', 'data', 'backup', 'logs', 'aws', 'amazon', 'website']);

export function validateBucketName(name, existing = []) {
  const errs = [];
  if (name.length < 3 || name.length > 63) errs.push('Must be 3–63 characters long.');
  if (/[^a-z0-9.-]/.test(name)) errs.push('Only lowercase letters, numbers, dots (.) and hyphens (-) are allowed.');
  if (!/^[a-z0-9]/.test(name) || !/[a-z0-9]$/.test(name)) errs.push('Must begin and end with a letter or number.');
  if (/\.\./.test(name)) errs.push('Must not contain two adjacent periods.');
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(name)) errs.push('Must not be formatted as an IP address.');
  if (/^(xn--|sthree-)/.test(name) || /(-s3alias|--ol-s3)$/.test(name)) errs.push('Uses a reserved prefix or suffix.');
  if (!errs.length && (TAKEN_NAMES.has(name) || existing.includes(name))) errs.push('Bucket name already exists — names are globally unique across all AWS accounts.');
  return errs;
}

let counter = 0;
const versionId = () => `v${(++counter).toString(36)}${Math.random().toString(36).slice(2, 8)}`;

export function createBucket(name, region) {
  return { name, region, versioning: 'Disabled', blockPublicAccess: true, publicReadPolicy: false, encryption: 'SSE-S3', objects: {}, lifecycle: [], day: 0 };
}

/** Versioning can be Enabled or Suspended once turned on — never back to Disabled. */
export function setVersioning(b, status) {
  if (status === 'Disabled' && b.versioning !== 'Disabled') throw new Error('Versioning cannot be disabled once enabled — only suspended.');
  b.versioning = status;
}

export function putObject(b, key, size = 1024, storageClass = 'STANDARD') {
  const versions = (b.objects[key] ||= []);
  const v = { versionId: b.versioning === 'Enabled' ? versionId() : 'null', size, storageClass, created: b.day, deleteMarker: false };
  if (b.versioning !== 'Enabled') {
    // Unversioned / suspended: the "null" version is overwritten in place.
    const i = versions.findIndex((x) => x.versionId === 'null');
    if (i >= 0) versions.splice(i, 1);
  }
  versions.unshift(v);
  return v;
}

/** Simple DELETE (no version id). Versioned buckets get a delete marker; data is retained. */
export function deleteObject(b, key) {
  const versions = b.objects[key];
  if (!versions) return null;
  if (b.versioning === 'Disabled') { delete b.objects[key]; return { permanent: true }; }
  const marker = { versionId: b.versioning === 'Enabled' ? versionId() : 'null', size: 0, storageClass: '-', created: b.day, deleteMarker: true };
  if (b.versioning === 'Suspended') { const i = versions.findIndex((x) => x.versionId === 'null'); if (i >= 0) versions.splice(i, 1); }
  versions.unshift(marker);
  return { marker };
}

/** DELETE with a version id is permanent. Deleting the top delete marker "undeletes" the object. */
export function deleteVersion(b, key, id) {
  const versions = b.objects[key];
  if (!versions) return;
  const i = versions.findIndex((v) => v.versionId === id);
  if (i >= 0) versions.splice(i, 1);
  if (!versions.length) delete b.objects[key];
}

export function latest(b, key) {
  const v = b.objects[key]?.[0];
  return v && !v.deleteMarker ? v : null;
}

export function listObjects(b) {
  return Object.keys(b.objects).sort().map((k) => ({ key: k, current: latest(b, k) })).filter((o) => o.current);
}

export function validateLifecycleRule(rule) {
  const errs = [];
  let prevDays = 0, prevIdx = 0;
  for (const t of rule.transitions || []) {
    const idx = ORDER.indexOf(t.storageClass);
    const cls = STORAGE_CLASSES[idx];
    if (idx < 0) { errs.push(`Unknown storage class ${t.storageClass}.`); continue; }
    if ((t.storageClass === 'STANDARD_IA' || t.storageClass === 'ONEZONE_IA') && t.days < 30) errs.push(`${cls.name}: objects must be stored ≥30 days before transitioning to an IA class.`);
    if (idx <= prevIdx && prevIdx !== 0) errs.push('Transitions must move "down" the storage-class waterfall.');
    if (t.days < prevDays) errs.push('Transition days must increase.');
    prevDays = t.days; prevIdx = idx;
  }
  if (rule.expireDays != null && rule.expireDays <= prevDays) errs.push('Expiration must come after the last transition.');
  return errs;
}

/** Advance simulated time and apply lifecycle rules to current versions. Returns a list of events. */
export function advanceDays(b, days) {
  b.day += days;
  const events = [];
  for (const [key, versions] of Object.entries(b.objects)) {
    for (const rule of b.lifecycle) {
      if (!key.startsWith(rule.prefix || '')) continue;
      const v = versions[0];
      if (!v || v.deleteMarker) continue;
      const age = b.day - v.created;
      if (rule.expireDays != null && age >= rule.expireDays) {
        deleteObject(b, key);
        events.push(`${key}: expired after ${age} days`);
        continue;
      }
      for (const t of rule.transitions || []) {
        if (age >= t.days && ORDER.indexOf(t.storageClass) > ORDER.indexOf(v.storageClass)) {
          events.push(`${key}: ${v.storageClass} → ${t.storageClass} (age ${age}d)`);
          v.storageClass = t.storageClass;
        }
      }
    }
  }
  return events;
}

/** Can the public internet read objects? Block Public Access overrides any public policy. */
export function publicAccessResult(b) {
  if (!b.publicReadPolicy) return { public: false, reason: 'No bucket policy grants public access (private by default).' };
  if (b.blockPublicAccess) return { public: false, reason: 'A public bucket policy exists, but Block Public Access overrides it.' };
  return { public: true, reason: 'Bucket policy allows s3:GetObject for Principal "*" and Block Public Access is off.' };
}

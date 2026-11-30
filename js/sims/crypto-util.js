// Hashing helpers for the hash lab (uses Web Crypto: browsers and Node 18+). Unit tested.

export const HASH_ALGS = ['SHA-1', 'SHA-256', 'SHA-384', 'SHA-512'];

export async function hexDigest(alg, text) {
  const buf = await globalThis.crypto.subtle.digest(alg, new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Bits that differ between two equal-length hex strings → array of booleans (true = differs). */
export function bitDiff(hexA, hexB) {
  const out = [];
  for (let i = 0; i < Math.min(hexA.length, hexB.length); i++) {
    const x = parseInt(hexA[i], 16) ^ parseInt(hexB[i], 16);
    for (let b = 3; b >= 0; b--) out.push(((x >> b) & 1) === 1);
  }
  return out;
}

export function randomSalt(bytes = 8) {
  const a = new Uint8Array(bytes);
  globalThis.crypto.getRandomValues(a);
  return [...a].map((b) => b.toString(16).padStart(2, '0')).join('');
}

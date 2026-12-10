// PAXI - IP hashing for session activity records.
//
// Raw IP addresses are never written to the database. This computes an
// HMAC-SHA256 of the IP using a server-only secret pepper, so the
// stored value can be used to correlate sessions (e.g. flag many
// accounts sharing one IP) without being reversible to the original
// address, and without being a plain unsalted hash (which would be
// brute-forceable given the small IPv4 address space).
export async function hashIp(ip: string, secret: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(ip));
  return Array.from(new Uint8Array(signature))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

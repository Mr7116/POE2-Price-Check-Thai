// Trade API stat ids are hashes of the game's internal stat ids:
// "explicit.stat_" + hash2(hash1(id1) ++ hash1(id2) ...), both MurmurHash2 with fixed seeds.
// Same algorithm as Exiled Exchange 2 (dataParser/src/stores/helpers/hash_computer.py).

const SEED_STAT = 0xc58f1a7b;
const SEED_GROUP = 0x02312233;

export function murmur2(buf: Uint8Array, seed: number): number {
  const m = 0x5bd1e995;
  let len = buf.length;
  let h = (seed ^ len) >>> 0;
  let i = 0;
  while (len >= 4) {
    let k = buf[i] | (buf[i + 1] << 8) | (buf[i + 2] << 16) | (buf[i + 3] << 24);
    k = Math.imul(k, m);
    k ^= k >>> 24;
    k = Math.imul(k, m);
    h = Math.imul(h, m) ^ k;
    i += 4;
    len -= 4;
  }
  switch (len) {
    case 3:
      h ^= buf[i + 2] << 16;
    // falls through
    case 2:
      h ^= buf[i + 1] << 8;
    // falls through
    case 1:
      h ^= buf[i];
      h = Math.imul(h, m);
  }
  h ^= h >>> 13;
  h = Math.imul(h, m);
  h ^= h >>> 15;
  return h >>> 0;
}

/** Hash of one or more internal stat ids, as used in trade ids like "explicit.stat_1050105434". */
export function statHash(ids: string[]): number {
  const b = Buffer.alloc(ids.length * 4);
  ids.forEach((id, n) => b.writeUInt32LE(murmur2(Buffer.from(id, "utf8"), SEED_STAT), n * 4));
  return murmur2(b, SEED_GROUP);
}

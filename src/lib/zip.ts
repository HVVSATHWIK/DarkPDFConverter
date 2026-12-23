/** Packs files into a .zip. They are stored as they are, since PDFs are already compressed. */
export function makeZip(files: { name: string; data: Uint8Array }[]): Uint8Array {
  const table = new Uint32Array(256).map((_, n) => {
    for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
    return n;
  });
  const crc = (d: Uint8Array) => {
    let c = 0xffffffff;
    for (let i = 0; i < d.length; i++) c = table[(c ^ d[i]) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const parts: Uint8Array[] = [];
  const index: Uint8Array[] = [];
  let at = 0;
  const now = new Date();
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  for (const f of files) {
    const label = new TextEncoder().encode(f.name);
    const common = new DataView(new ArrayBuffer(26));
    [[0, 20], [2, 0x800], [4, 0], [6, time], [8, date]].forEach(([o, v]) => common.setUint16(o, v, true));
    common.setUint32(10, crc(f.data), true);
    common.setUint32(14, f.data.length, true);
    common.setUint32(18, f.data.length, true);
    common.setUint16(22, label.length, true);
    const mid = new Uint8Array(common.buffer);
    const local = [new Uint8Array([0x50, 0x4b, 3, 4]), mid, label, f.data];
    const tail = new DataView(new ArrayBuffer(14));
    tail.setUint32(10, at, true);
    index.push(new Uint8Array([0x50, 0x4b, 1, 2, 20, 0]), mid, new Uint8Array(tail.buffer), label);
    parts.push(...local);
    at += local.reduce((t, p) => t + p.length, 0);
  }
  const size = index.reduce((t, p) => t + p.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, size, true);
  end.setUint32(16, at, true);
  const all = [...parts, ...index, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((t, p) => t + p.length, 0));
  let o = 0;
  for (const p of all) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

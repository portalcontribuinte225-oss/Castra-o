// XLSX uses a ZIP container. Only UTF-8 entries with fixed ASCII paths and the STORE method are needed.
const crcTable = Uint32Array.from({ length: 256 }, (_, i) => {
  for (let bit = 0; bit < 8; bit++) i = (i >>> 1) ^ (i & 1 ? 0xedb88320 : 0);
  return i;
});
function checksum(data: Uint8Array) {
  let crc = 0xffffffff;
  for (const byte of data) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255];
  return (crc ^ 0xffffffff) >>> 0;
}

export function packWorkbook(files: Record<string, string>) {
  const encoder = new TextEncoder();
  const parts = Object.entries(files).map(([name, xml]) => ({ path: encoder.encode(name), data: encoder.encode(xml) }));
  const length = parts.reduce((sum, p) => sum + 76 + p.path.length * 2 + p.data.length, 22);
  if (length >= 0xffffffff) throw new Error("Workbook too large");
  const bytes = new Uint8Array(length);
  const view = new DataView(bytes.buffer);
  let pos = 0;
  const short = (n: number) => { view.setUint16(pos, n, true); pos += 2; };
  const long = (n: number) => { view.setUint32(pos, n, true); pos += 4; };
  const append = (data: Uint8Array) => { bytes.set(data, pos); pos += data.length; };
  const offsets: number[] = [];
  for (const { path, data } of parts) {
    offsets.push(pos);
    long(0x04034b50); short(20); short(0); short(0); short(0); short(33);
    long(checksum(data)); long(data.length); long(data.length); short(path.length); short(0);
    append(path); append(data);
  }
  const central = pos;
  offsets.forEach((location, index) => {
    long(0x02014b50); short(20);
    append(bytes.subarray(location + 4, location + 30));
    short(0); short(0); short(0); long(0); long(location);
    append(parts[index].path);
  });
  const size = pos - central;
  long(0x06054b50); short(0); short(0); short(parts.length); short(parts.length);
  long(size); long(central); short(0);
  return bytes;
}

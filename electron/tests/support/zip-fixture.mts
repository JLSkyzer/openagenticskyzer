// A zip writer for tests only: small archives built in memory, including the hostile ones no zip tool would write.
// Names are written as given (never normalised), and each declared field can be made to lie.
import { crc32, deflateRawSync } from 'node:zlib';

export interface FixtureEntry {
  name: string;                  // as stored; a trailing '/' makes a folder entry
  data?: Buffer;
  method?: 0 | 8 | 12;           // 0 stored (default), 8 deflate, 12 bzip2 (the data is then stored raw)
  encrypted?: boolean;           // sets general purpose bit 0
  crc?: number;                  // a CRC-32 other than the data's
  declaredSize?: number;         // an uncompressed size other than the data's
  zip64?: boolean;               // sizes at 0xFFFFFFFF, real ones in a zip64 extra field
}

const UTF8_NAME = 0x0800;

export function buildZip(entries: FixtureEntry[]): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const entry of entries) {
    const name = Buffer.from(entry.name, 'utf8');
    const data = entry.data ?? Buffer.alloc(0);
    const method = entry.method ?? 0;
    const body = method === 8 ? deflateRawSync(data) : data;
    const flags = (entry.encrypted ? 1 : 0) | (/^[\x00-\x7f]*$/.test(entry.name) ? 0 : UTF8_NAME);
    const crc = (entry.crc ?? crc32(data)) >>> 0;
    const size = entry.declaredSize ?? data.length;
    let extra = Buffer.alloc(0);
    if (entry.zip64) {
      extra = Buffer.alloc(20);
      extra.writeUInt16LE(0x0001, 0);
      extra.writeUInt16LE(16, 2);
      extra.writeBigUInt64LE(BigInt(size), 4);
      extra.writeBigUInt64LE(BigInt(body.length), 12);
    }
    const compressedField = entry.zip64 ? 0xffffffff : body.length;
    const sizeField = entry.zip64 ? 0xffffffff : size;

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(flags, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compressedField, 18);
    local.writeUInt32LE(sizeField, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(extra.length, 28);
    locals.push(local, name, extra, body);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(flags, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(compressedField, 20);
    central.writeUInt32LE(sizeField, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt16LE(extra.length, 30);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, name, extra);

    offset += local.length + name.length + extra.length + body.length;
  }
  const directory = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}

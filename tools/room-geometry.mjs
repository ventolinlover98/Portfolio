// node tools/room-geometry.mjs pack raw.bin assets/room/room.bin
// node tools/room-geometry.mjs unpack assets/room/room.bin raw.bin
// With no arguments, verify the shipped geometry through the browser decoder.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { gzipSync, gunzipSync } from 'node:zlib';
import { decodeRoomGeometry } from '../js/room-geometry.js';

const decode = (data) => Buffer.from(decodeRoomGeometry(Uint8Array.from(data).buffer));

function encode(raw) {
  const vertices = raw.readUInt32LE(0);
  const count = raw.readUInt32LE(4);
  const stride = 20;
  const offset = 8 + vertices * stride;
  assert(vertices <= 65536 && raw.length === offset + count * 2, 'Expected raw Blender export');
  const data = Buffer.alloc(raw.length + 4);
  data.write('RMG1');
  raw.copy(data, 4, 0, 8);

  // Delta each index byte against the same corner of the previous triangle.
  const order = new Set();
  for (let i = 0; i < count; i++) {
    const at = offset + 2 * i;
    const index = raw.readUInt16LE(at);
    assert(index < vertices);
    order.add(index);
    data[4 + offset + i] = raw[at] - (i < 3 ? 0 : raw[at - 6]);
    data[4 + offset + count + i] = raw[at + 1] - (i < 3 ? 0 : raw[at - 5]);
  }
  // Append unused vertices in export order so the transform is always lossless.
  for (let i = 0; i < vertices; i++) order.add(i);
  const firstUse = Array.from(order);
  let write = 12;
  for (let channel = 0; channel < stride; channel++) {
    const sorted = channel < 6 && channel % 2 === 0;
    let previous = 0;
    for (let i = 0; i < vertices; i++) {
      const base = 8 + stride * (sorted ? i : firstUse[i]);
      let value = raw[base + channel];
      if (channel === 10 || channel === 12) value -= raw[base + 11];
      if (channel === 19) value -= raw[base + 18];
      data[write++] = value - previous;
      previous = value;
    }
  }
  return data;
}

const [
  mode = 'test',
  input = fileURLToPath(new URL('../assets/room/room.bin', import.meta.url)),
  output,
] = process.argv.slice(2);
assert(['pack', 'unpack', 'test'].includes(mode));
const file = fs.readFileSync(input);
const raw = mode === 'pack' ? file : decode(gunzipSync(file));
const encoded = encode(raw);
const packed = gzipSync(encoded, { level: 9 });
assert(raw.equals(decode(gunzipSync(packed))), 'Geometry round trip failed');
if (mode === 'test') assert(encoded.equals(gunzipSync(file)), 'Unexpected encoded data');
if (mode !== 'test') fs.writeFileSync(output, mode === 'pack' ? packed : raw);
console.log('Lossless round trip:', raw.length, 'raw bytes,', packed.length, 'packed bytes');

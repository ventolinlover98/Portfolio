// Reverse tools/room-geometry.mjs after native gzip decompression. All deltas
// wrap modulo 256. The result is the original interleaved buffer, byte for byte.
export function decodeRoomGeometry(buffer) {
  const [version, vertices, count] = new Uint32Array(buffer, 0, 3);
  const stride = 20;
  const offset = 8 + vertices * stride;
  if (version !== 0x31474d52 || vertices > 65536 || buffer.byteLength !== 4 + offset + count * 2) {
    throw new Error('Invalid room geometry');
  }
  const data = new Uint8Array(buffer, 4);
  const bytes = new Uint8Array(data.length);
  bytes.set(data.subarray(0, 8));

  // Indices use the same corner of the previous triangle as predictor.
  for (let i = 0; i < count; i++) {
    const at = offset + i * 2;
    bytes[at] = data[offset + i] + (i < 3 ? 0 : bytes[at - 6]);
    bytes[at + 1] = data[offset + count + i] + (i < 3 ? 0 : bytes[at - 5]);
  }
  const order = new Uint16Array(vertices);
  const seen = new Uint8Array(vertices);
  let next = 0;
  for (const index of new Uint16Array(bytes.buffer, offset, count)) {
    if (index >= vertices) throw new Error('Invalid room index');
    if (!seen[index]) {
      seen[index] = 1;
      order[next++] = index;
    }
  }
  for (let i = 0; i < vertices; i++) if (!seen[i]) order[next++] = i;

  // Low bytes of XYZ compress best in the exporter's sorted order. Other
  // attributes vary more smoothly when following adjacent triangles.
  let read = 8;
  for (let channel = 0; channel < stride; channel++) {
    const sorted = channel < 6 && channel % 2 === 0;
    let value = 0;
    for (let i = 0; i < vertices; i++) {
      value += data[read++];
      bytes[8 + stride * (sorted ? i : order[i]) + channel] = value;
    }
  }
  // Restore R and B relative to G, and the second lamp sample relative to the first.
  for (let i = 8; i < offset; i += stride) {
    bytes[i + 10] += bytes[i + 11];
    bytes[i + 12] += bytes[i + 11];
    bytes[i + 19] += bytes[i + 18];
  }
  return bytes.buffer;
}

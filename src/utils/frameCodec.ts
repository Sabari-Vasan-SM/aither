export const FRAME_MAGIC_0 = 0x41; // 'A'
export const FRAME_MAGIC_1 = 0x54; // 'T'
export const FRAME_HEADER_BYTES = 14;

export interface DecodedDataFrame {
  fileIndex: number;
  byteOffset: number;
  payload: Uint8Array;
}

/**
 * Encodes a binary chunk frame:
 * [0..1]  magic ('AT')
 * [2..5]  fileIndex (uint32 BE)
 * [6..13] byteOffset (uint64 BE)
 * [14..]  payload bytes
 */
export function encodeDataFrame(
  fileIndex: number,
  byteOffset: number,
  payload: Uint8Array,
): ArrayBuffer {
  const out = new ArrayBuffer(FRAME_HEADER_BYTES + payload.byteLength);
  const view = new DataView(out);
  view.setUint8(0, FRAME_MAGIC_0);
  view.setUint8(1, FRAME_MAGIC_1);
  view.setUint32(2, fileIndex >>> 0, false);
  view.setBigUint64(6, BigInt(byteOffset), false);
  new Uint8Array(out, FRAME_HEADER_BYTES).set(payload);
  return out;
}

export function decodeDataFrame(buffer: ArrayBuffer): DecodedDataFrame {
  if (buffer.byteLength < FRAME_HEADER_BYTES) {
    throw new Error('Malformed data frame: too short');
  }
  const view = new DataView(buffer);
  if (view.getUint8(0) !== FRAME_MAGIC_0 || view.getUint8(1) !== FRAME_MAGIC_1) {
    throw new Error('Malformed data frame: invalid magic');
  }
  const fileIndex = view.getUint32(2, false);
  const offsetBig = view.getBigUint64(6, false);
  if (offsetBig > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error('File offset exceeds safe integer range');
  }
  const payload = new Uint8Array(buffer, FRAME_HEADER_BYTES);
  return {
    fileIndex,
    byteOffset: Number(offsetBig),
    payload,
  };
}

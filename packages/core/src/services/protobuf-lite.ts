/** Minimal protobuf helpers for gRPC-web quota payloads (no code gen). */

export function readVarint(
  data: Uint8Array,
  offset: number,
): { value: number; next: number } | undefined {
  let result = 0;
  let shift = 0;
  let pos = offset;
  for (let i = 0; i < 10; i++) {
    if (pos >= data.length) {
      return undefined;
    }
    const byte = data[pos]!;
    pos++;
    result |= (byte & 0x7f) << shift;
    if ((byte & 0x80) === 0) {
      return { value: result >>> 0, next: pos };
    }
    shift += 7;
    if (shift > 35) {
      return undefined;
    }
  }
  return undefined;
}

export function skipField(
  data: Uint8Array,
  offset: number,
  wireType: number,
): number | undefined {
  switch (wireType) {
    case 0: {
      const v = readVarint(data, offset);
      return v?.next;
    }
    case 1:
      return offset + 8 <= data.length ? offset + 8 : undefined;
    case 2: {
      const len = readVarint(data, offset);
      if (!len) {
        return undefined;
      }
      const end = len.next + len.value;
      return end <= data.length ? end : undefined;
    }
    case 5:
      return offset + 4 <= data.length ? offset + 4 : undefined;
    default:
      return undefined;
  }
}

/** Return slice for first matching field (wire 0 varint as number, wire 2 as bytes). */
export function protobufFieldBytes(
  data: Uint8Array,
  fieldNumber: number,
  wireType: number,
): Uint8Array | undefined {
  let pos = 0;
  while (pos < data.length) {
    const tag = readVarint(data, pos);
    if (!tag) {
      return undefined;
    }
    const fn = tag.value >>> 3;
    const wt = tag.value & 7;
    const valueStart = tag.next;
    const next = skipField(data, valueStart, wt);
    if (next === undefined) {
      return undefined;
    }
    if (fn === fieldNumber && wt === wireType) {
      if (wireType === 2) {
        const len = readVarint(data, valueStart);
        if (!len) {
          return undefined;
        }
        const slice = data.subarray(len.next, len.next + len.value);
        return slice;
      }
      if (wireType === 0) {
        return data.subarray(valueStart, next);
      }
    }
    pos = next;
  }
  return undefined;
}

export function varintFieldToNumber(data: Uint8Array): number | undefined {
  const v = readVarint(data, 0);
  if (!v) {
    return undefined;
  }
  return v.value;
}

/** Decode first gRPC-web data frame (flag 0) from body. */
export function decodeGrpcWebMessage(body: Uint8Array): Uint8Array | undefined {
  let offset = 0;
  while (offset + 5 <= body.length) {
    const flag = body[offset]!;
    const size =
      (body[offset + 1]! << 24) |
      (body[offset + 2]! << 16) |
      (body[offset + 3]! << 8) |
      body[offset + 4]!;
    offset += 5;
    const chunk = body.subarray(offset, offset + size);
    offset += size;
    if (flag === 0 && chunk.length > 0) {
      return chunk;
    }
  }
  return undefined;
}

export function encodeGrpcWebEmptyRequest(): Uint8Array {
  return new Uint8Array(5);
}
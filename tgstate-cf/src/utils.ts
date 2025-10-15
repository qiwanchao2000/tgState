export function parseRange(rangeHeader: string | null, total: number): { start: number; end: number } | null {
  if (!rangeHeader) return null;
  const m = rangeHeader.match(/^bytes=(\d+)-(\d+)?$/i);
  if (!m) return null;
  const start = parseInt(m[1], 10);
  if (Number.isNaN(start)) return null;
  const end = m[2] ? Math.min(parseInt(m[2], 10), total - 1) : total - 1;
  if (start > end || start < 0 || end >= total) return null;
  return { start, end };
}

export async function streamConcat(env: any, parts: AsyncIterable<ReadableStream<Uint8Array>>): Promise<ReadableStream> {
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      // 此函式將由下方 consumer 駆動，不在這裡實作
      controller.close();
    },
  });
}

export function textStartsWith(bytes: Uint8Array, prefix: string): boolean {
  const enc = new TextEncoder();
  const pre = enc.encode(prefix);
  if (bytes.length < pre.length) return false;
  for (let i = 0; i < pre.length; i++) if (bytes[i] !== pre[i]) return false;
  return true;
}

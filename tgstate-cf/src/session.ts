export interface SessionState {
  filename: string;
  totalSize: number;
  chunkSize: number;
  totalChunks: number;
  chunkFileIds: (string | null)[]; // index -> fileId
  uploadedCount: number;
}

export class UploadSession {
  state!: DurableObjectState;
  storage!: DurableObjectStorage;

  constructor(state: DurableObjectState, _env: unknown) {
    this.state = state;
    this.storage = state.storage;
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/chunk" && request.method === "POST") {
      const { index, fileId, filename, totalSize, chunkSize, totalChunks } = (await request.json()) as {
        index: number; fileId: string; filename: string; totalSize: number; chunkSize: number; totalChunks: number;
      };
      let s = (await this.storage.get<SessionState>("s")) ?? null;
      if (!s) {
        const initArr = Array.from({ length: totalChunks }, () => null as string | null);
        s = { filename, totalSize, chunkSize, totalChunks, chunkFileIds: initArr, uploadedCount: 0 };
      }
      // 若首次初始化與後續參數不一致，保留首次值避免衝突
      if (s.chunkFileIds[index] == null) {
        s.chunkFileIds[index] = fileId;
        s.uploadedCount += 1;
      }
      await this.storage.put("s", s);
      return new Response(JSON.stringify({ ok: true, uploadedCount: s.uploadedCount }), { headers: { "content-type": "application/json" } });
    }

    if (url.pathname === "/status" && request.method === "GET") {
      const s = (await this.storage.get<SessionState>("s")) ?? null;
      return new Response(JSON.stringify({ ok: true, state: s }), { headers: { "content-type": "application/json" } });
    }

    if (url.pathname === "/finalize" && request.method === "POST") {
      const s = (await this.storage.get<SessionState>("s")) ?? null;
      if (!s) return new Response(JSON.stringify({ ok: false, error: "no-session" }), { status: 400, headers: { "content-type": "application/json" } });
      if (s.uploadedCount !== s.totalChunks || s.chunkFileIds.some((x) => !x)) {
        return new Response(JSON.stringify({ ok: false, error: "incomplete" }), { status: 400, headers: { "content-type": "application/json" } });
      }
      // 生成索引檔文本（相容並擴充：包含 chunk 行）
      let text = "tgstate-blob\n";
      text += s.filename + "\n";
      text += "size" + String(s.totalSize) + "\n";
      text += "chunk" + String(s.chunkSize) + "\n";
      for (const id of s.chunkFileIds) text += id + "\n";
      await this.storage.delete("s");
      return new Response(text, { headers: { "content-type": "text/plain; charset=utf-8" } });
    }

    return new Response("not found", { status: 404 });
  }
}

export function sessionIdFromUploadId(ns: DurableObjectNamespace, uploadId: string): DurableObjectStub {
  const id = ns.idFromName(uploadId);
  return ns.get(id);
}

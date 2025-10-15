import { sendDocument, getFileUrl, type Env as TgEnv } from "./telegram";
import { sessionIdFromUploadId } from "./session";
import { parseRange, textStartsWith } from "./utils";

export interface Env extends TgEnv {
  MODE: string; // p or m
  PASS: string; // none or a password
  BASE_URL: string;
  UPLOAD_SESSIONS: DurableObjectNamespace;
  ASSETS: Fetcher; // from [assets]
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    // 密碼保護（相容行為）：
    if (env.PASS && env.PASS !== "none") {
      if (url.pathname.startsWith("/api")) {
        const qp = url.searchParams.get("pass");
        const cookie = request.headers.get("Cookie") || "";
        if (qp !== env.PASS && !cookie.includes(`p=${env.PASS}`)) {
          return new Response("Unauthorized", { status: 401 });
        }
      } else if (!url.pathname.startsWith("/d/")) {
        const cookie = request.headers.get("Cookie") || "";
        if (!cookie.includes(`p=${env.PASS}`)) {
          if (url.pathname === "/pwd") {
            if (request.method === "GET") return passwordPage();
            if (request.method === "POST") {
              const form = await request.formData();
              const p = form.get("p");
              if (p === env.PASS) {
                return new Response(null, {
                  status: 303,
                  headers: { "Set-Cookie": `p=${env.PASS}; Path=/; HttpOnly; SameSite=Lax`, Location: "/" },
                });
              }
              return new Response("Wrong password", { status: 401 });
            }
          }
          return new Response("See /pwd", { status: 401 });
        }
      }
    }

    if (url.pathname === "/" && env.MODE === "p") {
      return env.ASSETS.fetch(request);
    }

    if (url.pathname === "/api" && request.method === "POST") {
      if (env.MODE !== "p") return json({ code: 0, message: "api disabled in this mode" });
      return handleUpload(request, env);
    }

    // 續傳狀態查詢（前端可在重載後查詢已上傳分片）
    if (url.pathname === "/api/status" && request.method === "GET") {
      const uploadId = url.searchParams.get("uploadId");
      if (!uploadId) return json({ ok: false, error: "missing uploadId" }, { status: 400 });
      const session = sessionIdFromUploadId(env.UPLOAD_SESSIONS, uploadId);
      const resp = await session.fetch("https://session/status", { method: "GET" });
      const body = await resp.text();
      return new Response(body, { status: resp.status, headers: { "content-type": "application/json" } });
    }

    if (url.pathname.startsWith("/d/")) {
      const fileId = url.pathname.slice("/d/".length);
      return handleDownload(request, env, fileId);
    }

    // default: 靜態
    return env.ASSETS.fetch(request);
  },
};

// 將 Durable Object 類別從入口檔 re-export，供 Wrangler 綁定
export { UploadSession } from "./session";

function json(obj: any, init?: ResponseInit): Response {
  return new Response(JSON.stringify(obj), {
    headers: { "content-type": "application/json" },
    ...init,
  });
}

async function handleUpload(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const uploadId = url.searchParams.get("uploadId") || crypto.randomUUID();
  const index = Number(url.searchParams.get("index"));
  const filename = url.searchParams.get("filename") || "blob.bin";
  const final = url.searchParams.get("final") === "1";
  const totalSize = Number(url.searchParams.get("totalSize") || 0);
  const totalChunks = Number(url.searchParams.get("totalChunks") || 0);
  const chunkSize = Number(url.searchParams.get("chunkSize") || 0);

  // 注意：瀏覽器不可自設 Content-Length，且在 Workers 端可能取不到。
  // 直接讀取 Body 計算實際長度，並據此檢查 100MB 限制。

  const session = sessionIdFromUploadId(env.UPLOAD_SESSIONS, uploadId);

  if (final) {
    // 讓 DO 產生索引文本，再回傳給 TG 作為索引檔
    const finalizeResp = await session.fetch("https://session/finalize", { method: "POST" });
    if (!finalizeResp.ok) {
      const err = await finalizeResp.text();
      return json({ code: 0, message: `finalize failed: ${err}` }, { status: 400 });
    }
    const indexText = await finalizeResp.text();
    const indexBlob = new Blob([indexText], { type: "text/plain" });
    const send = await sendDocument(env, indexBlob, "fileAll.txt");
    if (!send.ok) return json({ code: 0, message: send.description || "tg error" }, { status: 502 });
    const msg = send.result;
    const finalFileId = msg?.document?.file_id || msg?.document?.fileId || msg?.audio?.file_id || msg?.video?.file_id || msg?.sticker?.file_id;
    const path = "/d/" + finalFileId;
    const urlOut = (env.BASE_URL ? env.BASE_URL.replace(/\/$/, "") : "") + path;
    return json({ code: 1, message: path, url: urlOut, uploadId });
  }

  if (!Number.isFinite(index) || index < 0) return json({ code: 0, message: "missing index" }, { status: 400 });
  if (!Number.isFinite(totalChunks) || totalChunks <= 0) return json({ code: 0, message: "missing totalChunks" }, { status: 400 });
  if (!Number.isFinite(chunkSize) || chunkSize <= 0) return json({ code: 0, message: "missing chunkSize" }, { status: 400 });
  if (!Number.isFinite(totalSize) || totalSize <= 0) return json({ code: 0, message: "missing totalSize" }, { status: 400 });

  // 讀取這個分片並上傳到 Telegram
  const arr = await request.arrayBuffer();
  if (arr.byteLength > 100 * 1024 * 1024) return json({ code: 0, message: "chunk exceeds 100MB limit" }, { status: 413 });
  const blob = new Blob([arr], { type: "application/octet-stream" });
  const partName = `${filename}.part${index}`;
  const send = await sendDocument(env, blob, partName);
  if (!send.ok) return json({ code: 0, message: send.description || "tg error" }, { status: 502 });
  const msg = send.result;
  const fileId = msg?.document?.file_id || msg?.document?.fileId || msg?.audio?.file_id || msg?.video?.file_id || msg?.sticker?.file_id;

  // 記錄到 DO 會話
  await session.fetch("https://session/chunk", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ index, fileId, filename, totalSize, chunkSize, totalChunks }),
  });

  return json({ code: 1, message: "/d/" + fileId, uploadId, index });
}

async function handleDownload(request: Request, env: Env, fileId: string): Promise<Response> {
  // 先抓部分 bytes 判斷是否索引檔
  const fileUrl = await getFileUrl(env, fileId);
  if (!fileUrl) return new Response("file not found", { status: 404 });

  const rangeReq = new Request(fileUrl, { headers: { Range: "bytes=0-2047" } });
  let head = await fetch(rangeReq);
  if (!head.ok) head = await fetch(fileUrl); // 後備方案

  // 取前 2KB 判斷
  const headBuf = new Uint8Array(await head.arrayBuffer());
  const isIndex = textStartsWith(headBuf, "tgstate-blob");

  if (!isIndex) {
    // 直通 + Range 轉發
    const reqHeaders = new Headers();
    const reqRange = request.headers.get("Range");
    if (reqRange) reqHeaders.set("Range", reqRange);
    const tgResp = await fetch(new Request(fileUrl, { headers: reqHeaders }));
    // 將 TG 回應轉發（保留重要頭）
    const hdr = new Headers(tgResp.headers);
    hdr.set("Access-Control-Expose-Headers", "Content-Length,Content-Range,Accept-Ranges,Content-Type,Content-Disposition");
    return new Response(tgResp.body, { status: tgResp.status, headers: hdr });
  }

  // 下載完整索引文本
  const fullTextResp = await fetch(fileUrl);
  if (!fullTextResp.ok) return new Response("failed to fetch index", { status: 502 });
  const indexText = await fullTextResp.text();
  const lines = indexText.split("\n").map((x) => x.trim()).filter(Boolean);
  // lines[0] = tgstate-blob
  let i = 1;
  const filename = lines[i++] || "file.bin";
  let totalSize = 0;
  let chunkSize = 0;
  // 可能有 size 行
  if (lines[i]?.startsWith("size")) {
    totalSize = Number(lines[i++].slice("size".length));
  }
  if (lines[i]?.startsWith("chunk")) {
    chunkSize = Number(lines[i++].slice("chunk".length));
  }
  const chunkIds = lines.slice(i);
  if (!totalSize || !chunkSize || chunkIds.length === 0) {
    // 回退為無 Range 串流（仍可下載）
    return streamAllChunks(env, chunkIds, filename);
  }

  const reqRange = parseRange(request.headers.get("Range"), totalSize);
  if (!reqRange) {
    return streamAllChunks(env, chunkIds, filename, totalSize);
  }

  const { start, end } = reqRange;
  const length = end - start + 1;
  // 計算起迄位於哪些分片
  const startChunk = Math.floor(start / chunkSize);
  const endChunk = Math.floor(end / chunkSize);
  const parts: { id: string; start: number; end: number }[] = [];
  for (let ci = startChunk; ci <= endChunk; ci++) {
    const id = chunkIds[ci];
    const chunkStartInFile = ci * chunkSize;
    const segmentStart = ci === startChunk ? start - chunkStartInFile : 0;
    const lastChunkSize = ci === chunkIds.length - 1 ? (totalSize - chunkSize * (chunkIds.length - 1)) : chunkSize;
    const segmentEnd = ci === endChunk ? (end - chunkStartInFile) : (lastChunkSize - 1);
    parts.push({ id, start: segmentStart, end: segmentEnd });
  }

  // 串流組裝多段
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      for (const p of parts) {
        const u = await getFileUrl(env, p.id);
        if (!u) throw new Error("chunk url missing");
        const resp = await fetch(new Request(u, { headers: { Range: `bytes=${p.start}-${p.end}` } }));
        if (!resp.ok) throw new Error("downstream error");
        const reader = resp.body!.getReader();
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) controller.enqueue(value);
        }
      }
      controller.close();
    },
  });

  const headers = new Headers({
    "content-type": "application/octet-stream",
    "content-disposition": `inline; filename="${encodeURIComponent(filename)}"`,
    "accept-ranges": "bytes",
    "content-range": `bytes ${start}-${end}/${totalSize}`,
    "content-length": String(length),
  });
  return new Response(stream, { status: 206, headers });
}

async function streamAllChunks(env: Env, chunkIds: string[], filename: string, totalSize?: number): Promise<Response> {
  const headers = new Headers({
    "content-type": "application/octet-stream",
    "content-disposition": `inline; filename="${encodeURIComponent(filename)}"`,
  });
  if (totalSize) headers.set("content-length", String(totalSize));

  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      for (const id of chunkIds) {
        const u = await getFileUrl(env, id);
        if (!u) throw new Error("chunk url missing");
        const resp = await fetch(u);
        if (!resp.ok) throw new Error("downstream error");
        const reader = resp.body!.getReader();
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) controller.enqueue(value);
        }
      }
      controller.close();
    },
  });

  return new Response(stream, { status: 200, headers });
}

function passwordPage(): Response {
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>tgstate password</title></head><body>
  <form method="post"><input type="password" name="p" placeholder="password"><button type="submit">OK</button></form>
  </body></html>`;
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8" } });
}


export interface Env {
  TG_TOKEN: string;
  TG_TARGET: string;
  TG_CACHE: KVNamespace;
}

export type TelegramSendResult = {
  ok: boolean;
  result?: any;
  description?: string;
};

export async function sendDocument(env: Env, blob: Blob, filename: string): Promise<TelegramSendResult> {
  const url = `https://api.telegram.org/bot${env.TG_TOKEN}/sendDocument`;
  const form = new FormData();
  form.set("chat_id", env.TG_TARGET);
  form.set("document", new File([blob], filename, { type: blob.type || "application/octet-stream" }));

  const resp = await fetch(url, { method: "POST", body: form });
  const data = (await resp.json()) as TelegramSendResult;
  return data;
}

export async function getFileUrl(env: Env, fileId: string): Promise<string | null> {
  const cacheKey = `fileurl:${fileId}`;
  const cached = await env.TG_CACHE.get(cacheKey);
  if (cached) return cached;

  const url = `https://api.telegram.org/bot${env.TG_TOKEN}/getFile?file_id=${encodeURIComponent(fileId)}`;
  const resp = await fetch(url);
  if (!resp.ok) return null;
  const data = (await resp.json()) as { ok: boolean; result?: { file_path: string } };
  if (!data.ok || !data.result?.file_path) return null;
  const fileUrl = `https://api.telegram.org/file/bot${env.TG_TOKEN}/${data.result.file_path}`;
  // Telegram file links通常長時效，這裡設一個保守TTL（6小時）
  await env.TG_CACHE.put(cacheKey, fileUrl, { expirationTtl: 6 * 60 * 60 });
  return fileUrl;
}

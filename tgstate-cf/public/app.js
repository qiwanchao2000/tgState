const logEl = document.getElementById("log");
const fileEl = document.getElementById("file");
const startBtn = document.getElementById("start");
const chunkMBEl = document.getElementById("chunkMB");
const concurrencyEl = document.getElementById("concurrency");
const passEl = document.getElementById("pass");

function log(msg, cls = "") {
  const div = document.createElement("div");
  div.textContent = msg;
  if (cls) div.className = cls;
  logEl.appendChild(div);
}

function saveProgress(uploadId, totalChunks, doneSet) {
  const key = `tgstatecf:${uploadId}`;
  const data = { totalChunks, done: Array.from(doneSet) };
  localStorage.setItem(key, JSON.stringify(data));
}

function loadProgress(uploadId) {
  const key = `tgstatecf:${uploadId}`;
  const s = localStorage.getItem(key);
  if (!s) return null;
  try { return JSON.parse(s); } catch { return null; }
}

function eraseProgress(uploadId) {
  localStorage.removeItem(`tgstatecf:${uploadId}`);
}

async function postChunk(uploadId, index, file, offset, size, filename, totalChunks, chunkSize) {
  const url = new URL(location.origin + "/api");
  url.searchParams.set("uploadId", uploadId);
  url.searchParams.set("index", String(index));
  url.searchParams.set("filename", filename);
  url.searchParams.set("totalSize", String(file.size));
  url.searchParams.set("totalChunks", String(totalChunks));
  url.searchParams.set("chunkSize", String(chunkSize));
  const pass = passEl.value.trim();
  if (pass) url.searchParams.set("pass", pass);

  const blob = file.slice(offset, offset + size);
  const resp = await fetch(url, {
    method: "POST",
    headers: { "content-length": String(blob.size) },
    body: blob,
  });
  if (!resp.ok) throw new Error(`chunk ${index} http ${resp.status}`);
  const data = await resp.json();
  if (data.code !== 1) throw new Error(`chunk ${index} failed: ${data.message}`);
  return data;
}

async function finalize(uploadId, filename, totalSize, chunkSize) {
  const url = new URL(location.origin + "/api");
  url.searchParams.set("uploadId", uploadId);
  url.searchParams.set("final", "1");
  url.searchParams.set("filename", filename);
  url.searchParams.set("totalSize", String(totalSize));
  url.searchParams.set("chunkSize", String(chunkSize));
  const pass = passEl.value.trim();
  if (pass) url.searchParams.set("pass", pass);
  const resp = await fetch(url, { method: "POST", headers: { "content-length": "0" }, body: new Blob([]) });
  if (!resp.ok) throw new Error(`finalize http ${resp.status}`);
  const data = await resp.json();
  if (data.code !== 1) throw new Error(`finalize failed: ${data.message}`);
  return data;
}

async function uploadFile(file, chunkMB, concurrency) {
  const filename = file.name || "blob.bin";
  const chunkSize = Math.min(Math.max(chunkMB, 1), 100) * 1024 * 1024;
  const totalChunks = Math.ceil(file.size / chunkSize);
  // 優先沿用同名檔案的既有 uploadId（若存在），支援重載續傳
  let uploadId = localStorage.getItem(`tgstatecf:last:${filename}`) || crypto.randomUUID();
  localStorage.setItem(`tgstatecf:last:${filename}`, uploadId);
  log(`開始上傳: ${filename} (${file.size} bytes), 分片 ${totalChunks}×${chunkSize}`);

  const progress = loadProgress(uploadId) || { totalChunks, done: [] };
  const doneSet = new Set(progress.done);

  // 試圖從伺服器同步狀態（Durable Object）
  try {
    const u = new URL(location.origin + "/api/status");
    u.searchParams.set("uploadId", uploadId);
    const s = await fetch(u);
    if (s.ok) {
      const j = await s.json();
      if (j.ok && j.state && Array.isArray(j.state.chunkFileIds)) {
        j.state.chunkFileIds.forEach((id, idx) => { if (id) doneSet.add(idx); });
        saveProgress(uploadId, totalChunks, doneSet);
        log(`已同步伺服器狀態：${doneSet.size}/${totalChunks}`);
      }
    }
  } catch {}

  let inFlight = 0;
  let nextIndex = 0;
  let error = null;

  const schedule = async () => {
    if (error) return;
    while (inFlight < concurrency && nextIndex < totalChunks) {
      const idx = nextIndex++;
      if (doneSet.has(idx)) continue;
      const offset = idx * chunkSize;
      const size = Math.min(chunkSize, file.size - offset);
      inFlight++;
      (async () => {
        const retry = async (attempt = 0) => {
          try {
            await postChunk(uploadId, idx, file, offset, size, filename, totalChunks, chunkSize);
            doneSet.add(idx);
            saveProgress(uploadId, totalChunks, doneSet);
            log(`✔ 分片 ${idx + 1}/${totalChunks} 已上傳`, "success");
          } catch (e) {
            if (attempt < 5) {
              const wait = Math.min(30000, 1000 * Math.pow(2, attempt));
              log(`× 分片 ${idx} 失敗，${wait}ms 後重試: ${e.message}`, "error");
              await new Promise((r) => setTimeout(r, wait));
              return retry(attempt + 1);
            }
            throw e;
          }
        };
        try {
          await retry();
        } catch (e) {
          error = e;
        } finally {
          inFlight--;
          schedule();
        }
      })();
    }
  };

  schedule();
  // 等待所有分片完成
  while (!error && (doneSet.size < totalChunks || inFlight > 0)) {
    await new Promise((r) => setTimeout(r, 200));
  }

  if (error) throw error;
  log("所有分片已完成，提交索引...");
  const fin = await finalize(uploadId, filename, file.size, chunkSize);
  eraseProgress(uploadId);
  localStorage.removeItem(`tgstatecf:last:${filename}`);
  const link = (fin.url && fin.url.length) ? fin.url : location.origin + fin.message;
  log(`完成：${link}`, "success");
}

startBtn.addEventListener("click", async () => {
  const files = fileEl.files;
  if (!files || files.length === 0) return alert("請先選擇檔案");
  const chunkMB = Number(chunkMBEl.value || 64);
  const concurrency = Number(concurrencyEl.value || 3);
  for (const file of files) {
    try {
      await uploadFile(file, chunkMB, concurrency);
    } catch (e) {
      log(`上傳失敗：${e.message}`, "error");
    }
  }
});

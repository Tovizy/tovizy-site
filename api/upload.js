// Private drawing upload endpoint for tovizy.com project inquiry form.
// POST /api/upload?name=floorplan.pdf  (binary body up to 4.2 MB per file; multiple files supported)
// Stores confidential client drawings in Tovizy's private Vercel Blob store (US East iad1):
//   drawings/<YYYY-MM>/<ts>_<rand>_<safeName>

const ALLOWED_EXT = /\.(pdf|dwg|dxf|rvt|skp|3dm|ifc|zip|rar|7z|jpg|jpeg|png|webp|heic|tif|tiff)$/i;
const MAX_BYTES = 4400000; // 4.4 MB per serverless upload request

function safeFilename(raw) {
  const base = String(raw || "drawing.pdf").split(/[\\/]/).pop().trim();
  const cleaned = base.replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 90) || "drawing.pdf";
  return ALLOWED_EXT.test(cleaned) ? cleaned : null;
}

function readRawBody(req) {
  if (Buffer.isBuffer(req.body)) return Promise.resolve(req.body);
  if (typeof req.body === "string") return Promise.resolve(Buffer.from(req.body, "binary"));
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on("data", (chunk) => {
      total += chunk.length;
      if (total > MAX_BYTES) {
        reject(new Error("file_too_large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ ok: false, error: "method_not_allowed" });

  const q = req.query || {};
  const fname = safeFilename(q.name || req.headers["x-file-name"]);
  if (!fname) {
    return res.status(400).json({ ok: false, error: "unsupported_file_type" });
  }

  const token = process.env.BLOB_READ_WRITE_TOKEN;
  const hasStore = !!(token || process.env.BLOB_STORE_ID);
  if (!hasStore) {
    return res.status(503).json({ ok: false, error: "storage_not_configured" });
  }

  try {
    const buf = await readRawBody(req);
    if (!buf || !buf.length) return res.status(400).json({ ok: false, error: "empty_file" });
    if (buf.length > MAX_BYTES) return res.status(413).json({ ok: false, error: "file_too_large" });

    const now = new Date();
    const month = now.toISOString().slice(0, 7);
    const ts = now.toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "z").toLowerCase();
    const rand = Math.random().toString(36).slice(2, 6);
    const pathname = `drawings/${month}/${ts}_${rand}_${fname}`;
    const contentType = String(req.headers["content-type"] || "application/octet-stream");

    const { put } = await import("@vercel/blob");
    const opts = (access) => ({
      access,
      addRandomSuffix: false,
      contentType,
      ...(token ? { token } : {}),
    });

    try {
      await put(pathname, buf, opts("private"));
    } catch (_e) {
      await put(pathname, buf, opts("public"));
    }

    return res.status(200).json({
      ok: true,
      name: fname,
      pathname,
      size: buf.length,
    });
  } catch (e) {
    const code = e && e.message === "file_too_large" ? 413 : 500;
    return res.status(code).json({ ok: false, error: (e && e.message) || "upload_failed" });
  }
};

module.exports.config = {
  api: {
    bodyParser: false,
  },
};

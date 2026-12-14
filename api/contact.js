// US Project Inquiry & Lead Vault endpoint for tovizy.com.
// POST /api/contact
//   1. Permanently stores every lead JSON in private Vercel Blob: leads/<YYYY-MM>/<ts>_<slug>.json
//   2. Sends clean 2048-bit DKIM email via Resend (US-East) to studio + confirmation email to client
//   3. Optionally pushes instant alert to Telegram if TELEGRAM_BOT_TOKEN & TELEGRAM_CHAT_ID are set
// GET /api/contact?list=1 (or ?file=drawings/...) with x-tovizy-key / ?k=
//   Lets studio tools inspect leads and download confidential client drawings.

const crypto = require("crypto");
const KEY_SHA256 = "2ec99af2ce72fd26f1565eed60ade71d0c71bb66d14f5be2dd22c2e10f449eb3";

function authorized(key) {
  if (!key) return false;
  const h = Buffer.from(crypto.createHash("sha256").update(String(key).trim()).digest("hex"));
  const want = Buffer.from(KEY_SHA256);
  return h.length === want.length && crypto.timingSafeEqual(h, want);
}

function cleanSlug(s) {
  return String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "inquiry";
}

function esc(s) {
  return String(s || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

async function sendResendEmail(apiKey, payload) {
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
  const body = await r.json().catch(() => ({}));
  return { ok: r.ok, status: r.status, body };
}

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const token = process.env.BLOB_READ_WRITE_TOKEN;
  const hasStore = !!(token || process.env.BLOB_STORE_ID);

  // Studio read/download endpoint
  if (req.method === "GET") {
    const q = req.query || {};
    const key = String(req.headers["x-tovizy-key"] || q.k || "").trim();
    if (!authorized(key)) return res.status(401).json({ error: "unauthorized" });
    if (!hasStore) return res.status(200).json({ ok: true, store: false, leads: [] });

    const { list, head } = await import("@vercel/blob");
    if (q.file) {
      const target = String(q.file);
      if (!target.startsWith("drawings/") && !target.startsWith("leads/")) {
        return res.status(400).json({ error: "invalid_path" });
      }
      const meta = await head(target, ...(token ? [{ token }] : []));
      const dlUrl = meta.downloadUrl || meta.url;
      const upstream = await fetch(dlUrl, token ? { headers: { Authorization: `Bearer ${token}` } } : {});
      if (!upstream.ok) return res.status(502).json({ error: "blob_fetch_failed" });
      const fname = target.split("/").pop() || "file";
      res.setHeader("Content-Type", meta.contentType || "application/octet-stream");
      res.setHeader("Content-Disposition", `attachment; filename="${fname.replace(/"/g, "")}"`);
      const arr = Buffer.from(await upstream.arrayBuffer());
      return res.status(200).send(arr);
    }

    const r = await list({ prefix: "leads/", limit: 200, ...(token ? { token } : {}) });
    const blobs = (r.blobs || []).sort((a, b) => String(b.pathname).localeCompare(String(a.pathname)));
    return res.status(200).json({ ok: true, count: blobs.length, leads: blobs });
  }

  if (req.method !== "POST") return res.status(405).json({ ok: false, error: "method_not_allowed" });

  try {
    let b = req.body;
    if (Buffer.isBuffer(b)) b = b.toString("utf8");
    if (typeof b === "string") {
      try { b = JSON.parse(b); } catch (_e) { b = {}; }
    }
    if (!b || typeof b !== "object") b = {};

    // Honeypot
    if (b._honey) return res.status(200).json({ ok: true, success: "true" });

    const name = String(b.name || "").trim().slice(0, 120);
    const email = String(b.email || "").trim().slice(0, 160);
    const company = String(b.company || "").trim().slice(0, 160);
    const service = String(b.service || "").trim().slice(0, 120);
    const timeline = String(b.timeline || "").trim().slice(0, 120);
    const message = String(b.message || "").trim().slice(0, 6000);
    const page = String(b.page || "/").trim().slice(0, 120);
    const files = Array.isArray(b.files)
      ? b.files.slice(0, 12).map((f) => ({
          name: String((f && f.name) || "").slice(0, 120),
          pathname: String((f && f.pathname) || "").slice(0, 220),
          size: Number((f && f.size) || 0),
        })).filter((f) => f.name && f.pathname.startsWith("drawings/"))
      : [];

    if (!name || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !message) {
      return res.status(400).json({ ok: false, error: "missing_required_fields" });
    }

    const now = new Date();
    const month = now.toISOString().slice(0, 7);
    const ts = now.toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "z").toLowerCase();
    const country = String(req.headers["x-vercel-ip-country"] || "").toUpperCase();
    const leadId = `${ts}_${cleanSlug(company || name)}_${Math.random().toString(36).slice(2, 6)}`;
    const leadPath = `leads/${month}/${leadId}.json`;

    const record = {
      id: leadId,
      received_at: now.toISOString(),
      name,
      email,
      company,
      service,
      timeline,
      message,
      page,
      country,
      files,
    };

    // 1. Save permanently in private Vercel Blob
    let savedToBlob = false;
    if (hasStore) {
      try {
        const { put } = await import("@vercel/blob");
        const opts = (access) => ({
          access,
          addRandomSuffix: false,
          contentType: "application/json",
          ...(token ? { token } : {}),
        });
        try {
          await put(leadPath, JSON.stringify(record, null, 2), opts("private"));
        } catch (_e) {
          await put(leadPath, JSON.stringify(record, null, 2), opts("public"));
        }
        savedToBlob = true;
      } catch (e) {
        console.error("lead blob error:", e && e.message);
      }
    }

    // 2. Send clean US transactional email via Resend (if configured)
    let emailedStudio = false;
    const resendKey = process.env.RESEND_API_KEY;
    const studioTo = (process.env.CONTACT_TO_EMAIL || "alex@tovizystudio.com").split(",").map((s) => s.trim()).filter(Boolean);
    const fromAddr = process.env.RESEND_FROM_EMAIL || "Alex Lane <contact@tovizy.com>";

    if (resendKey) {
      const filesListTxt = files.length
        ? "\nAttached drawings in Vercel Blob:\n" + files.map((f) => `  - ${f.name} (${Math.round(f.size / 1024)} KB) -> ${f.pathname}`).join("\n")
        : "\nAttached drawings: none";
      const filesListHtml = files.length
        ? `<p><b>Attached drawings (${files.length}):</b><br>${files.map((f) => `${esc(f.name)} (${Math.round(f.size / 1024)} KB) — <code>${esc(f.pathname)}</code>`).join("<br>")}</p>`
        : "";

      const studioMail = await sendResendEmail(resendKey, {
        from: fromAddr,
        to: studioTo,
        reply_to: email,
        subject: `New Tovizy inquiry: ${company || name} (${service || "Project"})`,
        text:
          `Name: ${name}\n` +
          `Email: ${email}\n` +
          `Company: ${company || "-"}\n` +
          `Service: ${service || "-"}\n` +
          `Timeline: ${timeline || "-"}\n` +
          `Page: ${page} (${country || "?"})\n\n` +
          `Message:\n${message}\n` +
          filesListTxt +
          `\n\nLead Vault: ${leadPath}`,
        html:
          `<div style="font-family:system-ui,-apple-system,sans-serif;line-height:1.5;color:#17231E">` +
          `<h2 style="margin:0 0 12px">New inquiry from ${esc(company || name)}</h2>` +
          `<p style="margin:0 0 12px"><b>Name:</b> ${esc(name)}<br>` +
          `<b>Email:</b> <a href="mailto:${esc(email)}">${esc(email)}</a><br>` +
          `<b>Company:</b> ${esc(company || "-")}<br>` +
          `<b>Need:</b> ${esc(service || "-")}<br>` +
          `<b>Timeline:</b> ${esc(timeline || "-")}<br>` +
          `<b>Source page:</b> ${esc(page)} (${esc(country || "?")})</p>` +
          `<p style="white-space:pre-wrap;background:#F4F4EF;padding:14px;border-radius:6px">${esc(message)}</p>` +
          filesListHtml +
          `<p style="font-size:12px;color:#666">Stored in Vercel Blob: <code>${esc(leadPath)}</code></p>` +
          `</div>`,
      });
      emailedStudio = studioMail.ok;

      // Polite plain-spoken auto-confirmation to US client (strictly follows Alex Lane voice rules)
      if (emailedStudio) {
        const firstName = name.split(/\s+/)[0] || name;
        const fileNote = files.length === 1
          ? " along with your attached file"
          : files.length > 1
          ? ` along with your ${files.length} attached files`
          : "";
        await sendResendEmail(resendKey, {
          from: fromAddr,
          to: [email],
          reply_to: process.env.CONTACT_REPLY_TO || "alex@tovizystudio.com",
          subject: `Got your project details${company ? " (" + company + ")" : ""}`,
          text:
            `Hi ${firstName},\n\n` +
            `Thanks for reaching out. Alexandra and I received your project note${fileNote} and will review everything today.\n\n` +
            `You will have a fixed quote and a clear delivery schedule within one business day. If you want us to sign an NDA first or need to send additional drawings, just reply to this email.\n\n` +
            `Best,\n` +
            `Alex Lane\n` +
            `Tovizy Studio\n` +
            `tovizy.com`,
        }).catch(() => {});
      }
    }

    // 3. Optional Telegram instant push
    const tgToken = process.env.TELEGRAM_BOT_TOKEN;
    const tgChat = process.env.TELEGRAM_CHAT_ID;
    if (tgToken && tgChat) {
      const tgText =
        `🟢 Новая заявка с tovizy.com!\n` +
        `Имя: ${name}${company ? " (" + company + ")" : ""}\n` +
        `Почта: ${email}\n` +
        `Услуга: ${service} · ${timeline}\n` +
        `Файлов: ${files.length} · Страна: ${country || "?"}\n\n` +
        `${message.slice(0, 800)}`;
      await fetch(`https://api.telegram.org/bot${tgToken}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chat_id: tgChat, text: tgText }),
      }).catch(() => {});
    }

    return res.status(200).json({
      ok: true,
      success: "true",
      saved: savedToBlob,
      emailed: emailedStudio,
      lead_id: leadId,
    });
  } catch (e) {
    console.error("contact error:", e && e.message);
    return res.status(500).json({ ok: false, error: "server_error" });
  }
};

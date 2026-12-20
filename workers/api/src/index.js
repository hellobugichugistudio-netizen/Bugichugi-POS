const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers },
  });

const bytesToBase64Url = (bytes) => {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
};

const base64UrlToBytes = (value) => {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(normalized);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
};

const sha256 = async (value) => {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return bytesToBase64Url(new Uint8Array(digest));
};

const passwordHash = async (password, salt = crypto.getRandomValues(new Uint8Array(16)), iterations = 120000) => {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, key, 256);
  return `pbkdf2$${iterations}$${bytesToBase64Url(salt)}$${bytesToBase64Url(new Uint8Array(bits))}`;
};

const verifyPassword = async (password, encoded) => {
  const [scheme, iterationsText, saltText, expectedText] = String(encoded || "").split("$");
  if (scheme !== "pbkdf2" || !iterationsText || !saltText || !expectedText) return false;
  const actual = await passwordHash(password, base64UrlToBytes(saltText), Number(iterationsText));
  return actual === encoded;
};

const makeId = () => crypto.randomUUID();
const makeToken = () => bytesToBase64Url(crypto.getRandomValues(new Uint8Array(32)));

const getCorsHeaders = (request, env) => {
  const origin = request.headers.get("Origin");
  const allowed = String(env.ALLOWED_ORIGINS || "https://bugichugi-pos-preview.pages.dev")
    .split(",").map((value) => value.trim()).filter(Boolean);
  if (!origin || !allowed.includes(origin)) return {};
  return {
    "access-control-allow-origin": origin,
    "access-control-allow-methods": "GET,POST,PUT,DELETE,OPTIONS",
    "access-control-allow-headers": "content-type,authorization,x-business-id",
    "access-control-max-age": "86400",
    "vary": "Origin",
  };
};

const respond = (request, env, data, status = 200) => json(data, status, getCorsHeaders(request, env));

const readJson = async (request) => {
  try { return await request.json(); } catch { return null; }
};

const authenticate = async (request, env) => {
  const authorization = request.headers.get("Authorization") || "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7).trim() : "";
  if (!token) return null;
  const tokenHash = await sha256(token);
  const session = await env.DB.prepare(
    `SELECT s.user_id, s.expires_at, u.email, u.display_name
     FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.revoked_at IS NULL AND u.status = 'active'`
  ).bind(tokenHash).first();
  if (!session || Date.parse(session.expires_at) <= Date.now()) return null;

  const memberships = await env.DB.prepare(
    `SELECT m.business_id, m.role, b.name AS business_name, b.currency, b.timezone
     FROM memberships m JOIN businesses b ON b.id = m.business_id
     WHERE m.user_id = ? ORDER BY m.created_at ASC`
  ).bind(session.user_id).all();

  const requestedBusinessId = request.headers.get("x-business-id");
  const membership = (memberships.results || []).find((item) =>
    requestedBusinessId ? item.business_id === requestedBusinessId : true
  );
  if (!membership) return null;
  return { ...session, ...membership, memberships: memberships.results || [], tokenHash };
};

const requireAuth = async (request, env) => {
  const actor = await authenticate(request, env);
  return actor;
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, "") || "/";
    const cors = getCorsHeaders(request, env);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors });
    }

    try {
      if (request.method === "GET" && path === "/health") {
        const check = await env.DB.prepare("SELECT 1 AS ok").first();
        return respond(request, env, { ok: check?.ok === 1, service: "bugichugi-pos-api", database: "d1" });
      }

      if (request.method === "POST" && path === "/api/auth/register") {
        if (env.ALLOW_PUBLIC_REGISTRATION !== "true") {
          return respond(request, env, { error: "Registration is temporarily closed while staging setup is in progress." }, 403);
        }
        const body = await readJson(request);
        const email = String(body?.email || "").trim().toLowerCase();
        const password = String(body?.password || "");
        const displayName = String(body?.displayName || "").trim();
        const businessName = String(body?.businessName || "").trim();
        const businessType = String(body?.businessType || "general").trim();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 10 || !displayName || !businessName) {
          return respond(request, env, { error: "Valid email, 10-character password, name and business name are required." }, 400);
        }
        const existing = await env.DB.prepare("SELECT id FROM users WHERE email = ?").bind(email).first();
        if (existing) return respond(request, env, { error: "An account with this email already exists." }, 409);

        const userId = makeId();
        const businessId = makeId();
        const token = makeToken();
        const tokenHash = await sha256(token);
        const encodedPassword = await passwordHash(password);
        const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();

        await env.DB.batch([
          env.DB.prepare("INSERT INTO users (id,email,password_hash,display_name) VALUES (?,?,?,?)")
            .bind(userId, email, encodedPassword, displayName),
          env.DB.prepare("INSERT INTO businesses (id,name,business_type,owner_user_id) VALUES (?,?,?,?)")
            .bind(businessId, businessName, businessType, userId),
          env.DB.prepare("INSERT INTO memberships (business_id,user_id,role) VALUES (?,?, 'owner')")
            .bind(businessId, userId),
          env.DB.prepare("INSERT INTO sessions (token_hash,user_id,expires_at) VALUES (?,?,?)")
            .bind(tokenHash, userId, expiresAt),
        ]);

        return respond(request, env, {
          token,
          expiresAt,
          user: { id: userId, email, displayName },
          business: { id: businessId, name: businessName, role: "owner", currency: "BDT", timezone: "Asia/Dhaka" },
        }, 201);
      }

      if (request.method === "POST" && path === "/api/auth/login") {
        const body = await readJson(request);
        const email = String(body?.email || "").trim().toLowerCase();
        const password = String(body?.password || "");
        const user = await env.DB.prepare(
          "SELECT id,email,password_hash,display_name,status FROM users WHERE email = ?"
        ).bind(email).first();
        if (!user || user.status !== "active" || !(await verifyPassword(password, user.password_hash))) {
          return respond(request, env, { error: "Email or password is incorrect." }, 401);
        }

        const memberships = await env.DB.prepare(
          `SELECT m.business_id, m.role, b.name AS business_name, b.currency, b.timezone
           FROM memberships m JOIN businesses b ON b.id = m.business_id
           WHERE m.user_id = ? ORDER BY m.created_at ASC`
        ).bind(user.id).all();
        if (!memberships.results?.length) return respond(request, env, { error: "No business workspace is assigned." }, 403);

        const token = makeToken();
        const tokenHash = await sha256(token);
        const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
        await env.DB.prepare("INSERT INTO sessions (token_hash,user_id,expires_at) VALUES (?,?,?)")
          .bind(tokenHash, user.id, expiresAt).run();
        const business = memberships.results[0];
        return respond(request, env, {
          token, expiresAt,
          user: { id: user.id, email: user.email, displayName: user.display_name },
          business: { id: business.business_id, name: business.business_name, role: business.role, currency: business.currency, timezone: business.timezone },
          businesses: memberships.results.map((item) => ({ id: item.business_id, name: item.business_name, role: item.role })),
        });
      }

      if (path.startsWith("/api/")) {
        const actor = await requireAuth(request, env);
        if (!actor) return respond(request, env, { error: "Authentication required." }, 401);

        if (request.method === "GET" && path === "/api/auth/me") {
          return respond(request, env, {
            user: { id: actor.user_id, email: actor.email, displayName: actor.display_name },
            business: { id: actor.business_id, name: actor.business_name, role: actor.role, currency: actor.currency, timezone: actor.timezone },
            businesses: actor.memberships.map((item) => ({ id: item.business_id, name: item.business_name, role: item.role })),
          });
        }

        if (request.method === "POST" && path === "/api/auth/logout") {
          await env.DB.prepare("UPDATE sessions SET revoked_at = CURRENT_TIMESTAMP WHERE token_hash = ?")
            .bind(actor.tokenHash).run();
          return respond(request, env, { ok: true });
        }

        if (path === "/api/records" && request.method === "GET") {
          const type = String(url.searchParams.get("type") || "").trim();
          if (!type) return respond(request, env, { error: "Record type is required." }, 400);
          const rows = await env.DB.prepare(
            "SELECT id,data_json,version,created_at,updated_at FROM business_records WHERE business_id = ? AND record_type = ? ORDER BY updated_at DESC LIMIT 500"
          ).bind(actor.business_id, type).all();
          return respond(request, env, { records: (rows.results || []).map((row) => ({ ...row, data: JSON.parse(row.data_json) })) });
        }

        if (path === "/api/records" && request.method === "PUT") {
          const body = await readJson(request);
          const type = String(body?.type || "").trim();
          const id = String(body?.id || "").trim();
          if (!type || !id || !body?.data || typeof body.data !== "object") {
            return respond(request, env, { error: "type, id and data are required." }, 400);
          }
          const dataJson = JSON.stringify(body.data);
          await env.DB.prepare(
            `INSERT INTO business_records (id,business_id,record_type,data_json)
             VALUES (?,?,?,?)
             ON CONFLICT (business_id,record_type,id) DO UPDATE SET
               data_json=excluded.data_json, version=business_records.version+1, updated_at=CURRENT_TIMESTAMP`
          ).bind(id, actor.business_id, type, dataJson).run();
          return respond(request, env, { ok: true, id });
        }

        if (path === "/api/records" && request.method === "DELETE") {
          const type = String(url.searchParams.get("type") || "").trim();
          const id = String(url.searchParams.get("id") || "").trim();
          if (!type || !id) return respond(request, env, { error: "type and id are required." }, 400);
          await env.DB.prepare("DELETE FROM business_records WHERE business_id = ? AND record_type = ? AND id = ?")
            .bind(actor.business_id, type, id).run();
          return respond(request, env, { ok: true });
        }
      }

      return respond(request, env, { error: "Not found." }, 404);
    } catch (error) {
      return respond(request, env, { error: "Internal server error.", requestId: crypto.randomUUID() }, 500);
    }
  },
};

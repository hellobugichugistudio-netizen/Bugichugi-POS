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

const RECORD_TYPES = new Set([
  "categories", "products", "tables", "ingredients", "movements", "suppliers",
  "purchaseOrders", "customers", "staff", "expenses", "businessProfiles",
  "businessCategories", "catalogCategories", "catalogItems", "customFieldDefinitions",
  "userPreferences", "discounts", "taxes",
]);
const MANAGER_ROLES = new Set(["owner", "admin", "manager"]);
const isPlainRecord = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const canWriteRecordType = (role, type) =>
  MANAGER_ROLES.has(String(role).toLowerCase()) ||
  (type === "customers" && ["cashier"].includes(String(role).toLowerCase()));

const getCorsHeaders = (request, env) => {
  const origin = request.headers.get("Origin");
  const allowed = String(env.ALLOWED_ORIGINS || "https://bugichugi-pos-preview.pages.dev")
    .split(",").map((value) => value.trim()).filter(Boolean);
  if (!origin || !allowed.includes(origin)) return {};
  return {
    "access-control-allow-origin": origin,
    "access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
    "access-control-allow-headers": "content-type,authorization,x-business-id",
    "access-control-max-age": "86400",
    "vary": "Origin",
  };
};

const respond = (request, env, data, status = 200) => json(data, status, getCorsHeaders(request, env));

const readJson = async (request) => {
  try { return await request.json(); } catch { return null; }
};

const recordAuthAttempt = async (env, key, maximum = 8) => {
  const keyHash = await sha256(key);
  const row = await env.DB.prepare(
    `INSERT INTO auth_rate_limits (key_hash, window_started_at, attempts)
     VALUES (?, CURRENT_TIMESTAMP, 1)
     ON CONFLICT(key_hash) DO UPDATE SET
       attempts = CASE WHEN datetime(auth_rate_limits.window_started_at, '+15 minutes') <= CURRENT_TIMESTAMP THEN 1 ELSE auth_rate_limits.attempts + 1 END,
       window_started_at = CASE WHEN datetime(auth_rate_limits.window_started_at, '+15 minutes') <= CURRENT_TIMESTAMP THEN CURRENT_TIMESTAMP ELSE auth_rate_limits.window_started_at END
     RETURNING attempts`
  ).bind(keyHash).first();
  return Number(row?.attempts || 0) <= maximum;
};

const clearAuthAttempts = async (env, key) => {
  const keyHash = await sha256(key);
  await env.DB.prepare("DELETE FROM auth_rate_limits WHERE key_hash = ?").bind(keyHash).run();
};

const authenticate = async (request, env) => {
  const authorization = request.headers.get("Authorization") || "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7).trim() : "";
  if (!token) return null;
  const tokenHash = await sha256(token);
  const session = await env.DB.prepare(
    `SELECT s.user_id, s.expires_at, u.email, u.display_name, u.phone, u.created_at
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
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 12 || password.length > 128 || !displayName || displayName.length > 100 || !businessName || businessName.length > 120) {
          return respond(request, env, { error: "Valid email, 12-character password, name and business name are required." }, 400);
        }
        const clientIp = request.headers.get("CF-Connecting-IP") || "unknown";
        if (!(await recordAuthAttempt(env, `register:${clientIp}`, 3))) {
          return respond(request, env, { error: "Registration is temporarily rate limited." }, 429);
        }
        const existing = await env.DB.prepare("SELECT id FROM users WHERE email = ?").bind(email).first();
        if (existing) return respond(request, env, { error: "An account with this email already exists." }, 409);

        const userId = makeId();
        const businessId = makeId();
        const token = makeToken();
        const tokenHash = await sha256(token);
        const encodedPassword = await passwordHash(password);
        const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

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
        const clientIp = request.headers.get("CF-Connecting-IP") || "unknown";
        const attemptKey = `login:${clientIp}:${email.slice(0, 254)}`;
        if (!(await recordAuthAttempt(env, `login-ip:${clientIp}`, 30)) || !(await recordAuthAttempt(env, attemptKey, 8))) {
          return respond(request, env, { error: "Too many sign-in attempts. Try again later." }, 429);
        }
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

        await clearAuthAttempts(env, attemptKey);
        const token = makeToken();
        const tokenHash = await sha256(token);
        const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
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

        if (request.method === "POST" && path === "/api/auth/refresh") {
          const token = makeToken();
          const tokenHash = await sha256(token);
          const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
          const result = await env.DB.prepare(
            "UPDATE sessions SET token_hash = ?, expires_at = ?, last_used_at = CURRENT_TIMESTAMP WHERE token_hash = ? AND revoked_at IS NULL"
          ).bind(tokenHash, expiresAt, actor.tokenHash).run();
          if (!result.success || Number(result.meta?.changes || 0) !== 1) return respond(request, env, { error: "Session refresh failed." }, 401);
          return respond(request, env, { token, expiresAt });
        }

                if (request.method === "PATCH" && path === "/api/auth/profile") {
          const body = await readJson(request);
          const displayName = String(body?.displayName || "").trim();
          const phone = String(body?.phone || "").trim();
          if (!displayName || displayName.length > 100 || phone.length > 40) {
            return respond(request, env, { error: "A valid display name and phone number are required." }, 400);
          }
          await env.DB.prepare("UPDATE users SET display_name = ?, phone = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?")
            .bind(displayName, phone, actor.user_id).run();
          return respond(request, env, { ok: true, user: { id: actor.user_id, email: actor.email, displayName, phone } });
        }

        if (request.method === "POST" && path === "/api/auth/password/change") {
          const body = await readJson(request);
          const currentPassword = String(body?.currentPassword || "");
          const newPassword = String(body?.newPassword || "");
          if (newPassword.length < 12 || newPassword.length > 128) return respond(request, env, { error: "New password must be between 12 and 128 characters." }, 400);
          if (!(await recordAuthAttempt(env, `password-change:${actor.user_id}`, 5))) {
            return respond(request, env, { error: "Too many password change attempts. Try again later." }, 429);
          }
          const current = await env.DB.prepare("SELECT password_hash FROM users WHERE id = ? AND status = 'active'").bind(actor.user_id).first();
          if (!current || !(await verifyPassword(currentPassword, current.password_hash))) return respond(request, env, { error: "Current password is incorrect." }, 401);
          const nextHash = await passwordHash(newPassword);
          await env.DB.batch([
            env.DB.prepare("UPDATE users SET password_hash = ?, password_changed_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = ?").bind(nextHash, actor.user_id),
            env.DB.prepare("UPDATE sessions SET revoked_at = CURRENT_TIMESTAMP WHERE user_id = ? AND token_hash != ? AND revoked_at IS NULL").bind(actor.user_id, actor.tokenHash),
          ]);
          return respond(request, env, { ok: true, message: "Password updated. Other sessions have been revoked." });
        }

        if (request.method === "POST" && path === "/api/auth/password/recovery") {
          return respond(request, env, { error: "Password recovery delivery is not configured. Contact the workspace administrator." }, 503);
        }

        if (request.method === "GET" && path === "/api/workspaces") {
          return respond(request, env, {
            workspaces: actor.memberships.map((item) => ({ id: item.business_id, name: item.business_name, role: item.role, currency: item.currency, timezone: item.timezone })),
            activeWorkspaceId: actor.business_id,
          });
        }

        if (request.method === "POST" && path === "/api/workspaces/select") {
          const body = await readJson(request);
          const businessId = String(body?.businessId || "").trim();
          const selected = actor.memberships.find((item) => item.business_id === businessId);
          if (!selected) return respond(request, env, { error: "Workspace not found or access denied." }, 403);
          return respond(request, env, { workspace: { id: selected.business_id, name: selected.business_name, role: selected.role, currency: selected.currency, timezone: selected.timezone } });
        }

        if (request.method === "POST" && path === "/api/workspaces") {
          const body = await readJson(request);
          const name = String(body?.name || "").trim();
          const businessType = String(body?.businessType || "general").trim().slice(0, 60);
          if (!name || name.length > 120) return respond(request, env, { error: "Workspace name must be between 1 and 120 characters." }, 400);
          if (!actor.memberships.some((item) => item.role === "owner" || item.role === "admin")) {
            return respond(request, env, { error: "Only workspace owners or administrators can create another workspace." }, 403);
          }
          const businessId = makeId();
          await env.DB.batch([
            env.DB.prepare("INSERT INTO businesses (id,name,business_type,owner_user_id) VALUES (?,?,?,?)").bind(businessId, name, businessType, actor.user_id),
            env.DB.prepare("INSERT INTO memberships (business_id,user_id,role) VALUES (?,?,'owner')").bind(businessId, actor.user_id),
            env.DB.prepare("INSERT INTO audit_logs (id,business_id,actor_user_id,action,entity_type,entity_id) VALUES (?,?,?,'workspace.created','business',?)").bind(makeId(), businessId, actor.user_id, businessId),
          ]);
          return respond(request, env, { workspace: { id: businessId, name, role: "owner", currency: "BDT", timezone: "Asia/Dhaka" } }, 201);
        }

        if (request.method === "GET" && path === "/api/auth/me") {
          return respond(request, env, {
            user: { id: actor.user_id, email: actor.email, displayName: actor.display_name, phone: actor.phone || "", createdAt: actor.created_at },
            business: { id: actor.business_id, name: actor.business_name, role: actor.role, currency: actor.currency, timezone: actor.timezone },
            businesses: actor.memberships.map((item) => ({ id: item.business_id, name: item.business_name, role: item.role })),
          });
        }

        if (request.method === "POST" && path === "/api/auth/logout") {
          await env.DB.prepare("UPDATE sessions SET revoked_at = CURRENT_TIMESTAMP WHERE token_hash = ?")
            .bind(actor.tokenHash).run();
          return respond(request, env, { ok: true });
        }

        if (request.method === "GET" && path === "/api/pos/bootstrap") {
          const business = await env.DB.prepare(
            `SELECT id,name,business_type,owner_user_id,owner_name,email,phone,industry_id,address,currency,
                    plan_id,billing_cycle,subscription_status,trial_start_date,trial_end_date,renewal_date,
                    vat_rate_bps,service_charge_bps,business_hours,receipt_footer,created_at
             FROM businesses WHERE id = ?`
          ).bind(actor.business_id).first();
          if (!business) return respond(request, env, { error: "Workspace not found." }, 404);

          const recordTypes = ["categories","products","tables","orders","ingredients","movements","suppliers","purchaseOrders","customers","staff","expenses","auditLogs"];
          const placeholders = recordTypes.map(() => "?").join(",");
          const result = await env.DB.prepare(
            `SELECT id,record_type,data_json,updated_at FROM business_records
             WHERE business_id = ? AND record_type IN (${placeholders})
             ORDER BY updated_at DESC LIMIT 6001`
          ).bind(actor.business_id, ...recordTypes).all();

          const grouped = Object.fromEntries(recordTypes.map((type) => [type, []]));
          const truncated = {};
          if ((result.results || []).length > 6000) truncated._total = true;
          for (const row of result.results || []) {
            const bucket = grouped[row.record_type];
            if (!bucket) continue;
            if (bucket.length >= 500) { truncated[row.record_type] = true; continue; }
            let data = {};
            try { data = JSON.parse(row.data_json); } catch { continue; }
            bucket.push({ ...data, id: row.id, tenantId: actor.business_id });
          }

          const ordersResult = await env.DB.prepare(
            `SELECT id,order_number,status,currency,subtotal_minor,discount_minor,tax_minor,total_minor,payload_json,created_at,updated_at
             FROM orders WHERE business_id = ? ORDER BY created_at DESC LIMIT 500`
          ).bind(actor.business_id).all();
          const orderMap = new Map(grouped.orders.map((order) => [order.id, order]));
          for (const row of ordersResult.results || []) {
            let payload = {};
            try { payload = JSON.parse(row.payload_json); } catch { continue; }
            orderMap.set(row.id, {
              ...payload, id: row.id, tenantId: actor.business_id, orderNumber: row.order_number,
              status: row.status, currency: row.currency, subtotalMinor: row.subtotal_minor,
              billDiscountMinor: row.discount_minor, taxMinor: row.tax_minor, totalMinor: row.total_minor,
              createdAt: row.created_at, updatedAt: row.updated_at,
            });
          }

          const tenant = {
            id: business.id, name: business.name, ownerName: business.owner_name || "",
            email: business.email || actor.email, phone: business.phone || "", industryId: business.industry_id || business.business_type,
            address: business.address || "", currency: business.currency, planId: business.plan_id,
            billingCycle: business.billing_cycle, subscriptionStatus: business.subscription_status,
            trialStartDate: business.trial_start_date || "", trialEndDate: business.trial_end_date || "",
            renewalDate: business.renewal_date || "", vatRateBps: Number(business.vat_rate_bps || 0),
            serviceChargeBps: Number(business.service_charge_bps || 0), businessHours: business.business_hours || "",
            receiptFooter: business.receipt_footer || "", createdAt: business.created_at,
          };
          return respond(request, env, {
            tenant, categories: grouped.categories, products: grouped.products, tables: grouped.tables,
            orders: Array.from(orderMap.values()), ingredients: grouped.ingredients, movements: grouped.movements,
            suppliers: grouped.suppliers, purchaseOrders: grouped.purchaseOrders, customers: grouped.customers,
            staff: grouped.staff, expenses: grouped.expenses,
            auditLogs: ["owner","admin"].includes(String(actor.role).toLowerCase()) ? grouped.auditLogs.slice(0,60) : [],
            truncated,
          });
        }

        if (path === "/api/records" && request.method === "GET") {
          const type = String(url.searchParams.get("type") || "").trim();
          if (!RECORD_TYPES.has(type)) return respond(request, env, { error: "Unsupported record type." }, 400);
          if (type === "staff" && !MANAGER_ROLES.has(String(actor.role).toLowerCase())) {
            return respond(request, env, { error: "Insufficient workspace permissions." }, 403);
          }
          const limit = Math.max(1, Math.min(500, Number(url.searchParams.get("limit") || 100)));
          const offset = Math.max(0, Math.min(10000, Number(url.searchParams.get("offset") || 0)));
          const rows = await env.DB.prepare(
            "SELECT id,data_json,version,created_at,updated_at FROM business_records WHERE business_id = ? AND record_type = ? ORDER BY updated_at DESC,id ASC LIMIT ? OFFSET ?"
          ).bind(actor.business_id, type, limit, offset).all();
          return respond(request, env, {
            records: (rows.results || []).map((row) => {
              let data = {};
              try { data = JSON.parse(row.data_json); } catch { data = {}; }
              return { ...data, id: row.id, tenantId: actor.business_id, version: row.version, createdAt: row.created_at, updatedAt: row.updated_at };
            }),
            pagination: { limit, offset, hasMore: (rows.results || []).length === limit },
          });
        }

        if (path === "/api/records" && request.method === "POST") {
          const body = await readJson(request);
          const type = String(body?.type || "").trim();
          const id = String(body?.id || "").trim();
          if (!RECORD_TYPES.has(type)) return respond(request, env, { error: "Unsupported record type." }, 400);
          if (!canWriteRecordType(actor.role, type)) return respond(request, env, { error: "Insufficient workspace permissions." }, 403);
          if (!/^[A-Za-z0-9_-]{1,128}$/.test(id) || !isPlainRecord(body?.data)) {
            return respond(request, env, { error: "A valid record ID and object data are required." }, 400);
          }
          const data = { ...body.data, id, tenantId: actor.business_id };
          const dataJson = JSON.stringify(data);
          if (dataJson.length > 65536) return respond(request, env, { error: "Record payload exceeds the 64 KB limit." }, 413);
          const auditId = makeId();
          const results = await env.DB.batch([
            env.DB.prepare("INSERT INTO business_records (id,business_id,record_type,data_json) VALUES (?,?,?,?)")
              .bind(id, actor.business_id, type, dataJson),
            env.DB.prepare("INSERT INTO audit_logs (id,business_id,actor_user_id,action,entity_type,entity_id,details_json) SELECT ?,?,?, 'record.created',?,?,? WHERE changes() > 0")
              .bind(auditId, actor.business_id, actor.user_id, type, id, JSON.stringify({ recordType: type })),
          ]);
          if (Number(results[0]?.meta?.changes || 0) !== 1) return respond(request, env, { error: "Record creation failed." }, 409);
          return respond(request, env, { ok: true, record: data, version: 1 }, 201);
        }

        if ((path === "/api/records" && (request.method === "PUT" || request.method === "PATCH"))) {
          const body = await readJson(request);
          const type = String(body?.type || "").trim();
          const id = String(body?.id || "").trim();
          const expectedVersion = Number(body?.expectedVersion);
          if (!RECORD_TYPES.has(type)) return respond(request, env, { error: "Unsupported record type." }, 400);
          if (!canWriteRecordType(actor.role, type)) return respond(request, env, { error: "Insufficient workspace permissions." }, 403);
          if (!id || !Number.isSafeInteger(expectedVersion) || expectedVersion < 1 || !isPlainRecord(body?.data)) {
            return respond(request, env, { error: "type, id, expectedVersion and object data are required." }, 400);
          }
          const existing = await env.DB.prepare("SELECT data_json,version FROM business_records WHERE business_id = ? AND record_type = ? AND id = ?")
            .bind(actor.business_id, type, id).first();
          if (!existing) return respond(request, env, { error: "Record not found." }, 404);
          if (Number(existing.version) !== expectedVersion) return respond(request, env, { error: "Record was changed by another request. Refresh before saving." }, 409);
          let previous = {};
          try { previous = JSON.parse(existing.data_json); } catch { return respond(request, env, { error: "Stored record is invalid." }, 500); }
          const data = request.method === "PATCH" ? { ...previous, ...body.data } : { ...body.data };
          data.id = id;
          data.tenantId = actor.business_id;
          const dataJson = JSON.stringify(data);
          if (dataJson.length > 65536) return respond(request, env, { error: "Record payload exceeds the 64 KB limit." }, 413);
          const auditId = makeId();
          const results = await env.DB.batch([
            env.DB.prepare("UPDATE business_records SET data_json = ?, version = version + 1, updated_at = CURRENT_TIMESTAMP WHERE business_id = ? AND record_type = ? AND id = ? AND version = ?")
              .bind(dataJson, actor.business_id, type, id, expectedVersion),
            env.DB.prepare("INSERT INTO audit_logs (id,business_id,actor_user_id,action,entity_type,entity_id,details_json) SELECT ?,?,?, 'record.updated',?,?,? WHERE changes() > 0")
              .bind(auditId, actor.business_id, actor.user_id, type, id, JSON.stringify({ recordType: type, version: expectedVersion + 1 })),
          ]);
          if (Number(results[0]?.meta?.changes || 0) !== 1) return respond(request, env, { error: "Record was changed by another request. Refresh before saving." }, 409);
          return respond(request, env, { ok: true, record: data, version: expectedVersion + 1 });
        }

        if (path === "/api/records" && request.method === "DELETE") {
          const type = String(url.searchParams.get("type") || "").trim();
          const id = String(url.searchParams.get("id") || "").trim();
          const expectedVersion = Number(url.searchParams.get("expectedVersion"));
          if (!RECORD_TYPES.has(type) || !id || !Number.isSafeInteger(expectedVersion) || expectedVersion < 1) {
            return respond(request, env, { error: "type, id and expectedVersion are required." }, 400);
          }
          if (!canWriteRecordType(actor.role, type)) return respond(request, env, { error: "Insufficient workspace permissions." }, 403);
          const auditId = makeId();
          const results = await env.DB.batch([
            env.DB.prepare("DELETE FROM business_records WHERE business_id = ? AND record_type = ? AND id = ? AND version = ?")
              .bind(actor.business_id, type, id, expectedVersion),
            env.DB.prepare("INSERT INTO audit_logs (id,business_id,actor_user_id,action,entity_type,entity_id,details_json) SELECT ?,?,?, 'record.deleted',?,?,? WHERE changes() > 0")
              .bind(auditId, actor.business_id, actor.user_id, type, id, JSON.stringify({ recordType: type, version: expectedVersion })),
          ]);
          if (Number(results[0]?.meta?.changes || 0) !== 1) return respond(request, env, { error: "Record not found or version conflict." }, 409);
          return respond(request, env, { ok: true });
        }

      }

      return respond(request, env, { error: "Not found." }, 404);
    } catch (error) {
      return respond(request, env, { error: "Internal server error.", requestId: crypto.randomUUID() }, 500);
    }
  },
};

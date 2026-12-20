import { convertRecipeQuantityToIngredientUnit, computeRecipeVersion, roundHalfUpMinor, evaluateProductRecipeCost, reconcileOfflineCostSnapshot } from "./recipeCosting.js";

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

const readBusinessRecord = async (env, businessId, type, id) =>
  env.DB.prepare("SELECT id,data_json,version FROM business_records WHERE business_id = ? AND record_type = ? AND id = ?")
    .bind(businessId, type, id).first();

const writeBusinessRecord = async (env, actor, type, id, incoming, mode = "merge") => {
  if (!RECORD_TYPES.has(type) || !isPlainRecord(incoming)) return { error: "invalid" };
  const existing = await readBusinessRecord(env, actor.business_id, type, id);
  if (mode === "create" && existing) return { error: "conflict" };
  if (mode === "update" && !existing) return { error: "not_found" };
  const shouldInsert = mode === "create" || (mode === "upsert" && !existing);
  let previous = {};
  if (existing) {
    try { previous = JSON.parse(existing.data_json); } catch { return { error: "corrupt" }; }
  }
  const data = mode === "replace" ? { ...incoming } : { ...previous, ...incoming };
  data.id = id;
  data.tenantId = actor.business_id;
  const dataJson = JSON.stringify(data);
  if (dataJson.length > 65536) return { error: "too_large" };
  const auditId = makeId();
  let results;
  try {
    if (shouldInsert) {
      results = await env.DB.batch([
        env.DB.prepare("INSERT INTO business_records (id,business_id,record_type,data_json) VALUES (?,?,?,?)")
          .bind(id, actor.business_id, type, dataJson),
        env.DB.prepare("INSERT INTO audit_logs (id,business_id,actor_user_id,action,entity_type,entity_id,details_json) SELECT ?,?,?, 'record.created',?,?,? WHERE changes() > 0")
          .bind(auditId, actor.business_id, actor.user_id, type, id, JSON.stringify({ recordType: type })),
      ]);
    } else {
      results = await env.DB.batch([
        env.DB.prepare("UPDATE business_records SET data_json = ?, version = version + 1, updated_at = CURRENT_TIMESTAMP WHERE business_id = ? AND record_type = ? AND id = ? AND version = ?")
          .bind(dataJson, actor.business_id, type, id, Number(existing.version)),
        env.DB.prepare("INSERT INTO audit_logs (id,business_id,actor_user_id,action,entity_type,entity_id,details_json) SELECT ?,?,?, 'record.updated',?,?,? WHERE changes() > 0")
          .bind(auditId, actor.business_id, actor.user_id, type, id, JSON.stringify({ recordType: type })),
      ]);
      if (Number(results[0]?.meta?.changes || 0) !== 1) return { error: "conflict" };
    }
  } catch (error) {
    if (String(error?.message || error).includes("UNIQUE constraint failed")) return { error: "conflict" };
    throw error;
  }
  return { record: data, version: existing ? Number(existing.version) + 1 : 1 };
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

        if (request.method === "POST" && path === "/api/pos/categories") {
          if (!MANAGER_ROLES.has(String(actor.role).toLowerCase())) return respond(request, env, { error: "Insufficient workspace permissions." }, 403);
          const body = await readJson(request);
          const name = String(body?.name || "").trim();
          if (!name || name.length > 100) return respond(request, env, { error: "Category name must be between 1 and 100 characters." }, 400);
          const id = makeId();
          const saved = await writeBusinessRecord(env, actor, "categories", id, { name, sortOrder: Math.max(0, Math.floor(Number(body.sortOrder) || 0)), isActive: true }, "create");
          if (saved.error) return respond(request, env, { error: "Category could not be created." }, saved.error === "too_large" ? 413 : 409);
          return respond(request, env, { ok: true, id, version: saved.version }, 201);
        }

        if (request.method === "POST" && path === "/api/pos/menu") {
          if (!MANAGER_ROLES.has(String(actor.role).toLowerCase())) return respond(request, env, { error: "Insufficient workspace permissions." }, 403);
          const body = await readJson(request);
          const id = typeof body?.id === "string" && body.id ? body.id : makeId();
          const name = String(body?.name || "").trim();
          const categoryId = String(body?.categoryId || "").trim();
          const sellingPriceMinor = Number(body?.sellingPriceMinor);
          if (!name || name.length > 160 || !categoryId || !Number.isSafeInteger(sellingPriceMinor) || sellingPriceMinor < 0) {
            return respond(request, env, { error: "Product name, category and a non-negative integer selling price are required." }, 400);
          }
          if (!/^[A-Za-z0-9_-]{1,128}$/.test(id)) return respond(request, env, { error: "Invalid product ID." }, 400);
          const category = await readBusinessRecord(env, actor.business_id, "categories", categoryId);
          if (!category) return respond(request, env, { error: "Product category does not exist in this workspace." }, 400);
          const regularPriceMinor = body.regularPriceMinor === undefined ? sellingPriceMinor : Number(body.regularPriceMinor);
          const costPriceMinor = body.costPriceMinor === undefined ? 0 : Number(body.costPriceMinor);
          if (!Number.isSafeInteger(regularPriceMinor) || regularPriceMinor < 0 || !Number.isSafeInteger(costPriceMinor) || costPriceMinor < 0) {
            return respond(request, env, { error: "Regular and cost prices must be non-negative integer minor units." }, 400);
          }
          const variations = Array.isArray(body.variations) ? body.variations.slice(0, 50) : [];
          const addons = Array.isArray(body.addons) ? body.addons.slice(0, 50) : [];
          const recipe = Array.isArray(body.recipe) ? body.recipe.slice(0, 100) : [];
          if (variations.some((item) => !item || typeof item.name !== "string" || !item.name.trim() || !Number.isSafeInteger(Number(item.priceDeltaMinor)))) {
            return respond(request, env, { error: "Each variation needs a name and integer priceDeltaMinor." }, 400);
          }
          if (addons.some((item) => !item || typeof item.name !== "string" || !item.name.trim() || !Number.isSafeInteger(Number(item.priceMinor)) || Number(item.priceMinor) < 0)) {
            return respond(request, env, { error: "Each add-on needs a name and non-negative integer priceMinor." }, 400);
          }
          if (recipe.some((item) => !item || typeof item.ingredientId !== "string" || !item.ingredientId.trim() || !Number.isFinite(Number(item.quantity)) || Number(item.quantity) <= 0 || (item.unit !== undefined && typeof item.unit !== "string"))) {
            return respond(request, env, { error: "Each recipe row needs an ingredient and positive quantity." }, 400);
          }
          if (recipe.length) {
            const ingredientIds = Array.from(new Set(recipe.map((item) => item.ingredientId.trim())));
            const placeholders = ingredientIds.map(() => "?").join(",");
            const found = await env.DB.prepare(
              `SELECT id,data_json FROM business_records WHERE business_id = ? AND record_type = 'ingredients' AND id IN (${placeholders})`
            ).bind(actor.business_id, ...ingredientIds).all();
            if ((found.results || []).length !== ingredientIds.length) {
              return respond(request, env, { error: "A recipe ingredient does not exist in this workspace." }, 400);
            }
            const ingredientMap = new Map((found.results || []).map((row) => {
              let item = {};
              try { item = JSON.parse(row.data_json); } catch { item = {}; }
              return [row.id, item];
            }));
            for (const item of recipe) {
              if (!String(item.unit || ingredientMap.get(item.ingredientId.trim())?.unit || "").trim()) {
                return respond(request, env, { error: "Recipe ingredient stock unit is missing." }, 400);
              }
              item.unit = String(item.unit || ingredientMap.get(item.ingredientId.trim()).unit).trim();
            }
          }
          const data = {
            ...body, id, name, categoryId, sellingPriceMinor, regularPriceMinor, costPriceMinor,
            sku: String(body.sku || "").trim().slice(0,64),
            description: String(body.description || "").slice(0,500),
            variations, addons, recipe,
            isAvailable: body.isAvailable !== false,
            isArchived: body.isArchived === true,
          };
          const saved = await writeBusinessRecord(env, actor, "products", id, data, "upsert");
          if (saved.error) return respond(request, env, { error: "Product could not be saved." }, saved.error === "too_large" ? 413 : 409);
          return respond(request, env, { ok: true, id, version: saved.version });
        }

        const menuToggleMatch = path.match(/^\/api\/pos\/menu\/([^/]+)\/toggle$/);
        if (menuToggleMatch && request.method === "PATCH") {
          if (!MANAGER_ROLES.has(String(actor.role).toLowerCase())) return respond(request, env, { error: "Insufficient workspace permissions." }, 403);
          const body = await readJson(request);
          if (typeof body?.isAvailable !== "boolean") return respond(request, env, { error: "isAvailable boolean is required." }, 400);
          const saved = await writeBusinessRecord(env, actor, "products", menuToggleMatch[1], { isAvailable: body.isAvailable }, "update");
          if (saved.error) return respond(request, env, { error: "Product not found or changed concurrently." }, saved.error === "not_found" ? 404 : 409);
          return respond(request, env, { ok: true, isAvailable: body.isAvailable, version: saved.version });
        }

        if (request.method === "POST" && path === "/api/pos/tables") {
          if (!MANAGER_ROLES.has(String(actor.role).toLowerCase())) return respond(request, env, { error: "Insufficient workspace permissions." }, 403);
          const body = await readJson(request);
          const tableNumber = String(body?.tableNumber || "").trim();
          if (!tableNumber || tableNumber.length > 32) return respond(request, env, { error: "A table number is required." }, 400);
          const id = makeId();
          const capacity = Math.max(1, Math.min(40, Math.round(Number(body.capacity) || 4)));
          const saved = await writeBusinessRecord(env, actor, "tables", id, {
            tableNumber, section: String(body.section || "Main Dining").slice(0,80), capacity,
            status: "AVAILABLE", guestCount: 0, activeOrderId: null, reservationName: null, reservationTime: null,
          }, "create");
          if (saved.error) return respond(request, env, { error: "Table could not be created." }, 409);
          return respond(request, env, { ok: true, id, version: saved.version }, 201);
        }

        const tableMatch = path.match(/^\/api\/pos\/tables\/([^/]+)$/);
        if (tableMatch && request.method === "PATCH") {
          if (!["owner","admin","manager","cashier"].includes(String(actor.role).toLowerCase())) return respond(request, env, { error: "Insufficient workspace permissions." }, 403);
          const body = await readJson(request);
          const patch = {};
          if (typeof body?.status === "string") {
            if (!["AVAILABLE","OCCUPIED","RESERVED"].includes(body.status)) return respond(request, env, { error: "Invalid table status." }, 400);
            patch.status = body.status;
          }
          if (typeof body?.guestCount === "number") patch.guestCount = Math.max(0, Math.min(50, Math.round(body.guestCount)));
          if (body?.reservationName !== undefined) patch.reservationName = body.reservationName ? String(body.reservationName).slice(0,120) : null;
          if (body?.reservationTime !== undefined) patch.reservationTime = body.reservationTime ? String(body.reservationTime).slice(0,64) : null;
          const saved = await writeBusinessRecord(env, actor, "tables", tableMatch[1], patch, "update");
          if (saved.error) return respond(request, env, { error: "Table not found or changed concurrently." }, saved.error === "not_found" ? 404 : 409);
          return respond(request, env, { ok: true, version: saved.version });
        }

        if (request.method === "POST" && path === "/api/pos/inventory/ingredients") {
          if (!MANAGER_ROLES.has(String(actor.role).toLowerCase())) return respond(request, env, { error: "Insufficient workspace permissions." }, 403);
          const body = await readJson(request);
          const name = String(body?.name || "").trim(), unit = String(body?.unit || "").trim();
          if (!name || name.length > 120 || !unit || unit.length > 24) return respond(request, env, { error: "Ingredient name and unit are required." }, 400);
          const currentStock = body.currentStock === undefined ? 0 : Number(body.currentStock);
          const minStockLevel = body.minStockLevel === undefined ? 0 : Number(body.minStockLevel);
          const costPerUnitMinor = body.costPerUnitMinor === undefined ? 0 : Number(body.costPerUnitMinor);
          if (![currentStock,minStockLevel,costPerUnitMinor].every((value) => Number.isFinite(value) && value >= 0)) {
            return respond(request, env, { error: "Stock, minimum level and unit cost must be finite non-negative numbers." }, 400);
          }
          const id = makeId();
          const saved = await writeBusinessRecord(env, actor, "ingredients", id, {
            name, unit, currentStock, minStockLevel, costPerUnitMinor,
          }, "create");
          if (saved.error) return respond(request, env, { error: "Ingredient could not be created." }, 409);
          return respond(request, env, { ok: true, id, version: saved.version }, 201);
        }

        const ingredientMatch = path.match(/^\/api\/pos\/inventory\/ingredients\/([^/]+)$/);
        if (ingredientMatch && request.method === "PATCH") {
          if (!MANAGER_ROLES.has(String(actor.role).toLowerCase())) return respond(request, env, { error: "Insufficient workspace permissions." }, 403);
          const body = await readJson(request), patch = {};
          for (const key of ["name","unit"]) if (typeof body?.[key] === "string") patch[key] = body[key].trim().slice(0,120);
          for (const key of ["minStockLevel","costPerUnitMinor"]) if (Number.isFinite(Number(body?.[key])) && Number(body[key]) >= 0) patch[key] = Number(body[key]);
          const saved = await writeBusinessRecord(env, actor, "ingredients", ingredientMatch[1], patch, "update");
          if (saved.error) return respond(request, env, { error: "Ingredient not found or changed concurrently." }, saved.error === "not_found" ? 404 : 409);
          return respond(request, env, { ok: true, version: saved.version });
        }

        if (request.method === "POST" && path === "/api/pos/suppliers") {
          if (!MANAGER_ROLES.has(String(actor.role).toLowerCase())) return respond(request, env, { error: "Insufficient workspace permissions." }, 403);
          const body = await readJson(request), name = String(body?.name || "").trim();
          if (!name || name.length > 120) return respond(request, env, { error: "Supplier name is required." }, 400);
          const id = makeId();
          const saved = await writeBusinessRecord(env, actor, "suppliers", id, {
            name, contactPerson: String(body.contactPerson || "").slice(0,120), phone: String(body.phone || "").slice(0,40),
            email: String(body.email || "").slice(0,254), address: String(body.address || "").slice(0,300),
            outstandingBalanceMinor: 0,
          }, "create");
          if (saved.error) return respond(request, env, { error: "Supplier could not be created." }, 409);
          return respond(request, env, { ok: true, id, version: saved.version }, 201);
        }

        const supplierMatch = path.match(/^\/api\/pos\/suppliers\/([^/]+)$/);
        if (supplierMatch && request.method === "PATCH") {
          if (!MANAGER_ROLES.has(String(actor.role).toLowerCase())) return respond(request, env, { error: "Insufficient workspace permissions." }, 403);
          const body = await readJson(request), patch = {};
          for (const key of ["name","contactPerson","phone","email","address"]) if (typeof body?.[key] === "string") patch[key] = body[key].trim().slice(0,300);
          const saved = await writeBusinessRecord(env, actor, "suppliers", supplierMatch[1], patch, "update");
          if (saved.error) return respond(request, env, { error: "Supplier not found or changed concurrently." }, saved.error === "not_found" ? 404 : 409);
          return respond(request, env, { ok: true, version: saved.version });
        }

        if (request.method === "POST" && path === "/api/pos/customers") {
          if (!["owner","admin","manager","cashier"].includes(String(actor.role).toLowerCase())) return respond(request, env, { error: "Insufficient workspace permissions." }, 403);
          const body = await readJson(request), name = String(body?.name || "").trim();
          if (!name || name.length > 120) return respond(request, env, { error: "Customer name is required." }, 400);
          const id = makeId();
          const saved = await writeBusinessRecord(env, actor, "customers", id, {
            name, phone: String(body.phone || "").slice(0,40), email: String(body.email || "").slice(0,254),
            notes: String(body.notes || "").slice(0,500), loyaltyPoints: 0, segment: "NEW",
          }, "create");
          if (saved.error) return respond(request, env, { error: "Customer could not be created." }, 409);
          return respond(request, env, { ok: true, id, version: saved.version }, 201);
        }

        const customerMatch = path.match(/^\/api\/pos\/customers\/([^/]+)$/);
        if (customerMatch && request.method === "PATCH") {
          if (!["owner","admin","manager","cashier"].includes(String(actor.role).toLowerCase())) return respond(request, env, { error: "Insufficient workspace permissions." }, 403);
          const body = await readJson(request), patch = {};
          for (const key of ["name","phone","email","notes"]) if (typeof body?.[key] === "string") patch[key] = body[key].trim().slice(0,500);
          const saved = await writeBusinessRecord(env, actor, "customers", customerMatch[1], patch, "update");
          if (saved.error) return respond(request, env, { error: "Customer not found or changed concurrently." }, saved.error === "not_found" ? 404 : 409);
          return respond(request, env, { ok: true, version: saved.version });
        }

        if (request.method === "PATCH" && path === "/api/pos/settings") {
          if (!MANAGER_ROLES.has(String(actor.role).toLowerCase())) return respond(request, env, { error: "Insufficient workspace permissions." }, 403);
          const body = await readJson(request);
          const current = await env.DB.prepare("SELECT name,phone,address,vat_rate_bps,service_charge_bps,business_hours,receipt_footer FROM businesses WHERE id = ?")
            .bind(actor.business_id).first();
          if (!current) return respond(request, env, { error: "Workspace not found." }, 404);
          const next = {
            name: typeof body?.name === "string" && body.name.trim() ? body.name.trim().slice(0,160) : current.name,
            phone: typeof body?.phone === "string" ? body.phone.trim().slice(0,40) : current.phone,
            address: typeof body?.address === "string" && body.address.trim() ? body.address.trim().slice(0,240) : current.address,
            vat: typeof body?.vatRateBps === "number" && Number.isFinite(body.vatRateBps) ? Math.max(0,Math.min(3000,Math.round(body.vatRateBps))) : Number(current.vat_rate_bps),
            service: typeof body?.serviceChargeBps === "number" && Number.isFinite(body.serviceChargeBps) ? Math.max(0,Math.min(2500,Math.round(body.serviceChargeBps))) : Number(current.service_charge_bps),
            hours: typeof body?.businessHours === "string" ? body.businessHours.trim().slice(0,160) : current.business_hours,
            footer: typeof body?.receiptFooter === "string" ? body.receiptFooter.trim().slice(0,300) : current.receipt_footer,
          };
          await env.DB.batch([
            env.DB.prepare("UPDATE businesses SET name=?,phone=?,address=?,vat_rate_bps=?,service_charge_bps=?,business_hours=?,receipt_footer=?,updated_at=CURRENT_TIMESTAMP WHERE id=?")
              .bind(next.name,next.phone,next.address,next.vat,next.service,next.hours,next.footer,actor.business_id),
            env.DB.prepare("INSERT INTO audit_logs (id,business_id,actor_user_id,action,entity_type,entity_id,details_json) VALUES (?,?,?,'business.settings.updated','business',?,?)")
              .bind(makeId(),actor.business_id,actor.user_id,actor.business_id,JSON.stringify({ fields: Object.keys(body || {}).filter((key) => ["name","phone","address","vatRateBps","serviceChargeBps","businessHours","receiptFooter"].includes(key)) })),
          ]);
          return respond(request, env, { ok: true });
        }

        if (request.method === "POST" && path === "/api/pos/expenses") {
          if (!MANAGER_ROLES.has(String(actor.role).toLowerCase())) return respond(request, env, { error: "Insufficient workspace permissions." }, 403);
          const body = await readJson(request), title = String(body?.title || "").trim(), amountMinor = Number(body?.amountMinor);
          if (!title || title.length > 160 || !Number.isSafeInteger(amountMinor) || amountMinor <= 0) return respond(request, env, { error: "Expense title and positive integer amountMinor are required." }, 400);
          const id = makeId();
          const saved = await writeBusinessRecord(env, actor, "expenses", id, {
            title, category: String(body.category || "OTHER").slice(0,40), amountMinor,
            notes: String(body.notes || "").slice(0,500), recordedBy: actor.display_name || actor.email,
            incurredAt: String(body.incurredAt || new Date().toISOString()),
          }, "create");
          if (saved.error) return respond(request, env, { error: "Expense could not be recorded." }, 409);
          return respond(request, env, { ok: true, id, version: saved.version }, 201);
        }

        if (request.method === "GET" && path === "/api/pos/kitchen/orders") {
          if (!["owner","admin","manager","staff"].includes(String(actor.role).toLowerCase())) {
            return respond(request, env, { error: "Insufficient workspace permissions." }, 403);
          }
          const rows = await env.DB.prepare(
            "SELECT id,order_number,status,kitchen_status,currency,total_minor,payload_json,created_at,updated_at FROM orders WHERE business_id = ? AND kitchen_status NOT IN ('SERVED','CANCELLED') AND status != 'cancelled' ORDER BY created_at ASC LIMIT 200"
          ).bind(actor.business_id).all();
          const orders = (rows.results || []).map((row) => {
            let payload = {};
            try { payload = JSON.parse(row.payload_json); } catch { payload = {}; }
            return {
              ...payload, id: row.id, tenantId: actor.business_id, orderNumber: row.order_number,
              status: String(payload.status || row.status || "open").toUpperCase(),
              kitchenStatus: row.kitchen_status || payload.kitchenStatus || "PENDING",
              currency: row.currency, totalMinor: row.total_minor, createdAt: row.created_at, updatedAt: row.updated_at,
            };
          });
          return respond(request, env, { orders, count: orders.length });
        }

        const kitchenStatusMatch = path.match(/^\/api\/pos\/orders\/([^/]+)\/kitchen-status$/);
        if (kitchenStatusMatch && request.method === "PATCH") {
          if (!["owner","admin","manager","staff"].includes(String(actor.role).toLowerCase())) {
            return respond(request, env, { error: "Only managers and kitchen staff can update kitchen status." }, 403);
          }
          const body = await readJson(request);
          const nextStatus = String(body?.kitchenStatus || "").toUpperCase();
          if (!["PENDING","PREPARING","READY","SERVED","CANCELLED"].includes(nextStatus)) {
            return respond(request, env, { error: "Invalid kitchen status." }, 400);
          }
          const orderId = kitchenStatusMatch[1];
          const current = await env.DB.prepare("SELECT kitchen_status,status FROM orders WHERE business_id = ? AND id = ?")
            .bind(actor.business_id, orderId).first();
          if (!current) return respond(request, env, { error: "Order not found." }, 404);
          const currentStatus = String(current.kitchen_status || "PENDING").toUpperCase();
          if (currentStatus === nextStatus) return respond(request, env, { ok: true, deduplicated: true, kitchenStatus: nextStatus });
          const allowed = {
            PENDING: ["PREPARING","CANCELLED"],
            PREPARING: ["READY","CANCELLED"],
            READY: ["SERVED","CANCELLED"],
            SERVED: [],
            CANCELLED: [],
          };
          if (!allowed[currentStatus]?.includes(nextStatus)) {
            return respond(request, env, { error: `Invalid kitchen transition: ${currentStatus} → ${nextStatus}.` }, 409);
          }
          if (String(current.status).toLowerCase() === "cancelled" && nextStatus !== "CANCELLED") {
            return respond(request, env, { error: "Cancelled orders cannot return to the kitchen queue." }, 409);
          }
          const results = await env.DB.batch([
            env.DB.prepare("UPDATE orders SET kitchen_status = ?, payload_json = json_set(payload_json, '$.kitchenStatus', ?), updated_at = CURRENT_TIMESTAMP WHERE business_id = ? AND id = ? AND kitchen_status = ?")
              .bind(nextStatus,nextStatus,actor.business_id,orderId,currentStatus),
            env.DB.prepare("INSERT INTO audit_logs (id,business_id,actor_user_id,action,entity_type,entity_id,details_json) SELECT ?,?,?, 'order.kitchen_status.updated','order',?,? WHERE changes() > 0")
              .bind(makeId(),actor.business_id,actor.user_id,orderId,JSON.stringify({ from: currentStatus, to: nextStatus })),
          ]);
          if (Number(results[0]?.meta?.changes || 0) !== 1) return respond(request, env, { error: "Order kitchen status changed concurrently. Refresh and retry." }, 409);
          return respond(request, env, { ok: true, deduplicated: false, kitchenStatus: nextStatus });
        }

        if (request.method === "GET" && path === "/api/pos/bootstrap") {
          const business = await env.DB.prepare(
            `SELECT id,name,business_type,owner_user_id,owner_name,email,phone,industry_id,address,currency,
                    plan_id,billing_cycle,subscription_status,trial_start_date,trial_end_date,renewal_date,
                    vat_rate_bps,service_charge_bps,business_hours,receipt_footer,created_at
             FROM businesses WHERE id = ?`
          ).bind(actor.business_id).first();
          if (!business) return respond(request, env, { error: "Workspace not found." }, 404);

          const recordTypes = ["categories","products","tables","orders","ingredients","movements","suppliers","purchaseOrders","customers","staff","expenses"];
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
            `SELECT id,order_number,status,kitchen_status,currency,subtotal_minor,discount_minor,tax_minor,total_minor,payload_json,created_at,updated_at
             FROM orders WHERE business_id = ? ORDER BY created_at DESC LIMIT 500`
          ).bind(actor.business_id).all();
          const orderMap = new Map(grouped.orders.map((order) => [order.id, order]));
          for (const row of ordersResult.results || []) {
            let payload = {};
            try { payload = JSON.parse(row.payload_json); } catch { continue; }
            orderMap.set(row.id, {
              ...payload, id: row.id, tenantId: actor.business_id, orderNumber: row.order_number,
              status: String(payload.status || row.status || "open").toUpperCase(), kitchenStatus: row.kitchen_status || payload.kitchenStatus || "PENDING", currency: row.currency, subtotalMinor: row.subtotal_minor,
              billDiscountMinor: row.discount_minor, taxMinor: row.tax_minor, totalMinor: row.total_minor,
              createdAt: row.created_at, updatedAt: row.updated_at,
            });
          }

          const auditRows = String(actor.role).toLowerCase() === "owner"
            ? await env.DB.prepare(
                `SELECT a.id,a.actor_user_id,a.action,a.entity_type,a.entity_id,a.details_json,a.created_at,
                        u.display_name,m.role
                 FROM audit_logs a
                 LEFT JOIN users u ON u.id = a.actor_user_id
                 LEFT JOIN memberships m ON m.business_id = a.business_id AND m.user_id = a.actor_user_id
                 WHERE a.business_id = ? ORDER BY a.created_at DESC LIMIT 60`
              ).bind(actor.business_id).all()
            : { results: [] };
          const auditLogs = (auditRows.results || []).map((row) => {
            let details = {};
            try { details = JSON.parse(row.details_json || "{}"); } catch { details = {}; }
            return {
              id: row.id, tenantId: actor.business_id, actorId: row.actor_user_id || "",
              actorName: row.display_name || actor.email, actorRole: String(row.role || "").toUpperCase(),
              action: row.action, entityType: row.entity_type || "", entityId: row.entity_id || "",
              details: JSON.stringify(details), createdAt: row.created_at,
            };
          });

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
            auditLogs,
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

import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { db } from './db.ts';

const EPHEMERAL_SECRET = crypto.randomBytes(32);

if (process.env.NODE_ENV === 'production' && !process.env.SESSION_SECRET?.trim()) {
  console.warn('[security] SESSION_SECRET is not set; using an ephemeral in-memory signing key. Configure SESSION_SECRET in environment secrets for persistent sessions across restarts.');
}

function getSigningKey(): Buffer {
  const envSecret = process.env.SESSION_SECRET?.trim();
  if (envSecret && envSecret.length > 0) {
    return crypto.createHash('sha256').update(envSecret, 'utf8').digest();
  }
  return EPHEMERAL_SECRET;
}

export function isClaimCodeRequired(): boolean {
  return Boolean(process.env.ADMIN_CLAIM_CODE && process.env.ADMIN_CLAIM_CODE.trim().length > 0);
}

export function verifyAdminClaimCode(providedCode: unknown): boolean {
  const expected = process.env.ADMIN_CLAIM_CODE?.trim();
  if (!expected) return true;
  if (typeof providedCode !== 'string' || !providedCode.trim()) return false;
  const expectedDigest = crypto.createHash('sha256').update(expected, 'utf8').digest();
  const providedDigest = crypto.createHash('sha256').update(providedCode.trim(), 'utf8').digest();
  return crypto.timingSafeEqual(expectedDigest, providedDigest);
}

export interface SessionPayload {
  userId: string;
  email: string;
  name: string;
  role: 'SUPER_ADMIN' | 'OWNER' | 'MANAGER' | 'CASHIER' | 'KITCHEN_STAFF';
  tenantId: string | null;
  isDemoSession: boolean;
  exp: number;
}

export function signSessionToken(payload: Omit<SessionPayload, 'exp'>, ttlSeconds = 60 * 60 * 12): string {
  const fullPayload: SessionPayload = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getSigningKey()).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [encoded, sig] = parts;
    const expected = crypto.createHmac('sha256', getSigningKey()).update(encoded).digest('base64url');
    const sigBuf = Buffer.from(sig, 'utf8');
    const expBuf = Buffer.from(expected, 'utf8');
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }
    const decoded = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (!decoded.exp || decoded.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

export interface AuthenticatedRequest extends Request {
  session?: SessionPayload;
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  const session = verifySessionToken(token);
  if (!session) {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    return;
  }
  // Ensure user still exists & is active for non-demo sessions
  if (!session.isDemoSession) {
    const row = db.prepare('SELECT id, is_active, role, tenant_id FROM users WHERE id = ?').get(session.userId) as
      | { id: string; is_active: number; role: string; tenant_id: string | null }
      | undefined;
    if (!row || row.is_active !== 1) {
      res.status(401).json({ error: 'Account inactive or unavailable.' });
      return;
    }
    session.role = row.role as SessionPayload['role'];
    session.tenantId = row.tenant_id;
  }
  req.session = session;
  next();
}

export function requireRole(allowedRoles: SessionPayload['role'][]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.session) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!allowedRoles.includes(req.session.role)) {
      res.status(403).json({ error: 'Insufficient role permissions for this action.' });
      return;
    }
    next();
  };
}

export function resolveTenantScope(req: AuthenticatedRequest): string | null {
  if (!req.session) return null;
  if (req.session.role === 'SUPER_ADMIN') {
    const requestedTenant = typeof req.query.tenantId === 'string' && req.query.tenantId.trim() ? req.query.tenantId.trim() : null;
    if (req.session.isDemoSession) {
      if (requestedTenant) {
        const demoRow = db.prepare('SELECT id FROM tenants WHERE id = ? AND is_demo_tenant = 1').get(requestedTenant) as { id: string } | undefined;
        return demoRow ? demoRow.id : 'tenant_demo_dhaka';
      }
      return 'tenant_demo_dhaka';
    }
    return requestedTenant || 'tenant_demo_dhaka';
  }
  return req.session.tenantId;
}

export function recordAuditLog(params: {
  tenantId: string | null;
  actorId: string;
  actorName: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  details: string;
}): void {
  const id = `aud_${crypto.randomUUID()}`;
  db.prepare(`
    INSERT INTO audit_logs (id, tenant_id, actor_id, actor_name, actor_role, action, entity_type, entity_id, details, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    params.tenantId,
    params.actorId,
    params.actorName,
    params.actorRole,
    params.action,
    params.entityType,
    params.entityId,
    params.details,
    new Date().toISOString()
  );
}

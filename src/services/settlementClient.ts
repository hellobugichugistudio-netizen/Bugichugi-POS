import { apiRequest, getActiveSessionUser } from './api';

export interface ServerSettlementResponse {
  ok: boolean;
  deduplicated?: boolean;
  orderId: string;
  orderNumber: string;
  status: 'OPEN' | 'PAID';
  paymentStatus: 'UNPAID' | 'PARTIALLY_PAID' | 'PAID';
  paidMinor: number;
  changeMinor: number;
  verificationMode: 'AUTHORITATIVE_SERVER';
  ledgerEntryIds: string[];
}

export function getSettlementEndpointUrl(): string | null {
  const metaEnv = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
  const url = metaEnv?.VITE_CLOUDFLARE_API_URL?.trim();
  return url && /^https?:\/\//i.test(url) ? url : null;
}

export async function callAuthoritativeSettlementFunction(params: {
  tenantId: string;
  orderId: string;
  payments: Array<{ method: string; amountMinor: number; reference?: string }>;
  idempotencyKey: string;
  holdOpen?: boolean;
}): Promise<ServerSettlementResponse> {
  const sessionUser = getActiveSessionUser();
  if (!sessionUser) {
    throw new Error('An authenticated Cloudflare session is required. Payment was not recorded.');
  }
  if (sessionUser.tenantId !== params.tenantId) {
    throw new Error('Active workspace does not match this order. Payment was not recorded.');
  }
  return apiRequest<ServerSettlementResponse>(`/pos/orders/${encodeURIComponent(params.orderId)}/settle`, {
    method: 'POST',
    body: JSON.stringify({
      payments: params.payments,
      idempotencyKey: params.idempotencyKey,
      holdOpen: params.holdOpen === true,
    }),
  });
}

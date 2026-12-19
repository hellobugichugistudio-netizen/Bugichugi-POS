import { auth } from './firebase';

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
  try {
    const metaEnv = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
    const url = metaEnv?.VITE_SETTLEMENT_API_URL?.trim();
    return url && /^https?:\/\//i.test(url) ? url : null;
  } catch {
    return null;
  }
}

export async function callAuthoritativeSettlementFunction(params: {
  tenantId: string;
  orderId: string;
  payments: Array<{ method: string; amountMinor: number; reference?: string }>;
  idempotencyKey: string;
  holdOpen?: boolean;
}): Promise<ServerSettlementResponse> {
  const endpointUrl = getSettlementEndpointUrl();
  if (!endpointUrl) {
    throw new Error('Secure payment settlement is unavailable: VITE_SETTLEMENT_API_URL is not configured. Payment was not recorded.');
  }

  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Authenticated Firebase session required for server settlement.');
  }

  const idToken = await currentUser.getIdToken();
  const res = await fetch(endpointUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      tenantId: params.tenantId,
      orderId: params.orderId,
      payments: params.payments,
      idempotencyKey: params.idempotencyKey,
      holdOpen: params.holdOpen === true,
    }),
  });

  const data = (await res.json().catch(() => ({}))) as Partial<ServerSettlementResponse> & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Server payment settlement failed (${res.status}).`);
  }

  return data as ServerSettlementResponse;
}

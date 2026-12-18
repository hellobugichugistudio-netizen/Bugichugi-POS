import { ApiError, registerApiTransport } from './api';
import {
  checkFirestoreHealth,
  fetchPublicCatalogFromFirestore,
  handleFirestoreRequest,
  submitContactInquiryToFirestore,
} from './firestoreData';
import type { UserAccount } from '../types/domain';

registerApiTransport(async <T,>(path: string, options: RequestInit, sessionUser: UserAccount | null): Promise<T> => {
  const method = (options.method || 'GET').toUpperCase();
  if (path === '/health' && method === 'GET') return (await checkFirestoreHealth()) as T;
  if (path === '/public/catalog' && method === 'GET') return (await fetchPublicCatalogFromFirestore()) as T;
  if (path === '/public/contact' && method === 'POST') {
    const body = options.body ? (JSON.parse(String(options.body)) as Record<string, string>) : {};
    return (await submitContactInquiryToFirestore({
      name: body.name || '', email: body.email || '', phone: body.phone,
      company: body.company, topic: body.topic, message: body.message || '',
    })) as T;
  }
  if (!sessionUser) throw new ApiError('Authentication required.', 401);
  return handleFirestoreRequest<T>(path, options, sessionUser);
});
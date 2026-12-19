import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  where,
  type DocumentData,
} from 'firebase/firestore';
import { db } from './firebase';
import type {
  BusinessCategory,
  BusinessProfile,
  CustomFieldDefinition,
  UniversalCatalogCategory,
  UniversalCatalogItem,
} from '../types/universalBusiness';
import { validateBusinessProfile, validateCatalogItem } from '../types/universalBusiness';

function tenantCollection(tenantId: string, collectionName: string) {
  if (!tenantId || tenantId.length > 128) throw new Error('A valid tenant ID is required.');
  return collection(db, 'tenants', tenantId, collectionName);
}

function assertTenantOwnership(tenantId: string, value: { tenantId: string }) {
  if (value.tenantId !== tenantId) throw new Error('Cross-tenant write blocked.');
}

function assertValid<T extends { tenantId: string }>(tenantId: string, value: T) {
  assertTenantOwnership(tenantId, value);
}

function asRecord<T>(snapshot: { id: string; data(): DocumentData }): T {
  return { ...snapshot.data(), id: snapshot.id } as T;
}

export async function getBusinessProfile(tenantId: string): Promise<BusinessProfile | null> {
  const snapshot = await getDoc(doc(db, 'tenants', tenantId, 'businessProfiles', 'primary'));
  return snapshot.exists() ? ({ ...snapshot.data(), id: snapshot.id } as BusinessProfile) : null;
}

export async function saveBusinessProfile(profile: BusinessProfile): Promise<void> {
  const result = validateBusinessProfile(profile);
  if (!result.valid) throw new Error(result.errors.join(' '));
  assertValid(profile.tenantId, profile);
  const ref = doc(db, 'tenants', profile.tenantId, 'businessProfiles', 'primary');
  const existing = await getDoc(ref);
  const payload = { ...profile, id: 'primary', createdAt: existing.exists() ? existing.data().createdAt : serverTimestamp(), updatedAt: serverTimestamp() };
  await setDoc(ref, payload, { merge: true });
}

export async function saveBusinessCategory(category: BusinessCategory): Promise<void> {
  assertValid(category.tenantId, category);
  if (!category.name.trim() || category.name.trim().length > 100) throw new Error('Category name must be between 1 and 100 characters.');
  await setDoc(doc(tenantCollection(category.tenantId, 'businessCategories'), category.id), {
    ...category,
    name: category.name.trim(),
    updatedAt: serverTimestamp(),
    createdAt: category.createdAt ?? serverTimestamp(),
  }, { merge: true });
}

export async function listBusinessCategories(tenantId: string): Promise<BusinessCategory[]> {
  const snapshot = await getDocs(query(tenantCollection(tenantId, 'businessCategories'), where('isActive', '==', true)));
  return snapshot.docs.map((item) => asRecord<BusinessCategory>(item));
}

export async function saveUniversalCatalogCategory(category: UniversalCatalogCategory): Promise<void> {
  assertValid(category.tenantId, category);
  if (!category.name.trim() || category.name.trim().length > 100) throw new Error('Catalog category name is required.');
  await setDoc(doc(tenantCollection(category.tenantId, 'catalogCategories'), category.id), {
    ...category,
    name: category.name.trim(),
    updatedAt: serverTimestamp(),
    createdAt: category.createdAt ?? serverTimestamp(),
  }, { merge: true });
}

export async function listUniversalCatalogCategories(tenantId: string): Promise<UniversalCatalogCategory[]> {
  const snapshot = await getDocs(query(tenantCollection(tenantId, 'catalogCategories'), where('isActive', '==', true)));
  return snapshot.docs.map((item) => asRecord<UniversalCatalogCategory>(item));
}

export async function saveUniversalCatalogItem(item: UniversalCatalogItem): Promise<void> {
  const result = validateCatalogItem(item);
  if (!result.valid) throw new Error(result.errors.join(' '));
  assertValid(item.tenantId, item);
  await setDoc(doc(tenantCollection(item.tenantId, 'catalogItems'), item.id), {
    ...item,
    updatedAt: serverTimestamp(),
    createdAt: item.createdAt ?? serverTimestamp(),
  }, { merge: true });
}

export async function listUniversalCatalogItems(tenantId: string): Promise<UniversalCatalogItem[]> {
  // Return inactive records too so currency cannot be changed after historical catalog entries exist.
  const snapshot = await getDocs(tenantCollection(tenantId, 'catalogItems'));
  return snapshot.docs.map((item) => asRecord<UniversalCatalogItem>(item));
}

export async function saveCustomFieldDefinition(field: CustomFieldDefinition): Promise<void> {
  assertValid(field.tenantId, field);
  if (!field.label.trim() || field.label.trim().length > 80) throw new Error('Custom field label must be between 1 and 80 characters.');
  if (field.fieldType === 'SELECT' && (field.options.length === 0 || field.options.length > 30)) {
    throw new Error('Select fields need between 1 and 30 options.');
  }
  await setDoc(doc(tenantCollection(field.tenantId, 'customFieldDefinitions'), field.id), {
    ...field,
    updatedAt: serverTimestamp(),
    createdAt: field.createdAt ?? serverTimestamp(),
  }, { merge: true });
}

export async function listCustomFieldDefinitions(tenantId: string, entity: CustomFieldDefinition['entity']): Promise<CustomFieldDefinition[]> {
  const snapshot = await getDocs(query(
    tenantCollection(tenantId, 'customFieldDefinitions'),
    where('entity', '==', entity),
    where('isActive', '==', true),
  ));
  return snapshot.docs.map((item) => asRecord<CustomFieldDefinition>(item));
}

import * as SecureStore from 'expo-secure-store';
import { API_URL } from './config';

export type User = {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: 'CITIZEN' | 'RESPONDER' | string;
  phone?: string | null;
};

export async function getToken() {
  return SecureStore.getItemAsync('resqnet-token');
}

export async function setSession(token: string, user: User) {
  await SecureStore.setItemAsync('resqnet-token', token);
  await SecureStore.setItemAsync('resqnet-user', JSON.stringify(user));
}

export async function clearSession() {
  await SecureStore.deleteItemAsync('resqnet-token');
  await SecureStore.deleteItemAsync('resqnet-user');
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const token = await getToken();
  const headers = new Headers(init?.headers);
  if (!(init?.body instanceof FormData)) headers.set('Content-Type', 'application/json');
  if (token) headers.set('Authorization', `Bearer ${token}`);
  const response = await fetch(`${API_URL}${path}`, { ...init, headers });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.message ?? `Request failed (${response.status})`);
  return payload as T;
}

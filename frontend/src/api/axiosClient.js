// Centralized Axios instance + interceptors.
// All other api/*.js modules import from here.

import { t } from '@/lib/i18n.js';
import axios from 'axios';
import { serverMessage } from '../lib/serverMessages.js';
import { getToken } from '../utils/storage.js';

import { getLocalProfile, readSnapshot, saveSnapshot } from '../offline/snapshots.js';

const baseURL = import.meta.env.VITE_API_BASE_URL || '/api';

// How long to wait for the server when this phone already has an answer to show.
export const QUICK_TIMEOUT = 3000;

const axiosClient = axios.create({
  baseURL,
  timeout: 8000,
  headers: { 'Content-Type': 'application/json' },
});

// Request interceptor: attach JWT bearer if present.
axiosClient.interceptors.request.use(async (config) => {
  const token = config.gymToken ?? getToken();
  const profile = token === getToken() ? getLocalProfile() : null;
  config.gymAccount = profile?.id;
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  if (config.gymQuick && await readSnapshot(config).catch(() => undefined) !== undefined) {
    config.timeout = QUICK_TIMEOUT;
  }
  return config;
});

// Response interceptor: unwrap {success, data, error} and handle 401 globally.
axiosClient.interceptors.response.use(
  async (response) => {
    // Per api_contract.md the body is { success, data, error }.
    const body = response.data;
    if (body && typeof body === 'object' && 'success' in body) {
      if (body.success) {
        await saveSnapshot(response.config, body.data).catch(() => {});
        return body.data;
      }
      throw new Error(serverMessage(body.error) || t('Request failed'));
    }
    return body;
  },
  async (error) => {
    const status = error.response?.status;
    if ((!status || status >= 500 || status === 401) && error.config && !error.config.gymNetworkOnly) {
      const cached = await readSnapshot(error.config).catch(() => undefined);
      if (cached !== undefined) return cached;
    }
    const apiError = error.response?.data?.error;
    throw Object.assign(new Error(serverMessage(apiError || error.message)), { status });
  }
);

export default axiosClient;

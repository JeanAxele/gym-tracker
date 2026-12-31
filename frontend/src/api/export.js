// Token for the read-only training export (weekly report). See api_contract.md.

import client from './axiosClient.js';

export async function getExportToken() {
  return client.get('/export/token');
}

// The token is in this answer only: the server keeps just its hash.
export async function createExportToken() {
  return client.post('/export/token');
}

export async function revokeExportToken() {
  return client.delete('/export/token');
}

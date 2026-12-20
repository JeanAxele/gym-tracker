import client from './axiosClient.js';

// The LLM call can take up to ASSISTANT_TIMEOUT_SECONDS (20 s) server-side,
// longer than axiosClient's default 8 s timeout.
const ASSISTANT_TIMEOUT_MS = 30000;

export async function interpretAssistant(payload) {
  return client.post('/assistant/interpret', payload, { timeout: ASSISTANT_TIMEOUT_MS });
}

export async function executeAssistant(commands) {
  return client.post('/assistant/execute', { commands }, { timeout: ASSISTANT_TIMEOUT_MS });
}

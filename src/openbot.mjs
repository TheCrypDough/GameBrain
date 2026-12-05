import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

function defaultAutomationDirectory() {
  if (process.platform === 'win32') return join(process.env.APPDATA ?? join(homedir(), 'AppData', 'Roaming'), 'OpenBot', 'automation');
  if (process.platform === 'darwin') return join(homedir(), 'Library', 'Application Support', 'OpenBot', 'automation');
  return join(process.env.XDG_CONFIG_HOME ?? join(homedir(), '.config'), 'OpenBot', 'automation');
}

function loopbackAddress(rawUrl) {
  const url = new URL(rawUrl);
  if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('OpenBot must use its local 127.0.0.1 HTTP origin.');
  }
  return url.origin;
}

function identifier(value, label) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]+$/u.test(value)) throw new Error(`${label} must be a valid OpenBot identifier.`);
  return encodeURIComponent(value);
}

export function createOpenBotClient({ directory = process.env.OPENBOT_AUTOMATION_DIR ?? defaultAutomationDirectory(), timeoutMs = 10_000 } = {}) {
  async function request(path, body) {
    const [address, secret] = await Promise.all([readFile(join(directory, 'url'), 'utf8'), readFile(join(directory, 'token'), 'utf8')]);
    const origin = loopbackAddress(address.trim());
    const token = secret.trim();
    if (!token || /\s/u.test(token)) throw new Error('OpenBot automation credentials are invalid.');
    const response = await fetch(`${origin}${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { Authorization: `Bearer ${token}`, ...(body && { 'Content-Type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
      redirect: 'error',
      signal: AbortSignal.timeout(timeoutMs)
    });
    if (!response.ok) throw new Error(`OpenBot returned HTTP ${response.status}.`);
    return response.json();
  }

  return {
    listAgents() {
      return request('/v1/agents');
    },
    async queue({ agentId, text, requestId }) {
      const agent = identifier(agentId, 'Agent ID');
      if (typeof text !== 'string' || !text.trim()) throw new Error('An approved task message is required.');
      if (typeof requestId !== 'string' || !requestId.trim() || requestId.length > 128) throw new Error('Use a stable task request ID between 1 and 128 characters.');
      const result = await request(`/v1/agents/${agent}/messages`, { text, clientMessageId: requestId });
      const delivery = result?.deliveries?.find(item => item.recipientAgentId === agentId);
      if (!delivery?.id) throw new Error('OpenBot returned no delivery for the requested agent.');
      return { deliveryId: delivery.id, status: delivery.status };
    },
    delivery(agentId, deliveryId) {
      return request(`/v1/agents/${identifier(agentId, 'Agent ID')}/deliveries/${identifier(deliveryId, 'Delivery ID')}`);
    },
    pending(agentId) {
      return request(`/v1/agents/${identifier(agentId, 'Agent ID')}/pending`);
    }
  };
}

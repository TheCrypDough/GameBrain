import { request } from 'node:http';

export function localModelPort(address, pathname) {
  const url = URL.parse(address);
  if (url?.protocol !== 'http:' || url.hostname !== '127.0.0.1' || url.username || url.password
    || url.pathname !== pathname || url.search || url.hash) return null;
  return Number(url.port || 80);
}

export function localModelRequest({ port, path, label, fields, key, timeout }) {
  const body = fields && JSON.stringify(fields);
  return new Promise((resolve, reject) => {
    const headers = body ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) } : {};
    if (key) headers.Authorization = `Bearer ${key}`;
    const connection = request({ host: '127.0.0.1', port, path, method: body ? 'POST' : 'GET', agent: false,
      signal: AbortSignal.timeout(timeout), headers
    }, async response => {
      try {
        if (response.statusCode !== 200) throw new Error(`${label} returned HTTP ${response.statusCode}.`);
        const chunks = [];
        let size = 0;
        for await (const chunk of response) {
          size += chunk.length;
          if (size > 1024 * 1024) throw new Error(`${label} returned too much data.`);
          chunks.push(chunk);
        }
        try {
          resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
        } catch {
          throw new Error(`${label} returned invalid JSON.`);
        }
      } catch (error) {
        response.destroy();
        reject(error);
      }
    });
    connection.on('error', reject);
    connection.end(body);
  });
}

const DEFAULT_TIMEOUT_MS = 15000;
const MAX_RETRIES = 3;

export class CraftApiError extends Error {
  constructor(message, details = {}) {
    super(message);
    this.name = 'CraftApiError';
    Object.assign(this, details);
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function redact(value) {
  return typeof value === 'string'
    ? value.replace(/Bearer\s+[^\s]+/gi, 'Bearer [redacted]')
    : value;
}

function retryDelayMs(response, attempt) {
  const retryAfter = response?.headers?.get('Retry-After');

  if (retryAfter) {
    const seconds = Number(retryAfter);
    if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1000;

    const timestamp = Date.parse(retryAfter);
    if (!Number.isNaN(timestamp)) return Math.max(0, timestamp - Date.now());
  }

  return Math.min(30000, 2 ** attempt * 1000) + Math.floor(Math.random() * 500);
}

export function createCraftClient({ apiKey, baseUrl, fetchImpl = fetch } = {}) {
  if (!apiKey) throw new Error('Missing CRAFT_API_KEY');
  if (!baseUrl) throw new Error('Missing CRAFT_API_BASE_URL');

  const base = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;

  async function requestOnce(path, options = {}, attempt) {
    const url = new URL(path.replace(/^\//, ''), base);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT_MS);

    let response;

    try {
      response = await fetchImpl(url, {
        ...options,
        signal: controller.signal,
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${apiKey}`,
          ...(options.headers ?? {})
        }
      });
    } catch (error) {
      if (error.name === 'AbortError') {
        throw new CraftApiError('Craft API request timed out.', {
          retryable: true,
          attempt
        });
      }

      throw new CraftApiError(`Craft API network error: ${error.message}`, {
        retryable: true,
        attempt
      });
    } finally {
      clearTimeout(timeout);
    }

    if (response.status === 429 || response.status >= 500) {
      let body = '';
      try {
        body = await response.text();
      } catch {
        body = '';
      }

      throw new CraftApiError(
        `Craft API request failed: ${response.status} ${response.statusText}`,
        {
          status: response.status,
          retryable: true,
          retryAfter: retryDelayMs(response, attempt),
          body: redact(body).slice(0, 2000)
        }
      );
    }

    if (!response.ok) {
      let body = '';
      try {
        body = await response.text();
      } catch {
        body = '';
      }

      throw new CraftApiError(
        `Craft API request failed: ${response.status} ${response.statusText}`,
        {
          status: response.status,
          body: redact(body).slice(0, 2000)
        }
      );
    }

    return response.json();
  }

  async function request(path, options = {}) {
    let lastError;

    for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
      try {
        return await requestOnce(path, options, attempt);
      } catch (error) {
        lastError = error;

        if (error instanceof CraftApiError && error.retryable && attempt < MAX_RETRIES) {
          const delay = error.retryAfter ?? retryDelayMs(null, attempt);
          console.warn(
            `Craft API retryable error (${error.status ?? 'network'}). ` +
            `Retrying in ${Math.round(delay / 1000)}s ` +
            `(attempt ${attempt + 1}/${MAX_RETRIES}).`
          );
          await sleep(delay);
          continue;
        }

        throw error;
      }
    }

    throw lastError;
  }

  return {
    request,
    async getDocuments({ fetchMetadata = true } = {}) {
      const params = new URLSearchParams();
      if (fetchMetadata) params.set('fetchMetadata', 'true');

      const query = params.toString();
      return request(`/documents${query ? `?${query}` : ''}`, { method: 'GET' });
    },
    async getBlocks({ id, maxDepth = -1, fetchMetadata = false } = {}) {
      if (!id) throw new Error('getBlocks requires an id');

      const params = new URLSearchParams({ id, maxDepth: String(maxDepth) });
      if (fetchMetadata) params.set('fetchMetadata', 'true');

      return request(`/blocks?${params.toString()}`, { method: 'GET' });
    },
    async createBlock({ pageId, markdown, textAlignment = null, position = 'start' }) {
      if (!pageId) throw new Error('createBlock requires a pageId');
      if (typeof markdown !== 'string') throw new Error('createBlock requires markdown');

      return request('/blocks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          blocks: [{
            type: 'text',
            markdown,
            ...(textAlignment ? { textAlignment } : {})
          }],
          position: { position, pageId }
        })
      });
    },
    async updateBlock({ id, markdown, textAlignment = null }) {
      if (!id) throw new Error('updateBlock requires an id');
      if (typeof markdown !== 'string') throw new Error('updateBlock requires markdown');

      return request('/blocks', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          blocks: [{
            id,
            markdown,
            ...(textAlignment ? { textAlignment } : {})
          }]
        })
      });
    },
    async deleteBlocks({ blockIds }) {
      if (!Array.isArray(blockIds) || blockIds.length === 0) {
        throw new Error('deleteBlocks requires at least one block id');
      }

      return request('/blocks', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ blockIds })
      });
    }
  };
}

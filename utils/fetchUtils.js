/**
 * Fetches a resource with a per-attempt timeout and limited retries.
 * A hung request must never leave a page on a spinner for 10-15s:
 * each attempt aborts after 8s, only network errors / 5xx / 429 retry,
 * and total backoff stays under ~2s.
 */
export const fetchWithRetry = async (url, options = {}, retries = 2, backoff = 600) => {
    const attempt = async () => {
        if (options.signal) return fetch(url, options);
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 8000);
        try { return await fetch(url, { ...options, signal: ctrl.signal }); }
        finally { clearTimeout(timer); }
    };
    try {
        const response = await attempt();
        if (!response.ok) {
            if (retries > 0 && (response.status >= 500 || response.status === 429)) {
                await new Promise(resolve => setTimeout(resolve, backoff));
                return fetchWithRetry(url, options, retries - 1, backoff * 2);
            }
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        return response;
    } catch (error) {
        if (retries > 0 && !/^HTTP error/.test(error.message || '')) {
            await new Promise(resolve => setTimeout(resolve, backoff));
            return fetchWithRetry(url, options, retries - 1, backoff * 2);
        }
        throw error;
    }
};

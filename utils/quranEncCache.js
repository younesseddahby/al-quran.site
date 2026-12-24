// Shared QuranEnc translations list cache (memory + localStorage),
// so Home, Reader and AI do not each refetch the same list.
// Terms: latest version is read live when online; cache is only a
// fallback / first paint, refreshed on every successful fetch.
let memoryList = null;
export const fetchQuranEncListCached = async (fetchFn) => {
    if (memoryList?.length) return memoryList;
    try {
        const cached = JSON.parse(localStorage.getItem('quranenc_list_cache'));
        if (Array.isArray(cached) && cached.length) memoryList = cached;
    } catch (e) {}
    try {
        const res = await (fetchFn || fetch)('https://quranenc.com/api/v1/translations/list');
        const data = await res.json();
        if (Array.isArray(data.translations) && data.translations.length) {
            memoryList = data.translations;
            try { localStorage.setItem('quranenc_list_cache', JSON.stringify(memoryList)); } catch (e) {}
        }
    } catch (e) {}
    return memoryList || [];
};

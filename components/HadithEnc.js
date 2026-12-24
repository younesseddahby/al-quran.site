import { t, getCurrentLanguage } from '../i18n.js';
import { fetchWithRetry } from '../utils/fetchUtils.js';
import { sourceLineHtml } from '../utils/sourceLink.js';
import { ArrowLeftIcon, ArrowRightIcon, ShareIcon, ChevronRightIcon } from './Icons.js';

// HadeethEnc (IslamHouse) hadith by topic, used under Abdullah Radman's
// terms: text shown in full exactly as published, source shown where the
// content appears, content stays free, latest version from the live API,
// errors reported to admin@islamhouse.com.
const HADEETHENC_LANGS = [
    { code: 'en', label: 'English' },
    { code: 'fr', label: 'Français' },
    { code: 'es', label: 'Español' },
    { code: 'ar', label: 'العربية' },
];
const escapeHtml = (text) => String(text ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const hadeethEncLang = () => {
    const saved = localStorage.getItem('hadeethenc_lang');
    if (HADEETHENC_LANGS.some(l => l.code === saved)) return saved;
    const ui = getCurrentLanguage();
    return HADEETHENC_LANGS.some(l => l.code === ui) ? ui : 'en';
};

export const fetchHadeethEncOne = async (lang, id) => {
    const res = await fetchWithRetry(`https://hadeethenc.com/api/v1/hadeeths/one/?language=${lang}&id=${id}`);
    return res.json();
};

export const renderHadithEnc = (container, props = {}) => {
    const isRtl = getCurrentLanguage() === 'ar';
    const BackIcon = isRtl ? ArrowRightIcon : ArrowLeftIcon;
    let state = {
        view: 'categories', // categories | list | detail
        lang: hadeethEncLang(),
        categories: [],
        category: null,
        items: [],
        page: 1,
        lastPage: 1,
        detail: null,
        loading: false,
        error: null,
    };

    const attributionLine = (h) => [h?.attribution, h?.grade].filter(Boolean).join(' · ');

    const shareHadith = async (h) => {
        const text = `"${h.hadeeth}"\n\n${attributionLine(h)}\nSource: HadeethEnc.com\n\nRead more at: ${window.location.origin}`;
        if (navigator.share) {
            try { await navigator.share({ title: h.title || 'Hadith', text }); return; } catch (e) {}
        }
        try {
            await navigator.clipboard.writeText(text);
            if (window.showToast) window.showToast(t('ayahCopied'), 'success');
        } catch (e) {}
    };

    const langPicker = () => `
        <select id="hadeethenc-lang" aria-label="Hadith language" class="px-3 py-1.5 bg-white rounded-lg border border-slate-200 text-[12px] font-bold text-slate-600 outline-none">
            ${HADEETHENC_LANGS.map(l => `<option value="${l.code}" ${l.code === state.lang ? 'selected' : ''}>${l.label}</option>`).join('')}
        </select>`;

    const render = () => {
        const dir = state.lang === 'ar' ? 'rtl' : 'ltr';
        let body = '';
        if (state.loading) {
            body = `<div class="py-6" role="status"><p class="text-sm font-bold text-slate-600 mb-4">${t('loading')}</p><div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">${'<div class="h-28 rounded-2xl border border-[#e4e7ec] bg-slate-50 animate-pulse"></div>'.repeat(6)}</div></div>`;
        } else if (state.error) {
            body = `<div class="text-center py-16 text-slate-500"><p class="font-medium mb-4">${escapeHtml(state.error)}</p><button type="button" id="hadeethenc-retry" class="btn-primary px-4 min-h-[44px] rounded-xl text-sm font-bold">${t('retry')}</button></div>`;
        } else if (state.view === 'categories') {
            body = `<div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-x-8">${state.categories.map(c => `
                <button type="button" data-cat="${escapeHtml(c.id)}" class="hadeethenc-cat w-full text-left py-3 border-b border-slate-200/70 cursor-pointer group flex items-center gap-3">
                    <div class="flex-1 min-w-0">
                        <h3 class="font-bold text-sm md:text-base text-slate-800 group-hover:text-theme-600 truncate">${escapeHtml(c.title)}</h3>
                        <p class="text-[11px] font-bold uppercase tracking-wider text-slate-500 mt-0.5"><bdi>${escapeHtml(c.hadeeths_count)}</bdi> ${t('hadiths')}</p>
                    </div>
                    <div class="w-6 h-6 shrink-0 rounded-full bg-slate-100 flex items-center justify-center text-slate-500">${ChevronRightIcon({ className: `w-3 h-3 ${dir === 'rtl' ? 'rotate-180' : ''}` })}</div>
                </button>`).join('')}</div>
                <p class="text-[12px] text-slate-600 mt-6"><bdi dir="ltr">${sourceLineHtml('HadeethEnc.com')}</bdi></p>`;
        } else if (state.view === 'list') {
            body = `
                <button type="button" id="hadeethenc-back" class="mb-4 px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-[12px] font-bold text-slate-600 flex items-center gap-1">${BackIcon({ className: 'w-4 h-4' })} ${t('back')}</button>
                <h3 class="font-bold text-lg text-slate-900 mb-2">${escapeHtml(state.category?.title || '')}</h3>
                <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-x-8">${state.items.map(h => `
                    <button type="button" data-id="${escapeHtml(h.id)}" class="hadeethenc-item w-full text-left py-3 border-b border-slate-200/70 cursor-pointer group">
                        <p class="text-sm md:text-base text-slate-800 group-hover:text-theme-600 leading-relaxed break-words">${escapeHtml(h.title)}</p>
                    </button>`).join('')}</div>
                <div class="flex items-center justify-between mt-6">
                    <button type="button" id="hadeethenc-prev" aria-label="Previous page" ${state.page <= 1 ? 'disabled' : ''} class="px-4 py-2 bg-white border border-slate-200 rounded-xl text-sm font-bold text-slate-700 disabled:opacity-40">←</button>
                    <span class="text-xs font-bold text-slate-600"><bdi dir="ltr">${state.page} / ${state.lastPage}</bdi></span>
                    <button type="button" id="hadeethenc-next" aria-label="Next page" ${state.page >= state.lastPage ? 'disabled' : ''} class="btn-primary px-4 min-h-[44px] rounded-xl text-sm font-bold disabled:opacity-40">→</button>
                </div>
                <p class="text-[12px] text-slate-600 mt-6"><bdi dir="ltr">${sourceLineHtml('HadeethEnc.com')}</bdi></p>`;
        } else if (state.view === 'detail' && state.detail) {
            const h = state.detail;
            body = `
                <button type="button" id="hadeethenc-back" class="mb-4 px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-[12px] font-bold text-slate-600 flex items-center gap-1">${BackIcon({ className: 'w-4 h-4' })} ${t('back')}</button>
                <h3 class="font-bold text-lg md:text-xl text-slate-900 leading-relaxed mb-4 break-words">${escapeHtml(h.title)}</h3>
                ${h.arabic ? `<p dir="rtl" class="font-amiri text-xl leading-[1.9] text-right text-slate-800 mb-4">${escapeHtml(h.arabic)}</p>` : ''}
                <p class="text-base md:text-lg leading-relaxed text-slate-800 whitespace-pre-line mb-4 break-words">${escapeHtml(h.hadeeth)}</p>
                <p class="text-sm font-bold text-theme-600 mb-6">${escapeHtml(attributionLine(h))}</p>
                ${h.explanation ? `<p class="text-xs font-bold uppercase tracking-widest text-slate-500 mb-2">${t('explanation')}</p>
                <p class="text-base leading-relaxed text-slate-700 whitespace-pre-line mb-6">${escapeHtml(h.explanation)}</p>` : ''}
                ${(h.hints && h.hints.length) ? `<p class="text-xs font-bold uppercase tracking-widest text-slate-500 mb-2">${t('benefits')}</p>
                <ul class="list-disc ps-5 space-y-2 mb-6">${h.hints.map(x => `<li class="text-base leading-relaxed text-slate-700 whitespace-pre-line">${escapeHtml(x)}</li>`).join('')}</ul>` : ''}
                <button type="button" id="hadeethenc-share" class="px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-bold text-slate-700 flex items-center gap-2">${ShareIcon({ className: 'w-4 h-4' })} ${t('share')}</button>
                <p class="text-[12px] text-slate-600 mt-6"><bdi dir="ltr">${sourceLineHtml('HadeethEnc.com')}</bdi></p>`;
        }
        container.innerHTML = `
            <div dir="${dir}" class="w-full py-6 md:py-10">
                <div class="flex items-center justify-between gap-3 mb-6">
                    <h2 class="text-2xl md:text-3xl font-bold font-display text-slate-900 tracking-tight">${t('hadith')}</h2>
                    ${langPicker()}
                </div>
                ${body}
            </div>`;
        const langSel = container.querySelector('#hadeethenc-lang');
        if (langSel) langSel.onchange = () => {
            state.lang = langSel.value;
            localStorage.setItem('hadeethenc_lang', state.lang);
            state.view = 'categories'; state.category = null; state.detail = null;
            loadCategories();
        };
        container.querySelector('#hadeethenc-retry')?.addEventListener('click', () => {
            if (state.view === 'categories') loadCategories();
            else if (state.view === 'list') loadList(state.page);
            else loadCategories();
        });
        container.querySelectorAll('.hadeethenc-cat').forEach(el => el.addEventListener('click', () => {
            state.category = state.categories.find(c => String(c.id) === el.dataset.cat);
            state.page = 1;
            loadList(1);
        }));
        container.querySelectorAll('.hadeethenc-item').forEach(el => el.addEventListener('click', () => loadDetail(el.dataset.id)));
        container.querySelector('#hadeethenc-back')?.addEventListener('click', () => {
            if (state.view === 'detail') { state.view = 'list'; state.detail = null; render(); }
            else { state.view = 'categories'; render(); }
        });
        container.querySelector('#hadeethenc-prev')?.addEventListener('click', () => loadList(state.page - 1));
        container.querySelector('#hadeethenc-next')?.addEventListener('click', () => loadList(state.page + 1));
        container.querySelector('#hadeethenc-share')?.addEventListener('click', () => { if (state.detail) shareHadith(state.detail); });
    };

    const loadCategories = async () => {
        state.loading = true; state.error = null; render();
        try {
            const res = await fetchWithRetry(`https://hadeethenc.com/api/v1/categories/roots/?language=${state.lang}`);
            const data = await res.json();
            state.categories = Array.isArray(data) ? data : [];
            state.view = 'categories';
        } catch (e) {
            console.error(e);
            state.error = 'Could not load hadith categories.';
        }
        state.loading = false; render();
    };

    const loadList = async (page) => {
        if (!state.category) { state.view = 'categories'; render(); return; }
        state.loading = true; state.error = null; render();
        try {
            const res = await fetchWithRetry(`https://hadeethenc.com/api/v1/hadeeths/list/?language=${state.lang}&category_id=${state.category.id}&page=${page}&per_page=20`);
            const data = await res.json();
            state.items = data.data || [];
            state.page = parseInt(data.meta?.current_page, 10) || page;
            state.lastPage = parseInt(data.meta?.last_page, 10) || 1;
            state.view = 'list';
        } catch (e) {
            console.error(e);
            state.error = 'Could not load hadith list.';
        }
        state.loading = false; render();
    };

    const loadDetail = async (id) => {
        state.loading = true; state.error = null; render();
        try {
            state.detail = await fetchHadeethEncOne(state.lang, id);
            if (state.lang !== 'ar') {
                try {
                    const ar = await fetchHadeethEncOne('ar', id);
                    if (ar?.hadeeth) state.detail.arabic = ar.hadeeth;
                } catch (e) {}
            }
            state.view = 'detail';
        } catch (e) {
            console.error(e);
            state.error = 'Could not load this hadith.';
        }
        state.loading = false; render();
    };

    loadCategories();
};

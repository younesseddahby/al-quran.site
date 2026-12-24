import { t, getCurrentLanguage } from '../i18n.js';
import { fetchWithRetry } from '../utils/fetchUtils.js';
import { linkifySource, sourceLineHtml } from '../utils/sourceLink.js';
import { BookOpenIcon, ShareIcon } from './Icons.js';

// IslamHouse library (books, articles, audio lectures, videos), used under
// Abdullah Radman's terms: content shown exactly as published, source shown
// where it appears, content stays free, latest version from the live API,
// errors reported to admin@islamhouse.com. Fatwas are intentionally excluded.
// Attachments stream/open from IslamHouse hosting, never proxied.
// Public demo key published by IslamHouse in its official GitHub hub README
// ("No sign-up and no key to request"). Replace with Youness's own key if
// Abdullah provides one.
const ISLAMHOUSE_API_KEY = 'paV29H2gm56kvLPy';
const TYPES = [
    { id: 'books', labelKey: 'libraryBooks' },
    { id: 'articles', labelKey: 'libraryArticles' },
    { id: 'audios', labelKey: 'libraryAudio' },
    { id: 'videos', labelKey: 'libraryVideo' },
];
const LANGS = [
    { code: 'en', label: 'English' },
    { code: 'fr', label: 'Français' },
    { code: 'es', label: 'Español' },
    { code: 'ar', label: 'العربية' },
];
const esc = (text) => String(text ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const attributionOf = (item) => {
    const people = (item.prepared_by || [])
        .filter(p => p && p.title)
        .map(p => `${/author/i.test(p.kind || '') ? t('author') : t('preparedBy')}: ${p.title}`);
    return [...people, 'Source: IslamHouse.com'].join(' · ');
};

export const renderLibrary = (container, props = {}) => {
    const ui = getCurrentLanguage();
    let state = {
        type: 'books',
        lang: LANGS.some(l => l.code === localStorage.getItem('islamhouse_lang'))
            ? localStorage.getItem('islamhouse_lang')
            : (LANGS.some(l => l.code === ui) ? ui : 'en'),
        page: 1,
        pages: 1,
        items: [],
        loading: true,
        failed: false,
    };

    const root = document.createElement('div');
    root.className = 'w-full py-2';
    container.appendChild(root);

    const attachmentHtml = (item) => (item.attachments || []).filter(att => /^https?:\/\//i.test(att.url || '')).map(att => {
        const url = esc(att.url);
        const label = esc(att.description || item.title);
        const isPdf = /pdf/i.test(att.extension_type || '');
        const meta = [isPdf ? null : att.extension_type, att.size].filter(Boolean).join(' · ');
        if (/mp3|wav|ogg/i.test(att.extension_type || '')) {
            return `<div class="mt-3"><audio controls preload="none" class="w-full" src="${url}"></audio><p class="text-[11px] text-slate-500 mt-1">${label}${meta ? ` (${esc(meta)})` : ''}</p></div>`;
        }
        if (/mp4|webm|mov/i.test(att.extension_type || '')) {
            return `<div class="mt-3"><video controls preload="none" playsinline class="w-full rounded-xl bg-black" src="${url}"></video><p class="text-[11px] text-slate-500 mt-1">${label}${meta ? ` (${esc(meta)})` : ''}</p></div>`;
        }
        const openLabel = isPdf ? t('openPdf') : `${t('openFile') || 'Open file'}${att.extension_type ? ` (${String(att.extension_type).toUpperCase()})` : ''}`;
        return `<a href="${url}" target="_blank" rel="noopener" aria-label="${esc(openLabel)}" class="px-3 py-1.5 btn-primary rounded-lg text-[12px] font-bold min-h-[44px] inline-flex items-center justify-center max-w-full break-words text-center"><bdi>${esc(openLabel)}</bdi>${meta ? ` · ${esc(meta)}` : ''}</a>`;
    }).join('');

    const render = () => {
        if (state.failed) {
            // Section hides on API failure rather than showing broken content.
            root.innerHTML = `<div class="text-center py-16">
                <p class="text-sm text-slate-500 mb-4">${esc(t('libraryUnavailable') || 'Library is unavailable right now.')}</p>
                <button type="button" id="library-back" class="px-4 py-2 bg-white border border-slate-200 rounded-lg text-sm font-bold text-slate-600">${esc(t('back') || 'Back')}</button>
                <button type="button" id="library-retry" class="btn-primary px-4 min-h-[44px] rounded-lg text-sm font-bold">${esc(t('retry'))}</button>
            </div>`;
            root.querySelector('#library-back')?.addEventListener('click', () => props.onBack?.());
            root.querySelector('#library-retry')?.addEventListener('click', () => load());
            return;
        }
        root.innerHTML = `
            <div class="flex items-center gap-3 mb-1">
                <div class="w-11 h-11 rounded-xl bg-theme-500/10 flex items-center justify-center text-theme-600">${BookOpenIcon({ className: 'w-5 h-5' })}</div>
                <div>
                    <h2 class="text-2xl md:text-3xl font-bold text-slate-900 tracking-tight">${esc(t('library') || 'Library')}</h2>
                    <p class="text-sm text-slate-600"><bdi dir="ltr">${sourceLineHtml('IslamHouse.com')}</bdi></p>
                </div>
            </div>
            <div class="flex flex-wrap items-center gap-2 my-4">
                ${TYPES.map(ty => `<button type="button" data-type="${ty.id}" class="px-3 py-1.5 rounded-full text-[12px] font-bold border ${state.type === ty.id ? 'btn-primary' : 'bg-white text-slate-600 border-slate-200'}">${esc(t(ty.labelKey))}</button>`).join('')}
                <select id="library-lang" aria-label="Language" class="ms-auto px-3 py-1.5 bg-white rounded-lg border border-slate-200 text-[12px] font-bold text-slate-600 outline-none">
                    ${LANGS.map(l => `<option value="${l.code}" ${state.lang === l.code ? 'selected' : ''}>${l.label}</option>`).join('')}
                </select>
            </div>
            ${state.loading ? `<div class="py-6" role="status"><p class="text-sm font-bold text-slate-600 mb-4">${t('loading')}</p><div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">${'<div class="h-28 rounded-2xl border border-[#e4e7ec] bg-slate-50 animate-pulse"></div>'.repeat(6)}</div></div>` : `
            ${state.items.length === 0 ? `<p class="text-sm text-slate-500 py-10 text-center">${esc(t('noResultsFound') || 'No results found.')}</p>` : ''}
            <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3" dir="${state.lang === 'ar' ? 'rtl' : 'ltr'}">
                ${state.items.map((item, i) => `
                <article class="surface-card p-4 flex gap-4 h-full min-w-0">
                    ${item.image && /^https?:\/\//i.test(item.image) ? `<img src="${esc(item.image)}" alt="" loading="lazy" class="w-16 h-20 object-cover rounded-lg shrink-0 bg-slate-100">` : ''}
                    <div class="min-w-0 flex-1">
                        <h3 class="font-bold text-sm text-slate-800 leading-snug break-words">${esc(item.title)}</h3>
                        ${item.description ? `<p class="text-xs text-slate-500 leading-relaxed mt-1 break-words">${esc(item.description)}</p>` : ''}
                        <p class="text-[12px] text-slate-600 mt-2 break-words"><bdi>${linkifySource(attributionOf(item))}</bdi></p>
                        <div class="mt-3 flex flex-wrap items-center gap-2">
                        ${attachmentHtml(item)}
                        <button type="button" data-share="${i}" class="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-[12px] font-bold text-slate-600 min-h-[44px] max-w-full">${ShareIcon({ className: 'w-3.5 h-3.5' })} ${esc(t('share'))}</button>
                        </div>
                    </div>
                </article>`).join('')}
            </div>
            <div class="flex items-center justify-between mt-5">
                <button type="button" id="library-prev" ${state.page <= 1 ? 'disabled' : ''} class="px-4 py-2 bg-white border border-slate-200 rounded-lg text-sm font-bold text-slate-600 disabled:opacity-40">${esc(t('previous'))}</button>
                <span class="text-xs text-slate-600 font-medium"><bdi dir="ltr">${state.page} / ${state.pages}</bdi></span>
                <button type="button" id="library-next" ${state.page >= state.pages ? 'disabled' : ''} class="px-4 py-2 bg-white border border-slate-200 rounded-lg text-sm font-bold text-slate-600 disabled:opacity-40">${esc(t('next'))}</button>
            </div>`}
        `;
        root.querySelectorAll('[data-type]').forEach(b => b.addEventListener('click', () => {
            state.type = b.dataset.type; state.page = 1; load();
        }));
        root.querySelector('#library-lang')?.addEventListener('change', (e) => {
            state.lang = e.target.value; state.page = 1;
            localStorage.setItem('islamhouse_lang', state.lang); load();
        });
        root.querySelector('#library-prev')?.addEventListener('click', () => { state.page--; load(); });
        root.querySelector('#library-next')?.addEventListener('click', () => { state.page++; load(); });
        root.querySelectorAll('[data-share]').forEach(b => b.addEventListener('click', async () => {
            const item = state.items[Number(b.dataset.share)];
            const url = item.attachments?.[0]?.url || '';
            const text = `${item.title}\n${attributionOf(item)}${url ? `\n${url}` : ''}`;
            try {
                if (navigator.share) await navigator.share({ title: item.title, text, url });
                else await navigator.clipboard.writeText(text);
            } catch (e) { /* user cancelled */ }
        }));
    };

    const load = async () => {
        state.loading = true; state.failed = false; render();
        try {
            const url = `https://api3.islamhouse.com/v3/${ISLAMHOUSE_API_KEY}/main/${state.type}/${state.lang}/${state.lang}/${state.page}/12/json`;
            const res = await fetchWithRetry(url);
            const data = await res.json();
            if (!Array.isArray(data.data)) throw new Error('Unexpected IslamHouse response');
            state.items = data.data;
            state.pages = parseInt(data.links?.pages_number, 10) || 1;
        } catch (e) {
            console.warn('IslamHouse library unavailable:', e);
            state.failed = true;
        } finally {
            state.loading = false; render();
        }
    };

    load();
};

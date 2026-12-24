import { ArrowLeftIcon, ArrowRightIcon, GithubIcon, EmailIcon } from './Icons.js';
import { t, getCurrentLanguage } from '../i18n.js';
import { fetchQuranEncListCached } from '../utils/quranEncCache.js';
import { linkifySource } from '../utils/sourceLink.js';

export const resetSettingsPageState = () => {};

const escapeHtml = (text) => String(text ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const FONT_OPTIONS = [
    'noto_naskh_arabic', 'amiri', 'scheherazade', 'vazirmatn', 'cairo', 'almarai',
    'tajawal', 'lateef', 'reem_kufi', 'alkalami', 'gulzar', 'el_messiri', 'changa',
    'mada', 'harmattan', 'lalezar', 'kufam', 'aref_ruqaa', 'mirza',
];
const SIZE_OPTIONS = ['x-small', 'small', 'medium', 'large', 'x-large', 'xx-large', 'xxx-large'];
const SIZE_LABEL_KEYS = {
    'x-small': 'fontSizeXSmall', small: 'fontSizeSmall', medium: 'fontSizeMedium',
    large: 'fontSizeLarge', 'x-large': 'fontSizeXLarge',
    'xx-large': 'fontSizeXXLarge', 'xxx-large': 'fontSizeXXXLarge',
};
const RECITERS = [
    { id: 'Alafasy_128kbps', name: 'Mishary Rashid Alafasy' },
    { id: 'Husary_128kbps', name: 'Mahmoud Khalil Al-Husary' },
    { id: 'Minshawy_Murattal_128kbps', name: 'Mohamed Siddiq El-Minshawi' },
    { id: 'Abdurrahmaan_As-Sudais_192kbps', name: 'Abdul Rahman Al-Sudais' },
    { id: 'Ghamadi_40kbps', name: 'Saad Al-Ghamdi' },
];
const APP_LANGS = [
    ['ar', 'العربية'], ['en', 'English'], ['fr', 'Français'],
    ['es', 'Español'], ['id', 'Indonesia'], ['tr', 'Türkçe'],
];
const CONTENT_LANGS = [
    ['ar', 'العربية'], ['en', 'English'], ['fr', 'Français'], ['es', 'Español'],
];

// Book icon for Credits & Sources: the sources are books/content providers.
const BookIcon = ({ className = 'w-5 h-5' } = {}) => `
    <svg class="${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M12 6c-1.5-1.6-3.8-2.5-7-2.5v14c3.2 0 5.5.9 7 2.5 1.5-1.6 3.8-2.5 7-2.5v-14c-3.2 0-5.5.9-7 2.5z"/>
        <path d="M12 6v14"/>
    </svg>`;
const ChevronIcon = ({ className = 'w-4 h-4' } = {}) => `
    <svg class="${className} rtl:-scale-x-100" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="m9 6 6 6-6 6"/>
    </svg>`;

export const renderSettingsPage = (container, props) => {
    const {
        language, setLanguage,
        readerDisplayMode, setReaderDisplayMode,
        fontSize, setFontSize,
        arabicFont, setArabicFont,
        onBack, onOpenCredits,
    } = props;
    const isRtl = getCurrentLanguage() === 'ar';
    const BackIcon = isRtl ? ArrowRightIcon : ArrowLeftIcon;
    const uiLang = getCurrentLanguage();
    const stored = (key, fallback) => localStorage.getItem(key) || fallback;
    const contentLang = (key) => stored(key, ['en', 'fr', 'es', 'ar'].includes(uiLang) ? uiLang : 'en');

    // One group = small heading + one card of hairline-divided rows.
    const group = (title, rows) => `
        <section>
            <h2 class="text-sm font-bold text-[#101828] mb-2 px-1">${title}</h2>
            <div class="surface-card divide-y divide-[#e4e7ec] overflow-hidden">${rows}</div>
        </section>`;
    // Label on one side, control on the other (stacks on small screens).
    const row = (label, control) => `
        <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-6 px-5 py-4">
            <p class="text-sm font-semibold text-[#101828] shrink-0">${label}</p>
            <div class="w-full sm:w-72 shrink-0">${control}</div>
        </div>`;
    // Full-width control under its label (segmented, translation, font preview).
    const stackedRow = (label, control) => `
        <div class="px-5 py-4">
            <p class="text-sm font-semibold text-[#101828] mb-3">${label}</p>
            ${control}
        </div>`;
    const select = (id, label, options, current, dir) => `
        <select id="${id}" ${dir ? `dir="${dir}"` : ''} aria-label="${label}" class="w-full min-h-[44px] ps-3 pe-10 bg-white rounded-lg border border-slate-300 text-sm font-semibold text-slate-700">
            ${options.map(([value, text]) => `<option value="${escapeHtml(value)}" ${value === current ? 'selected' : ''}>${escapeHtml(text)}</option>`).join('')}
        </select>`;
    const segmented = (attr, options, current) => `
        <div class="flex p-1 bg-white border border-[#e4e7ec] rounded-2xl w-full">
            ${options.map(([id, label]) => `<button type="button" data-${attr}="${id}" aria-pressed="${current === id}" class="flex-1 min-h-[44px] px-2 text-[13px] font-bold rounded-xl ${current === id ? 'btn-primary' : 'text-slate-600'}">${label}</button>`).join('')}
        </div>`;
    const linkRow = (inner, label) => `
        <span class="icon-square">${inner}</span>
        <span class="flex-1 text-sm font-semibold text-[#101828] text-start">${label}</span>
        <span class="text-slate-400">${ChevronIcon()}</span>`;

    container.innerHTML = `
        <div class="max-w-2xl mx-auto w-full pb-16">
            <header class="flex items-center gap-3 py-4 border-b border-[#e4e7ec] mb-6">
                <button type="button" id="main-back-btn" aria-label="${t('back')}" class="min-w-[44px] min-h-[44px] rounded-xl hover:bg-slate-50 border border-slate-200 flex items-center justify-center text-slate-700">
                    ${BackIcon({ className: 'w-5 h-5' })}
                </button>
                <div>
                    <h1 class="text-2xl font-bold text-[#101828] tracking-tight">${t('settings')}</h1>
                    <p class="text-sm text-slate-600">${t('customizeExperience')}</p>
                </div>
            </header>

            <div class="space-y-7">
                ${group(t('language'), `
                    ${row(t('language'), select('settings-language', t('language'), APP_LANGS, language))}
                    ${row(t('hadithLanguage'), select('settings-hadith-lang', t('hadithLanguage'), CONTENT_LANGS, contentLang('hadeethenc_lang')))}
                    ${row(t('libraryLanguage'), select('settings-library-lang', t('libraryLanguage'), CONTENT_LANGS, contentLang('islamhouse_lang')))}
                `)}

                ${group(t('settingsReading'), `
                    ${stackedRow(t('displayMode'), segmented('mode', [['both', t('displayBoth')], ['translation', t('displayTranslation')], ['arabic', t('displayArabic')]], readerDisplayMode))}
                    ${stackedRow(t('translation'), `
                        <select id="settings-translation" dir="ltr" aria-label="${t('translation')}" class="w-full min-h-[44px] ps-3 pe-10 bg-white rounded-lg border border-slate-300 text-[13px] font-semibold text-slate-700">
                            <option value="${escapeHtml(stored('quranenc_translation', 'english_rwwad'))}">${t('loading')}</option>
                        </select>
                        <p id="settings-translation-attribution" class="text-[12px] text-slate-600 mt-2"></p>`)}
                    ${row(t('fontSize'), select('settings-font-size', t('fontSize'), SIZE_OPTIONS.map(id => [id, t(SIZE_LABEL_KEYS[id]) || id]), fontSize))}
                    ${stackedRow(t('arabicFont'), `
                        ${select('settings-font', t('arabicFont'), FONT_OPTIONS.map(id => [id, t('font_' + id) || id]), arabicFont)}
                        <p id="settings-font-preview" class="preview-${arabicFont} text-3xl text-center text-slate-900 pt-4" dir="rtl">بِسْمِ اللهِ الرَّحْمٰنِ الرَّحِيْمِ</p>`)}
                `)}

                ${group(t('settingsAudio'), `
                    ${row(t('reciter'), select('settings-reciter', t('reciter'), RECITERS.map(r => [r.id, r.name]), stored('ayahReciter', RECITERS[0].id), 'ltr'))}
                    ${row(t('repeat'), select('settings-repeat', t('repeat'), [1, 2, 3, 5, 10].map(n => [String(n), `${n}×`]), stored('ayahRepeat', '1')))}
                    ${row(t('range'), select('settings-range', t('range'), [1, 3, 5, 10, 20].map(n => [String(n), `${n} ${t('ayahs')}`]), stored('ayahRange', '1')))}
                `)}

                ${group(t('about'), `
                    <button type="button" id="open-credits-btn" class="w-full flex items-center gap-3 px-5 py-3.5 hover:bg-slate-50">
                        ${linkRow(BookIcon(), t('credits'))}
                    </button>
                    <a href="https://github.com/younesseddahby" target="_blank" rel="noopener noreferrer" class="flex items-center gap-3 px-5 py-3.5 hover:bg-slate-50">
                        ${linkRow(GithubIcon({ className: 'w-5 h-5' }), 'GitHub')}
                    </a>
                    <a href="mailto:youness@eddahby.dev" class="flex items-center gap-3 px-5 py-3.5 hover:bg-slate-50">
                        ${linkRow(EmailIcon({ className: 'w-5 h-5' }), '<span dir="ltr">youness@eddahby.dev</span>')}
                    </a>
                `)}

                ${group(t('settingsData'), `
                    <button type="button" id="clear-ai-chat-btn" class="w-full min-h-[52px] px-5 text-start text-sm font-semibold text-slate-700 hover:bg-slate-50">${t('clearAiChat')}</button>
                    <button type="button" id="reset-settings-btn" class="w-full min-h-[52px] px-5 text-start text-sm font-semibold text-slate-700 hover:bg-slate-50">${t('resetDefaults')}</button>
                `)}
            </div>

            <p class="pt-8 text-center text-sm text-slate-500">${t('madeForCommunity')}</p>
        </div>`;

    // App skips re-rendering this tab on toggle, so controls update in place.
    const wireSegmented = (attr, onPick) => {
        container.querySelectorAll(`[data-${attr}]`).forEach(btn => btn.addEventListener('click', () => {
            container.querySelectorAll(`[data-${attr}]`).forEach(b => {
                const on = b === btn;
                b.classList.toggle('btn-primary', on);
                b.classList.toggle('text-slate-600', !on);
                b.setAttribute('aria-pressed', String(on));
            });
            onPick(btn.dataset[attr.replace(/-([a-z])/g, (_, c) => c.toUpperCase())]);
        }));
    };
    const onChange = (id, fn) => container.querySelector(id)?.addEventListener('change', (e) => fn(e.target.value));

    container.querySelector('#main-back-btn')?.addEventListener('click', onBack);
    container.querySelector('#open-credits-btn')?.addEventListener('click', onOpenCredits);
    wireSegmented('mode', (v) => setReaderDisplayMode(v));
    onChange('#settings-language', (v) => setLanguage(v));
    onChange('#settings-hadith-lang', (v) => localStorage.setItem('hadeethenc_lang', v));
    onChange('#settings-library-lang', (v) => localStorage.setItem('islamhouse_lang', v));
    onChange('#settings-font-size', (v) => setFontSize(v));
    onChange('#settings-reciter', (v) => localStorage.setItem('ayahReciter', v));
    onChange('#settings-repeat', (v) => localStorage.setItem('ayahRepeat', v));
    onChange('#settings-range', (v) => localStorage.setItem('ayahRange', v));

    const fontSelect = container.querySelector('#settings-font');
    fontSelect?.addEventListener('change', () => {
        setArabicFont(fontSelect.value);
        const preview = container.querySelector('#settings-font-preview');
        if (preview) preview.className = `preview-${fontSelect.value} text-3xl text-center text-slate-900 pt-4`;
    });

    // QuranEnc translation picker: same list + stored key the reader uses,
    // attribution shown where the choice appears (IslamHouse terms).
    const translationSelect = container.querySelector('#settings-translation');
    const attributionEl = container.querySelector('#settings-translation-attribution');
    const showAttribution = (list) => {
        const meta = (list || []).find(tr => tr.key === translationSelect.value);
        if (meta && attributionEl) {
            const name = (meta.title || '').split(' - ').slice(1).join(' - ') || meta.title;
            attributionEl.innerHTML = `<bdi dir="ltr">${linkifySource(`${name}, version ${meta.version}. Source: QuranEnc.com`)}</bdi>`;
        }
    };
    if (translationSelect) {
        fetchQuranEncListCached().then(list => {
            if (!translationSelect.isConnected) return;
            const current = stored('quranenc_translation', 'english_rwwad');
            translationSelect.innerHTML = (list || []).map(tr =>
                `<option value="${escapeHtml(tr.key)}" ${tr.key === current ? 'selected' : ''}>${escapeHtml(tr.title)}</option>`).join('')
                || `<option value="${escapeHtml(current)}">${escapeHtml(current)}</option>`;
            showAttribution(list);
            translationSelect.addEventListener('change', () => {
                localStorage.setItem('quranenc_translation', translationSelect.value);
                showAttribution(list);
            });
        }).catch(() => {});
    }

    container.querySelector('#clear-ai-chat-btn')?.addEventListener('click', () => {
        if (confirm(t('confirmClearChat'))) {
            localStorage.removeItem('ai_chat_history');
            window.showToast?.(t('done'), 'success');
        }
    });
    container.querySelector('#reset-settings-btn')?.addEventListener('click', () => {
        if (confirm(t('confirmResetSettings'))) {
            // Settings only: bookmarks, last-read and progress stay.
            ['language', 'theme', 'fontSize', 'arabicFont', 'readerDisplayMode',
             'quranenc_translation', 'hadeethenc_lang', 'islamhouse_lang',
             'ayahReciter', 'ayahRepeat', 'ayahRange', 'hadith_tab',
             'prayerLocation', 'isAutoLocation'].forEach(k => localStorage.removeItem(k));
            window.location.reload();
        }
    });
};

import { t } from '../i18n.js';

// Honest sourcing notice for bundled story content whose original source
// is not documented. Sourced alternatives: HadeethEnc topics (hadith tab)
// and the IslamHouse library, used under Abdullah Radman's terms.
export const sourceNoticeHtml = () => `
    <div role="note" class="surface-card px-4 py-3 text-sm text-slate-700 flex items-start gap-3">
        <span class="diamond-dot mt-1.5" aria-hidden="true"></span>
        <p>${t('sourceNote')}</p>
    </div>`;

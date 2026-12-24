// Attribution source links. The attribution text itself is never changed
// (IslamHouse terms: shown exactly as agreed); only the source domain
// inside it becomes a link to that source's website.
export const SOURCE_URLS = {
    'QuranEnc.com': 'https://quranenc.com',
    'HadeethEnc.com': 'https://hadeethenc.com',
    'IslamHouse.com': 'https://islamhouse.com',
    'quran.com': 'https://quran.com',
    'MP3Quran.net': 'https://www.mp3quran.net',
    'EveryAyah.com': 'https://everyayah.com',
    'Aladhan.com': 'https://aladhan.com',
    'AlQuran.cloud': 'https://alquran.cloud',
};

const escapeHtml = (text) => String(text ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Escape plain text, then linkify any known source domain in it.
export const linkifySource = (text) => {
    let html = escapeHtml(text);
    for (const [domain, url] of Object.entries(SOURCE_URLS)) {
        html = html.split(domain).join(
            `<a href="${url}" target="_blank" rel="noopener noreferrer" class="source-link">${domain}</a>`);
    }
    return html;
};

// "Source: X" line with X linked.
export const sourceLineHtml = (domain) => linkifySource(`Source: ${domain}`);

// Safe text for Leffy's answers: everything is escaped first, then only a few
// known things become links (the Victorian Virtual ED and the phone numbers
// Kimon can call). The full answer adds paragraphs, bullets and headings.
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const linkify = s => esc(s).replace(/\b(vved\.org\.au)\b/g, '<a href="https://$1" target="_blank" rel="noopener">$1</a>')
  .replace(/\b(000|1300 60 60 24|1800 022 222)\b/g, m => `<a href="tel:${m.replace(/\s/g, '')}">${m}</a>`);

// The full answer: plain text with blank-line paragraphs, "- " bullets and
// short "Heading:" lines. Nothing in it is ever read as HTML.
export function detailHtml(text) {
  const out = [];
  let bullets = [], para = [];
  const endList = () => { if (bullets.length) { out.push(`<ul class="dlist">${bullets.map(b => `<li>${linkify(b)}</li>`).join('')}</ul>`); bullets = []; } };
  const endPara = () => { if (para.length) { out.push(`<p>${linkify(para.join(' '))}</p>`); para = []; } };
  for (const raw of String(text || '').split('\n')) {
    const line = raw.trim();
    if (!line) { endPara(); endList(); continue; }
    const b = line.match(/^(?:[-*•]|\d+[.)])\s+(.*)$/);
    if (b) { endPara(); bullets.push(b[1]); continue; }
    endList();
    if (/^#{1,4}\s+/.test(line) || (line.length <= 60 && /:$/.test(line))) {
      endPara();
      out.push(`<h4>${esc(line.replace(/^#{1,4}\s+/, '').replace(/:$/, '').replace(/\*\*/g, ''))}</h4>`);
      continue;
    }
    para.push(line.replace(/\*\*/g, ''));
  }
  endPara(); endList();
  return out.join('');
}

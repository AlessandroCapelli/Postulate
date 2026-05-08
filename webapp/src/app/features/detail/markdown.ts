// Minimal markdown renderer for job descriptions.

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;' };

function escapeHtml(s: string): string {
  return s.replace(/[&<>]/g, c => ESC[c] ?? c);
}

const CODE_OPEN = '';
const CODE_CLOSE = '';
const CODE_RX = new RegExp(CODE_OPEN + '(\\d+)' + CODE_CLOSE, 'g');

function inline(s: string): string {
  const codes: string[] = [];
  const withPlaceholders = escapeHtml(s).replace(/`([^`]+)`/g, (_, code: string) => {
    const idx = codes.push(code) - 1;
    return CODE_OPEN + idx + CODE_CLOSE;
  });

  const formatted = withPlaceholders
    .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(?<=^|\W)\*([^*\n]+)\*(?=\W|$)/g, '<em>$1</em>');

  return formatted.replace(CODE_RX, (_, i: string) => '<code>' + codes[Number(i)] + '</code>');
}

export function renderMarkdown(text: string | null | undefined): string {
  if (!text) return '';
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const out: string[] = [];
  let para: string[] = [];
  let inList = false;

  const flushPara = () => {
    if (para.length === 0) return;
    out.push(`<p>${para.map(inline).join(' ')}</p>`);
    para = [];
  };
  const closeList = () => {
    if (inList) {
      out.push('</ul>');
      inList = false;
    }
  };

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) {
      flushPara();
      closeList();
      continue;
    }
    const h3 = line.match(/^###\s+(.+)$/);
    const h2 = line.match(/^##\s+(.+)$/);
    const h1 = line.match(/^#\s+(.+)$/);
    const li = line.match(/^[-*•]\s+(.+)$/);

    if (h3 || h2 || h1) {
      flushPara();
      closeList();
      out.push(`<h4>${inline((h3 ?? h2 ?? h1)![1])}</h4>`);
    } else if (li) {
      flushPara();
      if (!inList) {
        out.push('<ul>');
        inList = true;
      }
      out.push(`<li>${inline(li[1])}</li>`);
    } else {
      closeList();
      para.push(line);
    }
  }
  flushPara();
  closeList();
  return out.join('\n');
}

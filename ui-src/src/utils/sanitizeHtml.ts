import DOMPurify from 'dompurify';

const CONTROL_CHARS_RE = /[\u0000-\u001f\u007f-\u009f]/g;
const SCHEME_PREFIX_RE = /^[a-z][a-z0-9+.-]*:/i;

const ALLOWED_TAGS = [
  'p', 'br', 'div', 'span', 'b', 'strong', 'i', 'em', 'u', 's', 'del',
  'ul', 'ol', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote',
  'pre', 'code', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'a', 'hr',
];

const ALLOWED_ATTR = new Set(['href', 'title', 'colspan', 'rowspan']);

const FORBID_TAGS = [
  'script', 'style', 'iframe', 'object', 'embed', 'form', 'svg', 'math', 'base', 'meta', 'link',
];

const FORBID_ATTR = [
  'style', 'srcset', 'ping', 'xlink:href', 'formaction', 'poster', 'background', 'action',
];

export function stripControlChars(raw: string): string {
  return raw.replace(CONTROL_CHARS_RE, '');
}

function parseHttpBase(baseUrl?: string): URL | null {
  if (!baseUrl) return null;
  try {
    const cleaned = stripControlChars(baseUrl).trim();
    if (!cleaned) return null;
    const parsed = new URL(cleaned);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function sanitizeUrl(raw: string, options: { allowRelative?: boolean; baseUrl?: string } = {}): string | null {
  if (!raw) return null;
  const cleaned = stripControlChars(raw).trim();
  if (!cleaned || cleaned.startsWith('//')) return null;

  if (SCHEME_PREFIX_RE.test(cleaned)) {
    try {
      const parsed = new URL(cleaned);
      return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? cleaned : null;
    } catch {
      return null;
    }
  }

  const firstDelim = cleaned.search(/[/?#]/);
  const head = firstDelim >= 0 ? cleaned.slice(0, firstDelim) : cleaned;
  if (head.includes(':')) return null;

  if (!options.allowRelative) {
    const base = parseHttpBase(options.baseUrl);
    if (!base) return null;
    try {
      const parsed = new URL(cleaned, base);
      return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.href : null;
    } catch {
      return null;
    }
  }

  try {
    const base = parseHttpBase(options.baseUrl) || new URL('https://xxljob.invalid/');
    const parsed = new URL(cleaned, base);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? cleaned : null;
  } catch {
    return null;
  }
}

export function resolveExternalHref(raw: string, baseUrl?: string): string | null {
  if (!raw) return null;
  const cleaned = stripControlChars(raw).trim();
  if (!cleaned || cleaned.startsWith('//')) return null;

  if (SCHEME_PREFIX_RE.test(cleaned)) {
    try {
      const parsed = new URL(cleaned);
      return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.href : null;
    } catch {
      return null;
    }
  }

  const firstDelim = cleaned.search(/[/?#]/);
  const head = firstDelim >= 0 ? cleaned.slice(0, firstDelim) : cleaned;
  if (head.includes(':')) return null;

  const base = parseHttpBase(baseUrl);
  if (!base) return null;
  try {
    const resolved = new URL(cleaned, base);
    return resolved.protocol === 'http:' || resolved.protocol === 'https:' ? resolved.href : null;
  } catch {
    return null;
  }
}

export function sanitizeHtml(raw: string, options: { baseUrl?: string } = {}): string {
  if (!raw) return '';

  const purified = DOMPurify.sanitize(raw, {
    ALLOWED_TAGS,
    ALLOWED_ATTR: Array.from(ALLOWED_ATTR),
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
    FORBID_TAGS,
    FORBID_ATTR,
  });

  if (!purified) return '';

  const parser = new DOMParser();
  const doc = parser.parseFromString(purified, 'text/html');
  const allowedTagSet = new Set(ALLOWED_TAGS);

  const walk = (node: Node) => {
    const children = Array.from(node.childNodes);
    for (const child of children) {
      if (child.nodeType !== Node.ELEMENT_NODE) continue;
      const el = child as HTMLElement;
      const tag = el.tagName.toLowerCase();

      if (FORBID_TAGS.includes(tag)) {
        el.remove();
        continue;
      }
      if (!allowedTagSet.has(tag)) {
        const frag = doc.createDocumentFragment();
        while (el.firstChild) frag.appendChild(el.firstChild);
        el.replaceWith(frag);
        walk(node);
        return;
      }

      for (const attr of Array.from(el.attributes)) {
        const name = attr.name.toLowerCase();
        if (name.startsWith('on') || !ALLOWED_ATTR.has(name)) {
          el.removeAttribute(attr.name);
        }
      }

      if (tag === 'a') {
        const rawHref = el.getAttribute('href');
        if (rawHref !== null) {
          const safeHref = sanitizeUrl(rawHref, { allowRelative: true, baseUrl: options.baseUrl });
          if (safeHref) {
            el.setAttribute('href', safeHref);
            el.setAttribute('rel', 'noopener noreferrer');
          } else {
            el.removeAttribute('href');
          }
        }
        el.removeAttribute('target');
      }

      walk(el);
    }
  };

  walk(doc.body);
  return doc.body.innerHTML;
}

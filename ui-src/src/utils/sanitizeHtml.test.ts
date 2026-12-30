// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { resolveExternalHref, sanitizeHtml, sanitizeUrl } from './sanitizeHtml';

describe('sanitizeHtml', () => {
  it('blocks javascript: schemes obfuscated with HTML entities, control chars, or mixed case', () => {
    const payloads = [
      '<a href="java&#9;script:alert(1)">tab-entity</a>',
      '<a href="java&#10;script:alert(1)">lf-entity</a>',
      '<a href="java&#13;script:alert(1)">cr-entity</a>',
      '<a href="&#x09;javascript:alert(1)">hex-tab</a>',
      '<a href="&#106;&#97;&#118;&#97;&#115;&#99;&#114;&#105;&#112;&#116;&#58;alert(1)">full-entity</a>',
      '<a href="JaVaScRiPt:alert(1)">mixed</a>',
      `<a href="java\t\n\r\u0000script:alert(1)">raw-ctl</a>`,
      '<a href="vbscript:msgbox(1)">vb</a>',
    ];

    for (const payload of payloads) {
      const out = sanitizeHtml(payload);
      expect(out, payload).not.toMatch(/\bhref\s*=/i);
      expect(out.toLowerCase(), payload).not.toContain('javascript:');
      expect(out.toLowerCase(), payload).not.toContain('vbscript:');
    }
  });

  it('blocks data:, blob:, file:, and protocol-relative URLs', () => {
    const payloads = [
      '<a href="data:text/html,<script>alert(1)</script>">d</a>',
      '<a href="blob:https://example.com/123">b</a>',
      '<a href="file:///etc/passwd">f</a>',
      '<a href="//evil.example/phish">p</a>',
      '<img src="data:image/svg+xml,<svg onload=alert(1)>">',
      '<img src="//evil.example/track.png">',
    ];

    for (const payload of payloads) {
      const out = sanitizeHtml(payload);
      expect(out, payload).not.toMatch(/\b(href|src)\s*=/i);
    }
  });

  it('strips dangerous attributes and forbidden tags', () => {
    const input = [
      '<script>alert(1)</script>',
      '<iframe src="https://evil.example"></iframe>',
      '<svg><a xlink:href="javascript:alert(1)">svg-link</a></svg>',
      '<math><mtext>m</mtext></math>',
      '<form action="https://evil.example"><button formaction="javascript:alert(1)">go</button></form>',
      '<img src="/track.png" srcset="https://evil.example/x.png 2x" onerror="alert(1)" style="color:red" alt="shot">',
      '<a href="https://example.com/doc" ping="https://evil.example/p" onclick="alert(1)" target="_self" style="color:red">doc</a>',
    ].join('');

    const out = sanitizeHtml(input, { baseUrl: 'https://xxl-job.example.com/xxl-job-admin' });
    expect(out).not.toMatch(/<(script|iframe|svg|math|form|button|img)\b/i);
    expect(out).not.toMatch(/\b(srcset|ping|xlink:href|formaction|onerror|onclick|style|target)\s*=/i);
    expect(out).toContain('href="https://example.com/doc"');
    expect(out).toContain('rel="noopener noreferrer"');
  });

  it('preserves safe rich text markup and http/https links', () => {
    const input = '<div><span style="color:red">任务触发类型：</span>Cron<br><strong>OK</strong><table><thead><tr><th>A</th></tr></thead><tbody><tr><td>1</td></tr></tbody></table><pre><code>done</code></pre><a href="https://xxl-job.example.com/xxl-job-admin/joblog">Logs</a></div>';
    const out = sanitizeHtml(input);
    expect(out).toContain('任务触发类型：');
    expect(out).toContain('<strong>OK</strong>');
    expect(out).toContain('<table>');
    expect(out).toContain('<pre><code>done</code></pre>');
    expect(out).toContain('href="https://xxl-job.example.com/xxl-job-admin/joblog"');
    expect(out).toContain('rel="noopener noreferrer"');
  });
});

describe('sanitizeUrl & resolveExternalHref', () => {
  it('validates absolute and relative URLs strictly', () => {
    expect(sanitizeUrl('java\tscript:alert(1)')).toBeNull();
    expect(sanitizeUrl('//evil.example/x')).toBeNull();
    expect(sanitizeUrl('https://github.com/sav7ng/dbx-plugin-xxl-job')).toBe('https://github.com/sav7ng/dbx-plugin-xxl-job');
    expect(sanitizeUrl('/joblog', { allowRelative: true, baseUrl: 'https://xxl-job.example.com/xxl-job-admin' })).toBe('/joblog');
    expect(sanitizeUrl('/joblog', { allowRelative: false })).toBeNull();

    expect(resolveExternalHref('java\nscript:alert(1)', 'https://xxl-job.example.com/xxl-job-admin')).toBeNull();
    expect(resolveExternalHref('//evil.example', 'https://xxl-job.example.com/xxl-job-admin')).toBeNull();
    expect(resolveExternalHref('/joblog', 'https://xxl-job.example.com/xxl-job-admin')).toBe('https://xxl-job.example.com/joblog');
    expect(resolveExternalHref('https://example.com/x', 'https://xxl-job.example.com/xxl-job-admin')).toBe('https://example.com/x');
  });
});

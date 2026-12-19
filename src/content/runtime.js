'use strict';

globalThis.LawCheck.runtime = (() => {
  const text = e => (e?.innerText ?? e?.textContent ?? '').trim();
  const visible = e => Boolean(e?.getClientRects().length) && getComputedStyle(e).visibility !== 'hidden';
  const shown = selector => [...document.querySelectorAll(selector)].filter(visible);
  const disabled = e => e.matches('[disabled],[aria-disabled="true"],.ant-pagination-disabled');
  const typing = () => document.activeElement?.matches('input,textarea,[contenteditable="true"]');
  const spinning = () => shown('.ant-spin-spinning').length > 0;
  const compact = el => text(el).replace(/\s+/g, '');

  async function request(kind, data = {}) {
    let timer;
    try {
      return await Promise.race([
        chrome.runtime.sendMessage({ kind, ...data }),
        new Promise(resolve => {
          timer = setTimeout(() => resolve(false), kind === 'score' ? 17500 : 8000);
        }),
      ]);
    } catch {
      return false;
    } finally {
      clearTimeout(timer);
    }
  }

  return { text, visible, shown, disabled, typing, spinning, compact, request };
})();

'use strict';

// 隔离脚本和后台各有自己的命名空间，主页面脚本不加载此文件。
globalThis.UniLaw = (() => {
  const LIST = '#/publicityPage/more/';
  const DETAIL = '#/publicity/operationsManagement/review/';
  const POINTS = '#/work/points';
  const inApp = url =>
    url.origin === 'https://lawplatform.chinaunicom.cn' &&
    url.pathname === '/web/' &&
    !url.username &&
    !url.password;
  const isList = url => inApp(url) && url.hash.startsWith(LIST);
  function detailId(url) {
    if (!inApp(url) || !url.hash.startsWith(DETAIL + 'index?')) return '';
    const ids = new URLSearchParams(url.hash.slice(url.hash.indexOf('?') + 1)).getAll('articleId');
    return ids.length === 1 ? ids[0].trim() : '';
  }
  const maxPending = hasGoal => (hasGoal ? 1 : 2);
  async function fingerprint(value) {
    const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
    return Array.from(new Uint8Array(bytes), x => x.toString(16).padStart(2, '0')).join('');
  }
  return {
    platform: Object.freeze({ LIST, DETAIL, POINTS, inApp, isList, detailId, maxPending, fingerprint }),
  };
})();

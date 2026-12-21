export const MATCH = 'https://lawplatform.chinaunicom.cn/web/*';

const LIST = '#/publicityPage/more/';
const DETAIL = '#/publicity/operationsManagement/review/';
const POINTS = '#/work/points';
const inApp = (url: URL) =>
  url.origin === 'https://lawplatform.chinaunicom.cn' &&
  url.pathname === '/web/' &&
  !url.username &&
  !url.password;
const isList = (url: URL) => inApp(url) && url.hash.startsWith(LIST);
function detailId(url: URL) {
  if (!inApp(url) || !url.hash.startsWith(DETAIL + 'index?')) return '';
  const ids = new URLSearchParams(url.hash.slice(url.hash.indexOf('?') + 1)).getAll('articleId');
  return ids.length === 1 ? ids[0].trim() : '';
}
const maxPending = (hasGoal: unknown) => (hasGoal ? 1 : 2);
async function fingerprint(value: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), x => x.toString(16).padStart(2, '0')).join('');
}

export const platform = /* @__PURE__ */ Object.freeze({ LIST, DETAIL, POINTS, inApp, isList, detailId, maxPending, fingerprint });

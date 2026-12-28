export const MATCH = 'https://lawplatform.chinaunicom.cn/web/*';

export const LIST = '#/publicityPage/more/';
const DETAIL = '#/publicity/operationsManagement/review/';
export const DETAIL_PAGE = `${DETAIL}index?`;
const POINTS = '#/work/points';
// 法治信息 → 要闻热点。「更多」不带栏目参数时会进入未选中栏目的汇总列表。
const defaultList =
  '#/publicityPage/more/index?columnOne=3529e97d-5065-4236-8b45-a6f3535a6e34&columnTwo=71c4e368-ff8d-43e3-a888-58e609ddd23e';
const inApp = (url: URL) =>
  url.origin === 'https://lawplatform.chinaunicom.cn' &&
  url.pathname === '/web/' &&
  !url.username &&
  !url.password;
const isList = (url: URL) => inApp(url) && url.hash.startsWith(LIST);

const excluded =
  /^#\/(?:work|workbench|login|logout|signIn|sso|auth|oauth|callback|publicity\/operationsManagement)(?:Page)?(?:\/|$)/i;
const operation = /\/(?:edit|create|approval|approve|workflow|todo|task|exam|review)(?:\/|$)/i;

function pageKind(url: URL) {
  if (!inApp(url)) return 'hidden';
  const path = url.hash.split('?')[0] ?? '';
  if (path.startsWith(LIST)) return 'list';
  if (path.startsWith(DETAIL)) return 'detail';
  if (path === POINTS) return 'points';
  if (!path.startsWith('#/') || excluded.test(path) || operation.test(path)) return 'hidden';
  return 'guide';
}

// 只允许同站列表的栏目参数。首页登录凭证、搜索条件等均不进入进度和跳转地址。
function isEntryHash(hash: string) {
  return /^#\/publicityPage\/more\/index\?(?:columnOne=[\w-]{1,64}&)?columnTwo=[\w-]{1,64}$/.test(hash);
}

function detailId(url: URL) {
  if (!inApp(url) || !url.hash.startsWith(DETAIL_PAGE)) return '';
  const ids = new URLSearchParams(url.hash.slice(url.hash.indexOf('?') + 1)).getAll('articleId');
  return ids.length === 1 ? (ids[0] ?? '').trim() : '';
}

async function fingerprint(value: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), x => x.toString(16).padStart(2, '0')).join('');
}

export const accountScope = async (value: string) => `account:${await fingerprint(value)}`;
export const tabScope = (id: number) => `tab:${id}`;

export const platform = /* @__PURE__ */ Object.freeze({
  LIST,
  DETAIL,
  POINTS,
  defaultList,
  isEntryHash,
  pageKind,
  inApp,
  isList,
  detailId,
  fingerprint,
});

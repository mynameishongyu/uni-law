// 键名、读写和存储范围集中在这里。浏览器会话结束后，只有已识别账号的进度和历史保留。
/** @param {typeof chrome} api */
export function createStorage(api) {
  const store = api.storage.session;
  const jobKey = id => /** @type {const} */ (`job:${id}`);
  const childKey = id => /** @type {const} */ (`child:${id}`);
  const pointsKey = id => /** @type {const} */ (`points:${id}`);

  const clientKey = id => /** @type {const} */ (`client:${id}`);
  const historyKey = scope => /** @type {const} */ (`history:${scope}`);
  const activeKey = job => /** @type {const} */ (`progress:${job.scope}:${job.run}`);
  const area = scope => (scope.startsWith('tab:') ? store : api.storage.local);

  /** @template {keyof StorageRecords} K
   * @param {K} key
   */
  const get = async (key, area = store) => /** @type {StorageRecords} */ (await area.get(key))[key];

  /** @template {keyof StorageRecords} K
   * @param {K} key
   * @param {StorageRecords[K]} value
   */
  const put = (key, value) => store.set({ [key]: value });

  /** @template {keyof StorageRecords} K
   * @param {K} prefix
   * @returns {Promise<[string, StorageRecords[K]][]>}
   */
  async function entries(prefix, area = store) {
    const records = await area.get(null);
    const matching = Object.entries(records).filter(([key]) => key.startsWith(prefix));
    return /** @type {[string, StorageRecords[K]][]} */ (matching);
  }

  const active = job => get(activeKey(job), area(job.scope));

  async function write(job, state) {
    state.confirmed = job.confirmed;
    state.missed = job.missed;
    state.updated = Date.now();
    await area(job.scope).set({ [activeKey(job)]: state });
  }

  return {
    store, area, get, put, entries, jobKey, childKey, pointsKey, clientKey, historyKey, activeKey,
    active, write,
  };
}

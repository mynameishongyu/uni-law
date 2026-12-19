'use strict';

globalThis.LawCheck.detail = (() => {
  const { text, shown, spinning, disabled, request } = globalThis.LawCheck.runtime;
  let detail = null;
  const button = '.review-content-bottom-item';
  const active = b => Boolean(b?.classList.contains('review-content-bottom-item-active'));
  const eligible = b => b && !active(b) && text(b) === '点赞' && !disabled(b);
  function control() {
    const items = shown(button).filter(e => text(e).includes('点赞'));
    return items.length === 1 ? items[0] : null;
  }

  // 详情只接受后台登记的文档。用户接管、切换文章或操作结果不明时不再自动点击。
  function release(d) {
    if (!d || d.released) return;
    d.released = true;
    d.managed = false;
    if (d.claiming || d.owned) void request('release');
  }
  function enter() {
    const d = (detail = {
      url: location.href,
      managed: false,
      released: false,
      claiming: document.hidden,
      owned: false,
      locked: false,
      checking: false,
      closing: false,
      observed: null,
      stableAt: 0,
      activeAt: 0,
    });
    if (d.claiming) {
      request('claim').then(ok => {
        d.claiming = false;
        d.activeAt = 0;
        d.owned = ok === true;
        if (d.owned && !d.released && d === detail && d.url === location.href && document.hidden) d.managed = true;
        else if (d.owned) release(d);
      });
    }
  }
  function observe(d) {
    const b = control();
    if (b !== d.observed || !b || spinning()) {
      d.observed = b;
      d.stableAt = Date.now();
      d.activeAt = 0;
    }
    if (active(b)) {
      d.locked = true;
      if (!d.activeAt) d.activeAt = Date.now();
    } else d.activeAt = 0;
    return b;
  }
  function doLike(d, b) {
    if (
      !d.managed ||
      !document.hidden ||
      d.locked ||
      !eligible(b) ||
      b !== d.observed ||
      spinning() ||
      Date.now() - d.stableAt < 1500
    )
      return;
    d.locked = true;
    b.click();
  }
  async function checkDetail(d) {
    if (d.checking || !d.managed || d.closing || !document.hidden || spinning()) return;
    d.checking = true;
    try {
      const mode = await request('check');
      if (detail !== d || !d.managed || !document.hidden || d.url !== location.href) return;
      if (mode === 'paused') {
        d.activeAt = 0;
        return;
      }
      if (mode !== 'running') {
        release(d);
        return;
      }
      const b = observe(d);
      if (!b || spinning()) return;
      if (!active(b)) {
        doLike(d, b);
        return;
      }
      if (Date.now() - d.activeAt < 1500) return;
      d.closing = true;
      const result = await request('close');
      if (result === 'paused') d.closing = false;
      else if (result !== true) release(d);
    } catch (error) {
      console.warn('[law-check]', error.message);
      release(d);
    } finally {
      d.checking = false;
    }
  }

  function tick() {
    if (!detail || detail.released || !(detail.claiming || detail.managed)) return;
    observe(detail);
    if (detail.managed) void checkDetail(detail);
  }
  function confirmClose(url) {
    return Boolean(
      detail?.managed &&
      detail.closing &&
      document.hidden &&
      !spinning() &&
      detail.url === location.href &&
      location.href === url &&
      active(control())
    );
  }
  function leave() {
    release(detail);
    detail = null;
  }

  return { enter, tick, leave, confirmClose };
})();

export const HEARTBEAT = 5000, STALE = 18000, POINTER_TTL = 2500;
export const LIMITS = { pages: 120, source: 40 * 1024 * 1024, encoded: 12 * 1024 * 1024 };
export const ratio = n => Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0;
const unit = n => Number.isFinite(n) && n >= 0 && n <= 1;
const positive = n => Number.isSafeInteger(n) && n > 0;
export const validId = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(value);
export const sameOwner = (meta, id, lease) => meta?.presenterClientId === id && meta?.sessionId === lease;
export const held = (m, now) => !!m && m.schemaVersion === 1 && m.endedAt === 0 && now - m.heartbeatAt < STALE && m.heartbeatAt <= now + 5000;
export const live = (m, now) => held(m, now) && m.active === true;
export const validManifest = m => !!m && validId(m.id) && typeof m.title === 'string' && m.title.length > 0 && m.title.length <= 160 && positive(m.count) && m.count <= LIMITS.pages && ['PDF','PPTX','DEMO'].includes(m.format);
export const slideCodec = {
  encode: JSON.stringify,
  decode(s) {
    if (typeof s !== 'string' || s.length > 512) return null;
    try {
      const v = JSON.parse(s);
      return v && Object.keys(v).length === 3 && validId(v.deckId) && positive(v.slide) && v.slide <= LIMITS.pages && [1,1.5,2].includes(v.zoom) ? v : null;
    } catch { return null; }
  }
};
export function snapshotView(s, meta, codec = slideCodec) {
  if (!s || !sameOwner(meta, s.clientId, s.sessionId) || s.schemaVersion !== 1 || !positive(s.revision) || !Number.isFinite(s.updatedAt)) return null;
  const view = codec.decode(s.siteStateJson);
  if (!view || !s.vertical || typeof s.vertical.anchorId !== 'string' || !unit(s.vertical.fallbackRatio) || !unit(s.vertical.progress)) return null;
  try {
    const area = JSON.parse(s.scrollAreasJson).stage;
    return unit(area.x) && unit(area.y) ? {view, area, revision:s.revision, sessionId:s.sessionId} : null;
  } catch { return null; }
}
export function usablePointer(p, meta, now) {
  return !!p && p.visible === true && p.schemaVersion === 1 && sameOwner(meta,p.clientId,p.sessionId) && positive(p.sequence) && unit(p.xRatio) && unit(p.yRatio) && now - p.updatedAt < POINTER_TTL && now >= p.updatedAt - 5000;
}
export function scrollRatios(el) {
  return {x:ratio(el?.scrollLeft / (el?.scrollWidth-el?.clientWidth)),y:ratio(el?.scrollTop / (el?.scrollHeight-el?.clientHeight))};
}
export function restoreScroll(el, area) {
  if (el) el.scrollTo(area.x*(el.scrollWidth-el.clientWidth), area.y*(el.scrollHeight-el.clientHeight));
}
export const editing = el => !!el?.closest?.('input,textarea,select,[contenteditable]:not([contenteditable="false"])');
export function latestWriter(write,onError) {
  let pending, running = false, generation = 0;
  async function drain() {
    if (running) return;
    running = true;
    while (pending !== undefined) {
      const value = pending, epoch = generation; pending = undefined;
      try { await write(value); } catch (e) { if (epoch === generation) onError(e); }
    }
    running = false;
  }
  return {push(v) { pending=v; void drain(); }, clear() { generation++; pending=undefined; }};
}

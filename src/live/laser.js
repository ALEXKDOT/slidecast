import {ratio,editing,usablePointer,POINTER_TTL} from './protocol.js';

export function attachLaser({session,frame,dot,enabled,toggle,following}) {
  let sendTimer, idleTimer, expiry, lastSent=0, pending, remote=null, seen=null, seq=0;
  function paint(p) {
    dot.hidden=!p;
    if(p) {dot.style.left=(p.xRatio*100)+'%'; dot.style.top=(p.yRatio*100)+'%';}
  }
  function hide() {
    clearTimeout(sendTimer); sendTimer=undefined; clearTimeout(idleTimer);
    if(pending || !dot.hidden) session.point(0,0,false);
    pending=null; paint(null);
  }
  function flush() { sendTimer=undefined; if(pending && enabled() && session.broadcasting()) {lastSent=Date.now();session.point(pending.xRatio,pending.yRatio,true);pending=null;} }
  function move(e) {
    if(!enabled() || !session.broadcasting()) return;
    const rect=frame.getBoundingClientRect();
    if(!rect.width || !frame.contains(e.target) || e.target.closest('[data-controls]')) {hide();return;}
    pending={xRatio:ratio((e.clientX-rect.left)/rect.width),yRatio:ratio((e.clientY-rect.top)/rect.height)};
    paint(pending);
    if(!sendTimer) sendTimer=setTimeout(flush,Math.max(0,66-(Date.now()-lastSent)));
    clearTimeout(idleTimer);idleTimer=setTimeout(hide,2000);
  }
  function key(e) {
    if(e.key?.toLowerCase()==='l' && !e.repeat && !e.metaKey && !e.altKey && !e.ctrlKey && !editing(e.target) && session.broadcasting()) {e.preventDefault();toggle();}
  }
  function refresh() {
    clearTimeout(expiry);
    if(session.presenter) { if(!enabled() || !session.broadcasting()) hide(); return; }
    if(!following() || !usablePointer(remote,session.meta,session.now())) {paint(null);return;}
    paint(remote); expiry=setTimeout(()=>paint(null),Math.max(0,POINTER_TTL-(session.now()-remote.updatedAt)));
  }
  const unlisten=session.presenter ? ()=>{} : session.io.listen('pointer',p=>{
    if(p && p.sessionId===seen && p.sequence<seq && p.visible) return;
    seen=p?.sessionId;seq=p?.sequence||0;remote=p;refresh();
  },()=>paint(null));
  const hidden=()=>{if(document.hidden) hide();};
  const out=e=>{if(!e.relatedTarget && session.presenter) hide();};
  document.addEventListener('keydown',key);window.addEventListener('pointermove',move);
  window.addEventListener('pointerout',out);window.addEventListener('blur',hide);document.addEventListener('visibilitychange',hidden);
  return {refresh,destroy(){unlisten();clearTimeout(sendTimer);clearTimeout(idleTimer);clearTimeout(expiry);paint(null);
    document.removeEventListener('keydown',key);window.removeEventListener('pointermove',move);window.removeEventListener('pointerout',out);window.removeEventListener('blur',hide);document.removeEventListener('visibilitychange',hidden);}};
}

import React,{useEffect,useLayoutEffect,useReducer,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {ArrowRight,Check,ChevronLeft,ChevronRight,FileUp,Layers3,Link2,Maximize,Minimize,Monitor,Radio,ScanLine,Upload,MousePointer2,LogOut,Play,Square,ZoomIn,RotateCcw} from 'lucide-react';
import {importDeck,sampleDeck,validManifest,validatePublicSlide} from './decks.js';
import {connectFirebase} from './live/firebase.js';
import {Session} from './live/session.js';
import {live,slideCodec,scrollRatios,restoreScroll,editing,snapshotView} from './live/protocol.js';
import {attachLaser} from './live/laser.js';
import {useRoomFullscreen} from './useRoomFullscreen.js';
import './style.css';

const presenter = new URLSearchParams(location.search).get('presenter')==='1';
const audienceUrl = new URL(location.pathname,location.origin).href;
const initial = {deckId:'',slide:1,zoom:1};
function App() {
  const [deck,setDeck]=useState(null), [view,setView]=useState(initial), [image,setImage]=useState(''), [size,setSize]=useState([16,9]), [box,setBox]=useState([800,450]);
  const [shared,setShared]=useState(null),[session,setSession]=useState(null),[connection,setConnection]=useState('connecting');
  const [explore,setExplore]=useState(false),[laser,setLaser]=useState(false),[drag,setDrag]=useState(false);
  const {room,expanded,toggleFullscreen}=useRoomFullscreen();
  const [status,setStatus]=useState(''),[error,setError]=useState(''),[copied,setCopied]=useState(false),[reload,setReload]=useState(0);
  const [,tick]=useReducer(n=>n+1,0);
  const stage=useRef(null), frame=useRef(null), dot=useRef(null), followBtn=useRef(null), fileInput=useRef(null), previousFocus=useRef(null);
  const current=useRef({}),remoteArea=useRef(null),cached=useRef(new Map()), localSource=useRef(false), pointer=useRef(null), copyTimer=useRef(), importToken=useRef(0), busyImport=useRef(false);
  const active=session?.connected && live(session.meta,session.now());
  const incoming=active ? snapshotView(session.state,session.meta) : null;
  const compatible=!!(incoming && shared && incoming.view.deckId===shared.id && incoming.view.slide<=shared.count);
  const following=!presenter && !!active && compatible && !explore;
  const broadcasting=session?.broadcasting()||false;
  const busy=!!status || !!session?.busy;
  const report=e=>setError(e?.message||String(e));
  current.current={view,deck,following,laser,active};
  function selectDeck(next,local=true) {
    remoteArea.current=null;localSource.current=local;setDeck(next);setImage('');
    setView({deckId:next.manifest.id,slide:1,zoom:1});setError('');
  }
  useEffect(()=>{
    let disposed=false, sync, unsub=()=>{};
    const adapter={codec:slideCodec,capture:()=>({view:current.current.view,area:scrollRatios(stage.current)})};
    connectFirebase(presenter).then(io=>{
      if(disposed) return;
      if(!io) {setConnection('disabled');return;}
      sync=new Session(io,presenter,adapter,()=>{if(!disposed)tick();},e=>{if(!disposed)report(e);});
      setSession(sync);setConnection('ready');sync.listen();
      unsub=io.listen('deck/manifest',m=>{if(!disposed){setShared(validManifest(m)?m:null);}},report);
    }).catch(e=>{if(!disposed){setConnection('unavailable');setError(presenter?'Live connection is unavailable. You can still preview a file.':'Live connection is unavailable. Reload this page to reconnect.');}});
    const timer=setInterval(tick,900);
    return ()=>{disposed=true;clearInterval(timer);unsub();sync?.dispose();};
  },[]);
  useEffect(()=>{
    if(!shared || localSource.current || explore || (presenter && session?.intent)) return;
    if(current.current.deck?.manifest.id!==shared.id) selectDeck({manifest:shared},false);
  },[shared,explore,session?.intent]);
  useEffect(()=>{
    if(!following) return;
    const {view:next,area}=incoming;
    ++importToken.current; busyImport.current=false; setStatus('');
    remoteArea.current={...area,deckId:next.deckId,slide:next.slide};
    localSource.current=false;
    if(current.current.deck?.manifest.id!==shared.id) {setDeck({manifest:shared});setImage('');}
    setView(v=>v.deckId===next.deckId && v.slide===next.slide && v.zoom===next.zoom?v:next);
    let b;const a=requestAnimationFrame(()=>{b=requestAnimationFrame(()=>restoreScroll(stage.current,area));});
    return ()=>{cancelAnimationFrame(a);cancelAnimationFrame(b);};
  },[following,incoming?.sessionId,incoming?.revision,shared?.id]);
  useEffect(()=>{
    if(!following) {remoteArea.current=null;return;}
    previousFocus.current=document.activeElement;followBtn.current?.focus();
    return ()=>{const old=previousFocus.current;if(old?.isConnected && old!==document.body) old.focus();};
  },[following]);
  useEffect(()=>{
    if(!active && !session?.connected) return;
    if(!active && session?.meta?.endedAt>0) setExplore(false);
  },[active,session?.connected,session?.meta?.endedAt]);
  useEffect(()=>{
    let valid=true;setImage(''); if(!deck || deck.manifest.id!==view.deckId) return;
    const key=deck.manifest.id+':'+view.slide;
    const local=deck.slides?.['p'+view.slide] || cached.current.get(key);
    if(local) {setImage(local);return;}
    if(!session) return;
    // Reading the generation-specific manifest again prevents mixing slides during replacement.
    async function readPage() {
      const image=await session.io.read('deck/slides/p'+view.slide);
      const manifest=await session.io.read('deck/manifest');
      if(!valid || manifest?.id!==deck.manifest.id) return;
      if(!validatePublicSlide(image)) throw Error('This slide is unavailable.');
      if(cached.current.size>=12) cached.current.delete(cached.current.keys().next().value);
      cached.current.set(key,image);setImage(image);
    }
    readPage().catch(e=>{if(valid)report(e);});
    return ()=>{valid=false;};
  },[deck,view.deckId,view.slide,session,reload,session?.connected]);
  useLayoutEffect(()=>{
    const el=stage.current;if(!el) return;const resize=()=>setBox([el.clientWidth,el.clientHeight]);
    const ob=new ResizeObserver(resize);ob.observe(el);resize();return ()=>ob.disconnect();
  },[!!deck,expanded]);
  useLayoutEffect(()=>{
    const area=remoteArea.current;
    if(following && area?.deckId===view.deckId && area.slide===view.slide) restoreScroll(stage.current,area);
  },[box,size,following,view.deckId,view.slide,view.zoom]);
  useEffect(()=>{
    if(!session || !frame.current || !dot.current) return;
    const p=attachLaser({session,frame:frame.current,dot:dot.current,enabled:()=>current.current.laser,toggle:()=>setLaser(v=>!v),following:()=>current.current.following});
    pointer.current=p;return ()=>{p.destroy();pointer.current=null;};
  },[session,!!deck]);
  useEffect(()=>{pointer.current?.refresh();if(!broadcasting && laser)setLaser(false);},[following,laser,broadcasting,session?.meta?.sessionId]);
  useEffect(()=>{if(broadcasting)session.publish();},[view,broadcasting]);
  useEffect(()=>{
    if(!broadcasting || !stage.current) return;
    let t;const el=stage.current;const scroll=()=>{if(!t)t=setTimeout(()=>{t=null;session.publish();},85);};
    el.addEventListener('scroll',scroll,{passive:true});return ()=>{clearTimeout(t);el.removeEventListener('scroll',scroll);};
  },[broadcasting,session,!!deck]);
  function step(n) {
    if(!deck || following || busy) return;
    remoteArea.current=null;setView(v=>({...v,slide:Math.max(1,Math.min(deck.manifest.count,v.slide+n))}));stage.current?.scrollTo(0,0);
  }
  useEffect(()=>{
    const key=e=>{if(editing(e.target)||e.ctrlKey||e.metaKey||e.altKey)return;
      if(!deck||following||busy)return;
      if(['ArrowLeft','ArrowRight','PageDown','PageUp'].includes(e.key)){e.preventDefault();step(['ArrowRight','PageDown'].includes(e.key)?1:-1);}
    };
    document.addEventListener('keydown',key);return ()=>document.removeEventListener('keydown',key);
  });
  async function openFiles(list) {
    if(!presenter || !list?.length || busyImport.current || session?.intent || session?.busy || following) return;
    if(list.length!==1) {setError('Choose one presentation at a time.');return;}
    const token=++importToken.current;busyImport.current=true;setError('');setStatus('Opening presentation…');
    try {const d=await importDeck(list[0],s=>{if(token===importToken.current)setStatus(s);});if(token===importToken.current) selectDeck(d);}
    catch(e){if(token===importToken.current)report(e);}
    finally{if(token===importToken.current){setStatus('');busyImport.current=false;}if(fileInput.current)fileInput.current.value='';}
  }
  async function run(fn) {try{setError('');await fn();}catch(e){report(e);}}
  async function copyLink() {
    try {await navigator.clipboard.writeText(audienceUrl);setCopied(true);clearTimeout(copyTimer.current);copyTimer.current=setTimeout(()=>setCopied(false),2000);}
    catch {window.prompt('Copy the audience link',audienceUrl);}
  }
  const m=deck?.manifest;
  const scale=Math.min(box[0]/size[0],box[1]/size[1])*view.zoom;
  const unavailable=connection==='disabled'||connection==='unavailable';
  const roomStatus=broadcasting?'Broadcasting':following?'Following presenter':active?(presenter?'Room is live':compatible?'Exploring locally':'Joining presentation'):session?.intent?'Reconnecting':unavailable?(presenter?'Local preview':'Offline'):session?.connected?'Waiting for presenter':'Connecting';
  function sample(){selectDeck(sampleDeck());}
  const blockDrop=e=>e.preventDefault();
  return <div className={['app',presenter?'presenter':'audience',expanded?'expanded':''].join(' ')} ref={room}
    onDragOver={presenter?undefined:blockDrop} onDrop={presenter?undefined:blockDrop}>
    {presenter&&<header className="mast"><div className="mast-inner"><div className="brand"><span className="mark"><Layers3 size={23}/></span>Slidecast</div><div className="mode"><Monitor size={15}/>Presenter view</div></div></header>}
    <main>{presenter&&<div className="titlebar"><div><p className="kicker">PRESENTATION ROOM</p><h1>Presenter desk</h1></div><button className="secondary copy" onClick={copyLink}>{copied?<Check/>:<Link2/>}{copied?'Copied':'Copy audience link'}</button></div>}
    <div className="layout"><section className="viewer" aria-label="Presentation viewer">
    <div className="viewer-head">{presenter?<><div className="file-title"><span className="tiny-square"/>{m?m.title:'Presentation'}</div><span className="format">{m?m.format:'NO FILE'}</span></>:<>
      <div className="audience-title"><span className="mark" aria-hidden="true"><Layers3 size={19}/></span><h1 className="file-title">{m?m.title:'Slidecast viewing room'}</h1></div>
      <div className={'signal '+(active?'is-live':'')} role="status"><i/>{roomStatus}</div></>}</div>
    <div className={'content '+(drag?'dragging ':'')+(following?'follow-lock':'')}
      onDragOver={presenter?e=>{e.preventDefault();if(!busy&&!session?.intent)setDrag(true);}:undefined}
      onDragLeave={presenter?e=>{if(!e.currentTarget.contains(e.relatedTarget))setDrag(false);}:undefined}
      onDrop={presenter?e=>{e.preventDefault();setDrag(false);void openFiles(e.dataTransfer.files);}:undefined}>
    {presenter&&<input ref={fileInput} disabled={busy||!!session?.intent} type="file" aria-label="Open presentation file" accept=".pdf,.pptx" hidden onChange={e=>void openFiles(e.target.files)}/>}
    {m?<div className="stage" ref={stage}><div className="plane" style={{minWidth:'100%',minHeight:'100%'}}><div className="image-frame" ref={frame} style={{width:Math.max(1,size[0]*scale),height:Math.max(1,size[1]*scale)}}>
      {image?<img src={image} alt={m.title+', slide '+view.slide+' of '+m.count} onLoad={e=>{
        setSize([e.currentTarget.naturalWidth,e.currentTarget.naturalHeight]);const a=remoteArea.current;
        if(a&&a.slide===view.slide&&a.deckId===view.deckId)requestAnimationFrame(()=>requestAnimationFrame(()=>{if(current.current.following&&remoteArea.current===a)restoreScroll(stage.current,a);}));
      }}/>:<span className="loading">Loading slide…</span>}<span aria-hidden="true" className="laser-dot" ref={dot} hidden/></div></div></div>:
      <div className="empty"><div className="paper-stack" aria-hidden="true"><i/><i/><div className="paper"><div className="paper-lines"/><span/></div></div>
      {presenter?<><h2>{status||'Open a presentation'}</h2><p>Drop a PowerPoint or PDF here to preview it.</p>
      <button className="primary" disabled={busy} onClick={()=>fileInput.current.click()}><Upload/>Choose a file</button><button className="sample" disabled={busy} onClick={sample}>Try a sample deck <ArrowRight size={15}/></button></>:<><h2>{unavailable?'Room offline':'Waiting for a presentation'}</h2><p>{unavailable?'Live sharing is unavailable.':'The slides will appear here when the presenter shares a deck.'}</p></>}</div>}
    {following&&<div className="follow-shield" aria-hidden="true"/>}
    </div>
    {(presenter||m)&&<div className="toolbar" data-controls>
      {!following&&<button aria-label="Previous slide" disabled={!m||view.slide<=1||busy} onClick={()=>step(-1)}><ChevronLeft/></button>}
      <span className="counter" aria-label={m?'Slide '+view.slide+' of '+m.count:undefined}>{m?view.slide:'–'} <span>/</span> {m?m.count:'–'}</span>
      {!following&&<button aria-label="Next slide" disabled={!m||view.slide>=m.count||busy} onClick={()=>step(1)}><ChevronRight/></button>}<div className="spacer"/>
      {!presenter&&active&&compatible&&<button className="follow-control" ref={followBtn} onClick={()=>setExplore(v=>!v)}>{explore?<RotateCcw/>:<ScanLine/>}{explore?'Rejoin presenter':'Explore locally'}</button>}
      {presenter&&expanded&&broadcasting&&<button className="laser-control" title="Laser pointer (L)" aria-label="Laser pointer" aria-pressed={laser} onClick={()=>setLaser(v=>!v)}><MousePointer2/></button>}
      {presenter&&<button className="zoom" disabled={!m||busy} aria-label="Change zoom" onClick={()=>setView(v=>({...v,zoom:({1:1.5,1.5:2,2:1})[v.zoom]}))}><ZoomIn/>{view.zoom===1?'Fit':view.zoom*100+'%'}</button>}
      <button aria-label={expanded?'Exit fullscreen':'Enter fullscreen'} title={expanded?'Exit fullscreen':'Enter fullscreen'} disabled={!m} onClick={toggleFullscreen}>{expanded?<Minimize/>:<Maximize/>}</button></div>}
    </section>
    {presenter&&<aside data-controls><div className="aside-top"><Radio size={19}/><h2>Live session</h2></div>
      <div className={'signal '+(active?'is-live':'')} role="status"><i/>{roomStatus}</div>
      <p>{unavailable?'Firebase setup is required to broadcast. You can preview a deck here.':session?.authState==='denied'?'This Google account does not have presenter access.':broadcasting?'Everyone following the audience link sees your current slide.':session?.authorized?'Your deck goes live when you start presenting.':'Sign in with the authorized Google account to broadcast.'}</p>
      {!unavailable && !session?.user && <button className="primary wide" disabled={!session?.connected} onClick={()=>run(()=>session.io.login())}>Sign in with Google</button>}
      {session?.user && <div className="account"><small>{session.user.email}</small><button title="Sign out" aria-label="Sign out" disabled={!!session.intent||busy} onClick={()=>run(()=>session.logout())}><LogOut size={15}/></button></div>}
      {session?.intent?<><button className="primary wide" disabled={busy||!session.connected} onClick={()=>run(()=>session.stop())}><Square/>Stop presenting</button><button className="secondary wide" aria-pressed={laser} disabled={!broadcasting} onClick={()=>setLaser(!laser)}><MousePointer2/>{laser?'Laser on':'Laser pointer'}<kbd>L</kbd></button></>:
      <button className="primary wide" disabled={!m||busy||!session?.connected||!session?.authorized||active} onClick={()=>run(()=>session.start(deck))}><Play/>Start presenting</button>}
      <hr/><div className="section-label">Current deck</div><div className="detail"><div className="file-icon"><Layers3 size={19}/></div><div><strong>{m?m.title:'No deck selected'}</strong><small>{m?m.count+' slides · '+m.format:'PDF or PowerPoint'}</small></div></div>
      {m&&<button className="text-btn" disabled={busy||!!session?.intent} onClick={()=>fileInput.current.click()}><FileUp size={15}/>Replace file</button>}
      {shared && localSource.current && !session?.intent && !busy && <button className="text-btn" onClick={()=>selectDeck({manifest:shared},false)}><RotateCcw size={15}/>Open shared deck</button>}
    </aside>}</div>
    {(status||error)&&<div className={'notice '+(error?'error':'')} role={error?'alert':'status'}>{error||status}{error&&<button onClick={()=>{setError('');setReload(n=>n+1);}}>Dismiss</button>}</div>}
    {presenter&&<footer><span>Slidecast</span><span>One room · One presentation</span></footer>}
    </main></div>;
}
createRoot(document.getElementById('root')).render(<App/>);

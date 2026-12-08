import {HEARTBEAT,held,live,sameOwner,latestWriter} from './protocol.js';

// One instance per page. The view adapter supplies a complete snapshot on demand.
export class Session {
  constructor(io, presenter, adapter, changed, error, options={}) {
    this.io=io; this.presenter=presenter; this.adapter=adapter; this.changed=changed; this.error=error;
    this.clientId=options.clientId ?? crypto.randomUUID(); this.clock=options.clock ?? Date.now;
    this.meta=null; this.state=null; this.offset=0; this.connected=false; this.authorized=false;
    this.user=null; this.lease=null; this.intent=false; this.busy=false; this.revision=0;
    this.cancels=[]; this.disposers=[]; this.authEpoch=0; this.authState='signed-out'; this.seenConnection=false;
    this.snapshots=latestWriter(value=>this.writeOwned('state',value),error);
    this.points=latestWriter(value=>this.writeOwned('pointer',value),error);
  }
  now() { return this.clock()+this.offset; }
  owns() { return !!this.lease && sameOwner(this.meta,this.clientId,this.lease); }
  broadcasting() { return this.intent && this.owns() && this.connected && this.authorized && live(this.meta,this.now()) && !this.busy; }
  listen() {
    const watch=(key,fn)=>this.disposers.push(this.io.listen(key,v=>{fn(v); this.changed();},this.error));
    watch('.info/serverTimeOffset',v=>{this.offset=Number(v)||0;});
    watch('meta',v=>{
      this.meta=v;
      if(this.intent && v && !this.owns()) this.release();
    });
    watch('state',v=>{this.state=v;});
    watch('.info/connected',v=>{
      const returning = v===true && this.seenConnection && !this.connected;
      this.connected=v===true;
      if(this.connected) this.seenConnection=true;
      if(!this.connected) { this.snapshots.clear(); this.points.clear(); }
      if(returning && this.intent) void this.resume().catch(this.error);
      if(returning && !this.authorized && this.user) void this.probe(this.user);
    });
    if(this.presenter) this.disposers.push(this.io.watchAuth(user=>void this.probe(user)));
    this.timer=setInterval(()=>{ if(this.connected && this.owns() && this.meta.endedAt===0 && (this.intent||this.busy)) void this.beat().catch(this.error); },HEARTBEAT);
  }
  async probe(user) {
    const epoch=++this.authEpoch;
    this.user=user; this.authorized=false; this.authState=user?'checking':'signed-out'; this.changed();
    if(!user) return;
    try {
      if(!user.emailVerified || !user.providerData.some(p=>p.providerId==='google.com')) throw Error('Use the authorized Google account.');
      await this.io.set('authChecks/'+user.uid,{clientId:this.clientId,checkedAt:this.io.time()});
      if(epoch===this.authEpoch) { this.authorized=true; this.authState='authorized'; }
    } catch { if(epoch===this.authEpoch) this.authState=this.connected?'denied':'unavailable'; }
    this.changed();
  }
  async logout() {
    if(this.intent || this.busy || (this.owns() && this.meta?.endedAt===0)) throw Error('Stop the presentation before signing out.');
    await this.io.logout();
  }
  ownedChange(update, {allowEnded=false}={}) {
    const lease=this.lease;
    return this.io.changeMeta(m=>sameOwner(m,this.clientId,lease) && (allowEnded || m.endedAt===0) ? {...m,...update} : undefined);
  }
  beat() { return this.ownedChange({heartbeatAt:this.io.time()}); }
  snapshot() {
    const {view,area} = this.adapter.capture();
    return {schemaVersion:1,clientId:this.clientId,sessionId:this.lease,revision:++this.revision,updatedAt:this.io.time(),
      siteStateJson:this.adapter.codec.encode(view),vertical:{anchorId:'slide-'+view.slide,progress:area.y,fallbackRatio:area.y},scrollAreasJson:JSON.stringify({stage:area})};
  }
  makePoint(x=0,y=0,visible=false) {
    return {schemaVersion:1,clientId:this.clientId,sessionId:this.lease,sequence:++this.sequence,xRatio:x,yRatio:y,visible,updatedAt:this.io.time()};
  }
  async arm() {
    const stopped={presenterClientId:this.clientId,sessionId:this.lease,active:false,endedAt:this.io.time(),disconnectedAt:this.io.time()};
    this.cancels.push(await this.io.onDrop('meta',stopped));
    this.cancels.push(await this.io.onDrop('pointer',this.makePoint()));
  }
  async disarm() {
    const ops=this.cancels.splice(0); await Promise.all(ops.map(cancel=>cancel()));
  }
  async start(deck) {
    if(!this.presenter || !this.connected || !this.authorized || this.busy || this.intent) throw Error('Connect and sign in with the authorized Google account first.');
    const {view}=this.adapter.capture();
    if(!deck || view.deckId!==deck.manifest.id) throw Error('Choose a deck first.');
    this.busy=true; this.changed(); const lease=crypto.randomUUID();
    let phase='Claiming the room';
    try {
      const claim={schemaVersion:1,presenterClientId:this.clientId,sessionId:lease,active:false,startedAt:this.io.time(),heartbeatAt:this.io.time(),endedAt:0,disconnectedAt:0};
      this.meta=await this.io.changeMeta(m=>held(m,this.now()) ? undefined : claim);
      this.lease=lease; this.sequence=0; this.revision=0;
      phase='Registering disconnect protection'; await this.arm();
      phase=deck.slides ? 'Publishing the deck and first slide' : 'Starting the shared deck';
      await this.publishInitialView(deck);
      phase='Activating the broadcast';
      this.meta=await this.ownedChange({active:true,heartbeatAt:this.io.time()});
      this.intent=true;
    } catch(e) {
      if(this.lease===lease && this.connected) {
        try {await this.ownedChange({active:false,endedAt:this.io.time()}); await this.disarm();} catch { /* The lease expires if ownership changed during setup. */ }
      }
      this.release(); throw Error(phase+' failed. '+e.message,{cause:e});
    } finally { this.busy=false; this.changed(); }
  }
  async publishInitialView(deck) {
    const lease = this.lease;
    const write = () => {
      const state = this.snapshot();
      if (!deck.slides) return this.io.set('state', state);
      const {manifest, slides} = deck;
      return this.io.batch({state, deck: {manifest, slides, clientId: this.clientId, sessionId: lease}});
    };
    try {
      await write();
    } catch (error) {
      // A transient denial can arrive as the connection or its claim is being renewed.
      // Never retry after stop or takeover, and never claim the room a second time.
      if (!/permission[_ -]denied/i.test(String(error.code || error.message)) ||
          !this.connected || !this.authorized) throw error;
      const current = await this.io.read('meta');
      if (!sameOwner(current, this.clientId, lease) || current.active || current.endedAt !== 0) throw error;
      await this.beat();
      await write();
    }
  }
  async resume() {
    if(this.busy || !this.intent || !this.authorized) return;
    this.busy=true; this.changed();
    try {
      const m=await this.io.read('meta');
      if(!sameOwner(m,this.clientId,this.lease)) { this.release(); return; }
      this.meta=await this.ownedChange({active:false,endedAt:0,disconnectedAt:0,heartbeatAt:this.io.time()},{allowEnded:true});
      // Disconnect operations are single-use. Register both before going live again.
      this.cancels=[]; await this.arm(); await this.io.set('state',this.snapshot());
      this.meta=await this.ownedChange({active:true,heartbeatAt:this.io.time()});
    } catch(e) { if(this.connected) this.release(); throw e; }
    finally { this.busy=false; this.changed(); }
  }
  async writeOwned(key,value) {
    if(this.broadcasting() && value.sessionId===this.lease) await this.io.set(key,value);
  }
  publish() { if(this.broadcasting()) this.snapshots.push(this.snapshot()); }
  point(x,y,visible) { if(this.broadcasting()) this.points.push(this.makePoint(x,y,visible)); }
  release() {
    this.intent=false; this.lease=null; this.snapshots.clear(); this.points.clear();
  }
  async stop() {
    if(!this.connected) throw Error('Reconnect to stop the session and sign out.');
    if(!this.owns() || this.busy) return;
    this.busy=true; this.changed(); this.snapshots.clear(); this.points.clear();
    try {
      await this.io.set('pointer',this.makePoint());
      this.meta=await this.ownedChange({active:false,endedAt:this.io.time()},{allowEnded:true});
      this.release(); await this.disarm();
    } finally {this.busy=false;this.changed();}
  }
  dispose() {clearInterval(this.timer); this.disposers.forEach(fn=>fn()); this.snapshots.clear(); this.points.clear();}
}

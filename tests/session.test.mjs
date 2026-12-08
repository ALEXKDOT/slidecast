import test from 'node:test';
import assert from 'node:assert/strict';
import {Session} from '../src/live/session.js';
import {slideCodec} from '../src/live/protocol.js';
const deck={manifest:{id:'d',title:'Deck',format:'DEMO',count:1},slides:{p1:'image'}};
function fixture(){
 const data={},writes=[],handlers=[];
 const io={time:()=>Date.now(),listen:()=>()=>{},watchAuth:()=>()=>{},logout:async()=>{},read:async k=>data[k],
 set:async(k,v)=>{data[k]=v;writes.push(k);},batch:async fields=>{Object.assign(data,fields);writes.push('batch');},
 changeMeta:async fn=>{const n=fn(data.meta||null);if(!n)throw Error('ownership');data.meta=n;writes.push(n.active?'active':'inactive');return n;},
 onDrop:async (k,v)=>{handlers.push([k,v]);return async()=>writes.push('cancel:'+k);}};
 const session=(id,presenter=true)=>{const s=new Session(io,presenter,{codec:slideCodec,capture:()=>({view:{deckId:'d',slide:1,zoom:1},area:{x:0,y:0}})},()=>{},assert.fail,{clientId:id});s.connected=true;s.authorized=true;return s;};
 return {data,writes,handlers,session};
}
test('explicit start, exclusive claim, full initial state, guarded stop',async()=>{
 const {session,data,writes,handlers}=fixture(),a=session('a'),b=session('b');
 assert.equal(data.meta,undefined);await a.start(deck);assert.equal(data.meta.active,true);assert.deepEqual(writes.slice(0,3),['inactive','batch','active']);assert.equal(handlers.length,2);
 await assert.rejects(b.start(deck));await assert.rejects(a.logout());a.connected=false;await assert.rejects(a.stop());await assert.rejects(a.logout());
 a.connected=true;await a.stop();assert.equal(data.meta.active,false);assert.equal(data.pointer.visible,false);assert.ok(writes.indexOf('pointer')<writes.indexOf('cancel:meta'));await a.logout();
});
test('ownership loss rejects heartbeat and reconnect never steals the room',async()=>{
 const {session,data}=fixture(),s=session('a');await s.start(deck);data.meta={...data.meta,presenterClientId:'b',sessionId:'new'};await assert.rejects(s.beat());await s.resume();assert.equal(s.intent,false);assert.equal(data.meta.presenterClientId,'b');
});
test('reconnect arms handlers and republishes the complete snapshot',async()=>{
 const {session,data,handlers}=fixture(),s=session('a');await s.start(deck);const old=data.state.revision;data.meta={...data.meta,active:false,endedAt:Date.now()};await s.resume();
 assert.ok(data.state.revision>old);assert.equal(data.meta.active,true);assert.equal(handlers.length,4);
});
test('audiences never publish or claim sessions',async()=>{
 const {session,writes}=fixture(),s=session('a',false);await assert.rejects(s.start(deck));s.publish();s.point(0,0,true);assert.deepEqual(writes,[]);
});
test('a fresh tab starts the published sample with a state-only write',async()=>{
 const {session,data,writes}=fixture(),s=session('a');
 const shared={manifest:deck.manifest};data.deck=deck;
 await s.start(shared);
 assert.deepEqual(writes,['inactive','state','active']);
 assert.strictEqual(data.deck,deck);assert.equal(data.state.sessionId,data.meta.sessionId);
});
test('a transient initial-state denial retries once under the same reservation',async()=>{
 const {session,data,writes}=fixture(),s=session('a');
 const set=s.io.set;let attempts=0;
 s.io.set=async(k,v)=>{if(k==='state' && ++attempts===1)throw Error('PERMISSION_DENIED');await set(k,v);};
 await s.start({manifest:deck.manifest});
 assert.equal(attempts,2);assert.equal(data.meta.active,true);assert.equal(data.state.sessionId,data.meta.sessionId);
 assert.equal(writes.filter(v=>v==='active').length,1);
});
test('a rejected startup cannot reclaim the room from a new presenter',async()=>{
 const {session,data}=fixture(),s=session('a');let attempts=0;
 s.io.set=async()=>{attempts++;data.meta={...data.meta,presenterClientId:'b',sessionId:'other'};throw Error('PERMISSION_DENIED');};
 await assert.rejects(s.start({manifest:deck.manifest}),/Starting the shared deck failed/);
 assert.equal(attempts,1);assert.equal(data.meta.presenterClientId,'b');assert.equal(s.intent,false);
});

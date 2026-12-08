import test from 'node:test';
import assert from 'node:assert/strict';
import {held,live,snapshotView,slideCodec,usablePointer,latestWriter,scrollRatios,restoreScroll} from '../src/live/protocol.js';
const now=100000,meta={schemaVersion:1,active:true,endedAt:0,heartbeatAt:now,presenterClientId:'a',sessionId:'one'};
const view={deckId:'deck',slide:2,zoom:1.5};
const snap={schemaVersion:1,clientId:'a',sessionId:'one',updatedAt:now,revision:2,siteStateJson:JSON.stringify(view),vertical:{anchorId:'slide-2',progress:0,fallbackRatio:0},scrollAreasJson:'{"stage":{"x":0.2,"y":0.8}}'};
test('fresh reservation is exclusive and stale sessions unlock',()=>{
 assert.equal(held({...meta,active:false},now),true);assert.equal(live({...meta,active:false},now),false);assert.equal(live(meta,now+18000),false);
});
test('only complete compatible snapshots from the current lease apply',()=>{
 assert.deepEqual(snapshotView(snap,meta).view,view);
 for(const s of [{...snap,sessionId:'old'},{...snap,siteStateJson:'{'},{...snap,revision:0},{...snap,scrollAreasJson:'{}'}]) assert.equal(snapshotView(s,meta),null);
 for(const v of [{...view,slide:0},{...view,zoom:5},{...view,extra:true}]) assert.equal(slideCodec.decode(JSON.stringify(v)),null);
});
test('pointer requires fresh matching owner, bounds and visibility',()=>{
 const p={...snap,sequence:1,visible:true,xRatio:0.4,yRatio:1};
 assert.ok(usablePointer(p,meta,now));
 for(const x of [{...p,visible:false},{...p,clientId:'b'},{...p,xRatio:2},{...p,updatedAt:now-2501}]) assert.equal(usablePointer(x,meta,now),false);
});
test('scroll restores onto a different screen and clamps empty ranges',()=>{
 const a=scrollRatios({scrollTop:200,scrollLeft:50,scrollHeight:500,clientHeight:100,scrollWidth:200,clientWidth:100});let result;
 restoreScroll({scrollTo:(...v)=>result=v,scrollHeight:1000,clientHeight:200,scrollWidth:400,clientWidth:100},a);
 assert.deepEqual(result,[150,400]);assert.deepEqual(scrollRatios(null),{x:0,y:0});
});
test('rapid publications keep only the last pending snapshot',async()=>{
 const writes=[];let release;const writer=latestWriter(async v=>{writes.push(v);if(v===1)await new Promise(r=>release=r);},assert.fail);
 writer.push(1);writer.push(2);writer.push(3);release();await new Promise(r=>setImmediate(r));assert.deepEqual(writes,[1,3]);
});

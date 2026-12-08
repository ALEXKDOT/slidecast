import test from 'node:test';
import assert from 'node:assert/strict';

// The RTDB emulator accepts unsigned Auth emulator tokens for this demo project.
const db='http://127.0.0.1:9000', project='demo-slidecast',base='presentations/main/';
const email='host@example.test';
function token(address=email,verified=true,provider='google.com',uid='owner1'){
 const b=x=>Buffer.from(JSON.stringify(x)).toString('base64url'),now=Math.floor(Date.now()/1000);
 return b({alg:'none',typ:'JWT'})+'.'+b({aud:project,iss:'https://securetoken.google.com/'+project,sub:uid,user_id:uid,iat:now,exp:now+3600,auth_time:now,email:address,email_verified:verified,firebase:{sign_in_provider:provider,identities:{}}})+'.';
}
async function request(path,method='GET',data,auth){
 const url=new URL('/'+path+'.json',db);url.searchParams.set('ns',project+'-default-rtdb');
 if(auth && auth!=='admin')url.searchParams.set('auth',auth);
 return fetch(url,{method,headers:auth==='admin'?{Authorization:'Bearer owner'}:{},body:data===undefined?undefined:JSON.stringify(data)});
}
const ok=async promise=>{const r=await promise;assert.ok(r.ok,r.status+' '+await r.text());};
const denied=async promise=>{const r=await promise;assert.ok([401,403].includes(r.status),'expected permission denial, got '+r.status+' '+await r.text());};
test('Realtime Database rejects unauthorized clients, invalid payloads and stale-owner writes',async()=>{
 await ok(request('config/presenterEmail','PUT',email,'admin'));
 for(const path of ['','config',base+'authChecks/owner1',base+'deck/slides'])await denied(request(path));
 for(const path of ['meta','state','pointer','deck/manifest','deck/slides/p1'])await ok(request(base+path));
 const probe={clientId:'a',checkedAt:Date.now()};
 for(const t of [undefined,token('other@example.test'),token(email,false),token(email,true,'password')])await denied(request(base+'authChecks/owner1','PUT',probe,t));
 await denied(request(base+'authChecks/other','PUT',probe,token()));await ok(request(base+'authChecks/owner1','PUT',probe,token()));
 const time={'.sv':'timestamp'},m={schemaVersion:1,active:false,presenterClientId:'a',sessionId:'s',startedAt:time,heartbeatAt:time,endedAt:0,disconnectedAt:0};
 await denied(request(base+'meta','PUT',m));await ok(request(base+'meta','PUT',m,token()));
 await denied(request(base+'meta','PUT',{...m,presenterClientId:'b',sessionId:'t'},token()));
 const p={schemaVersion:1,clientId:'a',sessionId:'s',sequence:1,xRatio:.5,yRatio:.5,visible:false,updatedAt:time};
 await ok(request(base+'pointer','PUT',p,token()));await denied(request(base+'pointer','PUT',{...p,extra:1},token()));
 for(const field of [{sequence:1.1},{xRatio:1.1},{schemaVersion:2},{clientId:'other'}])await denied(request(base+'pointer','PUT',{...p,...field},token()));
 const state={schemaVersion:1,clientId:'a',sessionId:'s',revision:1,updatedAt:time,siteStateJson:'{"deckId":"d","slide":1,"zoom":1}',vertical:{anchorId:'slide-1',progress:0,fallbackRatio:0},scrollAreasJson:'{"stage":{"x":0,"y":0}}'};
 const deck={clientId:'a',sessionId:'s',manifest:{id:'d',title:'Demo',count:1,format:'DEMO'},slides:{p1:'data:image/webp;base64,UklGRg=='}};
 await denied(request(base+'deck','PUT',deck));await denied(request(base+'state','PUT',{...state,extra:true},token()));
 await ok(request(base.slice(0,-1),'PATCH',{state,deck},token()));await ok(request(base+'meta','PATCH',{active:true,heartbeatAt:time},token()));
 await denied(request(base+'deck','PUT',deck,token()));await denied(request(base+'state','DELETE',undefined,token()));
 await ok(request(base+'meta','PATCH',{active:false,endedAt:time},token()));
 await ok(request(base+'meta','PUT',{...m,sessionId:'t',presenterClientId:'b'},token()));
 await denied(request(base+'pointer','PUT',p,token()));await denied(request(base+'meta','PUT',{...m,endedAt:time},token()));
});

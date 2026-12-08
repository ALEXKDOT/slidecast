const SDK = 'https://www.gstatic.com/firebasejs/12.6.0/';

export async function connectFirebase(presenter) {
  const config = await fetch('./firebase-config.json',{cache:'no-store'}).then(r=>r.json());
  if (!config.databaseURL || !config.apiKey || !config.projectId || !config.authDomain) return null;
  const [app, dbSdk, authSdk] = await Promise.all([
    import(SDK+'firebase-app.js'),import(SDK+'firebase-database.js'),presenter ? import(SDK+'firebase-auth.js') : null
  ]);
  const fb = app.initializeApp(config), db = dbSdk.getDatabase(fb), auth = authSdk?.getAuth(fb);
  const base = 'presentations/main/';
  const path = key=>dbSdk.ref(db,key.startsWith('.info/') ? key : base+key);
  const time = dbSdk.serverTimestamp;
  return {
    time,
    listen(key,cb,onError) { return dbSdk.onValue(path(key),s=>cb(s.val()),onError); },
    async read(key) { return (await dbSdk.get(path(key))).val(); },
    set(key,v) { return dbSdk.set(path(key),v); },
    batch(fields) { return dbSdk.update(dbSdk.ref(db,base),fields); },
    async changeMeta(fn) {
      const result = await dbSdk.runTransaction(path('meta'),fn,{applyLocally:false});
      if (!result.committed) throw Error('Another presenter owns this room or the session has ended.');
      return result.snapshot.val();
    },
    async onDrop(key,value) {
      const handle = dbSdk.onDisconnect(path(key));
      if (key==='meta') await handle.update(value);
      else await handle.set(value);
      return ()=>handle.cancel();
    },
    watchAuth(cb) { return authSdk.onAuthStateChanged(auth,cb); },
    login() { return authSdk.signInWithPopup(auth,new authSdk.GoogleAuthProvider()); },
    logout() { return authSdk.signOut(auth); }
  };
}

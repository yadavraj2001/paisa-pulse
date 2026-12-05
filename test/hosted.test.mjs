import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createClient} from '@libsql/client';
import {createApp} from '../src/paisa-http.mjs';
import {libsqlStore} from '../store.mjs';

async function listen(t, opts) {
  const server = createApp(opts);
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const root = 'http://127.0.0.1:' + server.address().port;
  return (path, opts) => fetch(root + path, opts);
}
const month='2026-12';
const body = (data, cookie) => ({method:'POST',headers:{'Content-Type':'application/json',...(cookie?{cookie}:{})},body:JSON.stringify(data)});

test('Vercel mode without credentials serves frontend but does not fall back to local storage',async t=>{
  const fetch=await listen(t,{cloud:true,secureCookies:true});
  assert.equal((await fetch('/')).status,200);
  assert.match(await (await fetch('/')).text(), /dashboard\.mjs/);
  assert.equal((await fetch('/app.mjs')).status,404);
  const r=await fetch('/api/session');
  assert.equal(r.status,503);
  assert.match((await r.json()).error,/database is not configured/);
});

test('hosted adapter registers two accounts, seeds atomically and isolates their ledgers',async t=>{
  const fetch=await listen(t,{cloud:true,secureCookies:true,store:libsqlStore(createClient({url:'file::memory:'}))});
  const reg=(email)=>fetch('/api/register',body({email,password:'unique-demo-passphrase-2026'}));
  const me=await reg('one@example.test');
  assert.equal(me.status,201);
  assert.match(me.headers.get('set-cookie'),/; Secure/);
  const other=await reg('two@example.test');
  assert.equal(other.status,201);
  const cookie=me.headers.get('set-cookie').split(';')[0];
  const otherCookie=other.headers.get('set-cookie').split(';')[0];
  const results=await Promise.all([fetch('/api/demo',body({month},cookie)),fetch('/api/demo',body({month},cookie))]);
  assert.deepEqual(results.map(r=>r.status).sort(),[201,409]);
  const ledger=async c=>(await fetch('/api/ledger?month='+month,{headers:{cookie:c}})).json();
  assert.equal((await ledger(cookie)).rows.length,5);
  assert.equal((await ledger(otherCookie)).rows.length,0);
});

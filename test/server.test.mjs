import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {createApp} from '../src/paisa-http.mjs';

const month='2026-12';
const expense={title:'Market',category:'Groceries',amount:45025,date:month+'-05'};
const first={email:'demo@example.test',password:'letter-number-456'};
const second={email:'other@example.test',password:'different-test-123'};

async function host(options,t) {
 const app=createApp(options);
 app.listen(0,'127.0.0.1');
 await once(app,'listening');
 t.after(()=>app.listening?new Promise(resolve=>app.close(resolve)):undefined);
 const address='http://127.0.0.1:'+app.address().port;
 return {address,close:()=>new Promise(resolve=>app.close(resolve)),request:async(path,{method='GET',data,cookie,headers={}}={})=>{
   const resp=await fetch(address+path,{method,
    headers:{...(data!==undefined?{'content-type':'application/json'}:{}),...(cookie?{cookie}:{}),...headers},body:data===undefined?undefined:JSON.stringify(data)});
   const setCookie=resp.headers.get('set-cookie');
   const body=(resp.headers.get('content-type')??'').includes('application/json')?await resp.json():await resp.text();
   return {status:resp.status,body,headers:resp.headers,cookie:setCookie?.split(';')[0]};
 }};
}
const request=(at,path,options={})=>at.request('/api/'+path,options);
const sign=(at,mode='register',data=first)=>request(at,mode,{method:'POST',data});

test('serves actual dashboard and known assets, not database or source',async t=>{
 const app=await host({},t);
 const page=await app.request('/');
 assert.equal(page.status,200);
 assert.match(page.body,/Open your ledger/);
 assert.match(page.body,/<form[^>]+id="authForm"[^>]+method="post"/);
 assert.doesNotMatch(page.body,/<input[^>]+name="(?:email|password)"/);
 assert.match(page.headers.get('content-security-policy'),/frame-ancestors 'none'/);
 for(const url of ['/dashboard.mjs','/ledger.mjs','/style.css','/pulse.svg']) assert.equal((await app.request(url)).status,200);
 const ledger=await app.request('/ledger.mjs');
 assert.equal(ledger.body,await readFile(new URL('../ledger.mjs',import.meta.url),'utf8'));
 const browserModule=await import('data:text/javascript;base64,'+Buffer.from(ledger.body).toString('base64'));
 const dashboard=(await app.request('/dashboard.mjs')).body;
 const imports=dashboard.match(/import \{([^}]+)\} from '\/ledger\.mjs'/);
 assert.ok(imports);
 for (const name of imports[1].split(',')) assert.ok(Object.hasOwn(browserModule,name.trim()),name);
 assert.equal((await app.request('/src/paisa-http.mjs')).status,404);
 assert.equal((await app.request('/data/paisa.sqlite')).status,404);
});

test('register, login, expiry, and logout invalidate session as expected',async t=>{
 let now=Date.now();
 const app=await host({now:()=>now},t);
 assert.equal((await request(app,'session')).status,401);
 const a=await sign(app);
 assert.equal(a.status,201);
 assert.match(a.headers.get('set-cookie'),/HttpOnly; SameSite=Strict; Path=\//);
 assert.equal((await request(app,'session',{cookie:a.cookie})).body.email,first.email);
 assert.equal((await sign(app,'register',{...first,email:'Demo@example.test'})).status,409);
 assert.equal((await sign(app,'login',{...first,password:'incorrect-passphrase'})).status,401);
 const b=await sign(app,'login');
 assert.equal(b.status,200);
 assert.notEqual(a.cookie,b.cookie);
 assert.equal((await request(app,'logout',{method:'POST',cookie:a.cookie})).status,200);
 assert.equal((await request(app,'session',{cookie:a.cookie})).status,401);
 now+=8*24*60*60*1000;
 assert.equal((await request(app,'session',{cookie:b.cookie})).status,401);
});

test('expense and budget operations are account-scoped and month-scoped',async t=>{
 const app=await host({},t);
 const a=(await sign(app)).cookie, b=(await sign(app,'register',second)).cookie;
 const add=await request(app,'expenses',{method:'POST',cookie:a,data:expense});
 assert.equal(add.status,201);
 const id=add.body.id;
 assert.equal((await request(app,'budget',{method:'PUT',cookie:a,data:{month,amount:100050}})).status,200);
 const ledger=await request(app,'ledger?month='+month,{cookie:a});
 assert.equal(ledger.body.budget,100050);
 assert.equal(ledger.body.rows[0].amount,45025);
 assert.deepEqual((await request(app,'ledger?month='+month,{cookie:b})).body,{rows:[],budget:0});
 for(const method of ['PUT','DELETE']) assert.equal((await request(app,'expenses/'+id,{method,cookie:b,...(method==='PUT'?{data:expense}:{})})).status,404);
 assert.equal((await request(app,'ledger?month=2026-11',{cookie:a})).body.rows.length,0);
 assert.equal((await request(app,'expenses/'+id,{method:'PUT',cookie:a,data:{...expense,amount:50000}})).body.amount,50000);
 assert.equal((await request(app,'expenses/'+id,{method:'DELETE',cookie:a})).status,200);
 assert.equal((await request(app,'budget',{method:'PUT',cookie:a,data:{month,amount:0}})).status,200);
 assert.deepEqual((await request(app,'ledger?month='+month,{cookie:a})).body,{rows:[],budget:0});
});

test('validation rejects invalid dates, demodata on non-empty months, and invalid amounts',async t=>{
 const app=await host({},t), cookie=(await sign(app)).cookie;
 const add=(data)=>request(app,'expenses',{method:'POST',cookie,data});
 for(const row of [{...expense,date:'2026-02-29'},{...expense,date:'0000-01-01'},{...expense,amount:0},{...expense,amount:1.25},{...expense,category:'Something else'},{...expense,title:'  '}])
   assert.equal((await add(row)).status,400);
 assert.equal((await request(app,'ledger?month=2026-99',{cookie})).status,400);
 assert.equal((await request(app,'demo',{method:'POST',cookie,data:{month}})).status,201);
 assert.equal((await request(app,'demo',{method:'POST',cookie,data:{month}})).status,409);
 const rows=(await request(app,'ledger?month='+month,{cookie})).body.rows;
 assert.equal(rows.length,5);
 assert.equal(rows.filter(x=>x.category==='Food').reduce((a,b)=>a+b.amount,0),30000);
});

test('cross-origin mutations and malformed payloads are rejected',async t=>{
 const app=await host({},t);
 const cookie=(await sign(app)).cookie;
 for(const headers of [{origin:'https://somewhere.example'},{'sec-fetch-site':'same-site'}])
   assert.equal((await request(app,'expenses',{method:'POST',cookie,data:expense,headers})).status,403);
 const input=await fetch(app.address+'/api/expenses',{method:'POST',headers:{cookie,'content-type':'text/plain'},body:'some text'});
 assert.equal(input.status,415);await input.text();
 const malformed=await fetch(app.address+'/api/expenses',{method:'POST',headers:{cookie,'content-type':'application/json'},body:'{broken:'});
 assert.equal(malformed.status,400);await malformed.text();
 assert.equal((await request(app,'expenses',{method:'POST',cookie,data:{title:'x'.repeat(5000)}})).status,413);
 assert.equal((await request(app,'expenses',{method:'POST',cookie,data:expense,headers:{origin:app.address}})).status,201);
});

test('restarts preserve ledger, and database stores password and session digests only',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'paisa-integration-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 const dbPath=join(dir,'test.sqlite');
 const app=await host({dbPath},t);
 const {cookie}=await sign(app);
 await request(app,'expenses',{method:'POST',cookie,data:expense});
 await app.close();
 const db=new DatabaseSync(dbPath);
 const auth=db.prepare('SELECT salt,password_hash FROM accounts').get();
 assert.match(auth.salt,/^[a-f0-9]{32}$/);
 assert.match(auth.password_hash,/^[a-f0-9]{128}$/);
 assert.notEqual(auth.password_hash,first.password);
 assert.notEqual(db.prepare('SELECT token_hash FROM sessions').get().token_hash,cookie.split('=')[1]);
 db.close();
 const raw=await readFile(dbPath);
 assert.ok(!raw.includes(first.password));
 const restarted=await host({dbPath},t);
 assert.equal((await request(restarted,'ledger?month='+month,{cookie})).body.rows[0].title,expense.title);
 await restarted.close();
});

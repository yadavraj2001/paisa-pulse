import {createServer} from 'node:http';
import {promisify} from 'node:util';
import {randomBytes, randomUUID, scrypt, timingSafeEqual, createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {demo, validExpense, validDate} from '../ledger.mjs';
import browserLedger from './ledger-browser-source.mjs';
import {localStore} from '../store.mjs';

const ttl=60*60*24*7;
const schema=`
CREATE TABLE IF NOT EXISTS accounts(
 id INTEGER PRIMARY KEY,
 email TEXT UNIQUE NOT NULL,
 salt TEXT NOT NULL,
 password_hash TEXT NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS sessions(
 token_hash TEXT PRIMARY KEY,
 account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
 expires INTEGER NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires);
CREATE TABLE IF NOT EXISTS expenses(
 id TEXT PRIMARY KEY,
 account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
 title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 70),
 category TEXT NOT NULL CHECK(category IN ('Food','Groceries','Travel','Shopping','Bills','Other')),
 amount INTEGER NOT NULL CHECK(amount BETWEEN 1 AND 999999999),
 date TEXT NOT NULL CHECK(length(date)=10)
) STRICT;
CREATE INDEX IF NOT EXISTS expenses_account_date ON expenses(account_id,date DESC);
CREATE TABLE IF NOT EXISTS budgets(
 account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
 month TEXT NOT NULL CHECK(length(month)=7),
 amount INTEGER NOT NULL CHECK(amount BETWEEN 1 AND 999999999),
 PRIMARY KEY(account_id,month)
) STRICT;`;
const statics={
 '/':[readFileSync(new URL('../index.html',import.meta.url)),'text/html; charset=utf-8'],
 '/dashboard.mjs':[readFileSync(new URL('../web/dashboard.mjs',import.meta.url)),'text/javascript; charset=utf-8'],
 '/ledger.mjs':[browserLedger,'text/javascript; charset=utf-8'],
 '/style.css':[readFileSync(new URL('../style.css',import.meta.url)),'text/css; charset=utf-8'],
 '/pulse.svg':[readFileSync(new URL('../pulse.svg',import.meta.url)),'image/svg+xml'],
};
const digest=x=>createHash('sha256').update(x).digest('hex');
const hashPassword=promisify(scrypt);
const fakeSalt='c6980e7b762a51e9af05675c1f584a61';
const fail=(status,message)=>Object.assign(new Error(message),{status});
const dateMonth=x=>typeof x==='string' && validDate(x+'-01') && x.slice(0,4)!=='0000';
const rowId=x=>typeof x==='string' && /^[0-9a-f-]{36}$/.test(x);
const maxEntries=10000;
const tokenFrom=req=>/(?:^|;\s*)paisa_session=([0-9a-f]{64})(?:;|$)/.exec(req.headers.cookie??'')?.[1];
function credentials(data) {
 const email=typeof data.email==='string'?data.email.trim().toLowerCase():'';
 const password=typeof data.password==='string'?data.password:'';
 if (email.length>254 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || [...password].length<12 || Buffer.byteLength(password)>256)
   throw fail(400,'Use a valid email and a password of 12 or more characters (at most 256 bytes).');
 return {email,password};
}

async function readJson(req) {
 if (req.headers['content-type']?.split(';')[0].trim().toLowerCase()!=='application/json') throw fail(415,'Use application/json.');
 if (Number(req.headers['content-length'])>4096) throw fail(413,'Request is too large.');
 let length=0, chunks=[];
 for await (const chunk of req.iterator({destroyOnReturn:false})) {
   length+=chunk.length;
   if (length>4096) {req.resume(); throw fail(413,'Request is too large.');}
   chunks.push(chunk);
 }
 let x;
 try {x=JSON.parse(Buffer.concat(chunks).toString('utf8'));} catch {throw fail(400,'Malformed JSON.');}
 if (!x || typeof x!=='object' || Array.isArray(x)) throw fail(400,'Provide a JSON object.');
 return x;
}

export function createApp({dbPath=':memory:',publicOrigin,now=Date.now,secureCookies=publicOrigin?.startsWith('https://')??false,store,cloud=false}={}) {
 const db=store??(cloud?undefined:localStore(dbPath,schema));
 const minutes=new Map();
 const prepare=sql=>db?.prepare(sql);
 const byEmail=prepare('SELECT id,email,salt,password_hash FROM accounts WHERE email=?');
 const insertAccount=prepare('INSERT INTO accounts (email,salt,password_hash) VALUES (?,?,?)');
 const createSession=prepare('INSERT INTO sessions (token_hash,account_id,expires) VALUES (?,?,?)');
 const clearSession=prepare('DELETE FROM sessions WHERE token_hash=?');
 const expireSessions=prepare('DELETE FROM sessions WHERE expires<=?');
 const session=prepare('SELECT a.id,a.email FROM accounts a JOIN sessions s ON a.id=s.account_id WHERE s.token_hash=? AND s.expires>?');
 const rows=prepare('SELECT id,title,category,amount,date FROM expenses WHERE account_id=? AND date BETWEEN ? AND ? ORDER BY date DESC,id DESC');
 const monthRows=(id,month)=>rows.all(id,month+'-01',month+'-31');
 const budget=prepare('SELECT amount FROM budgets WHERE account_id=? AND month=?');
 const add=prepare('INSERT INTO expenses (id,account_id,title,category,amount,date) SELECT ?,?,?,?,?,? WHERE (SELECT count(*) FROM expenses WHERE account_id=?)<?');
 const sample=prepare(`WITH seed(id,title,category,amount,date) AS (VALUES ${Array(5).fill('(?,?,?,?,?)').join(',')})
  INSERT INTO expenses (id,account_id,title,category,amount,date)
  SELECT id,?,title,category,amount,date FROM seed
  WHERE NOT EXISTS (SELECT 1 FROM expenses WHERE account_id=? AND date BETWEEN ? AND ?)
    AND (SELECT count(*) FROM expenses WHERE account_id=?)+5<=?`);
 const update=prepare('UPDATE expenses SET title=?,category=?,amount=?,date=? WHERE id=? AND account_id=?');
 const remove=prepare('DELETE FROM expenses WHERE id=? AND account_id=?');
 const setBudget=prepare('INSERT INTO budgets VALUES (?,?,?) ON CONFLICT(account_id,month) DO UPDATE SET amount=excluded.amount');
 const removeBudget=prepare('DELETE FROM budgets WHERE account_id=? AND month=?');
 const cookie=(token,maxAge)=>'paisa_session='+token+'; HttpOnly; SameSite=Strict; Path=/; Max-Age='+maxAge+(secureCookies?'; Secure':'');
 const repeat=(req)=>{
   const key=req.socket.remoteAddress??'unknown';
   const minute=Math.floor(now()/60000);
   for (const [k,v] of minutes) if(v.minute<minute) minutes.delete(k);
   const entry=minutes.get(key)??{minute,count:0};
   if(entry.count>=20 || (!minutes.has(key) && minutes.size>=4096)) throw fail(429,'Too many sign-in attempts. Try again in a minute.');
   entry.count++;minutes.set(key,entry);
 };
 const time=()=>Math.floor(now()/1000);
 const permissions={"content-security-policy":"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
   "x-content-type-options":"nosniff","referrer-policy":"no-referrer","cache-control":"no-store"};
 const send=(res,status,body,headers={})=>{res.writeHead(status,{...permissions,'content-type':'application/json; charset=utf-8',...headers});res.end(JSON.stringify(body));};
 const http=createServer({requestTimeout:15000,headersTimeout:10000},async (req,res)=>{
   try {
     const method=req.method, url=new URL(req.url,'http://localhost'), path=url.pathname;
     if ((method==='GET'||method==='HEAD') && Object.hasOwn(statics,path)) {
       const [content,type]=statics[path];
       res.writeHead(200,{...permissions,'content-type':type});
       return res.end(method==='HEAD'?undefined:content);
     }
     if (!path.startsWith('/api/')) throw fail(404,'Not found.');
     if (!db) throw fail(503,'Hosted database is not configured.');
     if (db.ensure) await db.ensure(schema);
     if (method!=='GET' && (["cross-site","same-site"].includes(req.headers['sec-fetch-site']) ||
         (req.headers.origin && req.headers.origin!==(publicOrigin??((cloud?'https://':'http://')+req.headers.host))))) throw fail(403,'Cross-origin requests are not allowed.');
     if (method==='POST' && (path==='/api/register'||path==='/api/login')) {
       repeat(req);
       const {email,password}=credentials(await readJson(req));
       let account=await byEmail.get(email);
       if (path==='/api/register') {
         if(account) throw fail(409,'An account with that email already exists.');
         const salt=randomBytes(16).toString('hex');
         const hash=(await hashPassword(password,salt,64)).toString('hex');
         try { await insertAccount.run(email,salt,hash); }
         catch(e){ if(await byEmail.get(email)) throw fail(409,'An account with that email already exists.'); throw e; }
         account=await byEmail.get(email);
       } else {
         const supplied=await hashPassword(password,account?.salt??fakeSalt,64);
         if(!account || !timingSafeEqual(supplied,Buffer.from(account.password_hash,'hex'))) throw fail(401,'Email or password was incorrect.');
       }
       const old=tokenFrom(req);
       if(old) await clearSession.run(digest(old));
       const token=randomBytes(32).toString('hex');
       await expireSessions.run(time());
       await createSession.run(digest(token),account.id,time()+ttl);
       return send(res,path==='/api/register'?201:200,{email:account.email},{'set-cookie':cookie(token,ttl)});
     }
     const token=tokenFrom(req);
     const account=token?await session.get(digest(token),time()):undefined;
     if (method==='POST'&&path==='/api/logout') {
       if(token) await clearSession.run(digest(token));
       return send(res,200,{ok:true},{'set-cookie':cookie('',0)});
     }
     if (!account) throw fail(401,'Sign in first.');
     if (method==='GET'&&path==='/api/session') return send(res,200,{email:account.email});
     if (method==='GET'&&path==='/api/ledger') {
       const month=url.searchParams.get('month');
       if(!dateMonth(month)) throw fail(400,'Use a YYYY-MM month.');
       return send(res,200,{rows:await monthRows(account.id,month),budget:(await budget.get(account.id,month))?.amount??0});
     }
     if (method==='POST'&&path==='/api/demo') {
       const {month}=await readJson(req);
       if(!dateMonth(month)) throw fail(400,'Use a YYYY-MM month.');
       const entries=demo(month).flatMap(row=>[randomUUID(),row.title,row.category,row.amount,row.date]);
       const result=await sample.run(...entries,account.id,account.id,month+'-01',month+'-31',account.id,maxEntries);
       if(!result.changes) {
         if((await monthRows(account.id,month)).length) throw fail(409,'Sample data can only be added to a month with no expenses.');
         throw fail(409,'Ledger entry limit reached.');
       }
       return send(res,201,{ok:true});
     }
     if (method==='PUT'&&path==='/api/budget') {
       const {month,amount}=await readJson(req);
       if(!dateMonth(month)||!Number.isSafeInteger(amount)||amount<0||amount>999999999) throw fail(400,'Enter a valid monthly budget.');
       if(amount) await setBudget.run(account.id,month,amount);
       else await removeBudget.run(account.id,month);
       return send(res,200,{ok:true});
     }
     const item=/^\/api\/expenses\/([^/]+)$/.exec(path);
     if (method==='DELETE'&&item&&rowId(item[1])) {
       if(!(await remove.run(item[1],account.id)).changes) throw fail(404,'Expense not found.');
       return send(res,200,{ok:true});
     }
     const isNew=path==='/api/expenses'&&method==='POST';
     if (isNew||(method==='PUT'&&item&&rowId(item[1]))) {
       const input=await readJson(req), id=isNew?randomUUID():item[1];
       const {category,amount,date}=input;
       const title=typeof input.title==='string'?input.title.trim():'';
       if (!validExpense({id,title,category,amount,date})||date.startsWith('0000-')) throw fail(400,'Enter a valid title, category, date and amount.');
       if (isNew) {
         if(!(await add.run(id,account.id,title,category,amount,date,account.id,maxEntries)).changes) throw fail(409,'Ledger entry limit reached.');
       } else if (!(await update.run(title,category,amount,date,id,account.id)).changes) throw fail(404,'Expense not found.');
       return send(res,isNew?201:200,{id,title,category,amount,date});
     }
     throw fail(404,'Not found.');
   } catch(e) {
     if(!e.status) console.error('Paisa Pulse request failed:', e.code??e.name);
     send(res,e.status??500,{error:e.status?e.message:'Unexpected server error.'});
   }
 });
 http.maxHeadersCount=60;
 http.on('close',()=>db?.close());
 return http;
}

export const categories = Object.freeze(['Food', 'Groceries', 'Travel', 'Shopping', 'Bills', 'Other']);
export const colors = ['#aa97fe', '#68dcba', '#75a9ff', '#ffa993', '#ffd77f', '#9bafc9'];
export const money = new Intl.NumberFormat('en-IN', {style:'currency',currency:'INR',maximumFractionDigits:2,minimumFractionDigits:0});
export const dateKey = (d = new Date()) => [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-');
export const monthKey = (d = new Date()) => dateKey(d).slice(0,7);
export const validDate = (s) => typeof s==='string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(Date.parse(s + 'T00:00:00Z')) && new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
export function paise(input) {
  const match = /^(\d{1,7})(?:\.(\d{1,2}))?$/.exec(String(input).trim());
  if (!match) return null;
  const n = Number(match[1])*100 + Number((match[2]??'').padEnd(2,'0'));
  return n;
}
export function validExpense(x) {
  return x && typeof x.id==='string' && x.id.length>0 && typeof x.title==='string' && x.title.trim().length>0 && x.title.length<=70 && validDate(x.date) && categories.includes(x.category) && Number.isSafeInteger(x.amount) && x.amount>0 && x.amount<=999999999;
}
export function select(rows,{month='',category='',query=''}={}) {
  return rows.filter(r => (!month || r.date.startsWith(month+'-')) && (!category || r.category===category) && (!query || (r.title+' '+r.category).toLowerCase().includes(query.trim().toLowerCase()))).sort((a,b)=>b.date.localeCompare(a.date));
}
export function summarize(rows, budget) {
  const amounts = new Map(categories.map(c=>[c,0]));
  let total=0;
  for (const r of rows) { total+=r.amount; amounts.set(r.category,amounts.get(r.category)+r.amount); }
  const ranking = [...amounts].map(([name,amount],i)=>({name,amount,color:colors[i]})).filter(c=>c.amount>0).sort((a,b)=>b.amount-a.amount);
  return {total, ranking, count: rows.length, budget, remaining: budget-total, percent: budget>0 ? Math.round(total*100/budget) : null};
}
const quote = (s) => '"' + String(s).replace(/"/g,'""') + '"';
const safe = (s) => /^[\s]*[=+\-@\t\r\n]/.test(s) || /^[\t\r\n]/.test(s) ? "'"+s : s;
export function csv(rows) {
  return ['Date,Description,Category,Amount (INR)', ...rows.map(r => [r.date,quote(safe(r.title)),quote(r.category),(r.amount/100).toFixed(2)].join(','))].join('\r\n')+'\r\n';
}
export function demo(month=monthKey()) {
  const today = dateKey();
  const day = today.startsWith(month) ? Number(today.slice(-2)) : 20;
  return [
    ['Lunch with friends','Food',18000,0],['Cafe stop','Food',12000,1],
    ['Weekly vegetables','Groceries',10000,2],['Metro card top-up','Travel',8000,3],
    ['Mobile data pack','Bills',5000,4],
  ].map(([title,category,amount,ago],i)=>({id:'demo-'+i,title,category,amount,date:month+'-'+String(Math.max(1,day-ago)).padStart(2,'0')}));
}
export function readState(raw) {
  const parsed = JSON.parse(raw);
  if (!parsed || parsed.version!==1 || !Array.isArray(parsed.rows) || parsed.rows.length>10000 || !parsed.rows.every(validExpense) || new Set(parsed.rows.map(r=>r.id)).size!==parsed.rows.length || !parsed.budgets || Object.getPrototypeOf(parsed.budgets)!==Object.prototype || Object.entries(parsed.budgets).some(([k,v])=>!/^\d{4}-(0[1-9]|1[0-2])$/.test(k)||!Number.isSafeInteger(v)||v<0||v>999999999)) throw new Error('Invalid stored ledger');
  return parsed;
}


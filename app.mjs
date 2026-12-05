import {categories,money,monthKey,dateKey,paise,validExpense,select,summarize,csv,demo,readState} from './ledger.mjs';
const $ = id => document.getElementById(id);
const key = 'paisa-pulse:v1';
const currentMonth = monthKey();
const fresh = () => ({version:1,rows:demo(),budgets:{[currentMonth]:120000}});
const currency = n => money.format(n/100);
const numeric = n => (n/100).toFixed(2).replace(/\.00$/,'');
const put = (el,tag,value,cls) => {
  const node = document.createElement(tag);
  if (cls) node.className=cls;
  if (value!==undefined) node.textContent=value;
  el.append(node);
  return node;
};
const warn = message => { $('storageWarning').hidden=false; $('storageWarning').textContent=message; };
const announce = message => { $('status').textContent=message; };
let state = fresh(), writable=true, corrupt=false, editId=null, deleteId=null, visible=[];
try {
  const original=localStorage.getItem(key);
  if (original) {
    try { state=readState(original); }
    catch { corrupt=true; warn('Stored data could not be opened. Showing sample data without replacing your original ledger. Reset to restore saving.'); }
  }
} catch { writable=false; warn('Local storage is disabled. Changes will be lost after this page is closed.'); }
function save() {
  if (!writable || corrupt) return;
  try { localStorage.setItem(key,JSON.stringify(state)); }
  catch { warn('This browser could not save your latest changes. Export a CSV before closing the page.'); }
}
const today=dateKey();
$('month').value=currentMonth;
for (const category of categories) {
  $('filter').add(new Option(category,category));
  $('expenseCategory').add(new Option(category,category));
}
const viewing = () => $('month').value || currentMonth;
const transactionDate = value => new Intl.DateTimeFormat('en-IN',{day:'numeric', month:'short',timeZone:'UTC'}).format(new Date(value+'T00:00:00Z'));
function render() {
  const month=viewing();
  const monthly=select(state.rows,{month});
  const summary=summarize(monthly,state.budgets[month]||0);
  const top=summary.ranking[0];
  $('total').textContent=currency(summary.total);
  $('count').textContent=summary.count+' '+(summary.count===1?'transaction':'transactions')+' this month';
  $('topCategory').textContent=top?.name??'No category';
  $('topAmount').textContent=top ? currency(top.amount)+' this month' : 'Add an expense to see your top category';
  $('budgetText').textContent=summary.budget ? currency(summary.budget) : 'Not set';
  $('budgetProgress').hidden=!summary.budget;
  $('budgetProgress').value=Math.min(100,summary.percent||0);
  $('budgetProgress').classList.toggle('exceeded',summary.remaining<0);
  $('budgetDetail').textContent=!summary.budget ? 'Set a target for this month' : summary.remaining<0 ? currency(-summary.remaining)+' over budget' : currency(summary.remaining)+' remaining';
  const ranking=$('ranking');
  ranking.replaceChildren();
  if (!top) put(ranking,'li','No spending recorded for this month.','muted');
  for (const category of summary.ranking) {
    const entry=put(ranking,'li'), name=put(entry,'div',undefined,'rank-name');
    const dot=put(name,'span',undefined,'dot'); dot.style.backgroundColor=category.color;
    put(name,'span',category.name);
    put(entry,'strong',currency(category.amount));
    const bar=put(entry,'progress',undefined,'rank-bar');
    bar.max=summary.total; bar.value=category.amount; bar.style.setProperty('--bar',category.color);
    bar.setAttribute('aria-label',category.name+' share of monthly spending');
  }
  visible=select(monthly,{category:$('filter').value,query:$('query').value});
  const list=$('transactions'); list.replaceChildren();
  $('empty').hidden=visible.length>0;
  $('export').disabled=visible.length===0;
  $('demoAdd').disabled=state.rows.some(r=>r.id==='demo-bump-'+month);
  for (const row of visible) {
    const li=put(list,'li'), detail=put(li,'div',undefined,'transaction-detail');
    put(detail,'b',row.title);
    put(detail,'small',row.category+' · '+transactionDate(row.date),'muted');
    put(li,'strong',currency(row.amount));
    const tools=put(li,'div',undefined,'row-tools');
    const edit=put(tools,'button','Edit','ghost small'); edit.type='button'; edit.setAttribute('aria-label','Edit '+row.title);
    edit.addEventListener('click',()=>openExpense(row));
    const remove=put(tools,'button','Delete','ghost small'); remove.type='button'; remove.setAttribute('aria-label','Delete '+row.title);
    remove.addEventListener('click',()=>{ deleteId=row.id; $('deleteDescription').textContent=row.title; $('deleteDialog').returnValue=''; $('deleteDialog').showModal(); });
  }
}
function openExpense(row) {
  const form=$('expenseForm'); form.reset();
  editId=row?.id??null;
  $('formTitle').textContent=row?'Edit expense':'Add expense';
  form.elements.title.value=row?.title??'';
  form.elements.amount.value=row?numeric(row.amount):'';
  form.elements.category.value=row?.category??'Food';
  form.elements.date.value=row?.date??(today.startsWith(viewing()) ? today : viewing()+'-01');
  $('expenseError').textContent='';
  $('expenseDialog').showModal();
  $('description').focus();
}
$('add').addEventListener('click',()=>openExpense());
for (const button of document.querySelectorAll('[data-close]')) button.addEventListener('click',()=>button.closest('dialog').close());
$('expenseForm').addEventListener('submit',event=>{
  event.preventDefault();
  const data=new FormData(event.currentTarget);
  const id = editId ?? (globalThis.crypto?.randomUUID?.() || Date.now().toString(36)+Math.random().toString(36).slice(2));
  const row={id,title:data.get('title').trim(),amount:paise(data.get('amount')),date:data.get('date'),category:data.get('category')};
  if (!validExpense(row)) { $('expenseError').textContent='Enter a description, a positive amount with up to two decimals, and a valid date.'; return; }
  if (!editId && state.rows.length>=10000) { $('expenseError').textContent='This demo can store up to 10,000 entries.'; return; }
  state.rows=editId ? state.rows.map(r=>r.id===editId?row:r) : [row,...state.rows];
  save(); $('month').value=row.date.slice(0,7); $('query').value=''; $('filter').value='';
  $('expenseDialog').close(); render(); $('add').focus(); announce(editId?'Expense updated.':'Expense added.');
});
$('deleteDialog').addEventListener('close',()=>{
  if ($('deleteDialog').returnValue!=='delete') return;
  state.rows=state.rows.filter(r=>r.id!==deleteId); save(); render(); $('add').focus(); announce('Expense deleted.');
});
$('editBudget').addEventListener('click',()=>{
  $('budgetForm').elements.budget.value=numeric(state.budgets[viewing()]||0);
  $('budgetError').textContent=''; $('budgetDialog').showModal();
});
$('budgetForm').addEventListener('submit',event=>{
  event.preventDefault();
  const amount=paise(new FormData(event.currentTarget).get('budget'));
  if (amount===null) { $('budgetError').textContent='Enter a non-negative budget with up to two decimals.'; return; }
  if (amount===0) delete state.budgets[viewing()]; else state.budgets[viewing()]=amount;
  save(); $('budgetDialog').close(); render(); announce('Budget updated.');
});
$('month').addEventListener('change',()=>{ if (!$('month').value) $('month').value=currentMonth; render(); });
$('filter').addEventListener('change',render);
$('query').addEventListener('input',render);
$('export').addEventListener('click',()=>{
  const url=URL.createObjectURL(new Blob(['\ufeff',csv(visible)],{type:'text/csv;charset=utf-8'}));
  const a=document.createElement('a'); a.href=url; a.download='paisa-pulse-'+viewing()+'.csv'; document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1000); announce('CSV downloaded.');
});
$('demoAdd').addEventListener('click',()=>{
  const month=viewing(), id='demo-bump-'+month;
  if (state.rows.length>=10000 || state.rows.some(r=>r.id===id)) { announce('No demo entry added.'); return; }
  state.rows.unshift({id,title:'Groceries demo purchase',amount:45000,category:'Groceries',date:today.startsWith(month)?today:month+'-01'});
  $('query').value=''; $('filter').value=''; save(); render(); announce('Groceries expense added. Top category: '+$('topCategory').textContent+'.');
});
$('reset').addEventListener('click',()=>{ $('resetDialog').returnValue=''; $('resetDialog').showModal(); });
$('resetDialog').addEventListener('close',()=>{
  if ($('resetDialog').returnValue!=='reset') return;
  state=fresh(); corrupt=false;
  if (writable) $('storageWarning').hidden=true;
  save(); $('month').value=currentMonth; $('query').value=''; $('filter').value=''; render(); announce('Sample data restored.');
});
render();


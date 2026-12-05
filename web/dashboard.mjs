import {categories,money,monthKey,dateKey,paise,validExpense,select,summarize,csv} from '/ledger.mjs';
const $ = id => document.getElementById(id);
const currentMonth = monthKey();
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
let state={rows:[],budget:0,month:null}, requestId=0, editId=null, deleteId=null, visible=[];
const clearWarning=()=>{$('storageWarning').hidden=true;};
function setAccount(account) {
 requestId++;
 $('auth').hidden=!!account;
 $('dashboard').hidden=!account;
 $('logout').hidden=!account;
 $('accountLabel').textContent=account?.email??'';
 if(!account) {
  for(const d of document.querySelectorAll('dialog[open]')) {d.returnValue='';d.close();}
  state={rows:[],budget:0,month:null};
  $('query').value='';$('filter').value='';$('month').value=currentMonth;
  clearWarning();render();
 }
}
async function api(path,{method='GET',data,anonymous=false}={}) {
 const res=await fetch('/api/'+path,{method,credentials:'same-origin',
  ...(data===undefined?{}:{headers:{'content-type':'application/json'},body:JSON.stringify(data)})});
 const result=await res.json();
 if(!res.ok) {
   if(res.status===401&&!anonymous) setAccount(null);
   throw Object.assign(new Error(result.error??'Request failed.'),{status:res.status});
 }
 return result;
}
async function load() {
 const seq=++requestId, month=viewing();
 clearWarning();
 $('month').setAttribute('aria-busy','true');
 try {
  const result=await api('ledger?month='+encodeURIComponent(month));
  if(seq===requestId){state={...result,month};render();}
 } catch(e){if(seq===requestId)warn(e.message);}
 finally{if(seq===requestId)$('month').removeAttribute('aria-busy');}
}
$('authForm').addEventListener('submit',async event=>{
 event.preventDefault();
 const form=event.currentTarget;
 const action=event.submitter?.value??'login';
 const data={email:$('authEmail').value,password:$('authPassword').value};
 $('authError').textContent='';
 const buttons=[...form.querySelectorAll('button')];
 buttons.forEach(b=>b.disabled=true);
 try{
  const account=await api(action,{method:'POST',data,anonymous:true});
  form.reset();setAccount(account);await load();$('add').focus();
 }catch(e){$('authError').textContent=e.message;}
 finally{buttons.forEach(b=>b.disabled=false);}
});
$('logout').addEventListener('click',async()=>{
 try{await api('logout',{method:'POST'});setAccount(null);$('authEmail').focus();}
 catch(e){warn(e.message);}
});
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
  const monthly=state.month===month?state.rows:[];
  const summary=summarize(monthly,state.month===month?state.budget:0);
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
  $('seed').disabled=state.month!==month||state.rows.length>0;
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
$('expenseForm').addEventListener('submit',async event=>{
 event.preventDefault();
 const button=event.submitter;
 const data=new FormData(event.currentTarget), editing=editId;
 const row={title:data.get('title').trim(),amount:paise(data.get('amount')),date:data.get('date'),category:data.get('category')};
 if(!validExpense({...row,id:editing??'new'})){ $('expenseError').textContent='Enter a description, a positive amount with up to two decimals, and a valid date.';return;}
 $('expenseError').textContent='';if(button)button.disabled=true;
 try{
  await api(editing?'expenses/'+editing:'expenses',{method:editing?'PUT':'POST',data:row});
  $('month').value=row.date.slice(0,7);$('query').value='';$('filter').value='';
  $('expenseDialog').close();await load();$('add').focus();announce(editing?'Expense updated.':'Expense added.');
 }catch(e){$('expenseError').textContent=e.message;}
 finally{if(button)button.disabled=false;}
});
$('deleteDialog').addEventListener('close',async()=>{
 if($('deleteDialog').returnValue!=='delete')return;
 const id=deleteId;
 try{await api('expenses/'+id,{method:'DELETE'});await load();$('add').focus();announce('Expense deleted.');}
 catch(e){warn(e.message);}
});
$('editBudget').addEventListener('click',()=>{
  $('budgetForm').elements.budget.value=numeric(state.month===viewing()?state.budget:0);
  $('budgetError').textContent=''; $('budgetDialog').showModal();
});
$('budgetForm').addEventListener('submit',async event=>{
 event.preventDefault();
 const amount=paise(new FormData(event.currentTarget).get('budget'));
 if(amount===null){$('budgetError').textContent='Enter a non-negative budget with up to two decimals.';return;}
 const button=event.submitter;
 $('budgetError').textContent='';if(button)button.disabled=true;
 try{await api('budget',{method:'PUT',data:{month:viewing(),amount}});$('budgetDialog').close();await load();announce('Budget updated.');}
 catch(e){$('budgetError').textContent=e.message;}
 finally{if(button)button.disabled=false;}
});
$('month').addEventListener('change',()=>{if(!$('month').value)$('month').value=currentMonth;render();load();});
$('filter').addEventListener('change',render);
$('query').addEventListener('input',render);
$('export').addEventListener('click',()=>{
  const url=URL.createObjectURL(new Blob(['\ufeff',csv(visible)],{type:'text/csv;charset=utf-8'}));
  const a=document.createElement('a'); a.href=url; a.download='paisa-pulse-'+viewing()+'.csv'; document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1000); announce('CSV downloaded.');
});
$('seed').addEventListener('click',async()=>{
 const button=$('seed');button.disabled=true;
 try{await api('demo',{method:'POST',data:{month:viewing()}});await load();announce('Sample expenses added.');}
 catch(e){warn(e.message);render();}
});
render();
try{setAccount(await api('session',{anonymous:true}));await load();}
catch(e){if(e.status!==401)$('authError').textContent='Could not connect to the ledger. Try refreshing.';}

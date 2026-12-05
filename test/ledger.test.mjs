import test from 'node:test';
import assert from 'node:assert/strict';
import {paise,validDate,validExpense,select,summarize,csv,demo,readState} from '../ledger.mjs';

test('parse decimal input into exact paise',()=>{
  assert.equal(paise(' 149.05 '),14905);
  assert.equal(paise('0.1'),10);
  assert.equal(paise('0'),0);
  for (const bad of ['0.0001','1e4','','-1','10,000','10000000','NaN']) assert.equal(paise(bad),null);
});
test('validate leap years and malformed dates',()=>{
  assert.equal(validDate('2024-02-29'),true);
  for(const bad of ['2025-02-29','2025-04-31','2026-13-01','2026-2-01',null]) assert.equal(validDate(bad),false);
});
const month='2024-03', row=(changes={})=>({id:'good',title:'Vegetables',date:month+'-20',category:'Groceries',amount:45000,...changes});
test('validate ledger entries and reject invalid cents or types',()=>{
  assert.ok(validExpense(row()));
  for(const changes of [{amount:0},{amount:1.2},{amount:1e12},{amount:'30'},{title:' '},{category:'Travelled'},{id:''}]) assert.equal(!!validExpense(row(changes)),false);
});
test('one grocery purchase moves Groceries ahead of Food',()=>{
  const seed=demo(month);
  assert.deepEqual(summarize(seed,120000).ranking[0].name,'Food');
  assert.deepEqual(summarize([row(),...seed],120000).ranking[0],{name:'Groceries',amount:55000,color:'#68dcba'});
  const summary=summarize([row(),...seed],120000);
  assert.equal(summary.total,98000);
  assert.equal(summary.remaining,22000);
  assert.equal(summary.percent,82);
});
test('budget state handles zero and overspending',()=>{
  assert.equal(summarize([row()],0).percent,null);
  assert.equal(summarize([row()],20000).remaining,-25000);
  assert.equal(summarize([row()],20000).percent,225);
});
test('combine month, case-insensitive query, and category filters',()=>{
  const rows=[row(),row({title:'Groceries in April',date:'2024-04-01'}),row({title:'Fresh vegetables',category:'Food'}),row({title:'Fruit'})];
  assert.deepEqual(select(rows,{month,category:'Groceries',query:' VEGETABLES '}),[rows[0]]);
  assert.deepEqual(select(rows,{month:'2024-04'}),[rows[1]]);
});
test('CSV exports exact decimals, escapes quotes and guards formula-like text',()=>{
  const result=csv([row({title:'  =1+2'}),row({title:'Fruit, "fresh"',amount:125})]);
  assert.ok(result.includes(`2024-03-20,"'  =1+2","Groceries",450.00\r\n`));
  assert.ok(result.includes(`2024-03-20,"Fruit, ""fresh""","Groceries",1.25\r\n`));
});
test('read stored state only with valid rows, months, budgets and unique IDs',()=>{
  const initial={version:1,rows:[row()],budgets:{[month]:120000}};
  assert.deepEqual(readState(JSON.stringify(initial)),initial);
  for(const changes of [{version:2},{budgets:{'2024-13':5}},{budgets:[]},{rows:[row({amount:-1})]},{rows:[row(),row()]}]) assert.throws(()=>readState(JSON.stringify({...initial,...changes})));
});


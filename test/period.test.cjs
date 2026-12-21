'use strict';
const {test}=require('node:test'), a=require('node:assert/strict'), C=require('../src/engine.cjs');
const nova=C.validate(C.SAMPLE), raw=10n**18n, DAY=C.DAY;
const asPlan=(grants,fields={})=>C.validate({schema:'cliffdial/1',name:'Fixture',symbol:'ABC',decimals:0,grants,...fields});
const lock=(label,at,amount)=>({label,model:'timelock',amount:String(amount),start:at,cliff:at,end:at});

test('NOVA July: include the opening midnight jump and no part of August',()=>{
 const r=C.period(nova,'2026-07-01','2026-07-31');
 a.equal(r.vested,2798368131031829661966647n);a.equal(r.jump,2390136986301369863013698n);
 a.equal(r.linear,408231144730459798952949n);
 a.deepEqual(r.rows.map(x=>x.vested),[1393972526636225266362252n,204395604395604395604395n,0n,1200000n*raw]);
 for(const g of r.rows){a.equal(g.opening+g.vested,g.closing);a.equal(g.jump+g.linear,g.vested);}
 a.equal(r.rows[1].jump,0n);a.equal(r.rows[0].jump,1190136986301369863013698n);
});
test('one day includes both endpoint seconds, but not the previous or next second',()=>{
 const p=asPlan([
  lock('Previous second','2024-02-28T23:59:59Z',1),lock('Same midnight','2024-02-29T00:00:00Z',2),
  lock('Final second','2024-02-29T23:59:59Z',4),lock('Next midnight','2024-03-01',8)]);
 const r=C.period(p,'2024-02-29','2024-02-29');
 a.deepEqual(r.rows.map(g=>g.vested),[0n,2n,4n,0n]);a.equal(r.vested,6n);a.equal(r.linear,0n);
 a.equal(r.rows[0].opening,1n);a.equal(r.rows[3].closing,0n);
 a.equal(C.period(p,'2023-01-01','2023-01-01').vested,0n);
 a.equal(C.period(p,'2090-01-01','2090-02-01').vested,0n);
});
test('whole-month preset follows UTC leap/year boundaries and the latest supported day',()=>{
 for(const [at,from,through] of [
  ['2024-02-29T23:59:59Z','2024-02-01','2024-02-29'],
  ['2023-02-28T23:59:59Z','2023-02-01','2023-02-28'],
  ['2099-12-31T23:59:59Z','2099-12-01','2099-12-31'],
  ['2100-02-15','2100-02-01','2100-02-28'],
  ['1970-01-01','1970-01-01','1970-01-31'],['2200-01-01','2200-01-01','2200-01-01']]){
    a.deepEqual(C.cursorMonth(C.parseDate(at)),{from,through});
 }
 a.throws(()=>C.cursorMonth(NaN));
});
test('empty, reversed and non-date inputs reject; valid boundary days keep every raw unit',()=>{
 for(const b of [null,0,'','2024-02-30','2024-02-02Z','2024-02-02T12:00:00Z','2200-01-02'])a.throws(()=>C.period(nova,'2024-01-01',b));
 a.throws(()=>C.period(nova,'2024-02-02','2024-02-01'),/End date/);
 for(const at of ['1970-01-01','2200-01-01']){
  const p=asPlan([lock('Boundary',at,C.exact(C.UINT,36))],{decimals:36});
  a.equal(C.period(p,at,at).jump,C.UINT);a.ok(C.periodCsv(p,at,at).includes(C.UINT.toString()));
 }
});
test('seeded independently calculated intervals across 1,800 mixed grant/calendar windows',()=>{
 const origin=C.parseDate('2032-02-27');
 const date=t=>C.iso(t).slice(0,10);
 let seed=7321n;
 const rand=(n)=>{seed=seed*48271n%2147483647n;return Number(seed%BigInt(n));};
 const quotient=(a,n,d)=>(a/d)*n+(a%d)*n/d;
 function ref(g,t){
  if(t<g.cliff)return 0n;if(t>=g.end)return g.amount;
  const b=g.model==='delayed'?g.cliff:g.start;
  return quotient(g.amount,BigInt(t-b),BigInt(g.end-b));
 }
 for(let k=0;k<120;k++){
  const g0={model:['accrued','delayed','timelock'][k%3],label:'A',
    amount: k%4===0?'1':String((1n<<164n)+BigInt(rand(7777777)))};
  let t0=origin+rand(DAY),t1=t0+rand(2*DAY),t2=t1+1+rand(DAY);
  if(g0.model==='timelock')t0=t2=t1;
  if(g0.model==='accrued'&&k%5===0)t1=t2;
  if(g0.model!=='timelock'&&k%7===0)t1=t0;
  const p=asPlan([{...g0,start:C.iso(t0),cliff:C.iso(t1),end:C.iso(t2)},lock('Other',C.iso(t1),19)]);
  const daily=[];
  for(let i=0;i<5;i++){
   const lo=origin-DAY+i*DAY;daily[i]=p.grants.map(g=>{
    const open=ref(g,lo-1),close=ref(g,lo+DAY-1);
    const instant=g.cliff>=lo&&g.cliff<lo+DAY&&(g.model==='timelock'||g.model==='accrued'&&g.cliff>g.start)?ref(g,g.cliff):0n;
    return [close-open,instant];
   });
  }
  for(let i=0;i<5;i++)for(let j=i;j<5;j++){
   const r=C.period(p,date(origin+(i-1)*DAY),date(origin+(j-1)*DAY));
   for(let l=0;l<p.grants.length;l++){
    const days=daily.slice(i,j+1),v=days.reduce((a,d)=>a+d[l][0],0n),h=days.reduce((a,d)=>a+d[l][1],0n);
    a.deepEqual([r.rows[l].vested,r.rows[l].jump,r.rows[l].linear],[v,h,v-h]);
   }
   a.equal(r.rows.reduce((s,g)=>s+g.vested,0n),r.vested);
  }
 }
});
test('adjacent period reports reconcile across all models, without overlap or lost rounding dust',()=>{
 const ds=['2026-06-30','2026-07-01','2026-07-02','2026-09-30','2026-10-01','2028-07-01'];
 for(const end of ds.slice(1)){
  const earlier=C.period(nova,'2026-06-01','2026-06-30'),later=C.period(nova,'2026-07-01',end),whole=C.period(nova,'2026-06-01',end);
  for(const key of ['vested','jump','linear']){
   a.equal(earlier[key]+later[key],whole[key]);
   for(let i=0;i<whole.rows.length;i++)a.equal(earlier.rows[i][key]+later.rows[i][key],whole.rows[i][key]);
  }
 }
});

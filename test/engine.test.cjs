'use strict';
const {test}=require('node:test'), a=require('node:assert/strict'), C=require('../src/engine.cjs');
const day=C.DAY, sample=C.validate(C.SAMPLE), july=C.parseDate('2026-07-01');
function make(params={}){return C.validate({schema:'cliffdial/1',name:'Case',symbol:'TOK',decimals:0,grants:[{label:'Test',amount:'101',model:'accrued',start:'2000-01-01T00:00:00Z',cliff:'2000-01-01T00:00:04Z',end:'2000-01-01T00:00:10Z',...params}]});}
const b=C.parseDate('2000-01-01'), grant=make().grants[0];
test('UTC format, leap days, invalid seconds and off-by-one boundaries',()=>{
 a.equal(C.parseDate('2000-02-29'),951782400);
 a.equal(C.parseDate('2000-02-29T20:01Z'),951854460);
 for(const x of ['2001-02-29','2000-02-30','2000-01-01T24:00Z','2000-01-01T00:00:60Z','2000-01-01T00:00','2000-01-01T00:00:00+01:00','1969-12-31','2200-01-02','2000-01-1','2000-01-01\n',null])a.throws(()=>C.parseDate(x));
 a.equal(C.parseDate('2200-01-01'),C.MAX);
});
test('exact raw amount parsing with decimals and uint256',()=>{
 a.equal(C.parseAmount('0.000000000000000001',18),1n);
 a.equal(C.parseAmount(C.UINT.toString(),0),C.UINT);a.throws(()=>C.parseAmount('1\n',0));
 a.equal(C.parseAmount('1000.02',6),1000020000n);
 for(const x of [100,'0','1.234','1.','0.','01','1e12','+1','1,000',' 1','1\n','１２','0.00',(C.UINT+1n).toString()]){
   a.throws(()=>C.parseAmount(x,2));
 }
});
test('formed token amount round-trip at 0 to 36 decimals',()=>{
 let v=23033n;
 for(let d=0;d<=36;d++)for(let k=0;k<65;k++){
   v=(v*923409834723010353405n+7127n)%C.UINT||1n;
   a.equal(C.parseAmount(C.exact(v,d),d),v);
 }
});
test('accrued cliff jumps at the exact selected second',()=>{
 a.equal(C.vested(grant,b-1),0n);a.equal(C.vested(grant,b+3),0n);
 a.equal(C.vested(grant,b+4),40n);a.equal(C.vested(grant,b+5),50n);
 a.equal(C.vested(grant,b+9),90n);a.equal(C.vested(grant,b+10),101n);a.equal(C.vested(grant,b+30),101n);
});
test('delayed begins at zero at the same cliff, then floors',()=>{
 const g=make({model:'delayed'}).grants[0];
 for(let i=0;i<=4;i++)a.equal(C.vested(g,b+i),0n);
 a.equal(C.vested(g,b+5),16n);a.equal(C.vested(g,b+7),50n);a.equal(C.vested(g,b+10),101n);
});
test('timelock starts in one second; accrued end-cliff also diagnostic jump',()=>{
 const g=make({model:'timelock',cliff:'2000-01-01',end:'2000-01-01'}).grants[0];
 a.equal(C.vested(g,b-1),0n);a.equal(C.vested(g,b),101n);
 const p=make({cliff:'2000-01-01T00:00:10Z'});
 a.equal(C.events(p)[1].items[0].kind,'Cliff / end');a.equal(C.events(p)[1].jump,101n);
});
test('no-cliff zero at start vs single raw smallest unit at end',()=>{
 const g=make({cliff:'2000-01-01',amount:'1'}).grants[0];
 for(let i=0;i<10;i++)a.equal(C.vested(g,b+i),0n);
 a.equal(C.vested(g,b+10),1n);
});
test('1,000 deterministic exact accrued and delayed comparisons',()=>{
 let x=13n;
 for(let i=0;i<1000;i++){
  x=(x*87877465530247895627n+747159n)%C.UINT||1n;
  const d=10+(i*7)%501,c=(i*13)%d,j=(i*37)%(d+8)-4;
  const model=i%2?'accrued':'delayed', g={model,start:b,cliff:b+c,end:b+d,amount:x};
  const base=model==='accrued'?0:c, duration=d-base;
  const expected = j<c ? 0n : j>=d ? x : (x/BigInt(duration))*BigInt(j-base)+(x%BigInt(duration))*BigInt(j-base)/BigInt(duration);
  a.equal(C.vested(g,b+j),expected);a.ok(C.vested(g,b+j+1)>=expected);
 }
});
test('sample aggregate values match independently counted days',()=>{
 const ether=10n**18n, p=C.point(sample,july), a0=4800000n*ether*181n/730n,b0=3600000n*ether*181n/546n;
 a.deepEqual(p.rows,[a0,b0,0n,1200000n*ether]);a.equal(p.total,a0+b0+1200000n*ether);a.equal(p.total+p.locked,sample.total);
});
test('events grouped only at the same second, excludes continuous one-second increment',()=>{
 const events=C.events(sample);
 a.equal(events.length,6);a.equal(events[1].at,july);a.deepEqual(events[1].items.map(x=>x.kind),['Cliff','Unlock']);
 const p=C.point(sample,july), prev=C.point(sample,july-1);
 a.equal(p.total-prev.total-events[1].jump,p.rows[1]-prev.rows[1]);
 a.ok(events.slice(2).every(e=>e.jump===0n));
});
test('series includes exact before/at milestone points and remains sorted',()=>{
 const es=C.events(sample), seq=C.series(sample,sample.start-day,sample.end+day,es);
 for(const e of es){a.ok(seq.some(s=>s.at===e.at));a.ok(seq.some(s=>s.at===e.at-1));}
 for(let i=1;i<seq.length;i++){a.ok(seq[i].at>seq[i-1].at);a.ok(seq[i].total>=seq[i-1].total);}
});
test('basis points never rely on floating arithmetic even for uint256',()=>{
 a.equal(C.basis(C.UINT/3n,C.UINT),3333);a.equal(C.basis(C.UINT,C.UINT),10000);
});
test('plan JSON round-trip strips unknowns and keeps timestamps exact',()=>{
 const p=make({cliff:'2000-01-01T00:00:04Z',extra:'hello'});
 a.deepEqual(C.validate(JSON.parse(JSON.stringify(C.normalized(p)))),p);
 a.equal(Object.hasOwn(C.normalized(p).grants[0],'extra'),false);
});
test('rejects bad schema, decimals, symbols, duplicate names, reversed dates',()=>{
 for(const r of [{schema:'v0'},{decimals:1.5},{decimals:37},{symbol:"=sys"},{grants:[]},{name:'bad\ncontrol'}])a.throws(()=>C.validate({...C.SAMPLE,...r}));
 a.throws(()=>make({model:'__proto__'})); a.throws(()=>make({cliff:'1999-01-01'}));a.throws(()=>make({model:'timelock'}));a.throws(()=>make({model:'delayed',cliff:'2000-01-01T00:00:10Z'}));
 const g=C.SAMPLE.grants[0];a.throws(()=>C.validate({...C.SAMPLE,grants:[g,{...g,label:g.label.toUpperCase()}]}));
});
test('rejects all-zero, uint256 aggregate overflow and spans above 30 years',()=>{
 a.throws(()=>make({amount:'0'}));
 const p=make({amount:C.UINT.toString()}), out=C.normalized(p);
 a.throws(()=>C.validate({...out,grants:[...out.grants,{...out.grants[0],label:'Two',amount:'1'}]}));
 a.throws(()=>make({end:'2040-01-01'}));
});
test('filenames and untrusted values in CSV are safe and exact',()=>{
 const p=make({label:'=formula("B")'});
 const csv=C.exportCsv(p,b+4);
 a.ok(csv.includes('"\'=formula(""B"")"'));
 a.ok(csv.includes(',101,40,61,61'));a.match(csv,/\r\n$/);
});
test('24-hour change includes future jumps but excludes the selected instant',()=>{
 const row=C.exportPoint(sample,july), a0=C.point(sample,july), a1=C.point(sample,july+day);
 a.equal(row.next24hRaw,(a1.total-a0.total).toString());a.equal(row.grants[3].next24hRaw,'0');
 const prev=C.exportPoint(sample,july-1);a.equal(prev.grants[3].next24hRaw,'1200000000000000000000000');
});

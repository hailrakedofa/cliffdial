(function(scope){
'use strict';
const DAY=86400, MIN=0, MAX=7258118400, SPAN=30*366*DAY, UINT=(1n<<256n)-1n;
const MODEL=Object.freeze({accrued:'Accrued cliff',delayed:'Delayed linear',timelock:'Timelock'});
const SAMPLE=Object.freeze({
  schema:'cliffdial/1',name:'NOVA allocation',symbol:'NOVA',decimals:18,
  grants:[
    {label:'Core team',amount:'4800000',model:'accrued',start:'2026-01-01',cliff:'2026-07-01',end:'2028-01-01'},
    {label:'Ecosystem',amount:'3600000',model:'accrued',start:'2026-01-01',cliff:'2026-01-01',end:'2027-07-01'},
    {label:'Contributors',amount:'2400000',model:'delayed',start:'2026-01-01',cliff:'2026-10-01',end:'2028-07-01'},
    {label:'Launch reserve',amount:'1200000',model:'timelock',start:'2026-07-01',cliff:'2026-07-01',end:'2026-07-01'}
  ]
});
function parseDate(value){
  if(typeof value!=='string') throw Error('Use a UTC date.');
  const m=/^(\d{4}-\d\d-\d\d)(?:T(\d\d:\d\d(?::\d\d)?)(Z)?)?(?![\s\S])/.exec(value);
  if(!m || (m[2] && !m[3])) throw Error('Use YYYY-MM-DD or YYYY-MM-DDTHH:mm:ssZ (UTC).');
  const target=m[1]+'T'+(m[2] ? m[2]+(m[2].length===5?':00':'') : '00:00:00')+'.000Z';
  const n=Date.parse(target);
  if(!Number.isFinite(n)||n/1000<MIN||n/1000>MAX||new Date(n).toISOString()!==target) throw Error('Use a real UTC date between 1970 and 2200.');
  return n/1000;
}
function iso(ts){ return new Date(ts*1000).toISOString().replace('.000Z','Z'); }
function utcInput(ts){ return iso(ts).slice(0,-1); }
function parseAmount(value,d){
  if(typeof value!=='string' || value.length>101 || !/^(?:0|[1-9]\d*)(?:\.\d+)?(?![\s\S])/.test(value)) throw Error('Use a decimal string without grouping or an exponent.');
  const [whole,frac='']=value.split('.');
  if(frac.length>d) throw Error('Too many digits after the decimal point for this token.');
  const raw=BigInt(whole+frac.padEnd(d,'0'));
  if(raw<=0n || raw>UINT) throw Error('Allocation must be positive and fit in a uint256.');
  return raw;
}
function exact(n,d){
  const s=n.toString().padStart(d+1,'0');
  if(!d) return s;
  const frac=s.slice(-d).replace(/0+$/,'');
  return s.slice(0,-d)+(frac?'.'+frac:'');
}
function tidy(s, label, max){
  if(typeof s!=='string' || !s.trim() || s.trim().length>max || /[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(s)) throw Error(label+' must be 1–'+max+' characters with no control characters.');
  return s.trim();
}
function validate(input){
  if(!input||typeof input!=='object'||input.schema!=='cliffdial/1') throw Error('Expected a Cliffdial plan with schema "cliffdial/1".');
  const name=tidy(input.name,'Plan name',42), symbol=tidy(input.symbol,'Token symbol',10), decimals=input.decimals;
  if(!/^[A-Za-z0-9][A-Za-z0-9._-]{0,9}$/.test(symbol)) throw Error('Use 1–10 ASCII letters, digits, periods, underscores or hyphens for the symbol.');
  if(!Number.isInteger(decimals)||decimals<0||decimals>36) throw Error('Token decimals must be an integer from 0 to 36.');
  if(!Array.isArray(input.grants)||input.grants.length<1||input.grants.length>24) throw Error('A plan needs 1 to 24 grants.');
  let total=0n, labels=new Set();
  const grants=input.grants.map((g,i)=>{
    try{
      if(!g||typeof g!=='object'||Array.isArray(g)) throw Error('Expected a grant object.');
      const label=tidy(g.label,'Grant name',32), key=label.toLocaleLowerCase('en-US');
      if(labels.has(key)) throw Error('Grant names must be unique.');
      labels.add(key);
      const {model}=g;
      if(typeof model!=='string'||!Object.hasOwn(MODEL,model)) throw Error('Unknown vesting model.');
      const amount=parseAmount(g.amount,decimals);
      const start=parseDate(g.start), cliff=parseDate(g.cliff), end=parseDate(g.end);
      if(cliff<start || end<cliff) throw Error('Dates must follow start ≤ cliff ≤ end.');
      if(model==='timelock' && start!==end) throw Error('A timelock uses the same timestamp for start, cliff and end.');
      if(model!=='timelock' && start===end) throw Error('A linear schedule needs a duration; use Timelock for a single release.');
      if(model==='delayed' && cliff===end) throw Error('Delayed linear needs some time after the cliff.');
      total+=amount;
      return {label,model,amount,start,cliff,end};
    }catch(e){throw Error('Grant '+(i+1)+': '+e.message);}
  });
  if(total>UINT) throw Error('Sum of allocations exceeds uint256.');
  const start=Math.min(...grants.map(g=>g.start)), end=Math.max(...grants.map(g=>g.end));
  if(end-start>SPAN) throw Error('The plan cannot span more than 30 years (30 × 366 days).');
  return {name,symbol,decimals,grants,start,end,total};
}
function normalized(p){
  return {schema:'cliffdial/1',name:p.name,symbol:p.symbol,decimals:p.decimals,grants:p.grants.map(g=>({
    label:g.label,amount:exact(g.amount,p.decimals),model:g.model,start:iso(g.start),cliff:iso(g.cliff),end:iso(g.end)
  }))};
}
function vested(g,t){
  if(t<g.cliff) return 0n;
  if(t>=g.end) return g.amount;
  const base=g.model==='delayed'?g.cliff:g.start;
  return g.amount*BigInt(t-base)/BigInt(g.end-base);
}
function point(p,t){
  const rows=p.grants.map(g=>vested(g,t));
  const total=rows.reduce((a,b)=>a+b,0n);
  return {rows,total,locked:p.total-total};
}
function basis(n,d){return d?Number(n*10000n/d):0;}
function isJump(kind){return kind==='Cliff'||kind==='Cliff / end'||kind==='Unlock';}
function events(p){
  const map=new Map();
  function add(g,at,kind,i){
    if(!map.has(at))map.set(at,{at,items:[]});
    map.get(at).items.push({label:g.label,kind,i,jump:vested(g,at)-vested(g,at-1)});
  }
  p.grants.forEach((g,i)=>{
    if(g.model==='timelock') return add(g,g.end,'Unlock',i);
    if(g.model==='accrued'){
      add(g,g.start,'Start',i);
      if(g.cliff>g.start && g.cliff<g.end) add(g,g.cliff,'Cliff',i);
      if(g.cliff===g.end) return add(g,g.end,'Cliff / end',i);
    }else{
      add(g,g.cliff,g.cliff===g.start?'Start':'Linear begins',i);
    }
    add(g,g.end,'End',i);
  });
  return [...map.values()].sort((a,b)=>a.at-b.at).map(e=>({...e,jump:e.items.reduce((n,it)=>n+(isJump(it.kind)?it.jump:0n),0n)}));
}
function series(p,from,to,marks){
  const times=new Set([from,to]);
  for(let i=1;i<112;i++)times.add(from+Math.round((to-from)*i/112));
  for(const {at} of marks){
    if(at>=from&&at<=to)times.add(at);
    if(at>from&&at<=to)times.add(at-1);
  }
  return [...times].sort((a,b)=>a-b).map(at=>({at,...point(p,at)}));
}
// Both dates are inclusive UTC calendar days. A date-only opening balance is
// measured one second before its midnight, never *at* its midnight.
function reportDay(value){
  if(typeof value!=='string'||value.length!==10)throw Error('Choose both UTC dates.');
  return parseDate(value);
}
function cursorMonth(at){
  if(!Number.isSafeInteger(at)||at<MIN||at>MAX)throw Error('Invalid UTC cursor.');
  const d=new Date(at*1000), y=d.getUTCFullYear(), m=d.getUTCMonth();
  return {from:iso(Date.UTC(y,m,1)/1000).slice(0,10),
    through:iso(Math.min(MAX,Date.UTC(y,m+1,0)/1000)).slice(0,10)};
}
function period(p,from,through){
  const first=reportDay(from), last=reportDay(through)+DAY-1;
  if(last<first)throw Error('End date must be on or after start date.');
  const open=point(p,first-1), close=point(p,last), jumps=p.grants.map(()=>0n);
  for(const event of events(p)){
    if(event.at<first||event.at>last)continue;
    for(const item of event.items)if(isJump(item.kind))jumps[item.i]+=item.jump;
  }
  const rows=p.grants.map((g,i)=>{
    const vested=close.rows[i]-open.rows[i];
    return {label:g.label,model:g.model,opening:open.rows[i],closing:close.rows[i],
      jump:jumps[i],linear:vested-jumps[i],vested};
  });
  const vested=close.total-open.total, jump=jumps.reduce((a,b)=>a+b,0n);
  return {from,through,rows,vested,jump,linear:vested-jump};
}
function periodCsv(p,from,through){
  const r=period(p,from,through);
  const fields=['from_utc_date','through_utc_date','plan','symbol','decimals','grant','model',
    'opening_vested_raw','closing_vested_raw','cliff_unlock_raw','linear_accrual_raw','newly_vested_raw'];
  return [fields.join(','),...r.rows.map(g=>[
    spreadsheet(from),spreadsheet(through),spreadsheet(p.name),spreadsheet(p.symbol),p.decimals,
    spreadsheet(g.label),spreadsheet(g.model),g.opening,g.closing,g.jump,g.linear,g.vested
  ].join(','))].join('\r\n')+'\r\n';
}
function exportPoint(p,at){
  const a=point(p,at), b=point(p,at+DAY);
  return {schema:'cliffdial-snapshot/1',plan:p.name,symbol:p.symbol,decimals:p.decimals,asOfUtc:iso(at),
    notes:'Model output, not on-chain state. 24h change is vested at as-of + 24 hours minus vested at as-of.',
    totalAllocationRaw:p.total.toString(),vestedRaw:a.total.toString(),lockedRaw:a.locked.toString(),next24hRaw:(b.total-a.total).toString(),
    grants:p.grants.map((g,i)=>({label:g.label,model:g.model,allocatedRaw:g.amount.toString(),vestedRaw:a.rows[i].toString(),lockedRaw:(g.amount-a.rows[i]).toString(),next24hRaw:(b.rows[i]-a.rows[i]).toString()}))
  };
}
function spreadsheet(s){
  s=String(s);
  if(/^\s*[=+\-@]/.test(s))s="'"+s;
  return '"'+s.replace(/"/g,'""')+'"';
}
function exportCsv(p,at){
  const out=exportPoint(p,at);
  const fields=['as_of_utc','symbol','decimals','grant','model','allocated_raw','vested_raw','locked_raw','next_24h_raw'];
  return [fields.join(','),...out.grants.map(x=>[
    spreadsheet(out.asOfUtc),spreadsheet(out.symbol),out.decimals,spreadsheet(x.label),spreadsheet(x.model),x.allocatedRaw,x.vestedRaw,x.lockedRaw,x.next24hRaw
  ].join(','))].join('\r\n')+'\r\n';
}
const api={DAY,MIN,MAX,UINT,MODEL,SAMPLE,parseDate,iso,utcInput,parseAmount,exact,validate,normalized,vested,point,basis,events,series,exportPoint,exportCsv,cursorMonth,period,periodCsv};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
else scope.CliffCore=api;
})(globalThis);

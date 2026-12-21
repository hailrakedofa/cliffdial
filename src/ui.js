(()=>{
'use strict';
const C=globalThis.CliffCore, $=id=>document.getElementById(id), el=(tag,cls,value)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(value!==undefined)n.textContent=value;return n;};
const COLORS=['#9ae6a1','#4fb9a0','#d4aeff','#ffbc77','#76c9ff','#f4a8bf','#a8c7e9','#d1d470','#d7ae88','#91d0cd','#e2baed','#b8cfa7'];
const MONTH=new Intl.DateTimeFormat('en',{month:'short',year:'2-digit',timeZone:'UTC'});
const SHORT=new Intl.DateTimeFormat('en',{month:'short',day:'numeric',year:'2-digit',timeZone:'UTC'});
const LONG=new Intl.DateTimeFormat('en',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'});
const NS='http://www.w3.org/2000/svg';
function s(tag,attrs){const n=document.createElementNS(NS,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));return n;}
const demoAt=C.parseDate('2026-07-01');
let plan=C.validate(C.SAMPLE), at=demoAt, milestones=[], from=0, to=1, dirty=false, isDemo=true, editIndex=-1, creating=null, newMode=false, fileRead=0, toast=0;
const eventNodes=[], rowNodes=[];
const cursorLine=s('line',{class:'cursor',x1:0,x2:0,y1:0,y2:240});
const cursorDot=s('circle',{class:'cursor-dot',cx:0,cy:240,r:4});
const color=i=>COLORS[i%COLORS.length], short=t=>SHORT.format(t*1000), long=t=>LONG.format(t*1000);
const qty=n=>C.exact(n,plan.decimals);
function grouped(n){const [w,d]=qty(n).split('.');return w.replace(/\B(?=(\d{3})+(?!\d))/g,',')+(d?'.'+d:'');}
function compact(n){
 const a=qty(n), w=a.split('.')[0];
 if(w.length>15){
   const digits=a.replace('.','').slice(0,3);
   return digits[0]+'.'+digits.slice(1)+'e'+(w.length-1);
 }
 const list=[[12,'T'],[9,'B'],[6,'M'],[3,'k']];
 for(const [k,label] of list){
   if(w.length>k) {
     const d=w.slice(0,-k), f=w.slice(-k,-k+2).replace(/0+$/,'');
     return d+(f?'.'+f:'')+label;
   }
 }
 if(a.length<=10)return a;
 return a.startsWith('0.000000')&&n>0n?'< 0.000001':a.slice(0,9).replace(/0+$/,'').replace(/\.$/,'')+'…';
}
function pct(b){return (b/100).toFixed(b%100===0?0:2)+'%';}
function announce(t){const n=$('status');n.hidden=false;n.textContent=t;clearTimeout(toast);toast=setTimeout(()=>{n.hidden=true;},2800);}
function err(id,value){const n=$(id);n.hidden=!value;n.textContent=value||'';}
function setPlan(input,options={}){
 const next=C.validate(input);
 plan=next;
 if(options.at!==undefined||options.demo)periodDates=null;
 if(options.demo){isDemo=true;dirty=false;}else{isDemo=false;dirty=true;}
 rebuild(options.at??at);
}
function svgX(t){return 900*(t-from)/(to-from);}
function plotY(raw){return 240-240*C.basis(raw,plan.total)/10000;}
function svgP(t,v){return svgX(t).toFixed(2)+' '+plotY(v).toFixed(2);}
function rebuildPlot(){
 const svg=$('curve');svg.replaceChildren();
 const grid=s('g',{});
 for(let i=0;i<=4;i++)grid.append(s('line',{class:'gridline',x1:0,x2:900,y1:60*i,y2:60*i}));
 for(const e of milestones)grid.append(s('line',{class:'milestone-line',x1:svgX(e.at),x2:svgX(e.at),y1:0,y2:240}));
 const points=C.series(plan,from,to,milestones);
 const layers=s('g',{}), defs=s('defs',{}), lower=points.map(()=>0n);
 plan.grants.forEach((g,i)=>{
  const key='fill'+i;
  const upper=points.map((p,j)=>lower[j]+p.rows[i]);
  const gradient=s('linearGradient',{id:key,x1:0,x2:0,y1:0,y2:1,gradientUnits:'objectBoundingBox'});
  gradient.append(s('stop',{offset:0,'stop-color':color(i),'stop-opacity':'.75'}),s('stop',{offset:1,'stop-color':color(i),'stop-opacity':'.38'}));
  defs.append(gradient);
  const up=points.map((v,j)=>svgP(v.at,upper[j])), down=points.map((v,j)=>svgP(v.at,lower[j])).reverse();
  layers.append(s('path',{class:'area',d:'M'+up.join('L')+'L'+down.join('L')+'Z',fill:'url(#'+key+')',stroke:color(i),'stroke-opacity':'.76'}));
  upper.forEach((v,j)=>{lower[j]=v;});
 });
 const sum=s('path',{class:'outline',d:'M'+points.map(p=>svgP(p.at,p.total)).join('L')});
 svg.append(defs,grid,layers,sum,cursorLine,cursorDot);
 const axis=$('axis');
 axis.replaceChildren(...[0,.25,.5,.75,1].map(f=>{const n=el('span','',MONTH.format((from+(to-from)*f)*1000));n.style.left=(f*100)+'%';return n;}));
}
function datesList(){
 eventNodes.length=0;
 const list=$('events');
 list.replaceChildren(...milestones.map(e=>{
   const li=el('li'), btn=el('button','event');
   btn.type='button';
   const date=el('time','',short(e.at));
   date.dateTime=C.iso(e.at);
   const line=e.items.map(x=>x.label+' / '+x.kind).join(' · ');
   const details=el('span','details',line);
   btn.title=C.iso(e.at);
   btn.append(date,details);
   btn.addEventListener('click',()=>setTime(e.at));
   li.append(btn);
   eventNodes.push(btn);
   return li;
 }));
}
function rowsList(){
 rowNodes.length=0;
 $('rows').replaceChildren(...plan.grants.map((g,i)=>{
   const tr=el('tr'), label=el('th');label.scope='row';
   const grant=el('span','grant'), swatch=el('span','swatch'), text=el('span','',g.label);
   swatch.style.background=color(i);swatch.setAttribute('aria-hidden','true');
   text.append(el('small','',C.MODEL[g.model]));
   grant.append(swatch,text);label.append(grant);
   const allocation=el('td','allocated',grouped(g.amount)), vested=el('td','vested'), val=el('strong'), locked=el('td','locked');
   allocation.dataset.title='Allocated';vested.dataset.title='Vested';locked.dataset.title='Locked';
   vested.append(val);
   const controls=el('td'), btn=el('button','btn quiet edit-btn','Edit');
   btn.type='button';btn.setAttribute('aria-label','Edit '+g.label);
   btn.addEventListener('click',()=>openEdit(i));controls.append(btn);
   tr.append(label,allocation,vested,locked,controls);rowNodes.push({val,locked});
   return tr;
 }));
}
function updateCard(id,raw){
 const n=$(id);
 n.textContent=compact(raw)+' '+plan.symbol;
 n.title=grouped(raw)+' '+plan.symbol;
}
function setTime(next){
 if(!Number.isSafeInteger(next))return;
 at=Math.max(from,Math.min(to,next));
 const a=C.point(plan,at), b=C.point(plan,at+C.DAY);
 $('cursor').value=String(at);$('cursor').setAttribute('aria-valuetext',C.iso(at)+'; vested '+grouped(a.total)+' '+plan.symbol);
 $('asof').value=C.utcInput(at);err('date-error',null);
 $('back-day').disabled=at<=from;$('next-day').disabled=at>=to;
 updateCard('vested-total',a.total);updateCard('locked-total',a.locked);updateCard('day-total',b.total-a.total);
 const rounded=Number((a.total*10000n+plan.total/2n)/plan.total);
 $('vested-note').textContent=pct(rounded)+' of '+grouped(plan.total)+' '+plan.symbol;
 $('locked-note').textContent=pct(10000-rounded)+' of the modeled allocation';
 rowNodes.forEach((n,i)=>{n.val.textContent=grouped(a.rows[i]);n.locked.textContent=grouped(plan.grants[i].amount-a.rows[i]);});
 const f=$('focus-event');
 const current=milestones.find(e=>e.at===at);
 const focus=current||milestones.find(e=>e.at>at);
 const kicker=el('div','eyebrow muted',current?'AT CURSOR':focus?'NEXT MILESTONE':'AFTER LAST MILESTONE');
 if(focus){
   const secondary=focus.jump>0n?grouped(focus.jump)+' '+plan.symbol+' at cliff / timelock':focus.items.map(x=>x.label+' / '+x.kind).join(' · ');
   f.replaceChildren(kicker,el('b','',long(focus.at)),el('small','',secondary));
 }else f.replaceChildren(kicker,el('b','','Fully vested'),el('small','','All modeled grants have ended.'));
 for(let i=0;i<eventNodes.length;i++){
   if(milestones[i].at===at)eventNodes[i].setAttribute('aria-current','date');else eventNodes[i].removeAttribute('aria-current');
 }
 const sx=svgX(at), sy=Math.max(4,Math.min(236,plotY(a.total)));
 cursorLine.setAttribute('x1',sx);cursorLine.setAttribute('x2',sx);
 cursorDot.setAttribute('cx',Math.max(4,Math.min(896,sx)));cursorDot.setAttribute('cy',sy);
 alignChip(sx);
}
function alignChip(sx=svgX(at)){
 const chip=$('plot-date');
 chip.textContent=short(at);
 const room=Math.max(0,$('plot-area').clientWidth-chip.offsetWidth-5);
 chip.style.left=Math.max(4,Math.min(room,$('plot-area').clientWidth*sx/900+6))+'px';
}
function rebuild(time){
 const pad=Math.max(C.DAY,Math.round((plan.end-plan.start)*0.035));
 from=Math.max(C.MIN,plan.start-pad);
 to=Math.min(C.MAX,plan.end+pad);
 milestones=C.events(plan);
 $('plan-tag').textContent=isDemo?'SYNTHETIC EXAMPLE':'CURRENT WORKSPACE';
 $('token').textContent=plan.symbol;$('plan-name').textContent=plan.name;
 $('add').disabled=plan.grants.length>=24;
 $('cursor').min=String(from);$('cursor').max=String(to);
 rebuildPlot();datesList();rowsList();setTime(time);
}
$('cursor').addEventListener('input',e=>setTime(Number(e.target.value)));
$('cursor').addEventListener('keydown',e=>{if(e.key==='PageUp'||e.key==='PageDown'){e.preventDefault();setTime(at+(e.key==='PageUp'?C.DAY:-C.DAY));}});
$('back-day').addEventListener('click',()=>setTime(at-C.DAY));
$('next-day').addEventListener('click',()=>setTime(at+C.DAY));
const plot=$('curve');
plot.addEventListener('click',e=>{
 const box=plot.getBoundingClientRect();
 if(!box.width)return;
 setTime(from+Math.round((to-from)*(e.clientX-box.left)/box.width));
});
$('asof').addEventListener('change',e=>{
 try{
  const n=C.parseDate(e.target.value+'Z');
  if(n<from||n>to)throw Error('Choose a time inside the plotted window: '+long(from)+' to '+long(to)+'.');
  setTime(n);
 }catch(ex){err('date-error',ex.message);}
});
new ResizeObserver(()=>alignChip()).observe($('plot-area'));

const editor=$('editor'), tok=$('token-editor'), imp=$('importer'), reset=$('resetter');
for(const d of [editor,tok,imp,reset,$('period-dialog')])for(const b of d.querySelectorAll('.cancel,.close'))b.addEventListener('click',()=>d.close());
const modelHelp={
 accrued:'Vests zero before the cliff, then includes accrual since start.',
 delayed:'Vests zero at the cliff. Linear accrual begins after that timestamp.',
 timelock:'Vests the entire allocation at a single instant.'
};
function updateModel(){
 const k=$('grant-model').value;
 $('model-note').textContent=modelHelp[k];
 $('grant-start-label').textContent=k==='timelock'?'Unlock (UTC)':'Start (UTC)';
 for(const [a,b] of [['cliff-field','grant-cliff'],['end-field','grant-end']]){$(a).hidden=k==='timelock';$(b).disabled=k==='timelock';}
}
$('grant-model').addEventListener('change',updateModel);
function openEdit(i){
 editIndex=i;
 const g=plan.grants[i], t=creating?Math.max(C.MIN,Math.min(C.MAX-C.DAY,Math.floor(Date.now()/86400000)*C.DAY)):plan.start;
 $('editor-title').textContent=creating?'Add first grant':g?'Edit grant':'Add grant';
 $('grant-symbol').textContent=creating?.symbol??plan.symbol;
 $('grant-label').value=g?.label??'';
 $('grant-amount').value=g?qty(g.amount):'';
 $('grant-model').value=g?.model??'accrued';
 $('grant-start').value=C.utcInput(g?.start??t);
 $('grant-cliff').value=C.utcInput(g?.cliff??t);
 $('grant-end').value=C.utcInput(g?.end??Math.min(C.MAX,t+365*C.DAY));
 $('remove').hidden=!!creating||!g||plan.grants.length<=1;
 err('grant-error',null);updateModel();editor.showModal();$('grant-label').focus();
}
$('add').addEventListener('click',()=>{creating=null;openEdit(-1);});
editor.addEventListener('close',()=>{if(!editor.open)creating=null;});
$('grant-form').addEventListener('submit',e=>{
 e.preventDefault();
 try{
  const out=creating?{...creating,grants:[]}:C.normalized(plan), model=$('grant-model').value, start=$('grant-start').value+'Z';
  const row={label:$('grant-label').value,amount:$('grant-amount').value,model,start,
    cliff:model==='timelock'?start:$('grant-cliff').value+'Z', end:model==='timelock'?start:$('grant-end').value+'Z'};
  if(editIndex===-1)out.grants.push(row);else out.grants[editIndex]=row;
  const fresh=!!creating;
  setPlan(out,fresh?{at:C.parseDate(start)}:{});creating=null;editor.close();
  if(editIndex===-1)$('add').focus();else $('rows').querySelectorAll('button')[editIndex]?.focus();
  announce(fresh?'New plan created.':editIndex===-1?'Grant added.':'Grant saved.');
 }catch(ex){err('grant-error',ex.message);}
});
$('remove').addEventListener('click',()=>{
 if(editIndex<0||plan.grants.length<=1)return;
 const out=C.normalized(plan);out.grants.splice(editIndex,1);setPlan(out);editor.close();$('add').focus();announce('Grant removed from this workspace.');
});
function openToken(isNew){
 newMode=isNew;
 $('token-title').textContent=isNew?'Start a plan':'Token details';
 $('token-help').textContent=isNew?'Your current workspace stays until you save the first grant. Save plan JSON before replacing work you want to keep.':'Changing decimals keeps token amounts as written. A smaller precision may require editing some grants first.';
 $('token-save').textContent=isNew?'Add first grant':'Save details';
 $('token-name-input').value=isNew?'':plan.name;$('token-symbol-input').value=isNew?'':plan.symbol;$('token-decimals-input').value=isNew?'18':String(plan.decimals);
 err('token-error',null);tok.showModal();$('token-name-input').focus();
}
$('settings').addEventListener('click',()=>openToken(false));
$('new-plan').addEventListener('click',()=>openToken(true));
$('token-form').addEventListener('submit',e=>{
 e.preventDefault();
 try{
  const settings={name:$('token-name-input').value,symbol:$('token-symbol-input').value,decimals:$('token-decimals-input').valueAsNumber};
  if(newMode){
    C.validate({schema:'cliffdial/1',...settings,grants:[{label:'Placeholder',amount:'1',model:'timelock',start:'2000-01-01',cliff:'2000-01-01',end:'2000-01-01'}]});
    creating={schema:'cliffdial/1',...settings};
    tok.close();openEdit(-1);
  }else{
    setPlan({...C.normalized(plan),...settings});
    tok.close();announce('Token details saved.');
  }
 }catch(ex){err('token-error',ex.message);}
});
$('import').addEventListener('click',()=>{
 fileRead++;$('import-text').value='';$('import-file').value='';err('import-error',null);imp.showModal();
});
$('import-text').addEventListener('input',()=>{fileRead++;err('import-error',null);});
$('import-file').addEventListener('change',async e=>{
 const f=e.target.files[0], ticket=++fileRead;
 if(!f)return;
 if(f.size>250000){err('import-error','The plan file is larger than 250 KB.');return;}
 try{const answer=await f.text();if(ticket===fileRead&&imp.open){$('import-text').value=answer;err('import-error',null);}}
 catch{if(ticket===fileRead)err('import-error','The selected file could not be read.');}
});
$('import-form').addEventListener('submit',e=>{
 e.preventDefault();
 try{
   const contents=$('import-text').value;
   if(!contents.trim())throw Error('Choose a file or paste the plan JSON.');
   if(contents.length>250000)throw Error('The plan text is too large.');
   let o;
   try{o=JSON.parse(contents.replace(/^\ufeff/,''));}catch{throw Error('Could not parse JSON. Check that the plan is complete.');}
   const checked=C.validate(o);
   setPlan(o,{at:checked.start});fileRead++;imp.close();announce(checked.grants.length+' grant'+(checked.grants.length===1?'':'s')+' loaded.');
 }catch(ex){err('import-error',ex.message);}
});
function demo(){setPlan(C.SAMPLE,{demo:true,at:demoAt});announce('Original demo loaded.');}
$('demo').addEventListener('click',()=>{if(dirty)reset.showModal();else demo();});
$('reset-confirm').addEventListener('click',()=>{reset.close();demo();});
function download(data,file,mime){
 const a=el('a');
 const url=URL.createObjectURL(new Blob([data],{type:mime}));
 a.download=file;a.href=url;a.hidden=true;document.body.append(a);a.click();a.remove();
 setTimeout(()=>URL.revokeObjectURL(url),3000);
 announce(file+' saved.');
}
$('save-plan').addEventListener('click',()=>download(JSON.stringify(C.normalized(plan),null,2)+'\n','cliffdial-plan.json','application/json'));
$('save-snapshot').addEventListener('click',()=>download(JSON.stringify(C.exportPoint(plan,at),null,2)+'\n','cliffdial-snapshot.json','application/json'));
$('save-csv').addEventListener('click',()=>download(C.exportCsv(plan,at),'cliffdial-snapshot.csv','text/csv;charset=utf-8'));
// Keep a custom date range when inspecting another cursor or editing grants.
let periodDates=null;
function usePeriod(dates){
 $('period-from').value=dates.from;$('period-through').value=dates.through;renderPeriod();
}
function renderPeriod(){
 const from=$('period-from').value, through=$('period-through').value;
 try{
  const r=C.period(plan,from,through);
  periodDates={from,through};
  $('period-total').textContent=grouped(r.vested)+' '+plan.symbol;
  $('period-components').textContent=r.vested===0n?'No vesting falls in these dates.':
    grouped(r.jump)+' from cliffs and timelocks + '+grouped(r.linear)+' from linear accrual.';
  $('period-rows').replaceChildren(...r.rows.map(row=>{
   const tr=el('tr'),h=el('th','',row.label);h.scope='row';tr.append(h);
   for(const [key,label] of [['jump','Cliffs / locks'],['linear','Linear accrual'],['vested','Newly vested']]){
    const td=el('td');td.append(el('span','period-amount',grouped(row[key])));td.dataset.title=label;tr.append(td);
   }
   return tr;
  }));
  err('period-error',null);$('period-results').hidden=false;$('save-period').disabled=false;
 }catch(ex){
  $('period-results').hidden=true;$('save-period').disabled=true;err('period-error',ex.message);
 }
}
$('open-period').addEventListener('click',()=>{
 usePeriod(periodDates||C.cursorMonth(at));$('period-dialog').showModal();$('period-from').focus();
});
$('cursor-month').addEventListener('click',()=>usePeriod(C.cursorMonth(at)));
for(const id of ['period-from','period-through'])$(id).addEventListener('input',renderPeriod);
$('save-period').addEventListener('click',()=>{
 const from=$('period-from').value,through=$('period-through').value;
 try{
  download(C.periodCsv(plan,from,through),'cliffdial-period-'+from+'--'+through+'.csv','text/csv;charset=utf-8');
 }catch(ex){renderPeriod();}
});
rebuild(at);
})();

(()=>{'use strict';
const $=id=>document.getElementById(id);
const state={file:null,buffer:null,analysis:null,tracks:[],cancel:false,progress:null,libraryId:null,loadToken:0,fakeDropSettings:null,structureStream:{lastSegments:[],history:[],updates:0}};
const FAKE_DROP_STORAGE_KEY='music-analyzer.fake-drop-settings.v2';
const DEVELOPER_MODE_KEY='music-analyzer.developer-mode.v1';
const EXPERIMENTAL_FAKE_DROP_KEY='music-analyzer.experimental-fake-drop.v1';
const FAKE_DROP_TUNING_VISIBLE_KEY='music-analyzer.fake-drop-tuning-visible.v1';
const DEFAULT_FAKE_DROP_SETTINGS={confidenceMin:0.57,attackRmsMin:1.28,attackFluxMin:1.45,collapseRmsMax:0.76,collapseLowMax:0.60,colourShiftMin:0.16,teaseMaxSeconds:4,dedupeDistance:4,buildWeight:0.10,attackWeight:0.16,collapseWeight:0.18,recoveryWeight:0.18,partialWeight:0.10};
const FAKE_DROP_CONTROLS=[
 ['confidenceMin','最低置信阈值',0.35,0.86,0.01,'越高越保守，减少误报'],
 ['attackRmsMin','攻击能量门槛',1.05,1.8,0.01,'短暂释放需要达到的 RMS 倍率'],
 ['attackFluxMin','攻击起音门槛',1.05,2.8,0.01,'越高越不容易把普通变化当作假释放'],
 ['collapseRmsMax','撤回 RMS 上限',0.45,0.95,0.01,'越低要求假释放后能量下降越明显'],
 ['collapseLowMax','撤回低频上限',0.3,0.9,0.01,'越低要求低频撤退越明显'],
 ['colourShiftMin','音色差异门槛',0.05,0.4,0.01,'越高越要求 Fake Drop 与真 Drop 音色不同'],
 ['teaseMaxSeconds','假释放最长时长',1.5,6,0.1,'限制短暂 Drop-like 片段的最长长度'],
 ['dedupeDistance','重复事件间隔',1,8,0.1,'越大越容易合并相近的重复候选'],
 ['buildWeight','铺垫证据权重',0,0.3,0.01,'张力 / 能量上升的贡献'],
 ['attackWeight','攻击证据权重',0,0.3,0.01,'短时攻击强度的贡献'],
 ['collapseWeight','撤回证据权重',0,0.3,0.01,'能量和低频撤回的贡献'],
 ['recoveryWeight','真 Drop 回归权重',0,0.3,0.01,'后续持续低频回归的贡献'],
 ['partialWeight','部分释放权重',0,0.3,0.01,'Fake Drop 与真 Drop 的低频 / 音色差异贡献']
];
function loadFakeDropSettings(){try{const saved=JSON.parse(localStorage.getItem(FAKE_DROP_STORAGE_KEY)||'{}');return {...DEFAULT_FAKE_DROP_SETTINGS,...(window.FakeDrop?.normalizeSettings(saved)||saved)}}catch(_){return {...DEFAULT_FAKE_DROP_SETTINGS}}}
state.fakeDropSettings=loadFakeDropSettings();
try{if(localStorage.getItem(FAKE_DROP_STORAGE_KEY)===null)localStorage.setItem(FAKE_DROP_STORAGE_KEY,JSON.stringify(DEFAULT_FAKE_DROP_SETTINGS))}catch(_){}
const audio=$('audio'),fileInput=$('audioFile'),drop=$('dropzone');
const fmt=s=>{if(!Number.isFinite(s))return'—';const m=Math.floor(s/60),sec=Math.floor(s%60);return String(m).padStart(2,'0')+':'+String(sec).padStart(2,'0')};
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
function status(msg){$('generalStatus').textContent=msg}

function formatBytes(bytes){if(!Number.isFinite(bytes)||bytes<0)return'—';if(bytes<1024)return bytes+' B';if(bytes<1048576)return(bytes/1024).toFixed(1)+' KB';return(bytes/1048576).toFixed(1)+' MB'}
function closeLibrary(){const dialog=$('libraryDialog');if(dialog.open){if(typeof dialog.close==='function')dialog.close();else dialog.removeAttribute('open')}dialog.classList.add('hidden')}
async function refreshLibrary(){
 if(!window.AudioLibrary){$('libraryList').textContent='当前浏览器无法启用本地 Library';return}
 try{
  const records=await window.AudioLibrary.list();
  $('libraryCount').textContent=String(records.length);
  const host=$('libraryList');host.innerHTML='';
  if(!records.length){const empty=document.createElement('div');empty.className='library-empty';empty.textContent='Library 还是空的。上传音频后会自动保存在这里。';host.appendChild(empty)}
  records.forEach(record=>{
   const item=document.createElement('article');item.className='library-item';
   const icon=document.createElement('span');icon.className='library-file-icon';icon.textContent='♫';
   const info=document.createElement('div');info.className='library-file-info';
   const name=document.createElement('strong');name.className='library-file-name';name.textContent=record.name;
   const meta=document.createElement('span');meta.className='library-file-meta';
   const date=new Date(record.addedAt).toLocaleDateString();
   const duration=Number.isFinite(record.duration)?' · '+fmt(record.duration):'';
   const analyzed=record.analyzedAt?' · 已解析'+(record.bpm?' · '+record.bpm+' BPM':''):' · 尚未解析';
   meta.textContent=formatBytes(record.size)+duration+' · 添加于 '+date+analyzed;
   info.append(name,meta);
   const actions=document.createElement('div');actions.className='library-item-actions';
   const load=document.createElement('button');load.className='button button-primary';load.type='button';load.textContent='载入';
   load.addEventListener('click',async()=>{
    try{
     const full=await window.AudioLibrary.get(record.id);
     if(!full?.blob)throw new Error('Library 中找不到音频数据');
     let file;
     try{file=new File([full.blob],full.name,{type:full.type||full.blob.type,lastModified:full.lastModified||Date.now()})}
     catch(_){file=full.blob;Object.defineProperty(file,'name',{value:full.name,configurable:true});}
     closeLibrary();await loadFile(file,{libraryId:record.id});
    }catch(error){status('Library 载入失败：'+error.message)}
   });
   const remove=document.createElement('button');remove.className='button button-danger';remove.type='button';remove.textContent='删除';
   remove.addEventListener('click',async()=>{
    if(!window.confirm('从本地 Library 删除「'+record.name+'」？不会删除当前已经载入的音频。'))return;
    try{await window.AudioLibrary.remove(record.id);if(state.libraryId===record.id)state.libraryId=null;await refreshLibrary();status('已从 Library 删除：'+record.name)}
    catch(error){status('删除失败：'+error.message)}
   });
   actions.append(load,remove);item.append(icon,info,actions);host.appendChild(item);
  });
  if(navigator.storage&&navigator.storage.estimate){
   const estimate=await navigator.storage.estimate();
   const used=Number(estimate.usage)||0;
   $('libraryStorage').textContent='保存在当前浏览器和设备 · 已使用约 '+formatBytes(used)+'（包含本网站其他本地数据）';
  }else $('libraryStorage').textContent='文件仅保存在当前浏览器和设备中';
 }catch(error){$('libraryList').textContent='读取 Library 失败：'+error.message}
}
async function openLibrary(){const dialog=$('libraryDialog');dialog.classList.remove('hidden');if(!dialog.open){if(typeof dialog.showModal==='function')dialog.showModal();else dialog.setAttribute('open','')}await refreshLibrary()}
function ensureProgress(){
 if($('analysisProgress'))return;
 const box=document.createElement('section');box.id='analysisProgress';box.className='analysis-progress hidden';box.setAttribute('role','status');box.setAttribute('aria-live','polite');
 box.innerHTML='<div class="progress-card"><div class="progress-head"><div><p class="eyebrow">ANALYSIS ENGINE</p><h3 id="progressTitle">Preparing audio…</h3><p id="progressDetail">Getting things ready</p></div><strong id="progressPercent">0%</strong></div><div class="progress-track"><i id="progressFill"></i></div><div class="progress-foot"><span class="progress-spinner"></span><span id="progressStage">Starting</span><button id="cancelAnalysis" class="button">Cancel</button></div></div>';
 $('analyzeBtn').closest('.section-heading').insertAdjacentElement('afterend',box);
 $('cancelAnalysis').addEventListener('click',()=>{state.cancel=true;progress(0,'Cancelling…','Waiting for the current small batch to finish','Cancelled')});
}
function progress(p,title,detail,stage){ensureProgress();$('analysisProgress').classList.remove('hidden');$('progressPercent').textContent=Math.round(p)+'%';$('progressFill').style.width=p+'%';$('progressTitle').textContent=title;$('progressDetail').textContent=detail;$('progressStage').textContent=stage||title}
function hideProgress(){if($('analysisProgress'))$('analysisProgress').classList.add('hidden')}
const yieldUI=()=>new Promise(resolve=>setTimeout(resolve,0));
async function decode(file){
 const Ctx=window.AudioContext||window.webkitAudioContext;if(!Ctx)throw Error('This browser does not support Web Audio API.');
 const ctx=new Ctx();try{return await ctx.decodeAudioData(await file.arrayBuffer())}finally{ctx.close().catch(()=>{})}
}
function drawWave(buffer){const c=$('wave'),ctx=c.getContext('2d'),w=c.width,h=c.height;ctx.clearRect(0,0,w,h);ctx.fillStyle='#0b101a';ctx.fillRect(0,0,w,h);ctx.strokeStyle='#263249';ctx.beginPath();ctx.moveTo(0,h/2);ctx.lineTo(w,h/2);ctx.stroke();const ch=buffer.getChannelData(0),step=Math.max(1,Math.floor(ch.length/w));ctx.strokeStyle='#8b7cff';ctx.lineWidth=1;ctx.beginPath();for(let x=0;x<w;x++){let lo=1,hi=-1;for(let j=0;j<step;j++){const v=ch[x*step+j]||0;if(v<lo)lo=v;if(v>hi)hi=v}ctx.moveTo(x,(1-hi)*h/2);ctx.lineTo(x,(1-lo)*h/2)}ctx.stroke()}
function renderFrameStream(frames,processed,total){
 const count=frames.length,visible=frames.slice(-120),host=$('frameStreamRows');
 $('frameStreamCount').textContent=count.toLocaleString()+' / '+total.toLocaleString()+' frames';
 $('frameOutputCount').textContent=count.toLocaleString();
 $('frameVisibleCount').textContent=visible.length.toLocaleString();
 const recent=frames.slice(-Math.min(120,count));
 const avg=key=>recent.length?recent.reduce((sum,f)=>sum+(Number(f[key])||0),0)/recent.length:0;
 $('frameLiveRms').textContent=recent.length?avg('rms').toFixed(4):'—';
 $('frameLiveBass').textContent=recent.length?(avg('sub')+avg('bass')).toFixed(3):'—';
 host.innerHTML='';
 if(!visible.length){const row=document.createElement('tr');const cell=document.createElement('td');cell.colSpan=9;cell.className='empty-hint';cell.textContent='等待第一批帧数据';row.appendChild(cell);host.appendChild(row);return}
 const firstIndex=count-visible.length;
 visible.forEach((f,i)=>{
  const row=document.createElement('tr');
  const values=[(firstIndex+i+1).toLocaleString(),fmt(f.t),Number(f.rms||0).toFixed(4),Number(f.low||0).toFixed(3),Number(f.mid||0).toFixed(3),Number(f.high||0).toFixed(3),(Number(f.sub||0)+Number(f.bass||0)).toFixed(3),Math.round(f.centroid||0)+' Hz',Number(f.flux||0).toFixed(4)];
  values.forEach((value,j)=>{const cell=document.createElement('td');cell.textContent=value;if(j===0)cell.className='frame-index';row.appendChild(cell)});
  host.appendChild(row);
 });
 drawEnergy(frames,state.buffer?.duration||audio.duration||0,frames[frames.length-1]?.t||0);
}
function drawEnergy(frames,duration=state.buffer?.duration||audio.duration||0,processedTime=duration){const c=$('energy'),ctx=c.getContext('2d'),w=c.width,h=c.height,total=Math.max(.001,duration||frames[frames.length-1]?.t||1);ctx.clearRect(0,0,w,h);ctx.fillStyle='#0b101a';ctx.fillRect(0,0,w,h);for(let i=1;i<4;i++){ctx.strokeStyle='#222c40';ctx.beginPath();ctx.moveTo(0,h*i/4);ctx.lineTo(w,h*i/4);ctx.stroke()}const series=[['rms','#8b7cff'],['low','#35d6c4'],['mid','#5b9dff'],['high','#ffbd69']];series.forEach(([key,color])=>{ctx.strokeStyle=color;ctx.lineWidth=2;ctx.beginPath();frames.forEach((f,i)=>{const x=clamp((Number(f.t)||0)/total)*w,y=h-8-clamp(f[key])*(h-16);i?ctx.lineTo(x,y):ctx.moveTo(x,y)});ctx.stroke()});const cursor=clamp((Number(processedTime)||0)/total)*w;ctx.strokeStyle='#f5f2ff';ctx.lineWidth=1.5;ctx.setLineDash([4,4]);ctx.beginPath();ctx.moveTo(cursor,5);ctx.lineTo(cursor,h-5);ctx.stroke();ctx.setLineDash([]);ctx.fillStyle='#e6e0ff';ctx.font='11px system-ui';ctx.fillText(fmt(processedTime),Math.min(w-48,Math.max(4,cursor+5)),13)}
function seekTo(time){if(!Number.isFinite(audio.duration)||!audio.duration)return;audio.currentTime=clamp(time,0,audio.duration);updatePlayheads()}
function setupPlayheads(){
 document.querySelectorAll('canvas.waveform,canvas.chart').forEach(canvas=>{
  if(canvas.dataset.playheadReady)return;
  const wrap=document.createElement('div');wrap.className='playhead-wrap';
  canvas.parentNode.insertBefore(wrap,canvas);wrap.appendChild(canvas);
  const line=document.createElement('i');line.className='playhead-line';line.setAttribute('aria-hidden','true');wrap.appendChild(line);
  canvas.dataset.playheadReady='1';
  canvas.addEventListener('click',e=>{const rect=canvas.getBoundingClientRect();if(rect.width)seekTo((e.clientX-rect.left)/rect.width*audio.duration)});
 });
 ensureTimelinePlayhead();
}
function ensureTimelinePlayhead(){
 const timeline=$('timeline');if(!timeline)return;
 let line=timeline.querySelector('.timeline-playhead');
 if(!line){line=document.createElement('i');line.className='timeline-playhead';line.setAttribute('aria-hidden','true');timeline.appendChild(line)}
 if(!timeline.dataset.seekReady){timeline.addEventListener('click',e=>{if(e.target.closest('.segment'))return;const rect=timeline.getBoundingClientRect();if(rect.width)seekTo((e.clientX-rect.left)/rect.width*audio.duration)});timeline.dataset.seekReady='1'}
}
function updatePlayheads(){
 const duration=audio.duration||state.buffer?.duration||0;
 const ratio=duration>0?clamp((audio.currentTime||0)/duration):0;
 document.querySelectorAll('.playhead-line,.timeline-playhead').forEach(line=>{line.style.left=(ratio*100)+'%'});
}
function fftMagnitudes(samples){const n=2048,re=new Float64Array(n),im=new Float64Array(n);for(let i=0;i<n;i++)re[i]=(samples[i]||0)*(.5-.5*Math.cos(2*Math.PI*i/(n-1)));let j=0;for(let i=1;i<n;i++){let bit=n>>1;for(;j&bit;bit>>=1)j^=bit;j^=bit;if(i<j){[re[i],re[j]]=[re[j],re[i]];[im[i],im[j]]=[im[j],im[i]]}}for(let len=2;len<=n;len<<=1){const ang=-2*Math.PI/len,wr0=Math.cos(ang),wi0=Math.sin(ang);for(let i=0;i<n;i+=len){let wr=1,wi=0;for(let k=0;k<len/2;k++){const a=i+k,b=a+len/2,tr=wr*re[b]-wi*im[b],ti=wr*im[b]+wi*re[b];re[b]=re[a]-tr;im[b]=im[a]-ti;re[a]+=tr;im[a]+=ti;const nw=wr*wr0-wi*wi0;wi=wr*wi0+wi*wr0;wr=nw}}}const m=new Float32Array(n/2);for(let i=0;i<m.length;i++)m[i]=Math.hypot(re[i],im[i]);return m}
function estimateTempo(envelope,frameRate){
 if(envelope.length<frameRate*4)return{bpm:0,confidence:0};
 const mean=envelope.reduce((a,b)=>a+b,0)/envelope.length;
 const x=envelope.map(v=>v-mean);
 const minLag=Math.max(1,Math.floor(frameRate*60/200)),maxLag=Math.min(x.length-2,Math.ceil(frameRate*60/60));
 let bestLag=0,best=-Infinity,second=-Infinity;
 const scores=[];
 for(let lag=minLag;lag<=maxLag;lag++){
  let sum=0,a=0,b=0;
  for(let i=lag;i<x.length;i++){sum+=x[i]*x[i-lag];a+=x[i]*x[i];b+=x[i-lag]*x[i-lag]}
  const score=sum/Math.sqrt((a*b)||1);scores.push({lag,score});
 }
 for(const item of scores){const harmonic=scores.find(x=>Math.abs(x.lag-item.lag*2)<=1);const score=item.score+(harmonic?Math.max(0,harmonic.score)*.18:0);if(score>best){second=best;best=score;bestLag=item.lag}else if(score>second&&Math.abs(item.lag-bestLag)>2)second=score}
 if(!bestLag||best<=0)return{bpm:0,confidence:0};
 let bpm=60*frameRate/bestLag;
 while(bpm<68&&bpm*2<=200)bpm*=2;
 while(bpm>190)bpm/=2;
 return{bpm:Math.round(bpm*10)/10,confidence:clamp(best,0,1),lag:bestLag,runnerUp:Math.max(0,second)};
}
function resetStructureStream(){
 state.structureStream={lastSegments:[],history:[],updates:0};
 $('structureStreamState').textContent='等待结构算法';
 $('structureStreamTime').textContent='00:00';
 $('structureStreamSegments').textContent='0';
 $('structureStreamRevisions').textContent='0';
 $('structureStreamLog').innerHTML='<p class="empty-hint">帧特征提取完成后，将按真实算法执行顺序展示中间检查点</p>';
}
function compareStructureSnapshots(previous,current){
 const unmatched=[...previous],added=[],adjusted=[],withdrawn=[];
 current.forEach(next=>{
  let best=-1,bestOverlap=0;
  unmatched.forEach((old,i)=>{
   if(old.type!==next.type)return;
   const overlap=Math.max(0,Math.min(old.end,next.end)-Math.max(old.start,next.start));
   const union=Math.max(old.end,next.end)-Math.min(old.start,next.start);
   const ratio=union>0?overlap/union:0;
   if(ratio>bestOverlap){bestOverlap=ratio;best=i}
  });
  if(best<0||bestOverlap<0.28){added.push(next);return}
  const old=unmatched.splice(best,1)[0];
  if(Math.abs(old.start-next.start)>1.0||Math.abs(old.end-next.end)>1.0)adjusted.push({from:old,to:next});
 });
 withdrawn.push(...unmatched);
 return{added,adjusted,withdrawn};
}
function pushStructureStreamLog(message,kind='change'){
 const stream=state.structureStream;
 stream.history.unshift({message,kind});
 stream.history=stream.history.slice(0,14);
 const host=$('structureStreamLog');host.innerHTML='';
 stream.history.forEach(item=>{
  const row=document.createElement('div');row.className='structure-log-item '+item.kind;
  const marker=document.createElement('i');marker.setAttribute('aria-hidden','true');
  const text=document.createElement('span');text.textContent=item.message;
  row.append(marker,text);host.appendChild(row);
 });
}
function renderStructurePreview(frames,processed,total,duration,bpm){
 if(!window.EDMStructure||!frames.length)return;
 const preview={duration,frames,bpm:Number(bpm)||0};
 let result;
 try{result=window.EDMStructure.analyze(preview,state.fakeDropSettings)}catch(error){
  $('structureStreamState').textContent='本轮预览失败';
  pushStructureStreamLog('本轮结构推断失败：'+error.message,'withdrawn');return;
 }
 if(!Array.isArray(result.segments)||!result.segments.length)return;
 const stream=state.structureStream,change=compareStructureSnapshots(stream.lastSegments,result.segments);
 stream.updates++;
 const totalChanges=change.added.length+change.adjusted.length+change.withdrawn.length;
 if(stream.updates===1)pushStructureStreamLog('首次形成 '+result.segments.length+' 个临时区间，覆盖已分析的 '+fmt(duration),'added');
 else if(totalChanges){
  if(change.added.length)pushStructureStreamLog('新增 '+change.added.length+' 个候选区间：'+change.added.slice(0,3).map(s=>s.type+' '+fmt(s.start)).join('、'),'added');
  if(change.adjusted.length)pushStructureStreamLog('调整 '+change.adjusted.length+' 个区间边界：'+change.adjusted.slice(0,3).map(x=>x.type||x.to.type).join('、'),'adjusted');
  if(change.withdrawn.length)pushStructureStreamLog('撤回 '+change.withdrawn.length+' 个旧候选：'+change.withdrawn.slice(0,3).map(s=>s.type+' '+fmt(s.start)).join('、'),'withdrawn');
 }else pushStructureStreamLog('本轮复核：'+result.segments.length+' 个候选区间保持稳定','stable');
 stream.lastSegments=result.segments.map(s=>({...s}));
 $('structureStreamState').textContent='临时推断 · 第 '+stream.updates+' 轮';
 $('structureStreamTime').textContent=fmt(duration)+' / '+fmt(state.buffer?.duration||duration);
 $('structureStreamSegments').textContent=String(result.segments.length);
 $('structureStreamRevisions').textContent=String(Number($('structureStreamRevisions').textContent||0)+totalChanges);
 const timeline=$('timeline');timeline.innerHTML='';
 result.segments.forEach(s=>{
  const el=document.createElement('button');el.className='segment provisional '+s.type;
  el.style.left=s.start/(state.buffer?.duration||duration)*100+'%';
  el.style.width=(s.end-s.start)/(state.buffer?.duration||duration)*100+'%';
  el.style.background=({intro:'#4776b8',build:'#6557b6',drop:'#a64760',break:'#287e79',outro:'#4776b8',main:'#46546d',fake_drop:'#e39a3b',fakeout_gap:'#8e7652'})[s.type]||'#46546d';
  el.title='临时候选 · '+s.label+' · '+fmt(s.start)+'–'+fmt(s.end)+' · '+Math.round((s.confidence||0)*100)+'%';
  const label=document.createElement('span');label.textContent=s.label+' · ?';el.appendChild(label);
  el.addEventListener('click',()=>{seekTo(s.start);audio.play().catch(()=>{})});timeline.appendChild(el);
 });
 ensureTimelinePlayhead();updatePlayheads();
}
const STRUCTURE_STAGE_LABELS={aggregate:'① 帧数据聚合',novelty:'② 多尺度结构边界候选',global:'③ 全局变点优化',classify:'④ 初步结构分类','fake-drop':'⑤ Fake Drop 识别',evolution:'⑥ Drop Evolution 识别','fake-refine':'⑦ Fake Drop 边界细分','evolution-refine':'⑧ Drop Evolution 边界修正',complete:'⑨ 最终结构收敛'};
function renderStructureCheckpoint(checkpoint,duration){
 const snapshot=checkpoint.snapshot||{},segments=snapshot.segments||[],candidates=snapshot.candidates||[],selected=snapshot.selected||[];
 const timeline=$('timeline');timeline.innerHTML='';
 const total=Math.max(.001,duration||1),colors={intro:'#4776b8',build:'#6557b6',drop:'#a64760',break:'#287e79',outro:'#4776b8',main:'#46546d',fake_drop:'#e39a3b',fakeout_gap:'#8e7652'};
 if(segments.length){
  segments.forEach(s=>{const el=document.createElement('button');el.className='segment provisional '+s.type;el.style.left=s.start/total*100+'%';el.style.width=(s.end-s.start)/total*100+'%';el.style.background=colors[s.type]||colors.main;el.title=(STRUCTURE_STAGE_LABELS[checkpoint.stage]||checkpoint.stage)+' · '+s.label+' · '+fmt(s.start)+'–'+fmt(s.end);const label=document.createElement('span');label.textContent=s.label;el.appendChild(label);el.addEventListener('click',()=>{seekTo(s.start);audio.play().catch(()=>{})});timeline.appendChild(el)});
 }else{
  const points=checkpoint.stage==='novelty'?candidates:selected;
  points.forEach((p,i)=>{const marker=document.createElement('i');marker.className='structure-boundary-marker '+(checkpoint.stage==='novelty'?'candidate':'selected');marker.style.left=clamp((Number(p.time)||0)/total)*100+'%';marker.title=(checkpoint.stage==='novelty'?'边界候选 ':'已选边界 ')+fmt(p.time)+' · '+Math.round((p.confidence||0)*100)+'%';timeline.appendChild(marker)});
 }
 if(snapshot.fakeDrops?.length){
  snapshot.fakeDrops.forEach(event=>{for(const [time,kind] of [[event.teaseStart,'tease'],[event.collapseTime,'collapse'],[event.realDropStart,'real']]){const marker=document.createElement('i');marker.className='structure-boundary-marker fake-'+kind;marker.style.left=clamp(time/total)*100+'%';marker.title='Fake Drop '+kind+' · '+fmt(time);timeline.appendChild(marker)}});
 }
 ensureTimelinePlayhead();updatePlayheads();
 const stream=state.structureStream;stream.updates++;
 $('structureStreamState').textContent='算法阶段 '+stream.updates+' / 9';
 $('structureStreamTime').textContent=fmt(duration)+' / '+fmt(duration);
 $('structureStreamSegments').textContent=String(segments.length||selected.length||candidates.length);
 if(['novelty','global','classify','fake-drop','evolution','fake-refine','evolution-refine','complete'].includes(checkpoint.stage))$('structureStreamRevisions').textContent=String(Number($('structureStreamRevisions').textContent||0)+(checkpoint.stage==='novelty'?candidates.length:checkpoint.stage==='global'?selected.length:0));
 pushStructureStreamLog((STRUCTURE_STAGE_LABELS[checkpoint.stage]||checkpoint.stage)+'：'+checkpoint.detail,checkpoint.stage==='complete'?'final':checkpoint.stage==='fake-drop'||checkpoint.stage==='evolution'?'adjusted':'added');
}
async function replayStructureCheckpoints(checkpoints,duration){
 for(const checkpoint of checkpoints){if(state.cancel)throw Error('Analysis cancelled.');renderStructureCheckpoint(checkpoint,duration);await new Promise(resolve=>setTimeout(resolve,190))}
}
function finalizeStructureStream(a){
 const stream=state.structureStream,finalSegments=a.segments||[];
 const change=compareStructureSnapshots(stream.lastSegments,finalSegments);
 if(change.added.length)pushStructureStreamLog('最终复核新增 '+change.added.length+' 个区间','added');
 if(change.adjusted.length)pushStructureStreamLog('最终复核调整 '+change.adjusted.length+' 个区间边界','adjusted');
 if(change.withdrawn.length)pushStructureStreamLog('最终复核撤回 '+change.withdrawn.length+' 个临时候选','withdrawn');
 pushStructureStreamLog('全曲复核完成：'+finalSegments.length+' 个最终区间 · Fake Drop / Drop Evolution 已纳入最终结果','final');
 $('structureStreamState').textContent='最终结果已收敛';
 $('structureStreamTime').textContent=fmt(a.duration)+' / '+fmt(a.duration);
 $('structureStreamSegments').textContent=String(finalSegments.length);
}
async function analyze(buffer){
 const sr=buffer.sampleRate,dur=buffer.duration,channels=Array.from({length:buffer.numberOfChannels||1},(_,i)=>buffer.getChannelData(i)),N=2048,hop=1024,total=Math.max(1,Math.floor((buffer.length-N)/hop)),frames=[];let prev=null,peaks=[],rmsSum=0,rmsMin=1,rmsMax=0;const fftInput=new Float32Array(N);
 const maxFrames=Math.min(total,30000),batch=80;
 for(let start=0;start<maxFrames;start+=batch){
  if(state.cancel)throw Error('Analysis cancelled.');
  const end=Math.min(maxFrames,start+batch);
  for(let f=start;f<end;f++){const offset=f*hop;let sum=0,crossings=0,previousSample=0;for(let k=0;k<N;k++){let sample=0,channelPower=0;for(let c=0;c<channels.length;c++){const channelSample=channels[c][offset+k]||0;sample+=channelSample;channelPower+=channelSample*channelSample}sample/=channels.length;fftInput[k]=sample;sum+=channelPower/channels.length;if(k&&((sample>=0)!==(previousSample>=0)))crossings++;previousSample=sample}const rms=Math.sqrt(sum/N);const spec=fftMagnitudes(fftInput);let totalE=0,sub=0,bass=0,lowMid=0,midFine=0,highMid=0,air=0,cent=0,flux=0,logMagnitude=0,cumulative=0,rolloff=0;const chromaPower=new Float64Array(12);for(let b=1;b<spec.length;b++){const hz=b*sr/N,v=spec[b],power=v*v;totalE+=v;cent+=hz*v;logMagnitude+=Math.log(v+1e-9);if(hz<60)sub+=power;else if(hz<150)bass+=power;else if(hz<500)lowMid+=power;else if(hz<2000)midFine+=power;else if(hz<6000)highMid+=power;else air+=power;if(hz>=65&&hz<=5000){const midi=Math.round(69+12*Math.log2(hz/440)),pitchClass=((midi%12)+12)%12;chromaPower[pitchClass]+=power}if(prev)flux+=Math.max(0,v-prev[b])}for(let b=1;b<spec.length;b++){cumulative+=spec[b];if(!rolloff&&cumulative>=totalE*.85)rolloff=b*sr/N}cent=totalE?cent/totalE:0;const chromaTotal=chromaPower.reduce((sum,value)=>sum+value,0),chroma=Array.from(chromaPower,value=>chromaTotal?value/chromaTotal:0);const norm=Math.max(1e-9,Math.sqrt(sub+bass+lowMid+midFine+highMid+air)),flatness=Math.exp(logMagnitude/(spec.length-1))/(totalE/(spec.length-1)+1e-9);const item={t:offset/sr,rms,low:Math.sqrt(sub+bass+lowMid)/norm,mid:Math.sqrt(midFine)/norm,high:Math.sqrt(highMid+air)/norm,sub:Math.sqrt(sub)/norm,bass:Math.sqrt(bass)/norm,lowMid:Math.sqrt(lowMid)/norm,highMid:Math.sqrt(highMid)/norm,air:Math.sqrt(air)/norm,centroid:cent,flux:prev?flux/(totalE+1e-9):0,flatness,rolloff:rolloff/(sr/2),zcr:crossings/(N-1),chroma};frames.push(item);prev=spec;rmsSum+=rms;rmsMin=Math.min(rmsMin,rms);rmsMax=Math.max(rmsMax,rms);if(item.flux>0)peaks.push(item.t)}
  renderFrameStream(frames,end,maxFrames);progress(8+end/maxFrames*66,'Extracting acoustic features',`Processing frame ${end.toLocaleString()} of ${maxFrames.toLocaleString()} · ${frames.length.toLocaleString()} frame records visible`,'RMS · spectrum · frequency bands');await yieldUI();
 }
 progress(78,'Estimating tempo and events','Finding onset intervals and rhythmic repetition','Rhythm analysis');await yieldUI();
 const fluxValues=frames.map(f=>f.flux),ordered=[...fluxValues].sort((a,b)=>a-b),median=ordered[Math.floor(ordered.length*.5)]||0,mad=[...fluxValues].map(v=>Math.abs(v-median)).sort((a,b)=>a-b)[Math.floor(ordered.length*.5)]||0;
 const threshold=median+Math.max(2.2*mad,(ordered[Math.floor(ordered.length*.7)]||0)*.12),onsets=[];let lastOnset=-Infinity;
 for(let i=2;i<frames.length-2;i++){const v=frames[i].flux;if(v>threshold&&v>frames[i-1].flux&&v>=frames[i+1].flux&&frames[i].t-lastOnset>=.10){onsets.push(frames[i].t);lastOnset=frames[i].t}}
 const tempoResult=estimateTempo(fluxValues,sr/hop),bpm=tempoResult.bpm;
 progress(88,'Building arrangement candidates','Grouping energy changes into possible sections','Structure estimation');await yieldUI();
 const fallbackSegments=[];

 progress(96,'Preparing visualizations','Rendering waveform, energy profile and timeline','Finalizing');await yieldUI();
 const rmsAvg=rmsSum/maxFrames,dynamic=20*Math.log10((rmsMax+1e-9)/(rmsMin+1e-9));
 return {duration:dur,sampleRate:sr,frameCount:maxFrames,avgRms:rmsAvg,dynamicRangeDb:dynamic,bpm:Math.round(bpm),tempoConfidence:tempoResult.confidence,onsetCount:onsets.length,onsetDensity:onsets.length/dur,frames,segments: fallbackSegments,events:onsets.slice(0,250).map(t=>({time:t,type:'onset_candidate',confidence:.45}))};
}
function renderSegmentStyles(a){
 const host=$('segmentStyles');if(!host)return;
 const profiles=a.segmentStyles?.segments||[];host.innerHTML='';
 if(!profiles.length){host.textContent='暂无可用段落画像';return}
 profiles.forEach(p=>{
  const card=document.createElement('article');card.className='segment-style-card';
  const top=document.createElement('div');top.className='segment-style-top';
  const role=document.createElement('strong');role.textContent='Part '+p.index+' · '+p.role;
  const time=document.createElement('span');time.textContent=fmt(p.start)+'–'+fmt(p.end)+' · '+p.duration.toFixed(1)+'s';
  top.append(role,time);
  const title=document.createElement('h3');title.className='segment-style-title';title.textContent=p.primaryLabel;
  const tags=document.createElement('div');tags.className='segment-style-tags';
  (p.tags||[]).forEach(label=>{const tag=document.createElement('span');tag.textContent=label;tags.appendChild(tag)});
  const metrics=document.createElement('p');metrics.className='segment-style-metrics';
  const f=p.features||{};
  metrics.textContent='Bass '+Math.round((f.bassRatio||0)*100)+'% · Air '+Math.round((f.airRatio||0)*100)+'% · Centroid '+Math.round(f.centroid||0)+' Hz · Flux '+Number(f.flux||0).toFixed(3)+' · Flatness '+Number(f.flatness||0).toFixed(3);
  const tonal=document.createElement('p');tonal.className='segment-style-metrics';
  const tp=p.tonalProfile||{};
  tonal.textContent=tp.available===false?'Chroma：暂无有效数据':tp.dominantPitchClass?'Chroma 重心 '+tp.dominantPitchClass+' · 集中度 '+Math.round((tp.concentration||0)*100)+'% · 稳定度 '+Math.round((tp.stability||0)*100)+'%'+(tp.estimatedKey?' · 调性候选 '+tp.estimatedKey.label+'（'+tp.estimatedKey.strength+'，r='+tp.estimatedKey.correlation+'）':' · 调性候选不足'):'Chroma：尚未分析';

  const evidence=document.createElement('p');evidence.className='segment-style-evidence';
  evidence.textContent=(p.evidence||[]).join('；')||'暂无足够的差异化声学证据';
  const confidence=document.createElement('span');confidence.className='segment-style-confidence';confidence.textContent='数据充分度：'+p.confidenceLabel+' ('+Math.round((p.confidence||0)*100)+'%)';
  const note=document.createElement('p');note.className='segment-style-note';note.textContent=p.interpretation||'';
  card.append(top,title,tags,metrics,tonal,evidence,confidence,note);host.appendChild(card);
 });
}
function renderResults(a){if($('fakeDropCandidateCount'))$('fakeDropCandidateCount').textContent=String(a.structure?.fakeDrops?.length||0);if(!Array.isArray(a.segments)||!a.segments.length)a.segments=[{start:0,end:a.duration,type:'main',label:'Full-track fallback · structure unavailable',confidence:.2,evidence:['结构分段引擎未返回有效区间；当前显示全曲连续兜底区间']}];$('tempo').textContent=a.bpm||'—';$('tempoConfidence').textContent=a.bpm?(a.tempoConfidence>=.55?'较明显的节奏周期':'节奏周期较弱'):'未检测到稳定节奏';$('tempo').title='基于起音强度自相关估计；置信程度 '+Math.round((a.tempoConfidence||0)*100)+'%。复杂切分与半拍/双倍速度可能造成歧义。';$('durationMetric').textContent=a.duration.toFixed(1);$('rms').textContent=a.avgRms.toFixed(3);$('dyn').textContent=a.dynamicRangeDb.toFixed(1);drawEnergy(a.frames,a.duration,a.duration);const t=$('timeline');t.innerHTML='';a.segments.forEach(s=>{const el=document.createElement('button');el.className='segment '+s.type;el.style.left=s.start/a.duration*100+'%';el.style.width=(s.end-s.start)/a.duration*100+'%';el.style.background=({intro:'#4776b8',build:'#6557b6',drop:'#a64760',break:'#287e79',outro:'#4776b8',main:'#46546d',fake_drop:'#e39a3b',fakeout_gap:'#8e7652'})[s.type];el.title=s.label+' · '+fmt(s.start)+'–'+fmt(s.end)+' · relative contrast '+Math.round(s.confidence*100)+'%';el.innerHTML='<span>'+s.label+'</span>';el.addEventListener('click',()=>{seekTo(s.start);audio.play().catch(()=>{})});t.appendChild(el)});ensureTimelinePlayhead();updatePlayheads();renderSegmentStyles(a);$('events').innerHTML='';const merged=[...(a.structure?.microEvents||[]),...a.events.slice(0,18).map(e=>({...e,label:'Onset candidate',confidence:e.confidence||.35}))].sort((x,y)=>x.time-y.time);merged.slice(0,64).forEach(e=>{const row=document.createElement('div');row.className='event-row';const title=document.createElement('span');title.textContent=e.label||'Event candidate';const detail=document.createElement('span');detail.className='event-details';detail.textContent=['fake_drop_candidate','fake_drop_sequence_candidate'].includes(e.type)?fmt(e.teaseStart)+' tease → '+fmt(e.collapseTime)+' cut → '+fmt(e.realDropStart)+' real Drop · '+Math.round((e.confidence||0)*100)+'%':fmt(e.time)+' · '+Math.round((e.confidence||0)*100)+'%';row.append(title,detail);row.addEventListener('click',()=>{seekTo(e.time);audio.play().catch(()=>{})});$('events').appendChild(row)});$('results')?.classList.remove('hidden');$('aiBtn').disabled=false;$('addTrackBtn').disabled=false;$('downloadReportBtn').disabled=false}
function persistFakeDropSettings(){try{localStorage.setItem(FAKE_DROP_STORAGE_KEY,JSON.stringify(state.fakeDropSettings))}catch(error){status('参数无法写入本地存储：'+error.message)}}
function renderFakeDropControls(){
 const host=$('fakeDropControls');if(!host)return;host.innerHTML='';
 const groups=[
  {id:'sensitivity',title:'检测灵敏度',description:'控制什么样的短暂释放会进入候选',keys:['confidenceMin','attackRmsMin','attackFluxMin']},
  {id:'shape',title:'撤回与音色判定',description:'要求假释放之后出现怎样的撤退和音色变化',keys:['collapseRmsMax','collapseLowMax','colourShiftMin']},
  {id:'timing',title:'事件时间处理',description:'限制片段长度与相邻候选的合并距离',keys:['teaseMaxSeconds','dedupeDistance']}
 ];
 const renderGroup=group=>{
  const section=document.createElement('section');section.className='tuning-group';
  const heading=document.createElement('div');heading.className='tuning-group-heading';
  const title=document.createElement('h3');title.textContent=group.title;
  const description=document.createElement('p');description.textContent=group.description;
  heading.append(title,description);
  const grid=document.createElement('div');grid.className='tuning-control-grid';
  FAKE_DROP_CONTROLS.filter(item=>group.keys.includes(item[0])).forEach(([key,label,min,max,step,help])=>{
   const row=document.createElement('div');row.className='tuning-control';
   const head=document.createElement('div');head.className='tuning-control-head';
   const name=document.createElement('label');name.htmlFor='fd-'+key;name.textContent=label;
   const value=document.createElement('output');value.id='fd-value-'+key;value.htmlFor='fd-'+key;value.textContent=Number(state.fakeDropSettings[key]).toFixed(step<0.1?2:1);
   head.append(name,value);
   const input=document.createElement('input');input.type='range';input.id='fd-'+key;input.name=key;input.setAttribute('aria-describedby','fd-help-'+key);input.min=min;input.max=max;input.step=step;input.value=state.fakeDropSettings[key];
   input.addEventListener('input',()=>{state.fakeDropSettings[key]=Number(input.value);value.textContent=Number(input.value).toFixed(step<0.1?2:1);persistFakeDropSettings();scheduleFakeDropPreview()});
   const note=document.createElement('small');note.id='fd-help-'+key;note.textContent=help;row.append(head,input,note);grid.appendChild(row);
  });
  section.append(heading,grid);return section;
 };
 groups.forEach(group=>host.appendChild(renderGroup(group)));
 const advanced=document.createElement('details');advanced.className='tuning-advanced';
 const summary=document.createElement('summary');summary.innerHTML='<span>高级评分权重</span><small>调整五类证据在综合评分中的相对影响</small>';
 const group=renderGroup({id:'weights',title:'证据权重',description:'权重会按总和归一化，改变各类证据的相对贡献',keys:['buildWeight','attackWeight','collapseWeight','recoveryWeight','partialWeight']});
 advanced.append(summary,group);host.appendChild(advanced);
}
let fakeDropPreviewTimer=null;
function scheduleFakeDropPreview(){
 if(!state.analysis||!state.analysis.frames?.length){$('fakeDropTuningStatus').textContent='参数已保存；载入并分析音频后即可实时预览';return}
 $('fakeDropTuningStatus').textContent='正在根据当前参数重新计算 Fake Drop…';
 clearTimeout(fakeDropPreviewTimer);
 fakeDropPreviewTimer=setTimeout(()=>{
  try{
   const a=state.analysis;const structureCheckpoints=[];const edm=window.EDMStructure.analyze(a,state.fakeDropSettings,checkpoint=>structureCheckpoints.push(checkpoint));await replayStructureCheckpoints(structureCheckpoints,a.duration);a.structure=edm;a.segments=edm.segments||a.segments;
   if(window.SegmentStyle)a.segmentStyles=window.SegmentStyle.analyze(a.segments,a.structure,a);
   renderResults(a);$('fakeDropTuningStatus').textContent='已实时更新 · '+(edm.fakeDrops?.length||0)+' 个 Fake Drop 候选';
  }catch(error){$('fakeDropTuningStatus').textContent='预览失败：'+error.message}
 },90);
}
function resetFakeDropSettings(){state.fakeDropSettings={...DEFAULT_FAKE_DROP_SETTINGS};persistFakeDropSettings();renderFakeDropControls();scheduleFakeDropPreview();$('fakeDropTuningStatus').textContent='已恢复默认参数'}
function exportFakeDropSettings(){const payload={schema:'music-analyzer.fake-drop-settings',version:1,exportedAt:new Date().toISOString(),settings:{...state.fakeDropSettings}};const json=JSON.stringify(payload,null,2);if(navigator.clipboard?.writeText){navigator.clipboard.writeText(json).then(()=>$('fakeDropTuningStatus').textContent='JSON 已复制到剪贴板').catch(()=>download('fake-drop-settings.json',json,'application/json'))}else download('fake-drop-settings.json',json,'application/json')}
async function loadFile(file,options={}){
 if(!file)return;
 const token=++state.loadToken;
 state.file=file;state.analysis=null;state.libraryId=options.libraryId||null;
 $('fileName').textContent=file.name||'Untitled audio';$('fileDuration').textContent='Decoding…';$('fileSize').textContent=formatBytes(file.size);
 audio.src=URL.createObjectURL(file);$('playBtn').disabled=false;$('seek').disabled=false;$('analyzeBtn').disabled=true;$('addTrackBtn').disabled=true;$('aiBtn').disabled=true;
 let libraryWarning='';
 try{
  if(options.saveToLibrary&&window.AudioLibrary){
   try{const saved=await window.AudioLibrary.add(file);if(token===state.loadToken)state.libraryId=saved.id;await refreshLibrary()}
   catch(error){libraryWarning='（未能保存到本地 Library：'+error.message+'）'}
  }
  const decoded=await decode(file);if(token!==state.loadToken)return;state.buffer=decoded;
  $('fileDuration').textContent=fmt(state.buffer.duration);$('durationMetric').textContent=state.buffer.duration.toFixed(1);drawWave(state.buffer);
  $('analyzeBtn').disabled=false;$('engineState').textContent='自动分析中';status('音频已载入，正在自动解析…'+libraryWarning);
  await runAnalysis();if(libraryWarning)status($('generalStatus').textContent+' '+libraryWarning);
 }catch(error){if(token!==state.loadToken)return;status('音频解码失败：'+error.message);$('engineState').textContent='解码失败'}
}
async function runAnalysis(){
 if(!state.buffer)return;
 state.cancel=false;resetStructureStream();$('analyzeBtn').disabled=true;$('engineState').textContent='分析中';ensureProgress();progress(2,'Preparing audio','Reading decoded audio buffer','Initializing');
 try{
  await yieldUI();const a=await analyze(state.buffer);if(state.cancel)throw Error('Analysis cancelled.');
  let structureWarning='';
  if(window.EDMStructure){
   try{
    const edm=window.EDMStructure.analyze(a,state.fakeDropSettings);a.structure=edm;
    if(Array.isArray(edm.segments)&&edm.segments.length){
     a.segments=edm.segments;
    }else{
     a.segments=[{start:0,end:a.duration,type:'main',label:'Full-track fallback · no section boundaries',confidence:.2,evidence:['结构引擎未返回有效分段']}];
     structureWarning='结构引擎未返回有效分段，已显示全曲兜底区间';
    }
    if(edm.diagnostics?.fakeDropError)structureWarning='Fake Drop 细分暂不可用，已保留全曲连续分段';
   }catch(error){a.segments=[{start:0,end:a.duration,type:'main',label:'Full-track fallback · structure error',confidence:.2,evidence:['结构分析异常：'+error.message]}];a.structure={microEvents:[],fakeDrops:[],diagnostics:{continuous:true,coverage:a.duration,duration:a.duration,error:error.message}};structureWarning='结构分析出现异常，已保留全曲连续显示：'+error.message}
  }else{a.segments=[{start:0,end:a.duration,type:'main',label:'Full-track fallback · engine unavailable',confidence:.2,evidence:['EDM structure engine 未加载']}];a.structure={microEvents:[],fakeDrops:[],diagnostics:{continuous:true,coverage:a.duration,duration:a.duration}};structureWarning='结构分析模块未加载，已显示全曲兜底区间'}
  if(window.SegmentStyle){progress(97,'Building segment style profiles','Comparing each section against the full-track acoustic baseline','Segment style analysis');a.segmentStyles=window.SegmentStyle.analyze(a.segments,a.structure,a);}
  state.analysis=a;renderResults(a);finalizeStructureStream(a);progress(100,'Analysis complete','Your local feature extraction is ready','Complete');
  $('engineState').textContent=structureWarning?'分析完成 · 分段降级':'分析完成';
  status('分析完成 · '+a.frameCount.toLocaleString()+' frames processed'+(structureWarning?' · '+structureWarning:''));
  if(state.libraryId&&window.AudioLibrary)window.AudioLibrary.update(state.libraryId,{duration:a.duration,bpm:a.bpm,segmentCount:a.segments.length,analyzedAt:Date.now()}).then(refreshLibrary).catch(()=>{});
  await new Promise(resolve=>setTimeout(resolve,650));hideProgress();
 }catch(error){hideProgress();status(error.message==='Analysis cancelled.'?'分析已取消':'分析失败：'+error.message);$('engineState').textContent='等待分析'}
 finally{$('analyzeBtn').disabled=!state.buffer}
}
function download(name,data,type){const blob=new Blob([data],{type}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
$('chooseBtn').addEventListener('click',()=>fileInput.click());$('openLibraryBtn').addEventListener('click',openLibrary);$('closeLibraryBtn').addEventListener('click',closeLibrary);$('libraryDialog').addEventListener('click',event=>{if(event.target===$('libraryDialog'))closeLibrary()});$('libraryDialog').addEventListener('close',()=>{$('libraryDialog').classList.add('hidden')});$('clearLibraryBtn').addEventListener('click',async()=>{if(!window.confirm('确定删除 Library 中的全部音频文件？此操作无法撤销。'))return;try{await window.AudioLibrary.clear();if(state.libraryId)state.libraryId=null;await refreshLibrary();status('本地 Library 已清空')}catch(error){status('清空 Library 失败：'+error.message)}});drop.addEventListener('click',e=>{if(e.target.closest('button'))return;fileInput.click()});fileInput.addEventListener('change',e=>{const file=e.target.files[0];if(file)loadFile(file,{saveToLibrary:true});fileInput.value=''});['dragenter','dragover'].forEach(n=>drop.addEventListener(n,e=>{e.preventDefault();drop.classList.add('drag')}));['dragleave','drop'].forEach(n=>drop.addEventListener(n,e=>{e.preventDefault();drop.classList.remove('drag')}));drop.addEventListener('drop',e=>{const file=e.dataTransfer.files[0];if(file)loadFile(file,{saveToLibrary:true})});$('analyzeBtn').addEventListener('click',runAnalysis);
$('playBtn').addEventListener('click',()=>{if(audio.paused)audio.play();else audio.pause()});audio.addEventListener('play',()=>$('playBtn').textContent='Ⅱ');audio.addEventListener('pause',()=>$('playBtn').textContent='▶');audio.addEventListener('timeupdate',()=>{if(audio.duration){$('seek').value=audio.currentTime/audio.duration*1000;$('clock').textContent=fmt(audio.currentTime)+' / '+fmt(audio.duration)}updatePlayheads()});audio.addEventListener('seeked',updatePlayheads);audio.addEventListener('loadedmetadata',updatePlayheads);$('seek').addEventListener('input',()=>{if(audio.duration)seekTo(audio.value/1000*audio.duration)});
$('clearBtn').addEventListener('click',()=>{audio.pause();audio.removeAttribute('src');audio.load();state.file=null;state.buffer=null;state.analysis=null;state.libraryId=null;state.loadToken++;fileInput.value='';$('fileName').textContent='尚未载入音频';$('fileDuration').textContent='';$('fileSize').textContent='';$('analyzeBtn').disabled=true;$('playBtn').disabled=true;$('seek').disabled=true;$('engineState').textContent='等待音频';status('已清空当前音频')});
$('exportBtn').addEventListener('click',()=>{if(!state.analysis)return status('请先分析音频');download('music-analysis.json',JSON.stringify({file:state.file?.name,raw_features:{...state.analysis,frames:state.analysis.frames.slice(0,2000)},detected_events:state.analysis.events,semantic_candidates:state.analysis.segments,fake_drop_events:state.analysis.structure?.fakeDrops||[],drop_evolution:state.analysis.structure?.dropEvolution||null,fake_drop_settings:{...state.fakeDropSettings},segment_style_analysis:state.analysis.segmentStyles||null},null,2),'application/json')});
$('importBtn').addEventListener('click',()=> $('jsonFile').click());$('jsonFile').addEventListener('change',async e=>{try{const j=JSON.parse(await e.target.files[0].text());status('JSON 已读取。导入结果用于查看/归档，不能替代原始音频重新计算。')}catch(err){status('JSON 导入失败：'+err.message)}});
$('addTrackBtn').addEventListener('click',()=>{if(!state.analysis)return;state.tracks.push({name:state.file.name,bpm:state.analysis.bpm,rms:state.analysis.avgRms,dyn:state.analysis.dynamicRangeDb,onsetDensity:state.analysis.onsetDensity});$('tracklist').innerHTML=state.tracks.map(x=>'<div class="track-row"><span>'+x.name.replace(/[&<>"]/g,'')+'</span><span>'+x.bpm+' BPM</span></div>').join('');$('compareBtn').disabled=state.tracks.length<2});
$('compareBtn').addEventListener('click',()=>{$('compareReport').textContent=JSON.stringify(state.tracks,null,2)+'\n\nCompare the measured descriptors above; a semantic synthesis model can be connected in a later version.'});
$('downloadReportBtn').addEventListener('click',()=>{if(state.analysis)download('analysis-report.txt',JSON.stringify({file:state.file.name,summary:{bpm:state.analysis.bpm,duration:state.analysis.duration,averageRms:state.analysis.avgRms,dynamicRangeDb:state.analysis.dynamicRangeDb,onsetDensity:state.analysis.onsetDensity},candidates:state.analysis.segments,fakeDrops:state.analysis.structure?.fakeDrops||[],dropEvolution:state.analysis.structure?.dropEvolution||null,fakeDropSettings:{...state.fakeDropSettings},segmentStyles:state.analysis.segmentStyles||null},null,2),'text/plain')});
$('aiBtn').addEventListener('click',async()=>{const key=$('apiKey').value.trim();if(!key)return $('aiStatus').textContent='请先填写 DeepSeek API Key';if(!state.analysis)return;$('aiBtn').disabled=true;$('aiStatus').textContent='正在请求 DeepSeek…';try{const payload={duration:state.analysis.duration,bpm:state.analysis.bpm,avgRms:state.analysis.avgRms,dynamicRangeDb:state.analysis.dynamicRangeDb,onsetDensity:state.analysis.onsetDensity,segments:state.analysis.segments,segment_style_profiles:state.analysis.segmentStyles?.segments||[],structure_boundaries:state.analysis.structure?.boundaries||[],segmentation_diagnostics:state.analysis.structure?.diagnostics||{},structure_events:state.analysis.structure?.microEvents||[],fake_drop_events:state.analysis.structure?.fakeDrops||[],drop_evolution:{entries:state.analysis.structure?.dropEvolution?.entries||[],fakeout_sequences:state.analysis.structure?.dropEvolution?.fakeouts||[],diagnostics:state.analysis.structure?.dropEvolution?.diagnostics||{}},events:state.analysis.events.slice(0,60)};const res=await fetch('https://api.deepseek.com/chat/completions',{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+key},body:JSON.stringify({model:$('model').value,temperature:.3,messages:[{role:'system',content:'You are an electronic dance music arrangement analyst. Focus first on accurate time-based segmentation: Intro, Build-up, Pre-drop, Drop, Drop A/B or mid-drop switch, Breakdown, Bridge, Outro. Use supplied multi-feature interval evidence (RMS, Sub-bass, Bass, low-mid, mid, high-mid, air, spectral centroid, flux, flatness, rolloff and zero-crossing rate). Treat Foote-style self-similarity boundaries as candidate evidence; verify full-track coverage and do not invent boundaries from a beat grid. Also use energy trend, phrase alignment and within-Drop spectral changes. Distinguish measured facts from hypotheses. Never equate loudness alone with a Drop. A Drop hypothesis should be supported by multiple cues; a Build-up should show sustained rising tension/activity; a Breakdown should show a meaningful energy/texture release. For fake drops, distinguish a short drop-like tease followed by a clear energy/low-end pullback and a later sustained full-bass return from an ordinary pre-drop break. Use supplied fake_drop_events as candidate evidence, but do not call every brief energy dip a fakeout. Distinguish a filtered/partial tease, a short mini-drop that is cut off, and a two-stage real drop where bass stays present and the groove continues developing. Do not invent exact sound-design techniques, instruments, genre or section labels unsupported by the data. Analyze every supplied segment_style_profile independently: describe its low-end balance, brightness, spectral texture and motion; compare it with the rest of this track; and explicitly say when chroma, harmony or a trained genre model is missing. Treat descriptive acoustic tags as evidence, not proof of Riddim, Color Bass or Melodic Dubstep. Return a concise timecoded table with start/end, best label, confidence (low/medium/high), supporting evidence and uncertainty; then identify likely phrase/transition points and explain any ambiguous boundaries. Treat this browser DSP output as candidate evidence, not ground truth.'},{role:'user',content:'Analyze this electronic track. Focus: '+$('focus').value+'\nMeasured data and heuristic candidates:\n'+JSON.stringify(payload)}]})});if(!res.ok)throw Error('HTTP '+res.status+' — browser CORS or API configuration may block this request');const data=await res.json();$('aiReport').textContent=data.choices?.[0]?.message?.content||'No report returned';$('aiStatus').textContent='报告已生成'}catch(e){$('aiStatus').textContent='请求失败：'+e.message}finally{$('aiBtn').disabled=false}});
ensureProgress();setupPlayheads();updatePlayheads();renderFakeDropControls();
const settingsDialog=$('settingsDialog');
$('settingsBtn').addEventListener('click',()=>{settingsDialog.classList.add('is-open');$('closeSettingsBtn').focus()});
$('closeSettingsBtn').addEventListener('click',()=>settingsDialog.classList.remove('is-open'));
settingsDialog.addEventListener('click',event=>{if(event.target===settingsDialog)settingsDialog.classList.remove('is-open')});
document.addEventListener('keydown',event=>{if(event.key==='Escape'&&settingsDialog.classList.contains('is-open'))settingsDialog.classList.remove('is-open')});
const developerToggle=$('developerModeToggle'),developerDetails=$('fakeDropDevDetails');
const experimentalToggle=$('experimentalFakeDropToggle'),tuningOption=$('fakeDropTuningOption');
const tuningToggle=$('fakeDropTuningToggle'),tuningDetails=$('fakeDropTuningDetails');
try{developerToggle.checked=localStorage.getItem(DEVELOPER_MODE_KEY)==='true';experimentalToggle.checked=localStorage.getItem(EXPERIMENTAL_FAKE_DROP_KEY)==='true';tuningToggle.checked=localStorage.getItem(FAKE_DROP_TUNING_VISIBLE_KEY)==='true'}catch(_){}
function syncDeveloperControls(){developerDetails.hidden=!developerToggle.checked;tuningOption.hidden=!developerToggle.checked||!experimentalToggle.checked;tuningDetails.hidden=!developerToggle.checked||!experimentalToggle.checked||!tuningToggle.checked;if(tuningDetails.hidden)tuningDetails.open=false}
syncDeveloperControls();
developerToggle.addEventListener('change',()=>{try{localStorage.setItem(DEVELOPER_MODE_KEY,String(developerToggle.checked))}catch(_){}syncDeveloperControls()});
experimentalToggle.addEventListener('change',()=>{try{localStorage.setItem(EXPERIMENTAL_FAKE_DROP_KEY,String(experimentalToggle.checked))}catch(_){}syncDeveloperControls();if(state.analysis?.frames?.length){const edm=window.EDMStructure.analyze(state.analysis,state.fakeDropSettings);state.analysis.structure=edm;state.analysis.segments=edm.segments||state.analysis.segments;if(window.SegmentStyle)state.analysis.segmentStyles=window.SegmentStyle.analyze(state.analysis.segments,edm,state.analysis);renderResults(state.analysis)}});
tuningToggle.addEventListener('change',()=>{try{localStorage.setItem(FAKE_DROP_TUNING_VISIBLE_KEY,String(tuningToggle.checked))}catch(_){}syncDeveloperControls()});
refreshLibrary();
})();
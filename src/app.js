(()=>{'use strict';
const genreAiDebugLog=[],genreAiDebugStarted=Date.now();
const genreAiDebug=(event,details={})=>{const entry={time:new Date().toISOString(),elapsedMs:Date.now()-genreAiDebugStarted,event,details};genreAiDebugLog.push(entry);if(genreAiDebugLog.length>600)genreAiDebugLog.splice(0,genreAiDebugLog.length-600)};
window.MusicAnalyzerDiagnostics={log:genreAiDebug};
window.addEventListener('music-analyzer-ai-debug',event=>genreAiDebug(event.detail?.event||'worker',event.detail?.details||{}));
const $=id=>document.getElementById(id);
const FAKE_DROP_MODE_KEY='music-analyzer.fake-drop-mode.v1';
function readFakeDropMode(){try{const mode=localStorage.getItem(FAKE_DROP_MODE_KEY);return ['off','legacy','low-end-contrast'].includes(mode)?mode:'legacy'}catch(_){return 'legacy'}}
const state={file:null,buffer:null,analysis:null,tracks:[],cancel:false,progress:null,libraryId:null,loadToken:0,audioUrl:null,analysisRunning:false,analysisPromise:null,fakeDropSettings:null,fakeDropMode:readFakeDropMode()};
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
 box.innerHTML='<div class="progress-card"><div class="progress-head"><div><p class="eyebrow">ANALYSIS</p><h3 id="progressTitle">Preparing audio…</h3><p id="progressDetail">Getting things ready</p></div><strong id="progressPercent">0%</strong></div><div class="progress-track"><i id="progressFill"></i></div><div class="progress-foot"><span class="progress-spinner"></span><span id="progressStage">Starting</span><button id="cancelAnalysis" class="button">Cancel</button></div></div>';
 $('analyzeBtn').closest('.section-heading').insertAdjacentElement('afterend',box);
 $('cancelAnalysis').addEventListener('click',()=>{state.cancel=true;progress(0,'Cancelling…','Waiting for the current small batch to finish','Cancelled')});
}
function progress(p,title,detail,stage){ensureProgress();$('analysisProgress').classList.remove('hidden');$('progressPercent').textContent=Math.round(p)+'%';$('progressFill').style.width=p+'%';$('progressTitle').textContent=title;$('progressDetail').textContent=detail;$('progressStage').textContent=stage||title}
function hideProgress(){if($('analysisProgress'))$('analysisProgress').classList.add('hidden')}
function resetAnalysisDisplay(){
 if(window.SegmentGenreAI)window.SegmentGenreAI.cancel();
 if($('genreAiResults'))$('genreAiResults').innerHTML='<p class="empty-hint">AI 识别结果会按原始分段顺序显示在这里。</p>';
 if($('genreAiStatus'))$('genreAiStatus').textContent='载入并完成音频分析后可用。首次运行需要下载模型。';
 if($('genreAiBtn'))$('genreAiBtn').disabled=true;
 $('tempo').textContent='—';$('tempoConfidence').textContent='BPM estimate';$('durationMetric').textContent='—';$('rms').textContent='—';$('dyn').textContent='—';
 $('timeline').innerHTML='<span class="empty-hint">分析后按 Intro / Build-up / Drop / Breakdown 等结构连续覆盖全曲</span>';
 $('events').textContent='尚未分析';$('segmentStyles').textContent='分析音频后生成每一段的独立画像';$('aiReport').textContent='先载入并分析音频，再生成 AI 报告';$('aiStatus').textContent='';
 $('addTrackBtn').disabled=true;$('aiBtn').disabled=true;$('downloadReportBtn').disabled=true;
 const wave=$('wave'),waveCtx=wave.getContext('2d');waveCtx.clearRect(0,0,wave.width,wave.height);waveCtx.fillStyle='#0b101a';waveCtx.fillRect(0,0,wave.width,wave.height);drawEnergy([]);hideProgress();
}
const yieldUI=()=>new Promise(resolve=>setTimeout(resolve,0));
async function decode(file){
 const Ctx=window.AudioContext||window.webkitAudioContext;if(!Ctx)throw Error('This browser does not support Web Audio API.');
 const ctx=new Ctx();try{return await ctx.decodeAudioData(await file.arrayBuffer())}finally{ctx.close().catch(()=>{})}
}
function drawWave(buffer){const c=$('wave'),ctx=c.getContext('2d'),w=c.width,h=c.height;ctx.clearRect(0,0,w,h);ctx.fillStyle='#0b101a';ctx.fillRect(0,0,w,h);ctx.strokeStyle='#263249';ctx.beginPath();ctx.moveTo(0,h/2);ctx.lineTo(w,h/2);ctx.stroke();const ch=buffer.getChannelData(0),step=Math.max(1,Math.floor(ch.length/w));ctx.strokeStyle='#8b7cff';ctx.lineWidth=1;ctx.beginPath();for(let x=0;x<w;x++){let lo=1,hi=-1;for(let j=0;j<step;j++){const v=ch[x*step+j]||0;if(v<lo)lo=v;if(v>hi)hi=v}ctx.moveTo(x,(1-hi)*h/2);ctx.lineTo(x,(1-lo)*h/2)}ctx.stroke()}
function drawEnergy(frames){const c=$('energy'),ctx=c.getContext('2d'),w=c.width,h=c.height;ctx.clearRect(0,0,w,h);ctx.fillStyle='#0b101a';ctx.fillRect(0,0,w,h);for(let i=1;i<4;i++){ctx.strokeStyle='#222c40';ctx.beginPath();ctx.moveTo(0,h*i/4);ctx.lineTo(w,h*i/4);ctx.stroke()}const series=[['rms','#8b7cff'],['low','#35d6c4'],['mid','#5b9dff'],['high','#ffbd69']];series.forEach(([key,color])=>{ctx.strokeStyle=color;ctx.lineWidth=2;ctx.beginPath();frames.forEach((f,i)=>{const x=i/(frames.length-1||1)*w,y=h-8-clamp(f[key])* (h-16);i?ctx.lineTo(x,y):ctx.moveTo(x,y)});ctx.stroke()})}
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
async function analyze(buffer){
 const sr=buffer.sampleRate,dur=buffer.duration,channels=Array.from({length:buffer.numberOfChannels||1},(_,i)=>buffer.getChannelData(i)),N=2048,hop=1024,total=Math.max(1,Math.floor((buffer.length-N)/hop)),frames=[];let prev=null,peaks=[],rmsSum=0,rmsMin=1,rmsMax=0;const fftInput=new Float32Array(N);
 const maxFrames=Math.min(total,30000),batch=80;
 for(let start=0;start<maxFrames;start+=batch){
  if(state.cancel)throw Error('Analysis cancelled.');
  const end=Math.min(maxFrames,start+batch);
  for(let f=start;f<end;f++){const offset=f*hop;let sum=0,crossings=0,previousSample=0;for(let k=0;k<N;k++){let sample=0,channelPower=0;for(let c=0;c<channels.length;c++){const channelSample=channels[c][offset+k]||0;sample+=channelSample;channelPower+=channelSample*channelSample}sample/=channels.length;fftInput[k]=sample;sum+=channelPower/channels.length;if(k&&((sample>=0)!==(previousSample>=0)))crossings++;previousSample=sample}const rms=Math.sqrt(sum/N);const spec=fftMagnitudes(fftInput);let totalE=0,sub=0,bass=0,lowMid=0,midFine=0,highMid=0,air=0,cent=0,flux=0,logMagnitude=0,cumulative=0,rolloff=0;const chromaPower=new Float64Array(12);for(let b=1;b<spec.length;b++){const hz=b*sr/N,v=spec[b],power=v*v;totalE+=v;cent+=hz*v;logMagnitude+=Math.log(v+1e-9);if(hz<60)sub+=power;else if(hz<150)bass+=power;else if(hz<500)lowMid+=power;else if(hz<2000)midFine+=power;else if(hz<6000)highMid+=power;else air+=power;if(hz>=65&&hz<=5000){const midi=Math.round(69+12*Math.log2(hz/440)),pitchClass=((midi%12)+12)%12;chromaPower[pitchClass]+=power}if(prev)flux+=Math.max(0,v-prev[b])}for(let b=1;b<spec.length;b++){cumulative+=spec[b];if(!rolloff&&cumulative>=totalE*.85)rolloff=b*sr/N}cent=totalE?cent/totalE:0;const chromaTotal=chromaPower.reduce((sum,value)=>sum+value,0),chroma=Array.from(chromaPower,value=>chromaTotal?value/chromaTotal:0);const norm=Math.max(1e-9,Math.sqrt(sub+bass+lowMid+midFine+highMid+air)),flatness=Math.exp(logMagnitude/(spec.length-1))/(totalE/(spec.length-1)+1e-9);const item={t:offset/sr,rms,low:Math.sqrt(sub+bass+lowMid)/norm,mid:Math.sqrt(midFine)/norm,high:Math.sqrt(highMid+air)/norm,sub:Math.sqrt(sub)/norm,bass:Math.sqrt(bass)/norm,lowMid:Math.sqrt(lowMid)/norm,highMid:Math.sqrt(highMid)/norm,air:Math.sqrt(air)/norm,centroid:cent,flux:prev?flux/(totalE+1e-9):0,flatness,rolloff:rolloff/(sr/2),zcr:crossings/(N-1),chroma};frames.push(item);prev=spec;rmsSum+=rms;rmsMin=Math.min(rmsMin,rms);rmsMax=Math.max(rmsMax,rms);if(item.flux>0)peaks.push(item.t)}
  progress(8+start/maxFrames*66,'Extracting acoustic features',`Processing frame ${end.toLocaleString()} of ${maxFrames.toLocaleString()}`,'RMS · spectrum · frequency bands');await yieldUI();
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
function renderResults(a){if($('fakeDropCandidateCount'))$('fakeDropCandidateCount').textContent=String(a.structure?.fakeDrops?.length||0);if(!Array.isArray(a.segments)||!a.segments.length)a.segments=[{start:0,end:a.duration,type:'main',label:'Full-track fallback · structure unavailable',confidence:.2,evidence:['结构分段引擎未返回有效区间；当前显示全曲连续兜底区间']}];$('tempo').textContent=a.bpm||'—';$('tempoConfidence').textContent=a.bpm?(a.tempoConfidence>=.55?'较明显的节奏周期':'节奏周期较弱'):'未检测到稳定节奏';$('tempo').title='基于起音强度自相关估计；置信程度 '+Math.round((a.tempoConfidence||0)*100)+'%。复杂切分与半拍/双倍速度可能造成歧义。';$('durationMetric').textContent=a.duration.toFixed(1);$('rms').textContent=a.avgRms.toFixed(3);$('dyn').textContent=a.dynamicRangeDb.toFixed(1);drawEnergy(a.frames);const t=$('timeline');t.innerHTML='';a.segments.forEach(s=>{const el=document.createElement('button');el.className='segment '+s.type;el.style.left=s.start/a.duration*100+'%';el.style.width=(s.end-s.start)/a.duration*100+'%';el.style.background=({intro:'#4776b8',build:'#6557b6',drop:'#a64760',break:'#287e79',energy:'#bd8742',outro:'#4776b8',main:'#46546d',fake_drop:'#e39a3b',fakeout_gap:'#8e7652'})[s.type];el.title=s.label+' · '+fmt(s.start)+'–'+fmt(s.end)+' · relative contrast '+Math.round(s.confidence*100)+'%';el.innerHTML='<span>'+s.label+'</span>';if(state.buffer)el.addEventListener('click',()=>{seekTo(s.start);audio.play().catch(()=>{})});else{el.disabled=true;el.title+=' · JSON 归档不包含原始音频'}t.appendChild(el)});ensureTimelinePlayhead();updatePlayheads();renderSegmentStyles(a);$('events').innerHTML='';const merged=[...(a.structure?.microEvents||[])].sort((x,y)=>x.time-y.time);if(!merged.length){$('events').textContent='暂无关键结构事件';}merged.slice(0,64).forEach(e=>{const row=document.createElement('div');row.className='event-row';const title=document.createElement('span');title.textContent=e.label||'Event candidate';const detail=document.createElement('span');detail.className='event-details';detail.textContent=['fake_drop_candidate','fake_drop_sequence_candidate'].includes(e.type)?fmt(e.teaseStart)+' tease → '+fmt(e.collapseTime)+' cut → '+fmt(e.realDropStart)+' real Drop · '+Math.round((e.confidence||0)*100)+'%':fmt(e.time)+' · '+Math.round((e.confidence||0)*100)+'%';row.append(title,detail);if(state.buffer)row.addEventListener('click',()=>{seekTo(e.time);audio.play().catch(()=>{})});$('events').appendChild(row)});$('results')?.classList.remove('hidden');$('aiBtn').disabled=false;if(typeof syncDeepSeekControls==='function')syncDeepSeekControls();$('addTrackBtn').disabled=false;$('downloadReportBtn').disabled=false}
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
   const a=state.analysis;const edm=window.EDMStructure.analyze(a,state.fakeDropSettings,state.fakeDropMode);a.structure=edm;a.segments=edm.segments||a.segments;
   if(window.SegmentStyle)a.segmentStyles=window.SegmentStyle.analyze(a.segments,a.structure,a);
   renderResults(a);$('fakeDropTuningStatus').textContent='已实时更新 · '+(edm.fakeDrops?.length||0)+' 个 Fake Drop 候选';
  }catch(error){$('fakeDropTuningStatus').textContent='预览失败：'+error.message}
 },90);
}
function resetFakeDropSettings(){state.fakeDropSettings={...DEFAULT_FAKE_DROP_SETTINGS};persistFakeDropSettings();renderFakeDropControls();scheduleFakeDropPreview();$('fakeDropTuningStatus').textContent='已恢复默认参数'}
function exportFakeDropSettings(){const payload={schema:'music-analyzer.fake-drop-settings',version:1,exportedAt:new Date().toISOString(),settings:{...state.fakeDropSettings}};const json=JSON.stringify(payload,null,2);if(navigator.clipboard?.writeText){navigator.clipboard.writeText(json).then(()=>$('fakeDropTuningStatus').textContent='JSON 已复制到剪贴板').catch(()=>download('fake-drop-settings.json',json,'application/json'))}else download('fake-drop-settings.json',json,'application/json')}
async function loadFile(file,options={}) {
 if(!file)return;
 if(window.SegmentGenreAI)window.SegmentGenreAI.cancel();
 const token=++state.loadToken;
 state.cancel=true;
 if(state.analysisPromise)await state.analysisPromise;
 if(token!==state.loadToken)return;
 state.cancel=false;state.file=file;state.buffer=null;state.analysis=null;state.libraryId=options.libraryId||null;if($('genreAiBtn'))$('genreAiBtn').disabled=true;
 resetAnalysisDisplay();$('engineState').textContent='载入中';status('正在载入音频…');
 $('fileName').textContent=file.name||'Untitled audio';$('fileDuration').textContent='Decoding…';$('fileSize').textContent=formatBytes(file.size);
 if(state.audioUrl)URL.revokeObjectURL(state.audioUrl);
 state.audioUrl=URL.createObjectURL(file);audio.src=state.audioUrl;
 $('playBtn').disabled=false;$('seek').disabled=false;$('analyzeBtn').disabled=true;$('addTrackBtn').disabled=true;$('aiBtn').disabled=true;
 let libraryWarning='';
 try {
  if(options.saveToLibrary&&window.AudioLibrary){
   try{const saved=await window.AudioLibrary.add(file);if(token!==state.loadToken)return;state.libraryId=saved.id;await refreshLibrary()}
   catch(error){libraryWarning='（未能保存到本地 Library：'+error.message+'）'}
  }
  if(token!==state.loadToken)return;
  state.buffer=await decode(file);if(token!==state.loadToken)return;
  $('fileDuration').textContent=fmt(state.buffer.duration);$('durationMetric').textContent=state.buffer.duration.toFixed(1);drawWave(state.buffer);
  $('analyzeBtn').disabled=false;$('engineState').textContent='自动分析中';status('音频已载入，正在自动解析…'+libraryWarning);
  await runAnalysis();if(token===state.loadToken&&libraryWarning)status($('generalStatus').textContent+' '+libraryWarning);
 } catch(error) {
  if(token!==state.loadToken)return;
  state.buffer=null;$('analyzeBtn').disabled=!state.file;$('engineState').textContent='解码失败';
  status('音频解码失败：'+error.message+'。你可以点击“开始分析”重试');
 }
}
async function runAnalysis() {
 if(state.analysisRunning)return state.analysisPromise;
 if(!state.file){status('请先上传音频或从 Library 载入音频');return}
 state.analysisRunning=true;const token=state.loadToken;
 const task=(async()=>{
  try {
   state.cancel=false;$('analyzeBtn').disabled=true;$('engineState').textContent='准备分析';ensureProgress();progress(2,'Preparing audio','Reading decoded audio buffer','Initializing');
   if(!state.buffer){state.buffer=await decode(state.file);if(token!==state.loadToken)return;$('fileDuration').textContent=fmt(state.buffer.duration);$('durationMetric').textContent=state.buffer.duration.toFixed(1);drawWave(state.buffer)}
   if(!state.buffer)throw Error('音频尚未成功解码，请重新选择文件');
   $('engineState').textContent='分析中';await yieldUI();const a=await analyze(state.buffer);if(token!==state.loadToken)return;if(state.cancel)throw Error('Analysis cancelled.');
   let structureWarning='';
   if(window.EDMStructure){
    try {
     const edm=window.EDMStructure.analyze(a,state.fakeDropSettings,state.fakeDropMode);a.structure=edm;
     if(Array.isArray(edm.segments)&&edm.segments.length)a.segments=edm.segments;
     else{a.segments=[{start:0,end:a.duration,type:'main',label:'Full-track fallback · no section boundaries',confidence:.2,evidence:['结构引擎未返回有效分段']}];structureWarning='结构引擎未返回有效分段，已显示全曲兜底区间'}
     if(edm.diagnostics?.fakeDropError)structureWarning='Fake Drop 细分暂不可用，已保留全曲连续分段';
    } catch(error) {
     a.segments=[{start:0,end:a.duration,type:'main',label:'Full-track fallback · structure error',confidence:.2,evidence:['结构分析异常：'+error.message]}];a.structure={microEvents:[],fakeDrops:[],diagnostics:{continuous:true,coverage:a.duration,duration:a.duration,error:error.message}};structureWarning='结构分析出现异常，已保留全曲连续显示：'+error.message
    }
   } else {
    a.segments=[{start:0,end:a.duration,type:'main',label:'Full-track fallback · engine unavailable',confidence:.2,evidence:['EDM structure engine 未加载']}];a.structure={microEvents:[],fakeDrops:[],diagnostics:{continuous:true,coverage:a.duration,duration:a.duration}};structureWarning='结构分析模块未加载，已显示全曲兜底区间'
   }
   if(token!==state.loadToken)return;
   if(window.SegmentStyle){progress(97,'Building segment style profiles','Comparing each section against the full-track acoustic baseline','Segment style analysis');a.segmentStyles=window.SegmentStyle.analyze(a.segments,a.structure,a)}
   state.analysis=a;renderResults(a);syncDeveloperControls();progress(100,'Analysis complete','Your local feature extraction is ready','Complete');
   $('engineState').textContent=structureWarning?'分析完成 · 分段降级':'分析完成';status('分析完成 · '+a.frameCount.toLocaleString()+' frames processed'+(structureWarning?' · '+structureWarning:''));
   $('downloadReportBtn').disabled=false;
   if(state.libraryId&&window.AudioLibrary)window.AudioLibrary.update(state.libraryId,{duration:a.duration,bpm:a.bpm,segmentCount:a.segments.length,analyzedAt:Date.now()}).then(refreshLibrary).catch(()=>{});
   await new Promise(resolve=>setTimeout(resolve,500));if(token===state.loadToken)hideProgress();
  } catch(error) {
   if(token===state.loadToken){hideProgress();status(error.message==='Analysis cancelled.'?'分析已取消':'分析失败：'+error.message);$('engineState').textContent=state.buffer?'等待分析':'解码失败'}
  }
 })();
 state.analysisPromise=task;
 try{await task}finally{state.analysisRunning=false;state.analysisPromise=null;if(token===state.loadToken)$('analyzeBtn').disabled=!state.file}
}
function download(name,data,type){const blob=new Blob([data],{type}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
$('chooseBtn').addEventListener('click',()=>fileInput.click());$('openLibraryBtn').addEventListener('click',openLibrary);$('closeLibraryBtn').addEventListener('click',closeLibrary);$('libraryDialog').addEventListener('click',event=>{if(event.target===$('libraryDialog'))closeLibrary()});$('libraryDialog').addEventListener('close',()=>{$('libraryDialog').classList.add('hidden')});$('clearLibraryBtn').addEventListener('click',async()=>{if(!window.confirm('确定删除 Library 中的全部音频文件？此操作无法撤销。'))return;try{await window.AudioLibrary.clear();if(state.libraryId)state.libraryId=null;await refreshLibrary();status('本地 Library 已清空')}catch(error){status('清空 Library 失败：'+error.message)}});drop.addEventListener('click',e=>{if(e.target.closest('button'))return;fileInput.click()});fileInput.addEventListener('change',e=>{const file=e.target.files[0];if(file)loadFile(file,{saveToLibrary:true});fileInput.value=''});['dragenter','dragover'].forEach(n=>drop.addEventListener(n,e=>{e.preventDefault();drop.classList.add('drag')}));['dragleave','drop'].forEach(n=>drop.addEventListener(n,e=>{e.preventDefault();drop.classList.remove('drag')}));drop.addEventListener('drop',e=>{const file=e.dataTransfer.files[0];if(file)loadFile(file,{saveToLibrary:true})});$('analyzeBtn').addEventListener('click',runAnalysis);
$('playBtn').addEventListener('click',()=>{if(audio.paused)audio.play().catch(error=>status('无法播放此音频：'+error.message));else audio.pause()});audio.addEventListener('play',()=>$('playBtn').textContent='Ⅱ');audio.addEventListener('pause',()=>$('playBtn').textContent='▶');audio.addEventListener('timeupdate',()=>{if(audio.duration){$('seek').value=audio.currentTime/audio.duration*1000;$('clock').textContent=fmt(audio.currentTime)+' / '+fmt(audio.duration)}updatePlayheads()});audio.addEventListener('seeked',updatePlayheads);audio.addEventListener('loadedmetadata',updatePlayheads);$('seek').addEventListener('input',()=>{if(audio.duration)seekTo(audio.value/1000*audio.duration)});
$('clearBtn').addEventListener('click',async()=>{state.loadToken++;state.cancel=true;if(state.analysisPromise)await state.analysisPromise;audio.pause();audio.removeAttribute('src');audio.load();if(state.audioUrl)URL.revokeObjectURL(state.audioUrl);state.audioUrl=null;state.file=null;state.buffer=null;state.analysis=null;state.libraryId=null;state.cancel=false;if($('genreAiBtn'))$('genreAiBtn').disabled=true;fileInput.value='';$('fileName').textContent='尚未载入音频';$('fileDuration').textContent='';$('fileSize').textContent='';$('analyzeBtn').disabled=true;$('playBtn').disabled=true;$('seek').disabled=true;$('clock').textContent='00:00 / 00:00';$('engineState').textContent='等待音频';resetAnalysisDisplay();status('已清空当前音频')});
$('exportBtn').addEventListener('click',()=>{if(!state.analysis)return status('请先分析音频');download('music-analysis.json',JSON.stringify({file:state.file?.name,raw_features:{...state.analysis,frames:state.analysis.frames.slice(0,2000)},detected_events:state.analysis.events,semantic_candidates:state.analysis.segments,fake_drop_events:state.analysis.structure?.fakeDrops||[],drop_evolution:state.analysis.structure?.dropEvolution||null,fake_drop_settings:{...state.fakeDropSettings},segment_style_analysis:state.analysis.segmentStyles||null,segment_genre_ai:state.analysis.genreAI||null},null,2),'application/json')});
$('importBtn').addEventListener('click',()=> $('jsonFile').click());$('jsonFile').addEventListener('change',async e=>{
 const file=e.target.files?.[0];if(!file)return;
 const token=++state.loadToken;state.cancel=true;if(state.analysisPromise)await state.analysisPromise;
 try {
  const imported=JSON.parse(await file.text()),raw=imported?.raw_features;
  if(token!==state.loadToken)return;
  if(!raw||!Number.isFinite(Number(raw.duration))||!Number.isFinite(Number(raw.avgRms))||!Number.isFinite(Number(raw.dynamicRangeDb))||!Array.isArray(raw.segments)||!Array.isArray(raw.frames))throw Error('文件格式不正确，或不是 Music Analyzer 导出的分析 JSON');
  if(!raw.segments.length)throw Error('文件中没有可显示的结构分段');
  const analysis={...raw,events:Array.isArray(imported.detected_events)?imported.detected_events:(Array.isArray(raw.events)?raw.events:[]),segments:Array.isArray(imported.semantic_candidates)&&imported.semantic_candidates.length?imported.semantic_candidates:raw.segments};
  analysis.structure={...(raw.structure||{}),fakeDrops:Array.isArray(imported.fake_drop_events)?imported.fake_drop_events:(raw.structure?.fakeDrops||[]),dropEvolution:imported.drop_evolution||raw.structure?.dropEvolution||null};
  analysis.segmentStyles=imported.segment_style_analysis||raw.segmentStyles||null;analysis.genreAI=imported.segment_genre_ai||null;
  audio.pause();audio.removeAttribute('src');audio.load();if(state.audioUrl)URL.revokeObjectURL(state.audioUrl);state.audioUrl=null;
  state.file={name:imported.file||file.name.replace(/\.json$/i,'')};state.buffer=null;state.analysis=analysis;state.libraryId=null;state.cancel=false;
  $('fileName').textContent=state.file.name+' · JSON 归档';$('fileDuration').textContent=fmt(analysis.duration);$('fileSize').textContent='分析归档';
  $('playBtn').disabled=true;$('seek').disabled=true;$('clock').textContent='— / '+fmt(analysis.duration);$('analyzeBtn').disabled=true;
  renderResults(analysis);if($('genreAiBtn'))$('genreAiBtn').disabled=true;if(analysis.genreAI)renderGenreAIResults(analysis.genreAI);$('engineState').textContent='已导入分析结果';hideProgress();
  status('分析结果已导入。可以查看分段、事件、导出报告或生成 AI 解读；JSON 不包含原始音频，因此不能播放或重新分析');
 } catch(err) {if(token===state.loadToken)status('JSON 导入失败：'+err.message)}
 finally {e.target.value='';if(token===state.loadToken)state.cancel=false}
});
$('addTrackBtn').addEventListener('click',()=>{if(!state.analysis)return;state.tracks.push({name:state.file.name,bpm:state.analysis.bpm,rms:state.analysis.avgRms,dyn:state.analysis.dynamicRangeDb,onsetDensity:state.analysis.onsetDensity});$('tracklist').innerHTML=state.tracks.map(x=>'<div class="track-row"><span>'+x.name.replace(/[&<>"]/g,'')+'</span><span>'+x.bpm+' BPM</span></div>').join('');$('compareBtn').disabled=state.tracks.length<2});
$('compareBtn').addEventListener('click',()=>{$('compareReport').textContent=JSON.stringify(state.tracks,null,2)+'\n\nCompare the measured descriptors above; a semantic synthesis model can be connected in a later version.'});
$('downloadReportBtn').addEventListener('click',()=>{if(state.analysis)download('analysis-report.txt',JSON.stringify({file:state.file.name,summary:{bpm:state.analysis.bpm,duration:state.analysis.duration,averageRms:state.analysis.avgRms,dynamicRangeDb:state.analysis.dynamicRangeDb,onsetDensity:state.analysis.onsetDensity},candidates:state.analysis.segments,fakeDrops:state.analysis.structure?.fakeDrops||[],dropEvolution:state.analysis.structure?.dropEvolution||null,fakeDropSettings:{...state.fakeDropSettings},segmentStyles:state.analysis.segmentStyles||null},null,2),'text/plain')});
const OUTPUT_LANGUAGE_KEY='musicAnalyzer.deepseekOutputLanguage.v1';
const CUSTOM_OUTPUT_LANGUAGE_KEY='musicAnalyzer.deepseekCustomOutputLanguage.v1';
const outputLanguageSelect=$('outputLanguage'),customOutputLanguageInput=$('customOutputLanguage');
try{
 const savedLanguage=localStorage.getItem(OUTPUT_LANGUAGE_KEY);
 if(savedLanguage&&['en','zh','custom'].includes(savedLanguage))outputLanguageSelect.value=savedLanguage;
 const savedCustomLanguage=localStorage.getItem(CUSTOM_OUTPUT_LANGUAGE_KEY);
 if(savedCustomLanguage)customOutputLanguageInput.value=savedCustomLanguage;
}catch(_){}
const syncCustomOutputLanguage=()=>{
 const isCustom=outputLanguageSelect.value==='custom';
 customOutputLanguageInput.hidden=!isCustom;
 customOutputLanguageInput.setAttribute('aria-hidden',String(!isCustom));
};
outputLanguageSelect.addEventListener('change',()=>{
 syncCustomOutputLanguage();
 try{localStorage.setItem(OUTPUT_LANGUAGE_KEY,outputLanguageSelect.value)}catch(_){}
});
customOutputLanguageInput.addEventListener('input',()=>{
 try{localStorage.setItem(CUSTOM_OUTPUT_LANGUAGE_KEY,customOutputLanguageInput.value)}catch(_){}
});
syncCustomOutputLanguage();
const DEEPSEEK_KEY_STORAGE='musicAnalyzer.deepseekApiKey.v1';
let deepSeekAbortController=null;
const apiKeyInput=$('apiKey'),apiKeyStatus=$('apiKeyStatus');
try{const savedKey=localStorage.getItem(DEEPSEEK_KEY_STORAGE);if(savedKey){apiKeyInput.value=savedKey;apiKeyStatus.textContent='已从此设备恢复上次保存的 Key'}}catch(_){apiKeyStatus.textContent='浏览器存储不可用，本次输入不会跨会话保存'}
apiKeyInput.addEventListener('input',()=>{
 const key=apiKeyInput.value.trim();
 try{if(key){localStorage.setItem(DEEPSEEK_KEY_STORAGE,key);apiKeyStatus.textContent='Key 已保存在此设备'}else{localStorage.removeItem(DEEPSEEK_KEY_STORAGE);apiKeyStatus.textContent='未保存 API Key'}}catch(_){apiKeyStatus.textContent='无法保存：浏览器存储不可用'}
});
$('clearApiKeyBtn').addEventListener('click',()=>{
 apiKeyInput.value='';
 try{localStorage.removeItem(DEEPSEEK_KEY_STORAGE);apiKeyStatus.textContent='已清除本机保存的 Key'}catch(_){apiKeyStatus.textContent='无法访问浏览器存储'}
});
$('aiBtn').addEventListener('click',async()=>{
 const key=apiKeyInput.value.trim();
 if(!key)return $('aiStatus').textContent='请先填写 DeepSeek API Key';
 if(!state.analysis)return;
 const selectedOutputLanguage=outputLanguageSelect.value==='custom'?customOutputLanguageInput.value.trim():(outputLanguageSelect.value==='zh'?'Simplified Chinese':'English');
 if(outputLanguageSelect.value==='custom'&&!selectedOutputLanguage){
  $('aiStatus').textContent='请填写自定义输出语言';
  customOutputLanguageInput.focus();
  return;
 }
 const languageInstruction='\\n\\nOUTPUT LANGUAGE REQUIREMENT: Write the entire analysis report in '+selectedOutputLanguage+'. This is mandatory. Do not mix languages except for standard music-production terms, genre names, technical abbreviations, track/section labels where appropriate, and proper nouns. Keep timestamps and numeric values unchanged.';
 try{localStorage.setItem(DEEPSEEK_KEY_STORAGE,key);apiKeyStatus.textContent='Key 已保存在此设备'}catch(_){}
 deepSeekAbortController=new AbortController();
 $('aiBtn').disabled=true;$('aiStatus').textContent='正在连接 DeepSeek…';
 $('aiReport').textContent='正在等待模型输出…';
 try{
  const payload={duration:state.analysis.duration,bpm:state.analysis.bpm,avgRms:state.analysis.avgRms,dynamicRangeDb:state.analysis.dynamicRangeDb,onsetDensity:state.analysis.onsetDensity,segments:state.analysis.segments,segment_style_profiles:state.analysis.segmentStyles?.segments||[],structure_boundaries:state.analysis.structure?.boundaries||[],segmentation_diagnostics:state.analysis.structure?.diagnostics||{},structure_events:state.analysis.structure?.microEvents||[],fake_drop_events:state.analysis.structure?.fakeDrops||[],drop_evolution:{entries:state.analysis.structure?.dropEvolution?.entries||[],fakeout_sequences:state.analysis.structure?.dropEvolution?.fakeouts||[],diagnostics:state.analysis.structure?.dropEvolution?.diagnostics||{}},events:state.analysis.events.slice(0,60)};
  const res=await fetch('https://api.deepseek.com/chat/completions',{
   method:'POST',
   headers:{'Content-Type':'application/json','Authorization':'Bearer '+key},
   signal:deepSeekAbortController.signal,
   body:JSON.stringify({model:$('model').value,temperature:.3,stream:true,messages:[
    {role:'system',content:'You are an electronic dance music arrangement analyst. Focus first on accurate time-based segmentation: Intro, Build-up, Pre-drop, Drop, Drop A/B or mid-drop switch, Breakdown, Bridge, Outro. Use supplied multi-feature interval evidence (RMS, Sub-bass, Bass, low-mid, mid, high-mid, air, spectral centroid, flux, flatness, rolloff and zero-crossing rate). Treat Foote-style self-similarity boundaries as candidate evidence; verify full-track coverage and do not invent boundaries from a beat grid. Also use energy trend, phrase alignment and within-Drop spectral changes. Distinguish measured facts from hypotheses. Never equate loudness alone with a Drop. A Drop hypothesis should be supported by multiple cues; a Build-up should show sustained rising tension/activity; a Breakdown should show a meaningful energy/texture release. For fake drops, distinguish a short drop-like tease followed by a clear energy/low-end pullback and a later sustained full-bass return from an ordinary pre-drop break. Use supplied fake_drop_events as candidate evidence, but do not call every brief energy dip a fakeout. Distinguish a filtered/partial tease, a short mini-drop that is cut off, and a two-stage real drop where bass stays present and the groove continues developing. Do not invent exact sound-design techniques, instruments, genre or section labels unsupported by the data. Analyze every supplied segment_style_profile independently: describe its low-end balance, brightness, spectral texture and motion; compare it with the rest of this track; and explicitly say when chroma, harmony or a trained genre model is missing. Treat descriptive acoustic tags as evidence, not proof of Riddim, Color Bass or Melodic Dubstep. Return a concise timecoded table with start/end, best label, confidence (low/medium/high), supporting evidence and uncertainty; then identify likely phrase/transition points and explain any ambiguous boundaries. Treat this browser DSP output as candidate evidence, not ground truth.'+languageInstruction},
    {role:'user',content:'Analyze this electronic track. Focus: '+$('focus').value+'\nMeasured data and heuristic candidates:\n'+JSON.stringify(payload)}
   ]})
  });
  if(!res.ok){let detail='';try{detail=(await res.text()).slice(0,500)}catch(_){}throw Error('HTTP '+res.status+(detail?' — '+detail:''))}
  if(!res.body)throw Error('浏览器未提供流式响应，请更新浏览器后重试');
  const reader=res.body.getReader(),decoder=new TextDecoder();
  let buffer='',report='',received=false,done=false;
  while(!done){
   const chunk=await reader.read();done=chunk.done;
   buffer+=decoder.decode(chunk.value||new Uint8Array(),{stream:!done});
   const events=buffer.split(/\r?\n/);buffer=events.pop()||'';
   for(const line of events){
    if(!line.startsWith('data:'))continue;
    const raw=line.slice(5).trim();if(!raw||raw==='[DONE]')continue;
    let packet;try{packet=JSON.parse(raw)}catch(_){continue}
    const delta=packet.choices?.[0]?.delta?.content;
    if(typeof delta==='string'&&delta){
     report+=delta;received=true;$('aiReport').textContent=report;
     $('aiStatus').textContent='DeepSeek 正在流式生成报告…';
    }
    if(packet.choices?.[0]?.finish_reason)done=true;
   }
  }
  if(!received)throw Error('模型没有返回可显示的正文内容');
  $('aiStatus').textContent='报告生成完成';
 }catch(e){if(e.name==='AbortError'){$('aiStatus').textContent='DeepSeek 分析已取消'}else{$('aiStatus').textContent='请求失败：'+e.message;if(!$('aiReport').textContent||$('aiReport').textContent==='正在等待模型输出…')$('aiReport').textContent='暂未生成报告'}}
 finally{deepSeekAbortController=null;syncDeepSeekControls()}
});
ensureProgress();setupPlayheads();updatePlayheads();renderFakeDropControls();$('downloadReportBtn').disabled=true;
const settingsDialog=$('settingsDialog');
let settingsReturnFocus=null,settingsPreviousOverflow='';
function closeSettings(){
 if(!settingsDialog.classList.contains('is-open'))return;
 settingsDialog.classList.remove('is-open');
 settingsDialog.setAttribute('aria-hidden','true');
 document.body.style.overflow=settingsPreviousOverflow;
 if(settingsReturnFocus?.isConnected)settingsReturnFocus.focus();
}
function openSettings(){
 settingsReturnFocus=document.activeElement;
 settingsPreviousOverflow=document.body.style.overflow;
 settingsDialog.classList.add('is-open');
 settingsDialog.setAttribute('aria-hidden','false');
 document.body.style.overflow='hidden';
 $('closeSettingsBtn').focus();
}
const themePreferenceSelect=$('themePreference');
const THEME_PREFERENCE_KEY='ma-theme-preference';
function applyThemePreference(preference,save=false){
 const selected=['system','light','dark'].includes(preference)?preference:'system';
 let resolved=selected;
 if(selected==='system')resolved=window.matchMedia?.('(prefers-color-scheme: dark)').matches?'dark':'light';
 document.documentElement.dataset.theme=resolved;
 document.documentElement.dataset.themePreference=selected;
 if(themePreferenceSelect)themePreferenceSelect.value=selected;
 const themeColor=document.querySelector('meta[name="theme-color"]');
 if(themeColor)themeColor.content=resolved==='dark'?'#171615':'#f5f3ee';
 if(save){try{localStorage.setItem(THEME_PREFERENCE_KEY,selected)}catch(_){}}
}
let savedThemePreference='system';
try{savedThemePreference=localStorage.getItem(THEME_PREFERENCE_KEY)||'system'}catch(_){}
applyThemePreference(savedThemePreference);
themePreferenceSelect?.addEventListener('change',()=>applyThemePreference(themePreferenceSelect.value,true));
const systemThemeQuery=window.matchMedia?.('(prefers-color-scheme: dark)');
systemThemeQuery?.addEventListener?.('change',()=>{if((document.documentElement.dataset.themePreference||'system')==='system')applyThemePreference('system')});
$('settingsBtn').addEventListener('click',openSettings);
$('closeSettingsBtn').addEventListener('click',closeSettings);
settingsDialog.addEventListener('click',event=>{if(event.target===settingsDialog)closeSettings()});
settingsDialog.addEventListener('keydown',event=>{
 if(event.key!=='Tab')return;
 const focusable=[...settingsDialog.querySelectorAll('button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[href],[tabindex]:not([tabindex="-1"])')].filter(node=>node.getClientRects().length>0&&node.getAttribute('aria-hidden')!=='true');
 if(!focusable.length){event.preventDefault();settingsDialog.focus();return}
 const first=focusable[0],last=focusable[focusable.length-1];
 if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus()}
 else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus()}
});
document.addEventListener('keydown',event=>{if(event.key==='Escape'&&settingsDialog.classList.contains('is-open'))closeSettings()});
const developerToggle=$('developerModeToggle'),developerDetails=$('fakeDropDevDetails');
const fakeDropModeSelect=$('fakeDropModeSelect'),tuningOption=$('fakeDropTuningOption');
const tuningToggle=$('fakeDropTuningToggle'),tuningDetails=$('fakeDropTuningDetails');
const genreAiEnabledToggle=$('genreAiEnabledToggle'),genreAiPanel=$('genreAiPanel');
const multiTrackCompareToggle=$('multiTrackCompareToggle'),multiTrackComparePanel=$('multiTrackComparePanel');
const analysisBoundaryToggle=$('analysisBoundaryToggle'),analysisBoundaryPanel=$('analysisBoundaryPanel');
const segmentStyleToggle=$('segmentStyleToggle'),segmentStylePanel=$('segmentStylePanel');
const deepseekEnabledToggle=$('deepseekEnabledToggle'),deepseekPanel=$('deepseekPanel');
try{developerToggle.checked=localStorage.getItem(DEVELOPER_MODE_KEY)==='true';fakeDropModeSelect.value=state.fakeDropMode;tuningToggle.checked=localStorage.getItem(FAKE_DROP_TUNING_VISIBLE_KEY)==='true'}catch(_){}
genreAiEnabledToggle.checked=false;
deepseekEnabledToggle.checked=false;
multiTrackCompareToggle.checked=false;
analysisBoundaryToggle.checked=false;
segmentStyleToggle.checked=false;
function cancelDeepSeekAnalysis(){
 if(deepSeekAbortController)deepSeekAbortController.abort();
}
function syncDeepSeekControls(){
 const enabled=developerToggle.checked&&deepseekEnabledToggle.checked;
 deepseekPanel.hidden=!enabled;
 const button=$('aiBtn');
 if(button)button.disabled=!enabled||!state.analysis||!!deepSeekAbortController;
}
function cancelExperimentalLocalAI(){
 if(window.SegmentGenreAI)window.SegmentGenreAI.cancel();
 if($('genreAiStatus'))$('genreAiStatus').textContent='本地 AI 风格识别已关闭。';
}
function syncDeveloperControls(){
 const developerEnabled=developerToggle.checked;
 developerDetails.hidden=!developerEnabled;
 if(!developerEnabled){multiTrackCompareToggle.checked=false;analysisBoundaryToggle.checked=false;segmentStyleToggle.checked=false}
 multiTrackComparePanel.hidden=!(developerEnabled&&multiTrackCompareToggle.checked);
 analysisBoundaryPanel.hidden=!(developerEnabled&&analysisBoundaryToggle.checked);
 segmentStylePanel.hidden=!(developerEnabled&&segmentStyleToggle.checked);
 const legacyExperimentalEnabled=(()=>{try{return localStorage.getItem(EXPERIMENTAL_FAKE_DROP_KEY)==='true'}catch(_){return false}})();
 const showFakeDropTuning=developerEnabled&&state.fakeDropMode==='legacy'&&legacyExperimentalEnabled;
 tuningOption.hidden=!showFakeDropTuning;
 tuningDetails.hidden=!showFakeDropTuning||!tuningToggle.checked;
 if(tuningDetails.hidden)tuningDetails.open=false;
 if(!developerEnabled&&genreAiEnabledToggle.checked){
  genreAiEnabledToggle.checked=false;
  cancelExperimentalLocalAI();
 }
 if(!developerEnabled&&deepseekEnabledToggle.checked){
  deepseekEnabledToggle.checked=false;
  cancelDeepSeekAnalysis();
 }
 syncDeepSeekControls();
 const genreAiVisible=developerEnabled&&genreAiEnabledToggle.checked;
 genreAiPanel.hidden=!genreAiVisible;
 const aiButton=$('genreAiBtn');
 if(aiButton)aiButton.disabled=!genreAiVisible||!(state.buffer&&state.analysis?.segments?.length);
}
function rebuildStructureForDeveloperMode(){
 if(!state.analysis?.frames?.length)return;
 try{
  const edm=window.EDMStructure.analyze(state.analysis,state.fakeDropSettings,state.fakeDropMode);
  state.analysis.structure=edm;
  state.analysis.segments=edm.segments||state.analysis.segments;
  if(window.SegmentStyle)state.analysis.segmentStyles=window.SegmentStyle.analyze(state.analysis.segments,edm,state.analysis);
  renderResults(state.analysis);
 }catch(error){status('切换开发者分析模式失败：'+error.message)}
}
syncDeveloperControls();
developerToggle.addEventListener('change',()=>{
 try{localStorage.setItem(DEVELOPER_MODE_KEY,String(developerToggle.checked))}catch(_){}
 syncDeveloperControls();
 rebuildStructureForDeveloperMode();
});
multiTrackCompareToggle.addEventListener('change',syncDeveloperControls);
analysisBoundaryToggle.addEventListener('change',syncDeveloperControls);
segmentStyleToggle.addEventListener('change',syncDeveloperControls);
genreAiEnabledToggle.addEventListener('change',()=>{
 if(!genreAiEnabledToggle.checked)cancelExperimentalLocalAI();
 syncDeveloperControls();
});
deepseekEnabledToggle.addEventListener('change',()=>{
 if(!deepseekEnabledToggle.checked)cancelDeepSeekAnalysis();
 syncDeepSeekControls();
});
fakeDropModeSelect.addEventListener('change',()=>{const next=fakeDropModeSelect.value;state.fakeDropMode=['off','legacy','low-end-contrast'].includes(next)?next:'legacy';try{localStorage.setItem(FAKE_DROP_MODE_KEY,state.fakeDropMode)}catch(_){}syncDeveloperControls();rebuildStructureForDeveloperMode()});
tuningToggle.addEventListener('change',()=>{try{localStorage.setItem(FAKE_DROP_TUNING_VISIBLE_KEY,String(tuningToggle.checked))}catch(_){}syncDeveloperControls()});
audio.addEventListener('error',()=>{if(state.file&&audio.error)status('音频播放器暂时无法播放此文件（代码 '+audio.error.code+'），仍可尝试本地分析')});

function renderGenreAIResults(report){
 const host=$('genreAiResults');if(!host)return;host.innerHTML='';
 if(!report?.results?.length){host.textContent='暂无 AI 识别结果';return}
 report.results.forEach(item=>{
  const card=document.createElement('article');card.className='genre-ai-result';
  const head=document.createElement('div');head.className='genre-ai-result-head';
  const title=document.createElement('strong');title.textContent=(item.segmentType==='energy'?'Energy':'Drop')+' · Part '+item.index+' · '+fmt(item.start)+'–'+fmt(item.end);
  const stateLabel=document.createElement('span');stateLabel.className='genre-ai-state';stateLabel.textContent=item.status==='complete'?'已完成':item.status==='skipped'?'证据不足':'失败';
  head.append(title,stateLabel);card.appendChild(head);
  if(item.status==='complete'){
   const genre=document.createElement('h3');genre.className='genre-ai-primary';genre.textContent=item.primaryGenre;card.appendChild(genre);
   const scoreList=document.createElement('div');scoreList.className='genre-ai-score-list';
   (item.topGenres||[]).slice(0,5).forEach(tag=>{
    const row=document.createElement('div');row.className='genre-ai-score-row';
    const name=document.createElement('span');name.textContent=tag.label;
    const score=document.createElement('strong');score.textContent=(tag.score*100).toFixed(1);
    row.append(name,score);scoreList.appendChild(row);
   });
   if(scoreList.childElementCount){const heading=document.createElement('p');heading.className='genre-ai-subheading';heading.textContent='Top model tags · score';card.append(heading,scoreList)}
   if(item.electronicStyles?.length){
    const sub=document.createElement('div');sub.className='genre-ai-tags';
    item.electronicStyles.forEach(tag=>{const pill=document.createElement('span');pill.textContent=tag.label+' '+(tag.score*100).toFixed(1);sub.appendChild(pill)});
    const heading=document.createElement('p');heading.className='genre-ai-subheading';heading.textContent='Electronic style candidates';card.append(heading,sub);
   }
   const note=document.createElement('p');note.className='genre-ai-muted';note.textContent=item.note||'模型分数不是校准概率。';card.appendChild(note);
   const review=document.createElement('p');review.className='genre-ai-muted';review.textContent=item.needsReview?'建议人工复核 · '+item.patchCount+' 个模型窗口':'模型窗口 '+item.patchCount+' 个';card.appendChild(review);
  }else{const error=document.createElement('p');error.textContent=item.error||'未完成';card.appendChild(error)}
  host.appendChild(card);
 });
}
function buildGenreAiDebugBundle(){
 const audio=$('audio'),analysis=state.analysis,report=analysis?.genreAI;
 return{schemaVersion:1,product:'Music Audio Analyzer',feature:'Segment Genre AI',exportedAt:new Date().toISOString(),
 environment:{userAgent:navigator.userAgent,language:navigator.language,languages:navigator.languages,platform:navigator.platform,online:navigator.onLine,hardwareConcurrency:navigator.hardwareConcurrency||null,deviceMemory:navigator.deviceMemory||null,screen:{width:screen.width,height:screen.height,pixelRatio:devicePixelRatio},viewport:{width:innerWidth,height:innerHeight},secureContext:isSecureContext},
 page:{url:location.origin+location.pathname,visibility:document.visibilityState,readyState:document.readyState},
 audio:{loaded:!!state.buffer,duration:state.buffer?.duration||null,sampleRate:state.buffer?.sampleRate||null,channels:state.buffer?.numberOfChannels||null,decodedLength:state.buffer?.length||null,playerError:audio?.error?{code:audio.error.code,message:audio.error.message||null}:null},
 segmentation:{count:analysis?.segments?.length||0,segments:(analysis?.segments||[]).map((s,i)=>({index:i+1,start:s.start,end:s.end,duration:Number(s.end)-Number(s.start),type:s.type||s.label||null}))},
 classifier:{status:$('genreAiStatus')?.textContent||'',buttonDisabled:$('genreAiBtn')?.disabled??null,report:report?{version:report.version,provider:report.provider,model:report.model,execution:report.execution,diagnostics:report.diagnostics,results:report.results?.map(r=>({index:r.index,start:r.start,end:r.end,status:r.status,error:r.error||null,primaryGenre:r.primaryGenre||null,patchCount:r.patchCount||null,frameCount:r.frameCount||null,backend:r.backend||null}))}:null},logs:genreAiDebugLog.slice()};
}
async function copyGenreAiDebugBundle(){
 const status=$('genreAiDebugStatus'),payload=JSON.stringify(buildGenreAiDebugBundle(),null,2);
 try{if(navigator.clipboard?.writeText&&isSecureContext)await navigator.clipboard.writeText(payload);else{const area=document.createElement('textarea');area.value=payload;area.setAttribute('readonly','');area.style.position='fixed';area.style.opacity='0';document.body.appendChild(area);area.select();const ok=document.execCommand('copy');area.remove();if(!ok)throw Error('浏览器拒绝复制，请检查剪贴板权限')}
 status.textContent='已复制调试信息，可直接粘贴给 ChatGPT。';genreAiDebug('debug_bundle_copied',{logCount:genreAiDebugLog.length,bundleBytes:new Blob([payload]).size});
 }catch(error){status.textContent='复制失败：'+(error.message||String(error));genreAiDebug('debug_bundle_copy_failed',{message:error.message||String(error)})}
}
$('copyGenreAiDebugBtn')?.addEventListener('click',copyGenreAiDebugBundle);
const genreAiButton=$('genreAiBtn');
if(genreAiButton){
 const statusNode=$('genreAiStatus');
 genreAiButton.disabled=!(state.buffer&&state.analysis?.segments?.length);
 if(state.analysis?.genreAI)renderGenreAIResults(state.analysis.genreAI);
 genreAiButton.addEventListener('click',async()=>{
  const targetSegments=state.analysis.segments.filter(segment=>segment&&['drop','energy'].includes(String(segment.type||'').toLowerCase()));
  genreAiDebug('classification_started',{segmentCount:state.analysis.segments.length,targetSegmentCount:targetSegments.length,audioDuration:state.buffer.duration,sampleRate:state.buffer.sampleRate,channels:state.buffer.numberOfChannels});
  if(!window.SegmentGenreAI){statusNode.textContent='本地 AI 模块未加载，请刷新页面重试';return}
  if(!state.buffer||!state.analysis?.segments?.length){statusNode.textContent='请先载入并分析原始音频';return}
  genreAiButton.disabled=true;statusNode.textContent='正在初始化本地模型…';$('engineState').textContent='本地 AI 分类中';
  try{
   const report=await window.SegmentGenreAI.analyze({
    buffer:state.buffer,segments:state.analysis.segments,
    onResult:(result,results)=>{
     const completed=results.filter(item=>item.status==='complete').length;
     const failed=results.filter(item=>item.status==='error').length;
     state.analysis.genreAI={version:'discogs-effnet-browser-1.0',provider:'MTG Essentia.js / Discogs-EffNet',
      model:'MTG Discogs-EffNet · 400 styles',execution:'browser-local',generatedAt:new Date().toISOString(),
      results,diagnostics:{total:targetSegments.length,completed,failed,skipped:state.analysis.segments.length-targetSegments.length,
       note:'Only Drop and High Energy segments are classified.'}};
     renderGenreAIResults(state.analysis.genreAI);
     statusNode.textContent='已完成 '+results.length+' / '+targetSegments.length+' 个目标片段 · 成功 '+completed+' · 失败 '+failed+'；结果已逐段显示';
     genreAiDebug('segment_result_streamed',{segmentIndex:result.index,segmentType:result.segmentType,status:result.status,visibleResults:results.length});
    },
    onProgress:event=>{
     if(event.phase==='loading')statusNode.textContent=event.message||'正在加载本地模型…';
     else if(event.phase==='empty')statusNode.textContent=event.message;
     else if(event.phase==='segment')statusNode.textContent='正在识别第 '+(event.index+1)+' / '+event.total+' 个目标片段 · '+fmt(event.segment.start)+'–'+fmt(event.segment.end);
     else if(event.phase==='inference')statusNode.textContent='第 '+(event.index+1)+' / '+event.total+' 个目标片段 · 正在运行模型…';
    }
   });
   state.analysis.genreAI=report;genreAiDebug('classification_completed',{diagnostics:report.diagnostics,backend:report.results?.find(x=>x.backend)?.backend});renderGenreAIResults(report);
   statusNode.textContent=report.diagnostics.total===0
    ?'没有检测到 Drop 或 High Energy 片段；其他结构段落已按要求跳过。'
    :'本地识别完成：成功 '+report.diagnostics.completed+' 个目标片段，失败 '+report.diagnostics.failed+' 个；其他结构段落已跳过，原始分段边界未修改。';
  }catch(error){
   genreAiDebug('classification_failed',{name:error.name,message:error.message,stack:error.stack||null});
   statusNode.textContent=error.name==='AbortError'?'本地 AI 分类已取消':'本地 AI 分类失败：'+error.message;
  }finally{
   genreAiButton.disabled=!(developerToggle.checked&&genreAiEnabledToggle.checked&&state.buffer&&state.analysis?.segments?.length);
   $('engineState').textContent=state.analysis?'分析完成':'等待音频';
  }
 });
}
refreshLibrary();
})();
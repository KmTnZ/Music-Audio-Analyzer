(()=>{'use strict';
const $=id=>document.getElementById(id);
const state={file:null,buffer:null,analysis:null,tracks:[],cancel:false,progress:null};
const audio=$('audio'),fileInput=$('audioFile'),drop=$('dropzone');
const fmt=s=>{if(!Number.isFinite(s))return'—';const m=Math.floor(s/60),sec=Math.floor(s%60);return String(m).padStart(2,'0')+':'+String(sec).padStart(2,'0')};
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
function status(msg){$('generalStatus').textContent=msg}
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
 const sr=buffer.sampleRate,dur=buffer.duration,ch=buffer.getChannelData(0),N=2048,hop=1024,total=Math.max(1,Math.floor((ch.length-N)/hop)),frames=[];let prev=null,peaks=[],rmsSum=0,rmsMin=1,rmsMax=0;
 const maxFrames=Math.min(total,30000),batch=80;
 for(let start=0;start<maxFrames;start+=batch){
  if(state.cancel)throw Error('Analysis cancelled.');
  const end=Math.min(maxFrames,start+batch);
  for(let f=start;f<end;f++){const offset=f*hop;let sum=0;for(let k=0;k<N;k++){const v=ch[offset+k]||0;sum+=v*v}const rms=Math.sqrt(sum/N);const spec=fftMagnitudes(ch.subarray(offset,Math.min(offset+N,ch.length)));let totalE=0,low=0,mid=0,high=0,cent=0,flux=0;for(let b=1;b<spec.length;b++){const hz=b*sr/N,v=spec[b];totalE+=v;cent+=hz*v;if(hz<250)low+=v*v;else if(hz<2500)mid+=v*v;else high+=v*v;if(prev)flux+=Math.max(0,v-prev[b])}cent=totalE?cent/totalE:0;const norm=Math.max(1e-9,Math.sqrt(low+mid+high));const item={t:offset/sr,rms,low:Math.sqrt(low)/norm,mid:Math.sqrt(mid)/norm,high:Math.sqrt(high)/norm,centroid:cent,flux:prev?flux/(totalE+1e-9):0};frames.push(item);prev=spec;rmsSum+=rms;rmsMin=Math.min(rmsMin,rms);rmsMax=Math.max(rmsMax,rms);if(item.flux>0)peaks.push(item.t)}
  progress(8+start/maxFrames*66,'Extracting acoustic features',`Processing frame ${end.toLocaleString()} of ${maxFrames.toLocaleString()}`,'RMS · spectrum · frequency bands');await yieldUI();
 }
 progress(78,'Estimating tempo and events','Finding onset intervals and rhythmic repetition','Rhythm analysis');await yieldUI();
 const fluxValues=frames.map(f=>f.flux),ordered=[...fluxValues].sort((a,b)=>a-b),median=ordered[Math.floor(ordered.length*.5)]||0,mad=[...fluxValues].map(v=>Math.abs(v-median)).sort((a,b)=>a-b)[Math.floor(ordered.length*.5)]||0;
 const threshold=median+Math.max(2.2*mad,(ordered[Math.floor(ordered.length*.7)]||0)*.12),onsets=[];let lastOnset=-Infinity;
 for(let i=2;i<frames.length-2;i++){const v=frames[i].flux;if(v>threshold&&v>frames[i-1].flux&&v>=frames[i+1].flux&&frames[i].t-lastOnset>=.10){onsets.push(frames[i].t);lastOnset=frames[i].t}}
 const tempoResult=estimateTempo(fluxValues,sr/hop),bpm=tempoResult.bpm;
 progress(88,'Building arrangement candidates','Grouping energy changes into possible sections','Structure estimation');await yieldUI();
 const win=Math.max(1,Math.floor(frames.length/240)),segments=[];
 for(let i=0;i<frames.length;i+=win){const slice=frames.slice(i,i+win);segments.push({t:slice[0].t,rms:slice.reduce((a,x)=>a+x.rms,0)/slice.length,low:slice.reduce((a,x)=>a+x.low,0)/slice.length,high:slice.reduce((a,x)=>a+x.high,0)/slice.length,flux:slice.reduce((a,x)=>a+x.flux,0)/slice.length})}
 const smooth=segments.map((x,i)=>{const part=segments.slice(Math.max(0,i-2),Math.min(segments.length,i+3));return part.reduce((a,y)=>a+y.rms,0)/part.length});
 const sorted=[...smooth].sort((a,b)=>a-b),q25=sorted[Math.floor(sorted.length*.25)]||0,q50=sorted[Math.floor(sorted.length*.5)]||0,q75=sorted[Math.floor(sorted.length*.75)]||0,q90=sorted[Math.floor(sorted.length*.9)]||0,spread=Math.max(1e-8,q90-q25),stepSeconds=win*hop/sr,candidates=[];
 function addRuns(predicate,type,label,kind){
  let i=0;while(i<smooth.length){if(!predicate(smooth[i])){i++;continue}const begin=i;while(i+1<smooth.length&&predicate(smooth[i+1]))i++;const finish=i+1;
   if(finish-begin>=2){const avg=smooth.slice(begin,finish).reduce((a,v)=>a+v,0)/(finish-begin),contrast=kind==='high'?(avg-q50)/spread:(q50-avg)/spread;let name=label;if(begin*stepSeconds<dur*.1&&kind==='low')name='Intro / low-energy opening candidate';else if((dur-(finish*stepSeconds))<dur*.1&&kind==='low')name='Outro / low-energy ending candidate';
    candidates.push({label:name,start:segments[begin].t,end:Math.min(dur,segments[finish-1].t+stepSeconds),confidence:clamp(.35+contrast*.45,.25,.85),type});
   }i++;
  }
 }
 addRuns(v=>v>=q75,'drop','High-energy / possible drop','high');
 addRuns(v=>v<=q25,'break','Low-energy / possible breakdown','low');
 const slopes=smooth.map((v,i)=>i?Math.abs(v-smooth[i-1]):0),slopeSorted=[...slopes].sort((a,b)=>a-b),slopeCut=slopeSorted[Math.floor(slopeSorted.length*.92)]||Infinity;
 let transitionStart=-1;for(let i=1;i<slopes.length;i++){if(slopes[i]>=slopeCut){if(transitionStart<0)transitionStart=i}else if(transitionStart>=0){if(i-transitionStart>=1)candidates.push({label:'Energy transition candidate',start:segments[transitionStart].t,end:Math.min(dur,segments[i-1].t+stepSeconds),confidence:clamp(slopes.slice(transitionStart,i).reduce((a,v)=>a+v,0)/Math.max(1,i-transitionStart)/spread,.25,.8),type:'build'});transitionStart=-1}}
 if(transitionStart>=0)candidates.push({label:'Energy transition candidate',start:segments[transitionStart].t,end:Math.min(dur,segments.at(-1).t+stepSeconds),confidence:.35,type:'build'});
 candidates.sort((a,b)=>a.start-b.start);
 progress(96,'Preparing visualizations','Rendering waveform, energy profile and timeline','Finalizing');await yieldUI();
 const rmsAvg=rmsSum/maxFrames,dynamic=20*Math.log10((rmsMax+1e-9)/(rmsMin+1e-9));
 return {duration:dur,sampleRate:sr,frameCount:maxFrames,avgRms:rmsAvg,dynamicRangeDb:dynamic,bpm:Math.round(bpm),tempoConfidence:tempoResult.confidence,onsetCount:onsets.length,onsetDensity:onsets.length/dur,frames,segments: candidates,events:onsets.slice(0,250).map(t=>({time:t,type:'onset_candidate',confidence:.45}))};
}
function renderResults(a){$('tempo').textContent=a.bpm||'—';$('tempoConfidence').textContent=a.bpm?(a.tempoConfidence>=.55?'较明显的节奏周期':'节奏周期较弱'):'未检测到稳定节奏';$('tempo').title='基于起音强度自相关估计；置信程度 '+Math.round((a.tempoConfidence||0)*100)+'%。复杂切分与半拍/双倍速度可能造成歧义。';$('durationMetric').textContent=a.duration.toFixed(1);$('rms').textContent=a.avgRms.toFixed(3);$('dyn').textContent=a.dynamicRangeDb.toFixed(1);drawEnergy(a.frames);const t=$('timeline');t.innerHTML='';a.segments.forEach(s=>{const el=document.createElement('button');el.className='segment '+s.type;el.style.left=s.start/a.duration*100+'%';el.style.width=(s.end-s.start)/a.duration*100+'%';el.style.background=({intro:'#4776b8',build:'#6557b6',drop:'#a64760',break:'#287e79',outro:'#4776b8'})[s.type];el.title=s.label+' · '+fmt(s.start)+'–'+fmt(s.end)+' · relative contrast '+Math.round(s.confidence*100)+'%';el.innerHTML='<span>'+s.label+'</span>';el.addEventListener('click',()=>{seekTo(s.start);audio.play().catch(()=>{})});t.appendChild(el)});ensureTimelinePlayhead();updatePlayheads();$('events').innerHTML='';const merged=[...(a.structure?.microEvents||[]),...a.events.slice(0,18).map(e=>({...e,label:'Onset candidate',confidence:e.confidence||.35}))].sort((x,y)=>x.time-y.time);merged.slice(0,32).forEach(e=>{const row=document.createElement('div');row.className='event-row';const title=document.createElement('span');title.textContent=e.label||'Event candidate';const detail=document.createElement('span');detail.className='event-details';detail.textContent=fmt(e.time)+' · '+Math.round((e.confidence||0)*100)+'%';row.append(title,detail);row.addEventListener('click',()=>{seekTo(e.time);audio.play().catch(()=>{})});$('events').appendChild(row)});$('results')?.classList.remove('hidden');$('aiBtn').disabled=false;$('addTrackBtn').disabled=false;$('downloadReportBtn').disabled=false}
async function loadFile(file){if(!file)return;state.file=file;state.analysis=null;$('fileName').textContent=file.name;$('fileDuration').textContent='Decoding…';$('fileSize').textContent=(file.size/1048576).toFixed(2)+' MB';audio.src=URL.createObjectURL(file);$('playBtn').disabled=false;$('seek').disabled=false;$('analyzeBtn').disabled=true;$('addTrackBtn').disabled=true;$('aiBtn').disabled=true;try{state.buffer=await decode(file);$('fileDuration').textContent=fmt(state.buffer.duration);$('durationMetric').textContent=state.buffer.duration.toFixed(1);drawWave(state.buffer);$('analyzeBtn').disabled=false;$('engineState').textContent='音频已载入';status('音频已就绪，可以开始分析')}catch(e){status('音频解码失败：'+e.message);$('engineState').textContent='解码失败'}}
async function runAnalysis(){if(!state.buffer)return;state.cancel=false;$('analyzeBtn').disabled=true;$('engineState').textContent='分析中';ensureProgress();progress(2,'Preparing audio','Reading decoded audio buffer','Initializing');try{await yieldUI();const a=await analyze(state.buffer);if(state.cancel)throw Error('Analysis cancelled.');if(window.EDMStructure){const edm=window.EDMStructure.analyze(a);a.segments=edm.segments;a.structure=edm;}state.analysis=a;renderResults(a);progress(100,'Analysis complete','Your local feature extraction is ready','Complete');$('engineState').textContent='分析完成';status('分析完成 · '+a.frameCount.toLocaleString()+' frames processed');await new Promise(r=>setTimeout(r,650));hideProgress()}catch(e){hideProgress();status(e.message==='Analysis cancelled.'?'分析已取消':'分析失败：'+e.message);$('engineState').textContent='等待分析'}finally{$('analyzeBtn').disabled=!state.buffer}}
function download(name,data,type){const blob=new Blob([data],{type}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
$('chooseBtn').addEventListener('click',()=>fileInput.click());drop.addEventListener('click',e=>{if(e.target.closest('button'))return;fileInput.click()});drop.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();fileInput.click()}});fileInput.addEventListener('change',e=>loadFile(e.target.files[0]));['dragenter','dragover'].forEach(n=>drop.addEventListener(n,e=>{e.preventDefault();drop.classList.add('drag')}));['dragleave','drop'].forEach(n=>drop.addEventListener(n,e=>{e.preventDefault();drop.classList.remove('drag')}));drop.addEventListener('drop',e=>loadFile(e.dataTransfer.files[0]));$('analyzeBtn').addEventListener('click',runAnalysis);
$('playBtn').addEventListener('click',()=>{if(audio.paused)audio.play();else audio.pause()});audio.addEventListener('play',()=>$('playBtn').textContent='Ⅱ');audio.addEventListener('pause',()=>$('playBtn').textContent='▶');audio.addEventListener('timeupdate',()=>{if(audio.duration){$('seek').value=audio.currentTime/audio.duration*1000;$('clock').textContent=fmt(audio.currentTime)+' / '+fmt(audio.duration)}updatePlayheads()});audio.addEventListener('seeked',updatePlayheads);audio.addEventListener('loadedmetadata',updatePlayheads);$('seek').addEventListener('input',()=>{if(audio.duration)seekTo(audio.value/1000*audio.duration)});
$('clearBtn').addEventListener('click',()=>{audio.pause();audio.removeAttribute('src');audio.load();state.file=null;state.buffer=null;state.analysis=null;fileInput.value='';$('fileName').textContent='尚未载入音频';$('fileDuration').textContent='';$('fileSize').textContent='';$('analyzeBtn').disabled=true;$('playBtn').disabled=true;$('seek').disabled=true;$('engineState').textContent='等待音频';status('已清空当前音频')});
$('exportBtn').addEventListener('click',()=>{if(!state.analysis)return status('请先分析音频');download('music-analysis.json',JSON.stringify({file:state.file?.name,raw_features:{...state.analysis,frames:state.analysis.frames.slice(0,2000)},detected_events:state.analysis.events,semantic_candidates:state.analysis.segments},null,2),'application/json')});
$('importBtn').addEventListener('click',()=> $('jsonFile').click());$('jsonFile').addEventListener('change',async e=>{try{const j=JSON.parse(await e.target.files[0].text());status('JSON 已读取。导入结果用于查看/归档，不能替代原始音频重新计算。')}catch(err){status('JSON 导入失败：'+err.message)}});
$('addTrackBtn').addEventListener('click',()=>{if(!state.analysis)return;state.tracks.push({name:state.file.name,bpm:state.analysis.bpm,rms:state.analysis.avgRms,dyn:state.analysis.dynamicRangeDb,onsetDensity:state.analysis.onsetDensity});$('tracklist').innerHTML=state.tracks.map(x=>'<div class="track-row"><span>'+x.name.replace(/[&<>"]/g,'')+'</span><span>'+x.bpm+' BPM</span></div>').join('');$('compareBtn').disabled=state.tracks.length<2});
$('compareBtn').addEventListener('click',()=>{$('compareReport').textContent=JSON.stringify(state.tracks,null,2)+'\n\nCompare the measured descriptors above; a semantic synthesis model can be connected in a later version.'});
$('downloadReportBtn').addEventListener('click',()=>{if(state.analysis)download('analysis-report.txt',JSON.stringify({file:state.file.name,summary:{bpm:state.analysis.bpm,duration:state.analysis.duration,averageRms:state.analysis.avgRms,dynamicRangeDb:state.analysis.dynamicRangeDb,onsetDensity:state.analysis.onsetDensity},candidates:state.analysis.segments},null,2),'text/plain')});
$('aiBtn').addEventListener('click',async()=>{const key=$('apiKey').value.trim();if(!key)return $('aiStatus').textContent='请先填写 DeepSeek API Key';if(!state.analysis)return;$('aiBtn').disabled=true;$('aiStatus').textContent='正在请求 DeepSeek…';try{const payload={duration:state.analysis.duration,bpm:state.analysis.bpm,avgRms:state.analysis.avgRms,dynamicRangeDb:state.analysis.dynamicRangeDb,onsetDensity:state.analysis.onsetDensity,segments:state.analysis.segments,structure_events:state.analysis.structure?.microEvents||[],events:state.analysis.events.slice(0,60)};const res=await fetch('https://api.deepseek.com/chat/completions',{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+key},body:JSON.stringify({model:$('model').value,temperature:.3,messages:[{role:'system',content:'You are an electronic dance music arrangement analyst. Focus first on accurate time-based segmentation: Intro, Build-up, Pre-drop, Drop, Drop A/B or mid-drop switch, Breakdown, Bridge, Outro. Use supplied multi-feature interval evidence (relative RMS, low/mid/high band balance, spectral activity, energy trend, novelty boundary strength, beat-grid alignment and within-Drop band-shift candidates). Distinguish measured facts from hypotheses. Never equate loudness alone with a Drop. A Drop hypothesis should be supported by multiple cues; a Build-up should show sustained rising tension/activity; a Breakdown should show a meaningful energy/texture release. Do not invent exact sound-design techniques, instruments, genre or section labels unsupported by the data. Return a concise timecoded table with start/end, best label, confidence (low/medium/high), supporting evidence and uncertainty; then identify likely phrase/transition points and explain any ambiguous boundaries. Treat this browser DSP output as candidate evidence, not ground truth.'},{role:'user',content:'Analyze this electronic track. Focus: '+$('focus').value+'\nMeasured data and heuristic candidates:\n'+JSON.stringify(payload)}]})});if(!res.ok)throw Error('HTTP '+res.status+' — browser CORS or API configuration may block this request');const data=await res.json();$('aiReport').textContent=data.choices?.[0]?.message?.content||'No report returned';$('aiStatus').textContent='报告已生成'}catch(e){$('aiStatus').textContent='请求失败：'+e.message}finally{$('aiBtn').disabled=false}});
ensureProgress();setupPlayheads();updatePlayheads();
})();
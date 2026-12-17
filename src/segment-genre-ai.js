(() => {
'use strict';
const SAMPLE_RATE=16000,MIN_SECONDS=1.5,MAX_SECONDS=240,WORKER_PATH='./src/segment-genre-worker.js?v=wasm-exports-shim-1';
const MODEL_ID='MTG Discogs-EffNet · 400 styles';
let worker=null,ready=null,pending=new Map(),nextId=1,activeRun=0;
function getWorker(){
 if(worker)return worker;
 window.MusicAnalyzerDiagnostics?.log('worker_created',{url:WORKER_PATH});
 worker=new Worker(WORKER_PATH);
 worker.onmessage=event=>{
  const d=event.data||{};
  if(d.type==='ready'){if(ready){ready.resolve(d);ready=null}return}
  if(d.type==='status'){window.MusicAnalyzerDiagnostics?.log('worker_status',d);if(ready?.onStatus)ready.onStatus(d);for(const p of pending.values())p.onProgress?.({phase:d.stage,message:d.message});return}
  if(d.type==='debug'){window.MusicAnalyzerDiagnostics?.log(d.event||'worker_debug',d.details||{});return}
  if(d.type==='fatal'){window.MusicAnalyzerDiagnostics?.log('worker_fatal',{error:d.error||'模型初始化失败'});const e=new Error(d.error||'模型初始化失败');if(ready){ready.reject(e);ready=null}for(const [id,p]of pending){p.reject(e);pending.delete(id)}return}
  if(d.type==='patch-progress'){const p=pending.get(d.requestId);p?.onProgress?.({phase:'inference',done:d.done,total:d.total});return}
  if(d.type==='result'||d.type==='cancelled'){
   const p=pending.get(d.requestId);if(!p)return;pending.delete(d.requestId);
   if(d.type==='cancelled')p.reject(new DOMException('分类已取消','AbortError'));
   else if(d.error)p.reject(new Error(d.error));else p.resolve(d);
  }
 };
 worker.onerror=e=>{
  window.MusicAnalyzerDiagnostics?.log('worker_error',{message:e.message||null,filename:e.filename||null,lineno:e.lineno||null,colno:e.colno||null});
  const error=new Error(e.message||'本地模型 Worker 发生错误');
  if(ready){ready.reject(error);ready=null}
  for(const [id,p]of pending){p.reject(error);pending.delete(id)}
 };
 return worker;
}
function loadModel(onStatus){
 window.MusicAnalyzerDiagnostics?.log('model_initialization_requested',{workerPath:WORKER_PATH});
 const w=getWorker();
 if(ready){if(onStatus)ready.onStatus=onStatus;return ready.promise}
 let resolve,reject;
 const promise=new Promise((a,b)=>{resolve=a;reject=b});
 ready={promise,resolve,reject,onStatus};
 w.postMessage({type:'init'});
 return promise;
}
async function extractSegment(buffer,start,end){
 window.MusicAnalyzerDiagnostics?.log('segment_extraction_started',{start,end,sourceSampleRate:buffer.sampleRate,sourceChannels:buffer.numberOfChannels});
 const rate=buffer.sampleRate;
 const first=Math.max(0,Math.min(buffer.length,Math.floor(start*rate)));
 const last=Math.max(first,Math.min(buffer.length,Math.ceil(end*rate)));
 const length=last-first;
 if(!length)throw new Error('分段没有可用音频样本');
 const duration=length/rate;
 if(duration<MIN_SECONDS)throw new Error('片段短于 '+MIN_SECONDS+' 秒，模型证据不足');
 if(duration>MAX_SECONDS)throw new Error('片段超过 '+MAX_SECONDS+' 秒的单次处理上限');
 const Offline=window.OfflineAudioContext||window.webkitOfflineAudioContext;
 if(!Offline)throw new Error('当前浏览器不支持 OfflineAudioContext');
 const context=new Offline(1,Math.ceil(duration*SAMPLE_RATE),SAMPLE_RATE);
 const mono=context.createBuffer(1,length,rate),data=mono.getChannelData(0);
 const channels=Array.from({length:buffer.numberOfChannels||1},(_,i)=>buffer.getChannelData(i));
 for(let i=0;i<length;i++){let sum=0;for(const channel of channels)sum+=channel[first+i]||0;data[i]=sum/channels.length}
 const source=context.createBufferSource();source.buffer=mono;source.connect(context.destination);source.start(0);
 const rendered=await context.startRendering();
 const output=new Float32Array(rendered.getChannelData(0));window.MusicAnalyzerDiagnostics?.log('segment_extraction_completed',{start,end,duration,sampleCount:output.length,targetSampleRate:SAMPLE_RATE});return output;
}
function summarize(scores,duration,patchCount,frameCount,backend,index,segment){
 const labels=window.SegmentGenreLabels||[];
 const ranked=Array.from(scores,(score,i)=>({label:labels[i]||('Class '+(i+1)),score:Number(score)||0})).sort((a,b)=>b.score-a.score);
 const top=ranked.slice(0,6);
 const electronic=ranked.filter(x=>x.label.startsWith('Electronic---')).slice(0,6);
 const primary=top[0]&&top[0].score>=.08?top[0]:null;
 const margin=top.length>1?top[0].score-top[1].score:0;
 return{
  index:index+1,start:Number(segment.start),end:Number(segment.end),duration,status:'complete',
  primaryGenre:primary?primary.label.replace('---',' · '):'Unknown / insufficient evidence',
  topGenres:top.map(x=>({label:x.label.replace('---',' · '),score:x.score})),
  electronicStyles:electronic.map(x=>({label:x.label.replace('Electronic---',''),score:x.score})),
  maxScore:top[0]?.score??0,margin,patchCount,frameCount,backend,
  needsReview:duration<5||!primary||margin<.025,
  note:'模型分数是多标签模型的激活值，不是经过校准的概率。Discogs taxonomy 不包含 Riddim、Tearout、Color Bass 等全部细分流派。'
 };
}
async function analyze({buffer,segments,onProgress,onResult}){
 if(!buffer||!Array.isArray(segments)||!segments.length)throw new Error('缺少音频或有效分段');
 const eligible=segments.map((segment,sourceIndex)=>({segment,sourceIndex}))
  .filter(({segment})=>segment&&['drop','energy'].includes(String(segment.type||'').toLowerCase()));
 if(!eligible.length){
  const report={version:'discogs-effnet-browser-1.0',provider:'MTG Essentia.js / Discogs-EffNet',
   model:MODEL_ID,execution:'browser-local',generatedAt:new Date().toISOString(),results:[],
   diagnostics:{total:0,completed:0,failed:0,skipped:segments.length,note:'No Drop or High Energy segments were found; other structural sections were excluded.'}};
  onProgress?.({phase:'empty',message:'没有检测到可供 AI 分类的 Drop 或 High Energy 片段。'});
  return report;
 }
 const run=++activeRun,w=getWorker();
 onProgress?.({phase:'loading',message:'首次使用需下载约 45.5 MB 模型权重；之后可使用浏览器缓存。'});
 await loadModel(d=>onProgress?.({phase:'loading',message:d.message}));
 if(run!==activeRun)throw new DOMException('分类已取消','AbortError');
 const results=[];
 for(let index=0;index<eligible.length;index++){
  if(run!==activeRun)throw new DOMException('分类已取消','AbortError');
  const {segment,sourceIndex}=eligible[index];
  window.MusicAnalyzerDiagnostics?.log('segment_classification_started',{index:index+1,sourceIndex:sourceIndex+1,total:eligible.length,type:segment.type,start:segment.start,end:segment.end});
  onProgress?.({phase:'segment',index,total:eligible.length,segment,message:'正在提取第 '+(index+1)+' / '+eligible.length+' 个目标片段…'});
  try{
   const samples=await extractSegment(buffer,Number(segment.start),Number(segment.end));
   const requestId=nextId++;
   const response=await new Promise((resolve,reject)=>{
    pending.set(requestId,{resolve,reject,onProgress:event=>{
     if(run===activeRun)onProgress?.({...event,index,total:segments.length,segment});
    }});
    w.postMessage({type:'classify',requestId,samples,duration:Number(segment.end)-Number(segment.start)},[samples.buffer]);
   });
   if(run!==activeRun)throw new DOMException('分类已取消','AbortError');
   const result=summarize(response.scores,response.duration,response.patchCount,response.frameCount,response.backend,sourceIndex,segment);
   result.segmentType=segment.type;
   results.push(result);
   window.MusicAnalyzerDiagnostics?.log('segment_classification_completed',{index:index+1,sourceIndex:sourceIndex+1,type:segment.type,backend:response.backend,patchCount:response.patchCount,frameCount:response.frameCount});
  }catch(error){
   if(error.name==='AbortError')throw error;
   results.push({index:sourceIndex+1,start:segment.start,end:segment.end,segmentType:segment.type,status:'error',error:error.message||String(error)});
   window.MusicAnalyzerDiagnostics?.log('segment_classification_failed',{index:index+1,sourceIndex:sourceIndex+1,type:segment.type,start:segment.start,end:segment.end,name:error.name,message:error.message||String(error),stack:error.stack||null});
  }
  const latest=results[results.length-1];
  onResult?.(latest,results.slice());
  onProgress?.({phase:'finished',index,total:eligible.length,segment,result:latest,results:results.slice()});
 }
 return{
  version:'discogs-effnet-browser-1.0',provider:'MTG Essentia.js / Discogs-EffNet',
  model:MODEL_ID,execution:'browser-local',generatedAt:new Date().toISOString(),results,
  diagnostics:{total:eligible.length,completed:results.filter(x=>x.status==='complete').length,failed:results.filter(x=>x.status==='error').length,skipped:segments.length-eligible.length,note:'Only Drop and High Energy segments are classified. Other structural sections are excluded; original segment boundaries are unchanged; model activations are not calibrated probabilities.'}
 };
}
function cancel(){activeRun++;window.MusicAnalyzerDiagnostics?.log('classification_cancelled',{activeRun});if(worker)worker.postMessage({type:'cancel'})}
window.SegmentGenreAI={analyze,loadModel,cancel};
})();
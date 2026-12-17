'use strict';
const TFJS_URL='https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@3.11.0/dist/tf.min.js';
const WASM_URL='https://cdn.jsdelivr.net/npm/essentia.js@0.1.3/dist/essentia-wasm.umd.js';
const ESSENTIA_MODEL_URL='https://cdn.jsdelivr.net/npm/essentia.js@0.1.3/dist/essentia.js-model.umd.js';
const MODEL_URL='https://cdn.jsdelivr.net/gh/MTG/essentia.js@819c00e8f034dc709e3d330ed8ac9ed37dfdb767/examples/demos/discogs-autotagging/views/src/audio/model-tfjs/model.json';
let model=null,extractor=null,loading=null,generation=0,classifyQueue=Promise.resolve();
async function loadRuntime(){
 if(self.tf&&self.EssentiaModel&&self.Module&&self.SegmentGenreLabels)return;
 importScripts(TFJS_URL,WASM_URL,ESSENTIA_MODEL_URL,'./genre-ai-labels.js');
 if(!self.tf||!self.EssentiaModel||!self.Module||!Array.isArray(self.SegmentGenreLabels))throw new Error('音乐模型运行库未能完整加载');
}
async function initialize(){
 if(model&&extractor)return;
 if(loading)return loading;
 loading=(async()=>{
  self.postMessage({type:'status',stage:'runtime',message:'正在加载浏览器端推理运行库…'});
  await loadRuntime();
  try{await tf.setBackend('webgl')}catch(_){}
  await tf.ready();
  self.postMessage({type:'status',stage:'model',message:'正在下载并加载 Discogs-EffNet 400 类模型（首次约 45.5 MB）…'});
  model=new EssentiaModel.TensorflowMusiCNN(tf,MODEL_URL,true);
  await model.initialize();
  extractor=new EssentiaModel.EssentiaTFInputExtractor(Module,'musicnn',false);
  self.postMessage({type:'ready',backend:tf.getBackend(),labelCount:self.SegmentGenreLabels.length});
 })();
 try{await loading}catch(error){loading=null;model=null;extractor=null;throw error}
}
function meanPredictions(rows){
 const out=new Float32Array(400);let count=0;
 for(const row of rows){if(!row||row.length!==400)continue;for(let i=0;i<400;i++)out[i]+=Number(row[i])||0;count++}
 if(!count)throw new Error('模型没有返回有效的 400 类预测结果');
 for(let i=0;i<400;i++)out[i]/=count;
 return out;
}
async function classify(samples,duration,requestId,token){
 await initialize();if(token!==generation)return{cancelled:true};
 if(!(samples instanceof Float32Array)||samples.length<4096)throw new Error('片段过短，无法提取可靠的音乐特征');
 self.postMessage({type:'status',requestId,stage:'features',message:'正在提取音乐频谱特征…'});
 const featureSet=extractor.computeFrameWise(samples,256),frames=featureSet.melSpectrum;
 if(!Array.isArray(frames)||frames.length<3)throw new Error('片段可用音频帧不足');
 const outputs=[],patchSize=128,patchHop=64;
 for(let start=0;start<frames.length;start+=patchHop){
  if(token!==generation)return{cancelled:true};
  const patch=frames.slice(start,start+patchSize);
  if(patch.length<48&&outputs.length)break;
  const input={melSpectrum:patch,frameSize:patch.length,patchSize,melBandsSize:96};
  const prediction=await model.predict(input,true);
  if(Array.isArray(prediction)){
   if(prediction.length&&(Array.isArray(prediction[0])||ArrayBuffer.isView(prediction[0])))outputs.push(...prediction);
   else outputs.push(prediction);
  }
  self.postMessage({type:'patch-progress',requestId,done:Math.min(start+patchSize,frames.length),total:frames.length});
 }
 if(token!==generation)return{cancelled:true};
 return{scores:Array.from(meanPredictions(outputs)),patchCount:outputs.length,frameCount:frames.length,duration,backend:tf.getBackend()};
}
self.onmessage=async event=>{
 const m=event.data||{};
 if(m.type==='cancel'){generation++;return}
 if(m.type==='init'){try{await initialize()}catch(error){self.postMessage({type:'fatal',error:error.message||String(error)})}return}
 if(m.type==='classify'){
  const token=++generation;
  classifyQueue=classifyQueue.then(async()=>{
   try{const result=await classify(m.samples,m.duration,m.requestId,token);self.postMessage({type:result.cancelled?'cancelled':'result',requestId:m.requestId,...result})}
   catch(error){self.postMessage({type:'result',requestId:m.requestId,error:error.message||String(error)})}
  });
 }
};
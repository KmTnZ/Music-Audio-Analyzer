'use strict';
const TFJS_URL='https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@3.11.0/dist/tf.min.js';
const WASM_URL='https://cdn.jsdelivr.net/npm/essentia.js@0.1.3/dist/essentia-wasm.web.min.js';
const ESSENTIA_MODEL_URL='https://cdn.jsdelivr.net/npm/essentia.js@0.1.3/dist/essentia.js-model.umd.js';
const MODEL_URL='https://cdn.jsdelivr.net/gh/MTG/essentia.js@819c00e8f034dc709e3d330ed8ac9ed37dfdb767/examples/demos/discogs-autotagging/views/src/audio/model-tfjs/model.json';
let model=null,extractor=null,loading=null,generation=0,classifyQueue=Promise.resolve();
function debug(event,details={}){try{self.postMessage({type:'debug',event,details:{...details,at:new Date().toISOString()}})}catch(_){}}
function loadExternalScript(name,urls,isReady){
 if(isReady()){debug('runtime_dependency_already_loaded',{name});return;}
 debug('runtime_dependency_loading',{name,urls});
 const failures=[];
 for(const url of urls){
  try{
   importScripts(url);
   if(isReady()){debug('runtime_dependency_loaded',{name,url});return url;}
   failures.push(url+'（脚本已执行，但未注册预期模块）');debug('runtime_dependency_invalid',{name,url});
  }catch(error){
   failures.push(url+'（'+(error&&error.message?error.message:String(error))+'）');debug('runtime_dependency_failed',{name,url,message:error?.message||String(error)});
  }
 }
 debug('runtime_dependency_exhausted',{name,failures});throw new Error(name+'加载失败。已尝试多个 CDN：'+failures.join('；')+'。请检查当前网络是否能访问公共 CDN，然后重试。');
}
async function loadRuntime(){debug('runtime_loading_started',{userAgent:self.navigator?.userAgent||null,online:self.navigator?.onLine??null});
 if(self.tf&&self.EssentiaModel&&self.Module&&Array.isArray(self.SegmentGenreLabels))return;
 self.postMessage({type:'status',stage:'runtime',message:'正在加载推理运行库（自动尝试备用 CDN）…'});
 loadExternalScript('TensorFlow.js',[
  TFJS_URL,
  'https://unpkg.com/@tensorflow/tfjs@3.11.0/dist/tf.min.js'
 ],()=>!!(self.tf&&typeof self.tf.ready==='function'));
 const wasmScriptUrl=loadExternalScript('Essentia WASM',[
  WASM_URL,
  'https://unpkg.com/essentia.js@0.1.3/dist/essentia-wasm.web.min.js',
  'https://fastly.jsdelivr.net/npm/essentia.js@0.1.3/dist/essentia-wasm.web.min.js'
 ],()=>typeof self.EssentiaWASM==='function');
 loadExternalScript('Essentia 模型接口',[
  ESSENTIA_MODEL_URL,
  'https://unpkg.com/essentia.js@0.1.3/dist/essentia.js-model.umd.js',
  'https://fastly.jsdelivr.net/npm/essentia.js@0.1.3/dist/essentia.js-model.umd.js'
 ],()=>!!(self.EssentiaModel&&self.EssentiaModel.TensorflowMusiCNN));
 if(!Array.isArray(self.SegmentGenreLabels))importScripts('./genre-ai-labels.js');
 if(!self.tf||!self.EssentiaModel||typeof self.EssentiaWASM!=='function'||!Array.isArray(self.SegmentGenreLabels))throw new Error('音乐模型运行库未能完整加载：缺少 TensorFlow.js、Essentia WASM、EssentiaModel 或 400 类标签表');
 debug('runtime_dependencies_ready',{wasmScriptUrl,tfVersion:self.tf?.version?.tfjs||null,hasEssentiaModel:!!self.EssentiaModel,labels:self.SegmentGenreLabels.length});return wasmScriptUrl;
}
async function initialize(){
 if(model&&extractor)return;
 if(loading)return loading;
 loading=(async()=>{
  self.postMessage({type:'status',stage:'runtime',message:'正在加载浏览器端推理运行库…'});
  debug('wasm_factory_initialization_started');const wasmScriptUrl=await loadRuntime();
  if(!self.Module){
   self.postMessage({type:'status',stage:'runtime',message:'正在初始化 Essentia WebAssembly…'});
   self.Module=await self.EssentiaWASM({locateFile:path=>new URL(path,wasmScriptUrl).href});debug('wasm_factory_initialized',{wasmScriptUrl,hasVectorToArray:typeof self.Module?.vectorToArray==='function'});
  }
  try{await tf.setBackend('webgl')}catch(error){debug('webgl_backend_unavailable',{message:error.message||String(error)})}await tf.ready();debug('tensorflow_ready',{backend:tf.getBackend(),version:tf.version?.tfjs||null});
  self.postMessage({type:'status',stage:'model',message:'正在下载并加载 Discogs-EffNet 400 类模型（首次约 45.5 MB）…'});
  model=new EssentiaModel.TensorflowMusiCNN(tf,MODEL_URL,true);
  await model.initialize();debug('genre_model_initialized',{modelUrl:MODEL_URL,labelCount:self.SegmentGenreLabels.length});
  extractor=new EssentiaModel.EssentiaTFInputExtractor(Module,'musicnn',false);debug('feature_extractor_initialized',{extractor:'musicnn'});
  self.postMessage({type:'ready',backend:tf.getBackend(),labelCount:self.SegmentGenreLabels.length});
 })();
 try{await loading}catch(error){debug('model_initialization_failed',{name:error.name,message:error.message||String(error),stack:error.stack||null});loading=null;model=null;extractor=null;throw error}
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
 const featureSet=extractor.computeFrameWise(samples,256),frames=featureSet.melSpectrum;debug('features_extracted',{requestId,frameCount:frames?.length||0,sampleCount:samples.length,duration});
 if(!Array.isArray(frames)||frames.length<3)throw new Error('片段可用音频帧不足');
 const outputs=[],patchSize=128,patchHop=64;
 for(let start=0;start<frames.length;start+=patchHop){
  if(token!==generation)return{cancelled:true};
  const patch=frames.slice(start,start+patchSize);
  if(patch.length<48&&outputs.length)break;
  const input={melSpectrum:patch,frameSize:patch.length,patchSize,melBandsSize:96};
  debug('model_patch_started',{requestId,patchIndex:outputs.length+1,frameStart:start,frameCount:patch.length});const prediction=await model.predict(input,true);
  if(Array.isArray(prediction)){
   if(prediction.length&&(Array.isArray(prediction[0])||ArrayBuffer.isView(prediction[0])))outputs.push(...prediction);
   else outputs.push(prediction);
  }
  debug('model_patch_completed',{requestId,patchIndex:outputs.length,outputRows:prediction?.length||0});self.postMessage({type:'patch-progress',requestId,done:Math.min(start+patchSize,frames.length),total:frames.length});
 }
 if(token!==generation)return{cancelled:true};
 return{scores:Array.from(meanPredictions(outputs)),patchCount:outputs.length,frameCount:frames.length,duration,backend:tf.getBackend()};
}
self.onmessage=async event=>{
 const m=event.data||{};
 if(m.type==='cancel'){generation++;return}
 if(m.type==='init'){debug('worker_init_message_received');try{await initialize()}catch(error){debug('worker_init_failed',{name:error.name,message:error.message||String(error),stack:error.stack||null});self.postMessage({type:'fatal',error:error.message||String(error)})}return}
 if(m.type==='classify'){
  const token=++generation;
  classifyQueue=classifyQueue.then(async()=>{
   try{const result=await classify(m.samples,m.duration,m.requestId,token);self.postMessage({type:result.cancelled?'cancelled':'result',requestId:m.requestId,...result})}
   catch(error){debug('classification_request_failed',{requestId:m.requestId,name:error.name,message:error.message||String(error),stack:error.stack||null});self.postMessage({type:'result',requestId:m.requestId,error:error.message||String(error)})}
  });
 }
};
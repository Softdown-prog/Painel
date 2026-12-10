/** Verified snapshots only: no child processes, network, databases or weights. */
import {createHash} from 'node:crypto';
import {constants} from 'node:fs';
import {open,realpath} from 'node:fs/promises';
import {isAbsolute,join,resolve} from 'node:path';

const ID=/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/;
const SHA=/^[0-9a-f]{64}$/;
const REV=/^[0-9a-f]{40}$/;
const VERSION=/^[0-9][A-Za-z0-9_.+-]{0,63}$/;
const MODEL=/^A7_(?:PRIMITIVE|OBJECT|ANATOMY|APPEARANCE)_MLP_V[0-9]+$/;
const KINDS=['primitive','object','anatomy','appearance'];
const PREVIEW=/^preview-[0-5]\.png$/;
const DATE=/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?(?:Z|\+00:00)$/;
const PNG_SIGNATURE=Buffer.from([137,80,78,71,13,10,26,10]);
const MAX_JSON=512*1024, MAX_PNG=8*1024*1024;
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const string=(x,re)=>typeof x==='string'&&re.test(x);
const date=x=>string(x,DATE)&&Number.isFinite(Date.parse(x));
const digest=b=>createHash('sha256').update(b).digest('hex');
const bad=()=>{throw Error('Dataset evidence unavailable or invalid');};
const props=(properties,required=[])=>({type:'object',properties,required,additionalProperties:false});
const checkpoint={type:'string',minLength:1,maxLength:80};
const annotation={title:'A7 Dataset evidence',readOnlyHint:true,destructiveHint:false,openWorldHint:false};
export const datasetCatalog=[
 {name:'a7_dataset_list_checkpoints',description:'List verified-evidence index entries from A7 Dataset Forge; not a live training status.',annotations:annotation,inputSchema:props({limit:{type:'integer',minimum:1,maximum:100}})},
 {name:'a7_dataset_get_training_report',description:'Read metrics, baseline and weight hashes recorded in an A7 Dataset Forge checkpoint. Omit checkpoint for latest.',annotations:annotation,inputSchema:props({checkpoint})},
 {name:'a7_dataset_get_render_preview',description:'Read a pre-existing hashed PNG emitted by an A7 Dataset Forge checkpoint, never render or train.',annotations:annotation,inputSchema:props({checkpoint,index:{type:'integer',minimum:0,maximum:5}},['checkpoint'])}
];

async function safeDirectory(path){
 if(await realpath(path)!==path)bad();
 return path;
}

export async function registerDatasetEvidence(root){
 if(typeof root!=='string'||!isAbsolute(root)||resolve(root)!==root||root==='/')bad();
 try{return await safeDirectory(root);}
 catch{bad();}
}

async function bounded(filename,max){
 let handle;
 try{
  handle=await open(filename,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
  const stat=await handle.stat();
  if(!stat.isFile()||stat.size<1||stat.size>max)bad();
  const content=Buffer.alloc(stat.size+1);
  let read=0;
  while(read<content.length){
   const part=await handle.read(content,read,content.length-read,read);
   if(!part.bytesRead)break;
   read+=part.bytesRead;
  }
  if(read!==stat.size)bad();
  return content.subarray(0,read);
 }catch{bad();}
 finally{await handle?.close();}
}

function indexItem(id,entry){
 if(!string(id,ID)||!object(entry)||entry.path!=='managed/v1/runs/'+id+'/index.json'||
   !date(entry.completed_at)||!object(entry.files_sha256)||
   !string(entry.files_sha256['index.json'],SHA))bad();
 const names=Object.keys(entry.files_sha256);
 if(names.length>7||names.some(k=>(k!=='index.json'&&!PREVIEW.test(k))||!string(entry.files_sha256[k],SHA)))bad();
 return {checkpoint:id,completedAt:entry.completed_at,snapshotSha256:entry.files_sha256['index.json'],
  previewCount:names.length-1};
}
async function indexAt(root){
 await safeDirectory(root);
 const data=JSON.parse(await bounded(join(root,'index.json'),MAX_JSON));
 if(!object(data)||data.schema!=='A7_PRIVATE_MANAGED_EVIDENCE_V1'||!object(data.runs)||
   Object.keys(data.runs).length>500||
   (data.latest!==null&&(!string(data.latest,ID)||!Object.hasOwn(data.runs,data.latest))))bad();
 const items=Object.entries(data.runs).map(([id,e])=>indexItem(id,e));
 return {data,items};
}

function metricValues(value,depth=0){
 if(value===null||typeof value==='boolean'||Number.isFinite(value))return value;
 if(depth>=5)bad();
 if(Array.isArray(value)){
  if(value.length>10000)bad();
  return value.map(v=>metricValues(v,depth+1));
 }
 if(object(value)){
  const out=Object.create(null);
  for(const [key,v] of Object.entries(value)){
   if(!/^[a-z][a-z0-9_]{0,63}$/i.test(key)||/secret|token|credential|password|environment|failure_reasons/i.test(key))continue;
   out[key]=metricValues(v,depth+1);
  }
  return out;
 }
 return null; // Do not relay paths, trainer log lines or free-form strings.
}
function reportValue(bundle,checkpoint,entry){
 if(!object(bundle)||bundle.schema!=='A7_NEURAL_OBSERVATION_V1'||bundle.promotion_approved!==false||
    !object(bundle.model)||bundle.model.id!==checkpoint||bundle.model.completed_at!==entry.completed_at||
    !Array.isArray(bundle.previews)||bundle.previews.length>6||!object(bundle.metrics))bad();
 const m=bundle.model, a=m.architecture;
 const count=x=>Number.isSafeInteger(x)&&x>=0;
 if(!string(m.dataset_id,ID)||!KINDS.includes(m.kind)||!string(m.trainer_version,VERSION)||
    !count(m.weights_bytes)||!string(m.weights_sha256,SHA)||!string(m.dataset_record_sha256,SHA)||
    !string(m.report_sha256,SHA)||m.test_evaluated!==false||!object(m.source_sha256)||
    !string(m.source_sha256.train,SHA)||!string(m.source_sha256.validation,SHA)||
    !object(a)||!string(a.schema,MODEL))bad();
 const seen=new Set();
 const previews=bundle.previews.map(p=>{
  if(!object(p)||!string(p.file,PREVIEW)||!string(p.sha256,SHA)||seen.has(p.file)||
     p.sha256!==entry.files_sha256[p.file])bad();
  seen.add(p.file);
  return {index:Number(p.file[8]),sha256:p.sha256};
 });
 if(seen.size!==Object.keys(entry.files_sha256).length-1)bad();
 const metrics={};
 for(const key of ['training_loss','training_seconds','process_metrics','neural','retrieval_baseline',
   'nearest_baseline','mean_nearest_baseline','style_mean_baseline','train_samples','validation_samples']){
  if(Object.hasOwn(bundle.metrics,key))metrics[key]=metricValues(bundle.metrics[key]);
 }
 return {model:{checkpoint,kind:m.kind,datasetId:m.dataset_id,trainerVersion:m.trainer_version,
    architecture:{schema:a.schema,parameters:count(a.parameters)?a.parameters:null,
     hidden:count(a.hidden)?a.hidden:Array.isArray(a.hidden)&&a.hidden.length<=8&&a.hidden.every(count)?a.hidden:null},
    codeRevision:string(m.code_revision,REV)?m.code_revision:null,completedAt:m.completed_at,
    weightsBytes:m.weights_bytes,weightsSha256:m.weights_sha256,reportSha256:m.report_sha256,
    datasetSha256:m.dataset_record_sha256,splitSha256:{train:m.source_sha256.train,validation:m.source_sha256.validation}},
    metrics,previews,backupStatus:'unverified',readOnly:true};
}
export async function callDatasetEvidence(root,tool,args){
 try{
  const {data,items}=await indexAt(root);
  if(tool==='a7_dataset_list_checkpoints')return {data:{latest:data.latest,checkpoints:items
   .sort((a,b)=>Date.parse(b.completedAt)-Date.parse(a.completedAt)||b.checkpoint.localeCompare(a.checkpoint))
   .slice(0,args.limit??25),readOnly:true}};
  if(tool!=='a7_dataset_get_training_report'&&tool!=='a7_dataset_get_render_preview')bad();
  const id=args.checkpoint??data.latest;
  if(!string(id,ID)||!Object.hasOwn(data.runs,id))bad();
  const entry=data.runs[id];
  await safeDirectory(join(root,'runs'));
  const dir=await safeDirectory(join(root,'runs',id));
  const bytes=await bounded(join(dir,'index.json'),MAX_JSON);
  if(digest(bytes)!==entry.files_sha256['index.json'])bad();
  const report=reportValue(JSON.parse(bytes),id,entry);
  if(tool==='a7_dataset_get_training_report')return {data:report};
  const preview=report.previews.find(p=>p.index===(args.index??0));
  if(!preview)bad();
  const png=await bounded(join(dir,'preview-'+preview.index+'.png'),MAX_PNG);
  if(digest(png)!==preview.sha256||png.length<33||!png.subarray(0,8).equals(PNG_SIGNATURE)||
    png.readUInt32BE(8)!==13||png.toString('ascii',12,16)!=='IHDR'||
    !png.readUInt32BE(16)||!png.readUInt32BE(20)||
    png.readUInt32BE(16)*png.readUInt32BE(20)>4_194_304)bad();
  return {data:{checkpoint:id,index:preview.index,sha256:preview.sha256,readOnly:true},
          image:{type:'image',mimeType:'image/png',data:png.toString('base64')}};
 }catch{bad();}
}

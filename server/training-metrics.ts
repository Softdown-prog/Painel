import {constants} from 'node:fs';
import {lstat,open} from 'node:fs/promises';
import {join} from 'node:path';
import type {IncomingMessage,ServerResponse} from 'node:http';

const ROOT='/run/panel-training-metrics';
const ID=/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/;
const SHA=/^[a-f0-9]{64}$/;
const MAX=2_000_000;
function record(v:unknown):Record<string,unknown>{if(!v||typeof v!=='object'||Array.isArray(v))throw Error('invalid record');return v as Record<string,unknown>;}
function identifier(v:unknown):string{if(typeof v!=='string'||!ID.test(v))throw Error('invalid identifier');return v;}
function hash(v:unknown):string{if(typeof v!=='string'||!SHA.test(v))throw Error('invalid hash');return v;}
function metric(v:unknown):number|null{return typeof v==='number'&&Number.isFinite(v)&&v>=0?v:null;}
function count(v:unknown):number|null{const n=metric(v);return n!==null&&Number.isSafeInteger(n)?n:null;}


const SCHEMAS:Record<string,string>={primitive:'A7_PRIMITIVE_MLP_V1',object:'A7_OBJECT_MLP_V1',anatomy:'A7_ANATOMY_MLP_V1',appearance:'A7_APPEARANCE_MLP_V1'};
const VALIDATION:Record<string,readonly string[]>={
 primitive:['coverage','condition_match_rate_all','mask_iou_all_invalid_zero','condition_matched_iou_all'],
 object:['coverage','condition_match_rate_all','mask_iou_all_invalid_zero','mask_f1_all_invalid_zero'],
 anatomy:['coverage','errors_valid_only.joint_error_px','errors_valid_only.center_error_px','errors_valid_only.angle_error_deg','errors_valid_only.radii_mae_px','errors_valid_only.bone_length_error_px'],
 appearance:['coverage','material_accuracy_all','item_accuracy_all','silhouette_iou_all','equipment_iou_all']
};
function optionalRecord(v:unknown):Record<string,unknown>{return v&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:{};}
function trainerIdentity(m:Record<string,unknown>,kind:string){
 const a=optionalRecord(m['architecture']),version=m['trainer_version'],revision=m['code_revision'];
 const hidden=a['hidden'];
 const shape=typeof hidden==='number'&&Number.isSafeInteger(hidden)&&hidden>0?[hidden]:Array.isArray(hidden)&&hidden.length<=16&&hidden.every(v=>typeof v==='number'&&Number.isSafeInteger(v)&&v>0)?hidden as number[]:null;
 return {schema:a['schema']===SCHEMAS[kind]?SCHEMAS[kind]??null:null,
  version:typeof version==='string'&&/^[0-9][A-Za-z0-9.+_-]{0,39}$/.test(version)?version:null,
  revision:typeof revision==='string'&&/^[a-f0-9]{40}$/.test(revision)?revision:null,
  hidden:shape,parameters:count(a['parameters']),inputDim:count(a['input_dim']),outputDim:count(a['output_dim'])};
}
function validationMetrics(metrics:Record<string,unknown>,kind:string){
 const neural=optionalRecord(metrics['neural']);
 return Object.fromEntries((VALIDATION[kind]??[]).map(key=>{
  const [parent,child]=key.split('.');const value=parent===undefined?null:child===undefined?metric(neural[parent]):metric(optionalRecord(neural[parent])[child]);
  return [key,value!==null&&(child!==undefined||value<=1)?value:null];
 }));
}

// Trust the operator's immutable, read-only export boundary, not arbitrary run files.
// The exporter verifies weights/report/dataset before writing this bundle.
export function projectMetrics(raw:unknown,expected:string){
 const b=record(raw),m=record(b['model']),s=record(m['source_sha256']),metrics=record(b['metrics']);
 if(b['schema']!=='A7_NEURAL_OBSERVATION_V1'||b['promotion_approved']!==false||m['test_evaluated']!==false||identifier(m['id'])!==expected)throw Error('invalid observation');
 const kind=m['kind'];
 if(typeof kind!=='string'||!['primitive','object','anatomy','appearance'].includes(kind))throw Error('invalid trainer');
 const completed=m['completed_at'];
 if(typeof completed!=='string'||completed.length>40||!Number.isFinite(Date.parse(completed)))throw Error('invalid completion');
 const history=metrics['training_loss'];
 if(history!==undefined&&(!Array.isArray(history)||history.length>10000||history.some(x=>metric(x)===null)))throw Error('invalid loss history');
 const loss=history===undefined?[]:history as number[];
 return {checkpoint:expected,datasetId:identifier(m['dataset_id']),kind,completedAt:new Date(completed).toISOString(),
  reportSha256:hash(m['report_sha256']),weightsSha256:hash(m['weights_sha256']),datasetRecordSha256:hash(m['dataset_record_sha256']),
  trainSha256:hash(s['train']),validationSha256:hash(s['validation']),loss,
  trainingSeconds:metric(metrics['training_seconds']),trainSamples:count(metrics['train_samples']),validationSamples:count(metrics['validation_samples']),
  trainer:trainerIdentity(m,kind),validation:validationMetrics(metrics,kind),evidence:'completed_export',promotionApproved:false};
}
export async function readMetrics(root:string,id:string){
 identifier(id);
 // Root and child directories must be operator-controlled; no symlink traversal.
 const base=await lstat(root);
 if(!base.isDirectory()||base.isSymbolicLink()||(base.mode&0o022)!==0)throw Error('invalid export root');
 const dir=join(root,id),child=await lstat(dir);
 if(!child.isDirectory()||child.isSymbolicLink()||child.uid!==base.uid||(child.mode&0o022)!==0)throw Error('invalid export directory');
 const file=await open(join(dir,'index.json'),constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
 try{
  const stat=await file.stat();
  if(!stat.isFile()||stat.uid!==base.uid||(stat.mode&0o022)!==0||stat.size>MAX)throw Error('invalid export file');
  const buffer=Buffer.alloc(stat.size+1);let offset=0;
  while(offset<buffer.length){const {bytesRead}=await file.read(buffer,offset,buffer.length-offset,offset);if(!bytesRead)break;offset+=bytesRead;}
  if(offset!==stat.size)throw Error('export changed');
  return projectMetrics(JSON.parse(buffer.subarray(0,offset).toString('utf8')) as unknown,id);
 }finally{await file.close();}
}

type Projected=ReturnType<typeof projectMetrics>;
export function compareMetrics(a:Projected,b:Projected){
 const reasons:string[]=[];
 if(a.checkpoint===b.checkpoint)reasons.push('same_checkpoint');
 if(a.kind!==b.kind||!a.trainer.schema||a.trainer.schema!==b.trainer.schema||!a.trainer.version||a.trainer.version!==b.trainer.version)reasons.push('trainer');
 if(a.trainer.revision!==b.trainer.revision||JSON.stringify(a.trainer.hidden)!==JSON.stringify(b.trainer.hidden)||a.trainer.parameters!==b.trainer.parameters||a.trainer.inputDim!==b.trainer.inputDim||a.trainer.outputDim!==b.trainer.outputDim)reasons.push('architecture');
 if(a.datasetId!==b.datasetId||a.datasetRecordSha256!==b.datasetRecordSha256||a.trainSha256!==b.trainSha256||a.validationSha256!==b.validationSha256||a.trainSamples===null||a.validationSamples===null||a.trainSamples!==b.trainSamples||a.validationSamples!==b.validationSamples)reasons.push('dataset');
 const comparable=reasons.length===0;
 const summary=(m:Projected)=>({checkpoint:m.checkpoint,datasetId:m.datasetId,kind:m.kind,reportSha256:m.reportSha256,weightsSha256:m.weightsSha256,epochs:m.loss.length,finalLoss:m.loss.at(-1)??null,trainingSeconds:m.trainingSeconds});
 return {comparable,reasons,reference:summary(a),candidate:summary(b),
  codeRevisionKnown:a.trainer.revision!==null&&b.trainer.revision!==null,
  validation:comparable?Object.keys(a.validation).flatMap(key=>{
   const x=a.validation[key],y=b.validation[key];
   return typeof x==='number'&&typeof y==='number'?[{key,reference:x,candidate:y,delta:y-x}]:[];
  }):[],promotionApproved:false};
}
export async function handleTrainingMetrics(req:IncomingMessage,res:ServerResponse,send:(res:ServerResponse,status:number,data:unknown)=>void,
 enabled=process.env['PANEL_TRAINING_METRICS_ENABLED']==='1',root=ROOT):Promise<boolean>{
 const url=new URL(req.url||'/','http://panel.local'),prefix='/training/dataset-forge/metrics/';
 if(!url.pathname.startsWith(prefix))return false;
 res.setHeader('Cache-Control','no-store');
 if(req.method!=='GET'){send(res,405,{error:'Consulta somente leitura.'});return true;}
 const id=url.pathname.slice(prefix.length);
 const pair=/^compare\/([A-Za-z0-9][A-Za-z0-9_-]{0,79})\/([A-Za-z0-9][A-Za-z0-9_-]{0,79})$/.exec(id);
 if(url.search||(!ID.test(id)&&!pair)){send(res,404,{error:'Checkpoint inválido.'});return true;}
 if(!enabled){send(res,503,{code:'metrics_disabled',error:'Exportação de métricas ainda não configurada.'});return true;}
 try{if(pair){const a=identifier(pair[1]),b=identifier(pair[2]);const [first,second]=await Promise.all([readMetrics(root,a),readMetrics(root,b)]);send(res,200,compareMetrics(first,second));}else send(res,200,await readMetrics(root,id));}
 catch(error){const code=(error as NodeJS.ErrnoException)?.code;send(res,503,{code:code==='ENOENT'?'metrics_missing':'metrics_unavailable',error:'Relatório indisponível ou inválido.'});}
 return true;
}

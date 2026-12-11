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
  evidence:'completed_export',promotionApproved:false};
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
export async function handleTrainingMetrics(req:IncomingMessage,res:ServerResponse,send:(res:ServerResponse,status:number,data:unknown)=>void,
 enabled=process.env['PANEL_TRAINING_METRICS_ENABLED']==='1',root=ROOT):Promise<boolean>{
 const url=new URL(req.url||'/','http://panel.local'),prefix='/training/dataset-forge/metrics/';
 if(!url.pathname.startsWith(prefix))return false;
 res.setHeader('Cache-Control','no-store');
 if(req.method!=='GET'){send(res,405,{error:'Consulta somente leitura.'});return true;}
 const id=url.pathname.slice(prefix.length);
 if(url.search||!ID.test(id)){send(res,404,{error:'Checkpoint inválido.'});return true;}
 if(!enabled){send(res,503,{code:'metrics_disabled',error:'Exportação de métricas ainda não configurada.'});return true;}
 try{send(res,200,await readMetrics(root,id));}
 catch(error){const code=(error as NodeJS.ErrnoException)?.code;send(res,503,{code:code==='ENOENT'?'metrics_missing':'metrics_unavailable',error:'Relatório indisponível ou inválido.'});}
 return true;
}

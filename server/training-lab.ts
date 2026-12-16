import type {IncomingMessage,ServerResponse} from 'node:http';

const SOURCES=['dataset-forge','asset-forge-2d'] as const;
type Source=typeof SOURCES[number];
type Obj=Record<string,unknown>;
type Config={origin:string|undefined;token:string|undefined;submit?:boolean};
const ID=/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/;
const SHA=/^[a-f0-9]{64}$/;
const STATES=['queued','running','completed','failed','cancelled','interrupted'];
const KINDS=['primitive','object','anatomy','appearance','image','foliage','wood','rock','character','code'];
const PHASES=['queued','starting','load_and_verify','publish','completed','failed','cancelled','interrupted','export','generate','generate:train','generate:validation','generate:test','train','training','epoch','validation','checkpoint'];
function object(v:unknown):Obj{if(!v||typeof v!=='object'||Array.isArray(v))throw Error('invalid record');return v as Obj;}
function array(v:unknown):unknown[]{if(!Array.isArray(v)||v.length>2000)throw Error('invalid collection');return v;}
function id(v:unknown):string{if(typeof v!=='string'||!ID.test(v))throw Error('invalid ID');return v;}
function choice(v:unknown,allowed:readonly string[]):string|null{return typeof v==='string'&&allowed.includes(v)?v:null;}
function date(v:unknown):string|null{return typeof v==='string'&&v.length<=40&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(v)&&Number.isFinite(Date.parse(v))?new Date(v).toISOString():null;}
function count(v:unknown):number|null{return typeof v==='number'&&Number.isSafeInteger(v)&&v>=0?v:null;}
function hash(v:unknown):string|null{return typeof v==='string'&&SHA.test(v)?v:null;}
function splitCounts(v:unknown){if(!v||typeof v!=='object'||Array.isArray(v))return null;const s=v as Obj;return Object.fromEntries(['train','validation','test'].map(k=>{const x=s[k];return [k,x&&typeof x==='object'&&!Array.isArray(x)?count((x as Obj)['count'])??count((x as Obj)['samples']):null];}));}
export function projectTraining(source:Source,rawJobs:unknown,rawCatalog:unknown,now=Date.now()){
 const catalog=object(rawCatalog);
 const jobs=array(rawJobs).map(raw=>{
  const j=object(raw),request=object(j['request']),p=object(request['parameters']);
  const operation=choice(request['operation'],['train','generate']),status=choice(j['status'],STATES);
  if(!operation||!status)throw Error('invalid job state');
  const updatedAt=date(j['updated_at']);if(!updatedAt)throw Error('missing observation');
  const done=count(j['done']),total=count(j['total']);
  return {id:id(j['id']),operation,status,phase:choice(j['phase'],PHASES),done:done!==null&&total!==null&&done>total?null:done,total,
   datasetId:id(operation==='train'?p['dataset']:p['name']),runId:operation==='train'?id(p['run']):null,
   createdAt:date(j['created_at']),startedAt:date(j['started_at']),updatedAt,finishedAt:date(j['finished_at']),
   progressRecent:status!=='running'||(now-Date.parse(updatedAt)>=-60_000&&now-Date.parse(updatedAt)<=60_000)};
 }).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)||a.id.localeCompare(b.id));
 const datasets=array(catalog['datasets']).map(raw=>{const d=object(raw);if(d['status']!=='ready')throw Error('invalid dataset');
  return {id:id(d['id']),kind:choice(d['kind'],KINDS),completedAt:date(d['completed_at']),splits:splitCounts(d['splits']),metadataSha256:hash(d['metadata_sha256'])};
 });
 const models=array(catalog['runs']).map(raw=>{const m=object(raw);if(m['status']!=='completed')throw Error('invalid checkpoint');
  return {id:id(m['id']),datasetId:id(m['dataset_id']),kind:choice(m['kind'],KINDS),completedAt:date(m['completed_at']),
   weightsSha256:hash(m['weights_sha256']),reportSha256:hash(m['report_sha256']),promotionApproved:m['promotion_approved']===true};
 });
 // No raw requests, errors, logs, filenames, tokens, weights or arbitrary strings.
 // The catalog is a record of completion, not a fresh verification of payloads.
 return {source,observedAt:new Date(now).toISOString(),jobs:jobs.slice(0,200),jobCount:jobs.length,datasets:datasets.slice(0,200),datasetCount:datasets.length,models:models.slice(0,200),modelCount:models.length,invalidCount:array(catalog['invalid']).length};
}
function config(source:Source):Config{
 return source==='dataset-forge'?{origin:process.env['PANEL_DATASET_FORGE_ORIGIN'],token:process.env['PANEL_DATASET_FORGE_TOKEN'],submit:process.env['PANEL_DATASET_FORGE_SUBMIT_ENABLED']==='1'}:
 {origin:process.env['PANEL_ASSET_FORGE_ORIGIN'],token:process.env['PANEL_ASSET_FORGE_TOKEN']};
}
async function readJson(origin:URL,token:string,path:string,fetcher:typeof fetch,payload?:unknown):Promise<unknown>{
 const response=await fetcher(new URL(path,origin),{method:payload===undefined?'GET':'POST',headers:{Authorization:'Bearer '+token,Accept:'application/json',...(payload===undefined?{}:{'Content-Type':'application/json'})},...(payload===undefined?{}:{body:JSON.stringify(payload)}),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(7000)});
 if(!response.ok||!response.body||!response.headers.get('content-type')?.toLowerCase().startsWith('application/json'))throw Error('upstream unavailable');
 const reader=response.body.getReader();let bytes=0;const parts:Uint8Array[]=[];
 try{while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>2_000_000)throw Error('response too large');parts.push(value);}}finally{await reader.cancel().catch(()=>undefined);reader.releaseLock();}
 return JSON.parse(Buffer.concat(parts).toString('utf8')) as unknown;
}
const TRAIN_ID=/^panel-[a-f0-9]{32}$/;
const TRAIN_KINDS=['primitive','object','anatomy','appearance'];
export function trainingRequest(raw:unknown){
 const v=object(raw);
 if(Object.keys(v).sort().join(',')!=='batchSize,confirm,dataset,epochs,id,threads'||v['confirm']!==true)throw Error('invalid training request');
 const jobId=id(v['id']);if(!TRAIN_ID.test(jobId))throw Error('invalid submission ID');
 const dataset=id(v['dataset']);
 const bounded=(value:unknown,min:number,max:number):number=>{if(typeof value!=='number'||!Number.isSafeInteger(value)||value<min||value>max)throw Error('invalid training limits');return value;};
 return {id:jobId,request:{operation:'train',parameters:{dataset,run:jobId,epochs:bounded(v['epochs'],1,1000),batch_size:bounded(v['batchSize'],1,256),threads:bounded(v['threads'],1,2),seed:729}}};
}
function oneJob(raw:unknown,expected:string){
 const job=projectTraining('dataset-forge',[raw],{datasets:[],runs:[],invalid:[]}).jobs[0];
 if(!job||job.id!==expected||job.operation!=='train'||job.runId!==expected)throw Error('unexpected job receipt');
 return job;
}
export async function handleTrainingLab(req:IncomingMessage,res:ServerResponse,send:(res:ServerResponse,status:number,data:unknown)=>void,
 resolve=config,fetcher:typeof fetch=fetch,parseBody?:(req:IncomingMessage)=>Promise<unknown>):Promise<boolean>{
 const url=new URL(req.url||'/','http://panel.local');
 if(!url.pathname.startsWith('/training/'))return false;
 res.setHeader('Cache-Control','no-store');
 const submitPath=url.pathname==='/training/dataset-forge/jobs';
 const jobMatch=/^\/training\/dataset-forge\/jobs\/(panel-[a-f0-9]{32})$/.exec(url.pathname);
 if(req.method!=='GET'&&!(req.method==='POST'&&submitPath)){send(res,405,{error:'Operação não autorizada.'});return true;}
 const source=SOURCES.find(s=>url.pathname==='/training/'+s)??(submitPath||jobMatch?'dataset-forge':undefined);
 if(!source||url.search||(submitPath&&req.method!=='POST')){send(res,404,{error:'Fonte não cadastrada.'});return true;}
 const cfg=resolve(source);
 const submitting=req.method==='POST';
 const reject=(status:number,message:string)=>send(res,status,{code:'not_submitted',error:message});
 if(submitting&&(!cfg.submit||!parseBody)){reject(403,'Envio desabilitado pelo operador.');return true;}
 if(!cfg.origin||!cfg.token){if(submitting)reject(503,'Integração ainda não configurada.');else send(res,503,{code:'not_configured',error:'Integração de treinamento ainda não configurada.'});return true;}
 let attempted=false;
 try{
  const origin=new URL(cfg.origin);
  if(!['http:','https:'].includes(origin.protocol)||origin.username||origin.password||origin.pathname!=='/'||origin.search||origin.hash||cfg.token.length<24)throw Error('invalid config');
  if(submitting){
   let payload:ReturnType<typeof trainingRequest>;
   try{if(!parseBody)throw Error('missing parser');payload=trainingRequest(await parseBody(req));}
   catch{reject(400,'Parâmetros de treinamento inválidos.');return true;}
   const rawCatalog=object(await readJson(origin,cfg.token,'/api/v1/catalog',fetcher));
   if(!array(rawCatalog['datasets']).some(raw=>{const d=object(raw);return d['id']===payload.request.parameters.dataset&&d['status']==='ready'&&choice(d['kind'],TRAIN_KINDS)!==null;})){
    reject(409,'Dataset de treinamento não disponível.');return true;
   }
   if(array(rawCatalog['runs']).some(raw=>object(raw)['id']===payload.id)){reject(409,'Checkpoint já registrado.');return true;}
   // Unique ID is enforced by the source SQLite queue. No retries, no run-next.
   attempted=true;
   const receipt=oneJob(await readJson(origin,cfg.token,'/api/v1/jobs',fetcher,payload),payload.id);
   if(receipt.datasetId!==payload.request.parameters.dataset)throw Error('unexpected dataset');
   send(res,202,{job:receipt});return true;
  }
  if(jobMatch){
   const expected=id(jobMatch[1]);
   send(res,200,{job:oneJob(await readJson(origin,cfg.token,'/api/v1/jobs/'+expected,fetcher),expected)});return true;
  }
  const [jobs,catalog]=await Promise.all([readJson(origin,cfg.token,'/api/v1/jobs',fetcher),readJson(origin,cfg.token,'/api/v1/catalog',fetcher)]);
  send(res,200,{...projectTraining(source,jobs,catalog),submissionEnabled:source==='dataset-forge'&&cfg.submit===true});
 }catch{
  if(submitting){if(attempted)send(res,503,{code:'submission_uncertain',error:'Envio sem confirmação. Consulte o mesmo ID; não reenvie.'});else reject(503,'Não foi possível verificar o dataset; nenhum envio realizado.');}
  else send(res,503,{code:'unavailable',error:'Fonte temporariamente indisponível. Nenhum treinamento foi alterado.'});
 }
 return true;
}

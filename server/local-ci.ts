import {closeSync,constants,fstatSync,openSync,readSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import type {IncomingMessage,ServerResponse} from 'node:http';

const SHA=/^[0-9a-f]{40}$/;
const ID=/^[0-9a-f]{40}\.[A-Za-z0-9]{6}$/;
const STATES=['queued','running','passed','failed','cancelled','timed_out','deferred'];
const STEPS=['admission','checkout','selection','unit','wheel','browser','cleanup'];
const STEP_STATES=['pending','running','passed','unknown'];
const EVENT=/^A7_CI_EVENT (admission|checkout|selection|unit|wheel|browser|cleanup) (start|pass)$/;
const SUMMARY=/^(?:(?:[0-9]{1,7} (?:passed|failed|skipped|deselected|errors?|warnings?))(?:, )?){1,8} in [0-9]{1,7}(?:\.[0-9]{1,3})?s$/;
const MAX_FILE=400_000;
const MAX_RUNS=32;
const MAX_LOGS=2000;
type Obj=Record<string,unknown>;
type Run={id:string;sha:string;branch:string;status:string;observedAt:string;queuedAt:string;finishedAt:string|null;
 exitCode:number|null;durationSeconds:number|null;currentStage:string|null;stages:{id:string;status:string}[];logs:string[];omittedLines:number;fresh:boolean};
function obj(v:unknown):Obj {
 if(!v||typeof v!=='object'||Array.isArray(v))throw Error('invalid record');
 return v as Obj;
}
function date(v:unknown):v is string{return typeof v==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(v)&&Number.isFinite(Date.parse(v));}
function natural(v:unknown):v is number{return typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;}
function read(path:string):Obj{
 const fd=openSync(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
 try{
  const stat=fstatSync(fd);
  if(!stat.isFile()||stat.size<=0||stat.size>MAX_FILE)throw Error('invalid projection');
  const b=Buffer.alloc(stat.size);
  let offset=0;
  while(offset<b.length){const n=readSync(fd,b,offset,b.length-offset,null);if(!n)throw Error('incomplete projection');offset+=n;}
  return obj(JSON.parse(b.toString('utf8')));
 }finally{closeSync(fd);}
}
function readRun(root:string,id:string,project:string,now:number):Run{
 if(!ID.test(id))throw Error('invalid run');
 const v=read(join(root,id+'.json'));
 const {version,project:source,id:stored,sha,branch,status,queuedAt,observedAt,finishedAt,exitCode,durationSeconds,currentStage,stages,logs,omittedLines}=v;
 if(version!==2||source!==project||stored!==id||sha!==id.slice(0,40)||typeof branch!=='string'||!/^[A-Za-z0-9_./-]{1,100}$/.test(branch)||
 typeof status!=='string'||!STATES.includes(status)||!date(queuedAt)||!date(observedAt)||
 !(finishedAt===null||date(finishedAt))||!(exitCode===null||(Number.isSafeInteger(exitCode)&&typeof exitCode==='number'&&exitCode>=0&&exitCode<=255))||
 !(durationSeconds===null||natural(durationSeconds))||!(currentStage===null||(typeof currentStage==='string'&&STEPS.includes(currentStage)))||
 !Array.isArray(stages)||stages.length!==STEPS.length||!Array.isArray(logs)||logs.length>MAX_LOGS||!natural(omittedLines))throw Error('invalid run receipt');
 const active=status==='queued'||status==='running';
 if(active?(finishedAt!==null||exitCode!==null||durationSeconds!==null):(finishedAt===null||exitCode===null||durationSeconds===null))throw Error('inconsistent state');
 if(status==='passed'&&exitCode!==0)throw Error('inconsistent result');
 const safeStages=stages.map((s:unknown,i:number)=>{
  const step=obj(s);if(step['id']!==STEPS[i]||typeof step['status']!=='string'||!STEP_STATES.includes(step['status']))throw Error('invalid stage');
  return {id:STEPS[i]!,status:step['status']};
 });
 // Fail closed, preserving cursor integrity. Never expose free-form stdout.
 const safeLogs=logs.map((line:unknown)=>{
  if(typeof line!=='string'||line.length>160||(!EVENT.test(line)&&!SUMMARY.test(line)))throw Error('unsafe log');
  return line;
 });
 return {id,sha:id.slice(0,40),branch,status,queuedAt,observedAt,finishedAt,exitCode,durationSeconds,currentStage,
  stages:safeStages,logs:safeLogs,omittedLines,fresh:now-Date.parse(observedAt)>=-60_000&&(!active||now-Date.parse(observedAt)<=15_000)};
}
function summary(run:Run){const {logs,...rest}=run;return {...rest,logCount:logs.length};}
// Static source registry. Future projects provide the same versioned contract,
// regardless of Git remote/provider; HTTP cannot select filesystem paths.
export function handleLocalCi(req:IncomingMessage,res:ServerResponse,send:(res:ServerResponse,status:number,data:unknown)=>void,
 root=process.env['PANEL_A7_CI_LIVE_DIR'],now=Date.now()):boolean{
 const url=new URL(req.url||'/','http://panel.local');
 if(!url.pathname.startsWith('/local-ci/'))return false;
 if(req.method!=='GET'){send(res,405,{error:'Consulta somente leitura.'});return true;}
 const match=/^\/local-ci\/asset-forge-2d(?:\/runs\/([0-9a-f]{40}\.[A-Za-z0-9]{6}))?$/.exec(url.pathname);
 if(!match){send(res,404,{error:'Projeto ou tentativa não cadastrado.'});return true;}
 if(!root){send(res,503,{error:'Projeção local ainda não instalada.'});return true;}
 try{
  const id=match[1];
  if(id){
   const raw=url.searchParams.get('after')??'0';
   if(!/^(0|[1-9][0-9]{0,3})$/.test(raw)||Number(raw)>MAX_LOGS){send(res,400,{error:'Cursor inválido.'});return true;}
   const run=readRun(root,id,'asset-forge-2d',now);
   const after=Number(raw);
   if(after>run.logs.length){send(res,409,{error:'Cursor não corresponde à tentativa; reconciliação necessária.'});return true;}
   const logs=run.logs.slice(after,after+200).map((line,i)=>({seq:after+i+1,line}));
   send(res,200,{run:summary(run),logs,nextCursor:after+logs.length});return true;
  }
  const manifest=read(join(root,'commits.json'));
  if(manifest['version']!==2||manifest['project']!=='asset-forge-2d'||typeof manifest['branch']!=='string'||
     !/^[A-Za-z0-9_./-]{1,100}$/.test(manifest['branch'])||!date(manifest['observedAt'])||
     !Array.isArray(manifest['shas'])||manifest['shas'].length>30||
     !manifest['shas'].every((x:unknown)=>typeof x==='string'&&SHA.test(x)))throw Error('invalid commit manifest');
  const files=readdirSync(root).filter(x=>x.endsWith('.json')&&ID.test(x.slice(0,-5)));
  if(files.length>MAX_RUNS)throw Error('retention exceeded');
  const runs=files.map(x=>summary(readRun(root,x.slice(0,-5),'asset-forge-2d',now))).sort((a,b)=>b.queuedAt.localeCompare(a.queuedAt)||b.id.localeCompare(a.id));
  send(res,200,{project:'asset-forge-2d',branch:manifest['branch'],commits:manifest['shas'],observedAt:manifest['observedAt'],runs});
 }catch{send(res,503,{error:'Projeção do CI local temporariamente indisponível. Nenhum trabalho foi alterado.'});}
 return true;
}

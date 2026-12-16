import {createConnection} from 'node:net';
import type {IncomingMessage,ServerResponse} from 'node:http';
const ID=/^worker-[a-f0-9]{32}$/;
type Receipt={id:string;status:string;updated:string};
const READY=['ready','queue_empty','queue_running','memory_low','disk_low','image_unverified','worker_exists','docker_unavailable','unavailable','attempt_unresolved'] as const;
function readiness(v:unknown){return READY.find(value=>value===v)??'unavailable';}
type Command={op:'status'}|{op:'preflight'}|{op:'receipt';id:string}|{op:'start';id:string;expected:string|null;confirm:true};
function record(v:unknown):Record<string,unknown>{if(!v||typeof v!=='object'||Array.isArray(v))throw Error('invalid record');return v as Record<string,unknown>;}
function receipt(v:unknown):Receipt|null{
 if(v===null)return null;
 const r=record(v),id=r['id'],status=r['status'],updated=r['updated'];
 if(typeof id!=='string'||!ID.test(id)||typeof status!=='string'||!['accepted','running','finished','uncertain'].includes(status)||typeof updated!=='string'||updated.length>40||!Number.isFinite(Date.parse(updated)))throw Error('invalid receipt');
 return {id,status,updated:new Date(updated).toISOString()};
}
export function control(command:Command):Promise<unknown>{
 return new Promise((resolve,reject)=>{
  const socket=createConnection('/run/panel-training/control.sock');let data='';
  socket.setEncoding('utf8');socket.setTimeout(5000);
  socket.once('connect',()=>socket.write(JSON.stringify(command)+'\n'));
  socket.on('data',chunk=>{
   data+=chunk;
   if(data.length>4096){socket.destroy(Error('oversized receipt'));return;}
   if(data.includes('\n')){try{resolve(JSON.parse(data));socket.destroy();}catch(error){socket.destroy();reject(error);}}
  });
  socket.once('timeout',()=>socket.destroy(Error('control timeout')));
  socket.once('error',reject);socket.once('close',()=>reject(Error('control closed')));
 });
}
export async function handleTrainingWorker(req:IncomingMessage,res:ServerResponse,send:(res:ServerResponse,status:number,data:unknown)=>void,
 parseBody:(req:IncomingMessage)=>Promise<unknown>,enabled=process.env['PANEL_TRAINING_WORKER_ENABLED']==='1',invoke=control):Promise<boolean>{
 const url=new URL(req.url||'/','http://panel.local'),path='/training/dataset-forge/worker';
 if(url.pathname!==path&&!url.pathname.startsWith(path+'/'))return false;
 res.setHeader('Cache-Control','no-store');
 const match=url.pathname===path?null:url.pathname.slice(path.length+1);
 const preflight=match==='preflight';
 if(url.search||(match!==null&&!preflight&&!ID.test(match))){send(res,404,{error:'Controle não encontrado.'});return true;}
 if(req.method!=='GET'&&!(req.method==='POST'&&match===null)){send(res,405,{error:'Operação não autorizada.'});return true;}
 if(!enabled){send(res,503,{code:req.method==='POST'?'not_started':'worker_disabled',error:'Executor ainda não habilitado.'});return true;}
 let command:Command;
 if(req.method==='POST'){
  try{
   const body=record(await parseBody(req)),id=body['id'],expected=body['expected'];
   if(Object.keys(body).sort().join(',')!=='confirm,expected,id'||body['confirm']!==true||typeof id!=='string'||!ID.test(id)||(expected!==null&&(typeof expected!=='string'||!ID.test(expected))))throw Error('invalid request');
   command={op:'start',id,expected,confirm:true};
  }catch{send(res,400,{code:'not_started',error:'Confirmação inválida.'});return true;}
 }else command=match===null?{op:'status'}:preflight?{op:'preflight'}:{op:'receipt',id:match};
 try{
  const raw=record(await invoke(command));
  if(command.op==='preflight'){send(res,200,{readiness:readiness(raw['readiness'])});return true;}
  if(raw['error']==='not_started'){send(res,409,{code:'not_started',readiness:readiness(raw['readiness']),error:'Estado do executor mudou; nenhuma nova execução solicitada.'});return true;}
  const latest=receipt(raw['latest']),item=receipt(raw['receipt']);
  if(command.op==='start'&&item?.id!==command.id)throw Error('missing receipt');
  if(command.op==='receipt'&&item!==null&&item.id!==command.id)throw Error('wrong receipt');
  send(res,command.op==='start'?202:200,{latest,receipt:item});
 }catch{send(res,503,{code:'worker_unavailable',error:'Controle indisponível; consulte o mesmo ID, não reenvie.'});}
 return true;
}

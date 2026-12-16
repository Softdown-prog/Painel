import test from 'node:test';
import assert from 'node:assert/strict';
import {handleTrainingWorker} from './training-worker.ts';

test('worker route is disabled by default configuration, accepts only typed confirmation, and reads same receipt',async()=>{
 const id='worker-'+'a'.repeat(32),calls=[];
 let status,body;
 const res={setHeader(){}},send=(_r,s,b)=>{status=s;body=b;};
 const receipt={id,status:'accepted',updated:'2026-12-10T21:00:00Z',secret:'hidden'};
 const invoke=async command=>{calls.push(command);return {latest:receipt,receipt};};
 const req={url:'/training/dataset-forge/worker',method:'POST'};
 const parse=async()=>({id,expected:null,confirm:true});
 await handleTrainingWorker(req,res,send,parse,false,invoke);assert.equal(status,503);assert.equal(calls.length,0);
 await handleTrainingWorker(req,res,send,async()=>({...await parse(),image:'other'}),true,invoke);assert.equal(status,400);assert.equal(calls.length,0);
 await handleTrainingWorker(req,res,send,parse,true,invoke);assert.equal(status,202);assert.deepEqual(calls,[{op:'start',id,expected:null,confirm:true}]);assert.equal(body.receipt.id,id);assert.doesNotMatch(JSON.stringify(body),/hidden/);
 await handleTrainingWorker({url:req.url+'/'+id,method:'GET'},res,send,parse,true,invoke);assert.equal(status,200);assert.deepEqual(calls[1],{op:'receipt',id});
 await handleTrainingWorker(req,res,send,parse,true,async()=>{throw Error('private');});assert.equal(status,503);assert.equal(body.code,'worker_unavailable');
 await handleTrainingWorker({...req,method:'DELETE'},res,send,parse,true,invoke);assert.equal(status,405);
});

test('preflight is read-only and projects only recognized readiness',async()=>{
 let status,body;const calls=[];const res={setHeader(){}}, send=(_r,s,b)=>{status=s;body=b;};
 const req={url:'/training/dataset-forge/worker/preflight',method:'GET'};
 const unexpectedBody=()=>{throw Error('preflight must not parse a body');};
 const invoke=async command=>{calls.push(command);return {readiness:'queue_empty',privatePath:'/private'};};
 await handleTrainingWorker(req,res,send,unexpectedBody,true,invoke);
 assert.equal(status,200);assert.deepEqual(body,{readiness:'queue_empty'});assert.deepEqual(calls,[{op:'preflight'}]);
 await handleTrainingWorker({...req,method:'POST'},res,send,unexpectedBody,true,invoke);
 assert.equal(status,405);assert.equal(calls.length,1);
 await handleTrainingWorker(req,res,send,unexpectedBody,true,async()=>({readiness:'/private'}));
 assert.deepEqual(body,{readiness:'unavailable'});
});

test('disabled worker rejects before invoking and releases the pending submission',async()=>{
 let called=false;
 await handleTrainingWorker({method:'POST',url:'/training/dataset-forge/worker'},{setHeader(){}},(_,status,data)=>{
  assert.equal(status,503);assert.equal(data.code,'not_started');
 },async()=>({}),false,async()=>{called=true;});
 assert.equal(called,false);
});

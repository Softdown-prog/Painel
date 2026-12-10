import test from 'node:test';
import assert from 'node:assert/strict';
import {handleTrainingLab,projectTraining} from './training-lab.ts';
const time='2026-12-10T18:00:00+00:00';
const job={id:'job-1',request:{operation:'train',parameters:{dataset:'ds-1',run:'run-1',secret:'private-value'}},status:'running',phase:'epoch',done:2,total:10,updated_at:time,error:'private-value'};
const catalog={datasets:[{id:'ds-1',status:'ready',kind:'primitive',splits:{train:{count:10}}}],runs:[{id:'run-1',dataset_id:'ds-1',status:'completed',weights_sha256:'a'.repeat(64),model_path:'/private'}],invalid:[]};
test('projection keeps IDs and stage progress but no raw secrets or paths; stale job is distinguished',()=>{
 const s=projectTraining('dataset-forge',[job],catalog,Date.parse(time)+120000);
 assert.equal(s.jobs[0].progressRecent,false);assert.equal(s.jobs[0].done,2);assert.equal(s.models[0].weightsSha256,'a'.repeat(64));
 assert.equal(s.datasets[0].splits.train,10);assert.doesNotMatch(JSON.stringify(s),/private-value|\/private/);
});
test('malformed status and IDs fail closed',()=>{
 assert.throws(()=>projectTraining('dataset-forge',[{...job,status:'invented'}],catalog));
 assert.throws(()=>projectTraining('dataset-forge',[{...job,id:'../secret'}],catalog));
});
test('only fixed authenticated upstream GET reads, no writes or redirects; disconnected source is unavailable',async()=>{
 let status,body;const calls=[];
 const res={setHeader(){}};const send=(_res,s,b)=>{status=s;body=b;};
 const config=()=>({origin:'http://dataset.internal',token:'x'.repeat(32)});
 const fetcher=async(url,opts)=>{calls.push([url.pathname,opts.method,opts.redirect]);return new Response(JSON.stringify(url.pathname.endsWith('jobs')?[job]:catalog),{headers:{'content-type':'application/json'}});};
 await handleTrainingLab({url:'/training/dataset-forge',method:'GET'},res,send,config,fetcher);
 assert.equal(status,200);assert.equal(body.jobs[0].id,'job-1');assert.deepEqual(calls,[['/api/v1/jobs','GET','error'],['/api/v1/catalog','GET','error']]);
 await handleTrainingLab({url:'/training/dataset-forge',method:'POST'},res,send,config,fetcher);assert.equal(status,405);assert.equal(calls.length,2);
 await handleTrainingLab({url:'/training/dataset-forge?url=http://other',method:'GET'},res,send,config,fetcher);assert.equal(status,404);assert.equal(calls.length,2);
 await handleTrainingLab({url:'/training/asset-forge-2d',method:'GET'},res,send,()=>({}),fetcher);assert.equal(status,503);assert.equal(body.code,'not_configured');
 await handleTrainingLab({url:'/training/dataset-forge',method:'GET'},res,send,config,async()=>{throw Error('private-value');});assert.equal(status,503);assert.doesNotMatch(JSON.stringify(body),/private-value/);
});

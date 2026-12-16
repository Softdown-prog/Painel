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

test('training submission is opt-in, validates exact limits, enqueues once and reads same ID',async()=>{
 const id='panel-'+'a'.repeat(32),payload={id,dataset:'ds-1',epochs:25,batchSize:64,threads:2,confirm:true};
 let status,body;const calls=[];const res={setHeader(){}};const send=(_r,s,b)=>{status=s;body=b;};
 const cfg=()=>({origin:'http://dataset.internal',token:'x'.repeat(32),submit:true});
 const receipt={...job,id,status:'queued',request:{operation:'train',parameters:{dataset:'ds-1',run:id}}};
 let fail=false;
 const fetcher=async(url,opts)=>{calls.push({path:url.pathname,method:opts.method,body:opts.body});if(fail&&opts.method==='POST')throw Error('lost response');return new Response(JSON.stringify(url.pathname.endsWith('catalog')?catalog:receipt),{headers:{'content-type':'application/json'}});};
 const req={url:'/training/dataset-forge/jobs',method:'POST'};
 await handleTrainingLab(req,res,send,()=>({...cfg(),submit:false}),fetcher,async()=>payload);assert.equal(status,403);assert.equal(calls.length,0);
 await handleTrainingLab(req,res,send,cfg,fetcher,async()=>({...payload,threads:3}));assert.equal(status,400);assert.equal(calls.length,0);
 await handleTrainingLab(req,res,send,cfg,fetcher,async()=>({...payload,dataset:'missing'}));assert.equal(status,409);assert.equal(calls.filter(c=>c.method==='POST').length,0);
 await handleTrainingLab(req,res,send,cfg,fetcher,async()=>payload);assert.equal(status,202);assert.equal(body.job.id,id);assert.equal(body.job.status,'queued');
 const post=calls.find(c=>c.method==='POST');assert.deepEqual(JSON.parse(post.body),{id,request:{operation:'train',parameters:{dataset:'ds-1',run:id,epochs:25,batch_size:64,threads:2,seed:729}}});
 fail=true;await handleTrainingLab(req,res,send,cfg,fetcher,async()=>payload);assert.equal(status,503);assert.equal(body.code,'submission_uncertain');assert.equal(calls.filter(c=>c.method==='POST').length,2);
 await handleTrainingLab({url:'/training/dataset-forge/jobs/'+id,method:'GET'},res,send,cfg,fetcher);assert.equal(status,200);assert.equal(body.job.id,id);assert.equal(calls.filter(c=>c.method==='POST').length,2);assert.ok(calls.every(c=>!c.path.endsWith('run-next')));
});

test('A7 code batches preserve manifest and partition counts without opening visual training',async()=>{
 const id='advanced-112-'+'a'.repeat(40);
 const splits=Object.fromEntries(['train','validation','test'].map(k=>[k,{count:3360}]));
 const batch={datasets:[{id,status:'ready',kind:'code',metadata_sha256:'a'.repeat(64),splits}],runs:[],invalid:[]};
 const generated={id,request:{operation:'generate',parameters:{name:id}},status:'completed',phase:'completed',updated_at:time,done:16800,total:16800};
 const calls=[];
 const fetcher=async(url,opts)=>{
  calls.push(opts.method);
  return Response.json(url.pathname.endsWith('catalog')?batch:[generated]);
 };
 const cfg=()=>({origin:'http://reader.internal',token:'t'.repeat(32),submit:true});
 const res={setHeader(){}};
 let status,body;
 const send=(_,s,v)=>{status=s;body=v;};
 await handleTrainingLab({url:'/training/asset-forge-2d',method:'GET'},res,send,cfg,fetcher);
 assert.equal(status,200);assert.equal(body.submissionEnabled,false);
 assert.equal(body.jobs[0].total,16800);assert.equal(body.datasets[0].kind,'code');
 assert.equal(body.datasets[0].metadataSha256,'a'.repeat(64));
 assert.deepEqual(body.datasets[0].splits,{train:3360,validation:3360,test:3360});
 await handleTrainingLab({url:'/training/dataset-forge/jobs',method:'POST'},res,send,cfg,fetcher,
  async()=>({id:'panel-'+'b'.repeat(32),dataset:id,epochs:1,batchSize:1,threads:1,confirm:true}));
 assert.equal(status,409);assert.deepEqual(calls,['GET','GET','GET']);
});

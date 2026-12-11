import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,symlink,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {projectMetrics,compareMetrics,handleTrainingMetrics} from './training-metrics.ts';

const sha='a'.repeat(64);
const bundle={schema:'A7_NEURAL_OBSERVATION_V1',promotion_approved:false,model:{id:'run-1',dataset_id:'ds-1',kind:'primitive',completed_at:'2026-12-10T20:00:00Z',report_sha256:sha,weights_sha256:sha,dataset_record_sha256:sha,source_sha256:{train:sha,validation:sha},test_evaluated:false},metrics:{training_loss:[.4,.3,.2],training_seconds:12,train_samples:100,validation_samples:20,neural:{private:'never return'}},previews:[{file:'private.png'}]};
test('project actual history without arbitrary metrics, preview paths, or approval',()=>{
 const result=projectMetrics(bundle,'run-1');
 assert.deepEqual(result.loss,[.4,.3,.2]);assert.equal(result.evidence,'completed_export');assert.equal(result.promotionApproved,false);
 assert.doesNotMatch(JSON.stringify(result),/private|preview/);
 assert.throws(()=>projectMetrics(bundle,'run-2'));
 assert.throws(()=>projectMetrics({...bundle,model:{...bundle.model,test_evaluated:true}},'run-1'));
 assert.throws(()=>projectMetrics({...bundle,metrics:{training_loss:[.4,null,.2]}},'run-1'));
 assert.throws(()=>projectMetrics({...bundle,metrics:{training_loss:[Infinity]}},'run-1'));
 assert.deepEqual(projectMetrics({...bundle,metrics:{}},'run-1').loss,[]);
});
test('metrics route is opt-in, read-only, bounded, and refuses symlink exports',async()=>{
 const root=await mkdtemp(join(tmpdir(),'panel-metrics-'));let status,data;
 const res={setHeader(){}},send=(_r,s,d)=>{status=s;data=d;};
 const req={url:'/training/dataset-forge/metrics/run-1',method:'GET'};
 try{
  await handleTrainingMetrics(req,res,send,false,root);assert.equal(status,503);assert.equal(data.code,'metrics_disabled');
  await handleTrainingMetrics(req,res,send,true,root);assert.equal(data.code,'metrics_missing');
  const dir=join(root,'run-1');await mkdir(dir,{mode:0o700});await writeFile(join(dir,'index.json'),JSON.stringify(bundle),{mode:0o600});
  await handleTrainingMetrics(req,res,send,true,root);assert.equal(status,200);assert.equal(data.loss.length,3);
  await handleTrainingMetrics({...req,method:'POST'},res,send,true,root);assert.equal(status,405);
  await handleTrainingMetrics({...req,url:req.url+'?other=secret'},res,send,true,root);assert.equal(status,404);
  await rm(join(dir,'index.json'));await symlink('/etc/passwd',join(dir,'index.json'));
  await handleTrainingMetrics(req,res,send,true,root);assert.equal(status,503);assert.equal(data.code,'metrics_unavailable');
  await rm(join(dir,'index.json'));await writeFile(join(dir,'index.json'),' '.repeat(2_000_001));
  await handleTrainingMetrics(req,res,send,true,root);assert.equal(status,503);
 }finally{await rm(root,{recursive:true,force:true});}
});

test('comparison requires matching trainer contract and split provenance, never approves promotion',()=>{
 const mk=(id,loss,coverage,extra={})=>projectMetrics({...bundle,model:{...bundle.model,id,trainer_version:'1.2.3',architecture:{schema:'A7_PRIMITIVE_MLP_V1'},...extra},metrics:{...bundle.metrics,training_loss:loss,neural:{coverage,private:'hidden'}}},id);
 const a=mk('a',[.4,.3],.8),b=mk('b',[.3,.2],.9);
 const result=compareMetrics(a,b);
 assert.equal(result.comparable,true);assert.equal(result.codeRevisionKnown,false);assert.equal(result.promotionApproved,false);
 assert.equal(result.validation.length,1);assert.equal(result.validation[0].key,'coverage');assert.ok(Math.abs(result.validation[0].delta-.1)<1e-12);
 assert.equal(result.candidate.finalLoss,.2);assert.doesNotMatch(JSON.stringify(result),/hidden|private/);
 for(const other of [mk('c',[.1],.99,{trainer_version:'2.0'}),mk('c',[.1],.99,{dataset_record_sha256:'b'.repeat(64)}),mk('c',[.1],.99,{source_sha256:{train:sha,validation:'b'.repeat(64)}}),mk('c',[.1],.99,{architecture:{schema:'A7_PRIMITIVE_MLP_V1',hidden:[128]}})]){
  const blocked=compareMetrics(a,other);assert.equal(blocked.comparable,false);assert.deepEqual(blocked.validation,[]);
 }
 assert.equal(compareMetrics(a,a).comparable,false);
 assert.equal(compareMetrics(projectMetrics(bundle,'run-1'),b).comparable,false);
});

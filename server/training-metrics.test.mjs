import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,symlink,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {projectMetrics,handleTrainingMetrics} from './training-metrics.ts';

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

import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,rm,symlink} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createMcpHttpServer} from './http-server.mjs';

test('MCP HTTP requires token, rejects browser origins and selects only listed repositories', async()=>{
 const root=await mkdtemp(join(tmpdir(),'mcp-http-'));
 const repos=join(root,'repos'),a=join(repos,'Painel'),b=join(repos,'Terrania');
 await mkdir(a,{recursive:true});await mkdir(b,{recursive:true});
 await writeFile(join(a,'one.ts'),'export function sample() { return true; }\n');
 await writeFile(join(b,'two.ts'),'export class Ranger {}\n');
 const token='temporary-mcp-test-token-at-least-32-chars';
 const registry=join(root,'registry.json'),secret=join(root,'token');
 await writeFile(secret,token);
 await writeFile(registry,JSON.stringify({repos:[{name:'Painel',path:a},{name:'Terrania',path:b}]}));
 let app;
 try{
  app=await createMcpHttpServer({registryFile:registry,tokenFile:secret,repoRoot:repos,port:0});
  const address=await app.start(),url='http://127.0.0.1:'+address.port;
  const health=await fetch(url+'/health');
  assert.equal(health.status,200);
  assert.equal((await fetch(url+'/mcp',{method:'GET'})).status,401);
  assert.equal((await fetch(url+'/mcp',{headers:{authorization:'Bearer incorrect'},method:'GET'})).status,401);
  const headers={'authorization':'Bearer '+token,'accept':'application/json, text/event-stream','content-type':'application/json'};
  assert.equal((await fetch(url+'/mcp',{method:'POST',headers:{...headers,origin:'https://attacker.test'},body:'{}'})).status,403);
  const call=(id,method,params)=>fetch(url+'/mcp',{method:'POST',headers,body:JSON.stringify({jsonrpc:'2.0',id,method,params})});
  const init=await call(1,'initialize',{protocolVersion:'2025-11-25'});
  assert.equal((await init.json()).result.protocolVersion,'2025-11-25');
  const listed=await (await call(2,'tools/call',{name:'repo_list',arguments:{}})).json();
  assert.deepEqual(JSON.parse(listed.result.content[0].text),['Painel','Terrania']);
  const first=await (await call(3,'tools/call',{name:'repo_find_symbols',arguments:{repo:'Painel',query:'sample'}})).json();
  assert.equal(JSON.parse(first.result.content[0].text)[0].path,'one.ts');
  const second=await (await call(4,'tools/call',{name:'repo_find_symbols',arguments:{repo:'Terrania',query:'Ranger'}})).json();
  assert.equal(JSON.parse(second.result.content[0].text)[0].path,'two.ts');
  const cross=await (await call(5,'tools/call',{name:'repo_search_text',arguments:{repo:'Painel',query:'Ranger'}})).json();
  assert.deepEqual(JSON.parse(cross.result.content[0].text).matches,[]);
  const other=await (await call(6,'tools/call',{name:'repo_stats',arguments:{repo:'Unknown'}})).json();
  assert.equal(other.result.isError,true);
  const unsafe=await (await call(7,'tools/call',{name:'repo_read_file',arguments:{repo:'Painel',path:'../Terrania/two.ts'}})).json();
  assert.equal(unsafe.result.isError,true);
  const before=await (await call(8,'tools/list',{})).json();
  assert.equal(before.result.tools.some(x=>x.name==='repo_replace_text'),false);
  const notify=await fetch(url+'/mcp',{method:'POST',headers,body:JSON.stringify({jsonrpc:'2.0',method:'notifications/initialized'})});
  assert.equal(notify.status,202);
  assert.equal((await fetch(url+'/mcp',{method:'GET',headers})).status,405);
 }finally{if(app)await app.close();await rm(root,{recursive:true,force:true});}
});
test('invalid configuration blocks container bootstrap',async()=>{
 const root=await mkdtemp(join(tmpdir(),'mcp-http-invalid-'));
 const repos=join(root,'repos');await mkdir(repos);
 const token=join(root,'token'),registry=join(root,'registry');
 await writeFile(token,'a-good-token-that-is-long-enough-for-test');
 await writeFile(registry,JSON.stringify({repos:[{name:'bad',path:'/etc'}]}));
 try{await assert.rejects(createMcpHttpServer({registryFile:registry,tokenFile:token,repoRoot:repos}),/registry/);}
 finally{await rm(root,{recursive:true,force:true});}
});

test('Dataset snapshot token exposes only scoped tools and verified report/PNG',async()=>{
 const root=await mkdtemp(join(tmpdir(),'mcp-dataset-'));
 const repos=join(root,'repos'),repo=join(repos,'A7-dataset-');
 const snapshot=join(root,'evidence'), run=join(snapshot,'runs','training-01');
 await mkdir(repo,{recursive:true});await mkdir(run,{recursive:true});
 await writeFile(join(repo,'code.py'),'def recipe(): return 1\n');
 const codeToken='test-code-scope-token-with-at-least-32-characters';
 const datasetToken='test-dataset-scope-with-at-least-32-characters';
 const codeFile=join(root,'token'),datasetFile=join(root,'dataset-token'),registry=join(root,'registry');
 await writeFile(codeFile,codeToken);
 await writeFile(datasetFile,datasetToken);
 await writeFile(registry,JSON.stringify({repos:[{name:'A7-dataset-',path:repo}]}));
 const rawPng=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aPioAAAAASUVORK5CYII=','base64');
 const digest=raw=>createHash('sha256').update(raw).digest('hex');
 const time='2026-12-10T14:00:00+00:00', id='training-01', checksum='b'.repeat(64);
 const bundle={schema:'A7_NEURAL_OBSERVATION_V1',promotion_approved:false,
  model:{id,completed_at:time,dataset_id:'synthetic-1',kind:'appearance',trainer_version:'0.7.2',
   weights_bytes:123,weights_sha256:checksum,report_sha256:checksum,dataset_record_sha256:checksum,
   source_sha256:{train:checksum,validation:checksum},test_evaluated:false,
   architecture:{schema:'A7_APPEARANCE_MLP_V1',parameters:40},private_path:'/do-not-leak'},
  metrics:{training_loss:[0.6,0.35],neural:{iou:.5,secret_token:132,log:'/do-not-leak'}},
  previews:[{file:'preview-0.png',sha256:digest(rawPng)}]};
 const raw=JSON.stringify(bundle);
 function indexBody(entries){return JSON.stringify({schema:'A7_PRIVATE_MANAGED_EVIDENCE_V1',
  latest:id,runs:{[id]:{completed_at:time,path:'managed/v1/runs/'+id+'/index.json',files_sha256:entries}}});}
 const idx=join(snapshot,'index.json'),png=join(run,'preview-0.png');
 await writeFile(idx,indexBody({'index.json':digest(raw),'preview-0.png':digest(rawPng)}));
 await writeFile(join(run,'index.json'),raw);
 await writeFile(png,rawPng);
 const opts={registryFile:registry,tokenFile:codeFile,repoRoot:repos,port:0,
  datasetEvidenceRoot:snapshot,datasetEvidenceTokenFile:datasetFile};
 let app;
 try{
  await assert.rejects(createMcpHttpServer({...opts,datasetEvidenceTokenFile:codeFile}),/distinct token/);
  await assert.rejects(createMcpHttpServer({...opts,datasetEvidenceTokenFile:undefined}),/configured together/);
  app=await createMcpHttpServer(opts);
  const {port}=await app.start(),url='http://127.0.0.1:'+port+'/mcp';
  let requestId=0;
  const call=async(token,method,params={})=>(await fetch(url,{method:'POST',
   headers:{authorization:'Bearer '+token,accept:'application/json, text/event-stream','content-type':'application/json'},
   body:JSON.stringify({jsonrpc:'2.0',id:++requestId,method,params})})).json();
  const report=(args={})=>call(datasetToken,'tools/call',{name:'a7_dataset_get_training_report',arguments:args});
  const preview=()=>call(datasetToken,'tools/call',{name:'a7_dataset_get_render_preview',arguments:{checkpoint:id}});
  const init=await call(datasetToken,'initialize');
  assert.match(init.result.instructions,/snapshots only/);
  const tools=(await call(datasetToken,'tools/list')).result.tools;
  assert.equal(tools.length,3);
  assert.ok(tools.every(t=>t.annotations.readOnlyHint&&t.name.startsWith('a7_dataset_')));
  assert.ok((await call(codeToken,'tools/list')).result.tools.every(t=>!t.name.startsWith('a7_dataset_')));
  assert.equal((await call(codeToken,'tools/call',{name:'a7_dataset_get_training_report'})).error.code,-32602);
  assert.equal((await call(datasetToken,'tools/call',{name:'repo_list'})).error.code,-32602);
  const got=JSON.parse((await report()).result.content[0].text);
  assert.deepEqual(got.metrics.training_loss,[.6,.35]);
  assert.equal(got.model.weightsSha256,checksum);
  assert.ok(!JSON.stringify(got).includes('do-not-leak'));
  assert.ok(!JSON.stringify(got).includes('secret_token'));
  assert.equal((await report({checkpoint:'../secrets'})).result.isError,true);
  assert.equal((await report({shell:'anything'})).result.isError,true);
  assert.equal((await preview()).result.content[1].type,'image');
  assert.deepEqual(Buffer.from((await preview()).result.content[1].data,'base64'),rawPng);
  await writeFile(png,Buffer.concat([rawPng,Buffer.from('changed')]));
  assert.equal((await preview()).result.isError,true);
  await rm(png);await writeFile(join(root,'outside.png'),rawPng);
  await symlink(join(root,'outside.png'),png);
  assert.equal((await preview()).result.isError,true);
  await writeFile(idx,indexBody({'index.json':digest(raw),'preview-0.png':digest(rawPng),'weights.npz':checksum}));
  assert.equal((await report()).result.isError,true);
 }finally{if(app)await app.close();await rm(root,{recursive:true,force:true});}
});

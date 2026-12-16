import {test,expect} from '@playwright/test';

test('training lab: find job, recover same ID after 502 and clear readings on auth loss',async({page})=>{
 const calls=[];let mode='running',authenticated=true;
 const stamp='2026-12-10T20:00:00Z';
 const job={id:'job-123',operation:'train',status:'running',phase:'epoch',done:2,total:10,datasetId:'characters-113',runId:'run-123',updatedAt:stamp,progressRecent:true};
 const snapshot=(source)=>({source,observedAt:stamp,jobs:[{...job,status:mode==='completed'?'completed':'running',done:mode==='completed'?10:2},{...job,id:'job-other',datasetId:'rocks',runId:'run-other',status:'queued'}],jobCount:2,datasets:[],datasetCount:0,models:[],modelCount:0,invalidCount:0});
 await page.route('**/api/**',async route=>{
  const req=route.request(),path=new URL(req.url()).pathname.slice(4);let status=200,body;
  calls.push({method:req.method(),path});
  if(path==='/session')body={authenticated,setupRequired:false};
  else if(path==='/training/dataset-forge'){
   if(!authenticated){status=401;body={error:'auth'};}
   else if(mode==='offline'){status=502;body={error:'gateway'};}
   else body=snapshot('dataset-forge');
  }else if(path==='/training/asset-forge-2d'){status=503;body={code:'not_configured'};}
  else{status=503;body={error:'fixture'};}
  await route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
 });
 await page.setViewportSize({width:393,height:873});
 await page.goto('/angular/#training');
 const lab=page.getByRole('region',{name:'Central de treinamento'});
 const refresh=lab.getByRole('button',{name:'Atualizar leitura'});
 await expect(lab.getByRole('button',{name:/job-123/})).toBeVisible();
 await lab.getByRole('searchbox',{name:'Buscar tarefa, dataset ou checkpoint'}).fill('characters-113');
 await expect(lab.getByRole('button',{name:/job-other/})).toHaveCount(0);
 await lab.getByRole('button',{name:/job-123/}).click();
 await expect(lab.getByText('Checkpoint solicitado: run-123.',{exact:false})).toBeVisible();
 mode='offline';await refresh.click();
 await expect(lab.getByText('Atualização temporariamente indisponível.',{exact:false})).toBeVisible({timeout:8000});
 await expect(lab.getByRole('button',{name:/job-123.*atividade atual não confirmada/})).toBeVisible();
 mode='completed';await refresh.click();
 await expect(lab.getByRole('button',{name:/job-123.*Concluído/})).toBeVisible({timeout:8000});
 await expect(lab.getByText('Checkpoint solicitado: run-123.',{exact:false})).toBeVisible();
 await lab.getByRole('button',{name:'Asset Forge 2D',exact:true}).click();
 await expect(lab.getByText('Integração ainda não configurada.')).toBeVisible();
 await expect(lab.getByRole('button',{name:/job-123/})).toHaveCount(0);
 await lab.getByRole('button',{name:'Asset Data Forge',exact:true}).click();
 await expect(lab.getByRole('button',{name:/job-123.*Concluído/})).toBeVisible();
 await expect(lab.getByRole('searchbox')).toHaveValue('');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
 authenticated=false;await refresh.click();
 await expect(lab.getByText('Sessão encerrada. Entre novamente.')).toBeVisible({timeout:8000});
 await expect(lab.getByRole('button',{name:/job-123/})).toHaveCount(0);
 expect(calls.every(c=>c.method==='GET')).toBe(true);
});
test('training lab does not consult sources without login',async({page})=>{
 let queries=0;
 await page.route('**/api/**',async route=>{
  if(new URL(route.request().url()).pathname.startsWith('/api/training/'))queries++;
  await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({authenticated:false,setupRequired:false})});
 });
 await page.goto('/angular/#training');
 await expect(page.getByRole('heading',{name:'Acesso administrativo'})).toBeVisible();
 await expect(page.getByRole('region',{name:'Central de treinamento'})).toHaveCount(0);
 expect(queries).toBe(0);
});

test('training submission: explicit confirmation, lost response, reload and recovery by the same ID',async({page})=>{
 let posts=0,submitted=null,readable=false;
 const stamp='2026-12-10T20:00:00Z';
 const calls=[];
 const snapshot=()=>({source:'dataset-forge',observedAt:stamp,jobs:[],jobCount:0,datasets:[{id:'ds-1',kind:'primitive',completedAt:stamp,splits:null,metadataSha256:null}],datasetCount:1,models:[],modelCount:0,invalidCount:0,submissionEnabled:true});
 const receipt=()=>({id:submitted.id,operation:'train',status:'queued',phase:'queued',done:0,total:null,datasetId:submitted.dataset,runId:submitted.id,updatedAt:stamp,progressRecent:true});
 await page.route('**/api/**',async route=>{
  const req=route.request(),path=new URL(req.url()).pathname.slice(4);
  calls.push({method:req.method(),path});let status=200,body;
  if(path==='/session')body={authenticated:true,setupRequired:false};
  else if(path==='/training/dataset-forge')body=snapshot();
  else if(path==='/training/dataset-forge/jobs'&&req.method()==='POST'){posts++;submitted=req.postDataJSON();status=502;body={error:'gateway'};}
  else if(submitted&&path==='/training/dataset-forge/jobs/'+submitted.id&&readable)body={job:receipt()};
  else{status=503;body={error:'fixture'};}
  await route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
 });
 await page.goto('/angular/#training');
 const lab=page.getByRole('region',{name:'Central de treinamento'});
 const prepare=lab.getByRole('button',{name:'Preparar treinamento'});
 await expect(lab.getByRole('combobox',{name:'Dataset',exact:true})).toBeVisible();
 await lab.getByRole('combobox',{name:'Dataset',exact:true}).selectOption('ds-1');
 await prepare.click();
 expect(posts).toBe(0);
 await lab.getByRole('button',{name:'Confirmar e colocar na fila'}).click();
 await expect(lab.getByText('Envio sem confirmação.',{exact:false})).toBeVisible();
 expect(posts).toBe(1);expect(submitted.confirm).toBe(true);expect(submitted.id).toMatch(/^panel-[a-f0-9]{32}$/);
 await expect(prepare).toBeDisabled();
 await page.reload();
 await expect(lab.getByText('ID pendente: '+submitted.id,{exact:false})).toBeVisible();
 await expect(prepare).toBeDisabled();
 readable=true;
 await lab.getByRole('button',{name:'Atualizar leitura'}).click();
 await expect(lab.getByText('Tarefa '+submitted.id+' registrada na origem: Na fila.')).toBeVisible({timeout:10000});
 expect(posts).toBe(1);
 expect(calls.some(c=>c.method==='GET'&&c.path==='/training/dataset-forge/jobs/'+submitted.id)).toBe(true);
 expect(calls.filter(c=>c.method==='POST')).toHaveLength(1);
});

test('worker control: explicit start, gateway loss, reload and durable receipt without duplicate POST',async({page})=>{
 let request=null,readable=false,posts=0,finished=false,preflight='queue_empty';
 const now='2026-12-10T20:00:00Z';
 const snapshot={source:'dataset-forge',observedAt:now,jobs:[],jobCount:0,datasets:[],datasetCount:0,models:[],modelCount:0,invalidCount:0};
 const receipt=()=>({id:request.id,status:finished?'finished':'running',updated:now});
 await page.route('**/api/**',async route=>{
  const req=route.request(),path=new URL(req.url()).pathname.slice(4);
  let status=200,body;
  if(path==='/session')body={authenticated:true,setupRequired:false};
  else if(path==='/training/dataset-forge')body=snapshot;
  else if(path==='/training/dataset-forge/worker/preflight'&&req.method()==='GET')body={readiness:preflight};
  else if(path==='/training/dataset-forge/worker'&&req.method()==='POST'){posts++;request=req.postDataJSON();status=502;body={error:'gateway'};}
  else if(path==='/training/dataset-forge/worker'&&req.method()==='GET')body={latest:request&&readable?receipt():null,receipt:request&&readable?receipt():null};
  else if(request&&path==='/training/dataset-forge/worker/'+request.id){if(readable)body={latest:receipt(),receipt:receipt()};else{status=503;body={error:'offline'};}}
  else{status=503;body={error:'fixture'};}
  await route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
 });
 await page.goto('/angular/#training');
 const worker=page.getByRole('region',{name:'Executor de treinamento'});
 const prepare=worker.getByRole('button',{name:'Preparar início do container'});
 const check=worker.getByRole('button',{name:'Verificar se pode iniciar'});
 await expect(prepare).toBeDisabled();
 await check.click();
 await expect(worker.getByText('A fila está vazia.',{exact:false})).toBeVisible();
 await expect(prepare).toBeDisabled();
 expect(posts).toBe(0);
 preflight='ready';await check.click();
 await expect(prepare).toBeEnabled();
 await prepare.click();
 expect(posts).toBe(0);
 await worker.getByRole('button',{name:'Confirmar início do container'}).click();
 await expect(worker.getByText('ID aguardando confirmação:',{exact:false})).toBeVisible();
 expect(posts).toBe(1);expect(request.id).toMatch(/^worker-[a-f0-9]{32}$/);expect(request.expected).toBeNull();expect(request.confirm).toBe(true);
 await page.reload();
 await expect(worker.getByText('ID aguardando confirmação: '+request.id,{exact:false})).toBeVisible();
 await expect(prepare).toBeDisabled();
 readable=true;await worker.getByRole('button',{name:'Consultar executor'}).click();
 await expect(worker.getByRole('status')).toHaveText('Executor em atividade',{timeout:10000});
 await expect(worker.getByText('ID aguardando confirmação:',{exact:false})).toHaveCount(0);
 await expect(prepare).toBeDisabled();
 finished=true;await worker.getByRole('button',{name:'Consultar executor'}).click();
 await expect(worker.getByRole('status')).toHaveText('Invocação encerrada; confira a fila',{timeout:10000});
 await expect(prepare).toBeDisabled();
 await check.click();
 await expect(prepare).toBeEnabled();
 expect(posts).toBe(1);
});

test('completed metrics show recorded loss, preserve reading on 502 and refuse mismatched hashes',async({page})=>{
 const sha='a'.repeat(64),stamp='2026-12-10T20:00:00Z';let mode='ok',posts=0;
 const model={id:'run-metrics',datasetId:'ds-1',kind:'primitive',completedAt:stamp,weightsSha256:sha,reportSha256:sha,promotionApproved:false};
 const snapshot={source:'dataset-forge',observedAt:stamp,jobs:[],jobCount:0,datasets:[],datasetCount:0,models:[model],modelCount:1,invalidCount:0};
 await page.route('**/api/**',async route=>{
  const req=route.request(),path=new URL(req.url()).pathname.slice(4);let status=200,body;
  if(req.method()!=='GET')posts++;
  if(path==='/session')body={authenticated:true,setupRequired:false};
  else if(path==='/training/dataset-forge')body=snapshot;
  else if(path==='/training/dataset-forge/metrics/run-metrics'){
   if(mode==='offline'){status=502;body={error:'gateway'};}
   else body={checkpoint:model.id,datasetId:model.datasetId,kind:model.kind,reportSha256:mode==='wrong'?'b'.repeat(64):sha,weightsSha256:sha,completedAt:stamp,loss:[.4,.3,.2],trainingSeconds:12,trainSamples:100,validationSamples:20,evidence:'completed_export'};
  }else if(path==='/training/asset-forge-2d'){status=503;body={code:'not_configured'};}
  else{status=503;body={code:'worker_disabled'};}
  await route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
 });
 await page.setViewportSize({width:393,height:873});
 await page.goto('/angular/#training');
 await page.getByRole('button',{name:'Métricas de run-metrics'}).click();
 const metrics=page.getByRole('region',{name:'Métricas do checkpoint'});
 await expect(metrics.getByRole('img',{name:'Gráfico da loss de treinamento por época'})).toBeVisible();
 await expect(metrics.getByText('Loss final:',{exact:false})).toContainText('0,2');
 mode='offline';await metrics.getByRole('button',{name:'Consultar métricas'}).click();
 await expect(metrics.getByRole('status')).toContainText('último relatório');
 await expect(metrics.getByRole('img')).toBeVisible();
 mode='wrong';await metrics.getByRole('button',{name:'Consultar métricas'}).click();
 await expect(metrics.getByRole('status')).toContainText('não corresponde');
 await expect(metrics.getByRole('img')).toHaveCount(0);
 await page.getByRole('button',{name:'Asset Forge 2D',exact:true}).click();
 await expect(metrics).toHaveCount(0);
 expect(posts).toBe(0);
});

test('checkpoint comparison displays shared validation evidence and blocks incompatible reports',async({page})=>{
 const sha='a'.repeat(64),stamp='2026-12-10T20:00:00Z';let comparable=true,posts=0;
 const model=id=>({id,datasetId:'ds-1',kind:'primitive',completedAt:stamp,weightsSha256:sha,reportSha256:sha,promotionApproved:false});
 const summary=id=>({checkpoint:id,datasetId:'ds-1',kind:'primitive',weightsSha256:sha,reportSha256:sha,epochs:3,finalLoss:id==='a'?.3:.2,trainingSeconds:12});
 const snapshot={source:'dataset-forge',observedAt:stamp,jobs:[],jobCount:0,datasets:[],datasetCount:0,models:[model('a'),model('b')],modelCount:2,invalidCount:0};
 await page.route('**/api/**',async route=>{
  const req=route.request(),path=new URL(req.url()).pathname.slice(4);let status=200,body;
  if(req.method()!=='GET')posts++;
  if(path==='/session')body={authenticated:true,setupRequired:false};
  else if(path==='/training/dataset-forge')body=snapshot;
  else if(path==='/training/dataset-forge/metrics/compare/a/b')body={comparable,reasons:comparable?[]:['dataset'],reference:summary('a'),candidate:summary('b'),codeRevisionKnown:false,validation:comparable?[{key:'coverage',reference:.8,candidate:.9,delta:.1}]:[],promotionApproved:false};
  else{status=503;body={code:'worker_disabled'};}
  await route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
 });
 await page.goto('/angular/#training');
 const c=page.getByRole('region',{name:'Comparação de checkpoints'});
 await c.getByRole('combobox',{name:'Checkpoint de referência'}).selectOption('a');
 await c.getByRole('combobox',{name:'Checkpoint candidato'}).selectOption('b');
 await c.getByRole('button',{name:'Comparar relatórios'}).click();
 await expect(c.getByRole('row',{name:/Cobertura/})).toContainText('0,9');
 await expect(c.getByText('Revisão de código ausente',{exact:false})).toBeVisible();
 comparable=false;await c.getByRole('button',{name:'Comparar relatórios'}).click();
 await expect(c.getByText('Comparação bloqueada: dados ou contagens diferentes.',{exact:true})).toBeVisible();
 await expect(c.getByRole('row',{name:/Cobertura/})).toHaveCount(0);
 expect(posts).toBe(0);
});

test('A7 requires matching checks and manifest, downgrades stale readings and stays read only',async({page})=>{
 const id='advanced-112-36360d7a82ea3e6322cbd0f9a7e89d17ffd2f4c9';
 const stamp=new Date().toISOString();
 let mode='partial',writes=0;
 await page.route('**/api/**',async route=>{
  const req=route.request(),path=new URL(req.url()).pathname;
  if(req.method()!=='GET'&&path.startsWith('/api/training/'))writes++;
  if(path==='/api/session')return route.fulfill({json:{authenticated:true,setupRequired:false}});
  if(path!=='/api/training/asset-forge-2d'||mode==='offline')return route.fulfill({status:503,json:{code:'unavailable'}});
  const jobs=[{id,datasetId:id,operation:'generate',status:'completed',phase:'completed',total:16800,done:16800,updatedAt:stamp,progressRecent:true}];
  const datasets=[{id,kind:'code',completedAt:stamp,metadataSha256:'b'.repeat(64),splits:{train:3360,validation:3360,test:mode==='partial'?0:3360}}];
  return route.fulfill({json:{source:'asset-forge-2d',observedAt:stamp,jobs,datasets,models:[],jobCount:1,datasetCount:1,modelCount:0,invalidCount:0}});
 });
 await page.setViewportSize({width:360,height:800});
 await page.goto('/angular/#training');
 const lab=page.getByRole('region',{name:'Central de treinamento'});
 await lab.getByRole('button',{name:'Asset Forge 2D',exact:true}).click();
 await expect(lab.getByText(/confirmação do lote está incompleta/)).toBeVisible();
 mode='ready';await lab.getByRole('button',{name:'Atualizar leitura'}).click();
 await expect(lab.getByText(/Lote homologado na origem/)).toBeVisible();
 await expect(lab.getByText(/16800 verificações/)).toBeVisible();
 await expect(lab.getByRole('button',{name:'Preparar treinamento'})).toHaveCount(0);
 mode='offline';await lab.getByRole('button',{name:'Atualizar leitura'}).click();
 await expect(lab.getByText(/Leitura anterior/)).toBeVisible();
 await expect(lab.getByText(/Lote homologado na origem/)).toHaveCount(0);
 expect(writes).toBe(0);
});

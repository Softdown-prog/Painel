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
 let request=null,readable=false,posts=0,finished=false;
 const now='2026-12-10T20:00:00Z';
 const snapshot={source:'dataset-forge',observedAt:now,jobs:[],jobCount:0,datasets:[],datasetCount:0,models:[],modelCount:0,invalidCount:0};
 const receipt=()=>({id:request.id,status:finished?'finished':'running',updated:now});
 await page.route('**/api/**',async route=>{
  const req=route.request(),path=new URL(req.url()).pathname.slice(4);
  let status=200,body;
  if(path==='/session')body={authenticated:true,setupRequired:false};
  else if(path==='/training/dataset-forge')body=snapshot;
  else if(path==='/training/dataset-forge/worker'&&req.method()==='POST'){posts++;request=req.postDataJSON();status=502;body={error:'gateway'};}
  else if(path==='/training/dataset-forge/worker'&&req.method()==='GET')body={latest:request&&readable?receipt():null,receipt:request&&readable?receipt():null};
  else if(request&&path==='/training/dataset-forge/worker/'+request.id){if(readable)body={latest:receipt(),receipt:receipt()};else{status=503;body={error:'offline'};}}
  else{status=503;body={error:'fixture'};}
  await route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
 });
 await page.goto('/angular/#training');
 const worker=page.getByRole('region',{name:'Executor de treinamento'});
 const prepare=worker.getByRole('button',{name:'Preparar início do container'});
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
 await expect(prepare).toBeEnabled();
 expect(posts).toBe(1);
});

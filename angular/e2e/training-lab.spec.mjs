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

import {test,expect} from '@playwright/test';
test('CI local live: fila, execução, falha, desconexão e cursor sem duplicação',async({page})=>{
 const sha='a'.repeat(40),missing='b'.repeat(40),id=sha+'.ABC123',failed=sha+'.DEF456';
 let status='queued',offline=false,lines=[],authenticated=true;
 const calls=[];const stamp='2026-12-10T00:00:00Z';
 const run=()=>({id,sha,branch:'main',status,queuedAt:stamp,observedAt:stamp,finishedAt:status==='passed'?stamp:null,exitCode:status==='passed'?0:null,durationSeconds:status==='passed'?4:null,currentStage:status==='running'?'unit':null,stages:[{id:'unit',status:status==='passed'?'passed':'running'}],logCount:lines.length,omittedLines:0,fresh:true});
 await page.route('**/api/**',async route=>{
  const req=route.request(),url=new URL(req.url()),path=url.pathname.slice(4);let code=200,body;
  if(path==='/session')body={authenticated,setupRequired:false};
  else if(path.startsWith('/local-ci/')){
   calls.push({method:req.method(),path,after:url.searchParams.get('after')});
   if(!authenticated){code=401;body={error:'auth'};}
   else if(offline){code=502;body={error:'gateway'};}
   else if(path.endsWith('/runs/'+id)){const after=Number(url.searchParams.get('after'));body={run:run(),logs:lines.slice(after).map((line,i)=>({seq:after+i+1,line})),nextCursor:lines.length};}
   else body={project:'asset-forge-2d',branch:'main',commits:[sha,missing],observedAt:stamp,runs:[run(),{...run(),id:failed,status:'failed',exitCode:1,finishedAt:stamp,durationSeconds:3}]};
  }else{code=503;body={error:'fixture'};}
  await route.fulfill({status:code,contentType:'application/json',body:JSON.stringify(body)});
 });
 await page.goto('/angular/#deployments');const ci=page.getByRole('region',{name:'CI local ao vivo'});
 await expect(ci.getByText('Sem execução registrada na projeção local')).toBeVisible();
 await expect(ci.getByRole('button',{name:/Falhou/})).toBeVisible();
 await ci.getByRole('button',{name:/Na fila/}).click();
 status='running';lines=['A7_CI_EVENT unit start'];
 const detail=ci.getByRole('region',{name:'Detalhes da execução local'});
 await expect(detail.getByRole('heading',{name:'Rodando'})).toBeVisible({timeout:8000});
 await expect(detail.locator('pre span')).toHaveCount(1);
 offline=true;await expect(ci.getByText('Atualização temporariamente indisponível.',{exact:false})).toBeVisible({timeout:8000});
 await expect(detail.locator('pre span')).toHaveCount(1);
 status='passed';lines.push('2 passed in 0.50s');offline=false;
 await expect(detail.getByRole('heading',{name:'Passou'})).toBeVisible({timeout:8000});
 await expect(detail.locator('pre span')).toHaveCount(2);
 expect(calls.some(c=>c.after==='1')).toBe(true);expect(calls.every(c=>c.method==='GET')).toBe(true);
 authenticated=false;
 await expect(ci.getByText('Sessão não autorizada.',{exact:false})).toBeVisible({timeout:8000});
 await expect(ci.locator('pre')).toHaveCount(0);
});

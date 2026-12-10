import {test,expect} from '@playwright/test';
async function mock(page,authenticated){
 const requests=[];
 await page.route('**/api/**',async route=>{
  const req=route.request(),path=new URL(req.url()).pathname.slice(4);
  requests.push({method:req.method(),path});
  let body={},status=200;
  if(path==='/session')body={authenticated,setupRequired:false};
  else if(path==='/terminal/ssh/status')body={enabled:true,configured:true};
  else if(path==='/terminal/ssh/jobs/current')body={job:null};
  else {status=503;body={error:'Leitura não disponível na fixture'};}
  await route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
 });
 return requests;
}
test('authenticated task search navigates directly to terminal without executing a command',async({page})=>{
 const requests=await mock(page,true);
 await page.goto('/angular/#overview');
 const tools=page.getByRole('region',{name:'Encontrar ferramentas do Painel'});
 await expect(tools).toBeVisible();
 await tools.getByRole('searchbox',{name:'Buscar tarefa ou ferramenta'}).fill('erro 502');
 await expect(tools.getByRole('link')).toHaveCount(1);
 await tools.getByRole('link',{name:'Recuperar ou executar tarefa SSH'}).click();
 await expect(page).toHaveURL(/#terminal$/);
 await expect(page.getByRole('heading',{name:'Terminal VPS',exact:true}).first()).toBeVisible();
 await expect(page.locator('#sshCommand')).toHaveValue('');
 expect(requests.every(r=>r.method==='GET')).toBe(true);
});
test('task directory is not visible without administrative authentication',async({page})=>{
 await mock(page,false);
 await page.goto('/angular/#overview');
 await expect(page.getByRole('heading',{name:'Acesso administrativo'})).toBeVisible();
 await expect(page.getByText('O que você quer fazer?',{exact:true})).toHaveCount(0);
});
test('task navigation remains usable on a narrow mobile viewport',async({page})=>{
 await page.setViewportSize({width:393,height:873});
 await mock(page,true);
 await page.goto('/angular/#overview');
 const tools=page.getByRole('region',{name:'Encontrar ferramentas do Painel'});
 await tools.getByRole('searchbox').fill('sem-correspondencia');
 await expect(tools.getByText('Nenhuma ferramenta corresponde', {exact:false})).toBeVisible();
 await tools.getByRole('button',{name:'Limpar busca'}).click();
 await tools.getByRole('button',{name:'Mostrar todas as ferramentas'}).click();
 await expect(tools.getByRole('link',{name:'Consultar PostgreSQL'})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
});

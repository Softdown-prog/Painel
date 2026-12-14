import {test,expect} from '@playwright/test';

const id='f'.repeat(32);
const makeJob=(state='running',output='')=>({
 id,state,startedAt:'2026-10-31T20:00:00.000Z',
 finishedAt:state==='running'?null:'2026-10-31T20:00:10.000Z',
 exitCode:state==='completed'?0:null,output,truncated:false,
 durationMs:10000,error:null,fingerprint:'a'.repeat(16)
});

async function fixture(page,{onCurrent,onCancel,initialOutput=''}={}){
 const requests=[];
 let started=false;
 let activeId=id;
 await page.route('**/api/**',async route=>{
  const req=route.request();
  const path=new URL(req.url()).pathname.slice('/api'.length);
  const method=req.method();
  requests.push({method,path});
  let status=200,body;
  if(path==='/session'&&method==='GET'){
   body={authenticated:true,setupRequired:false};
  }else if(path==='/terminal/ssh/status'&&method==='GET'){
   body={enabled:true,configured:true};
  }else if((path==='/terminal/ssh/jobs/current'||path==='/terminal/ssh/jobs/'+activeId)&&method==='GET'){
   body=started?(await onCurrent?.())??{job:null}:{job:null};
   if(body.job)body={job:{...body.job,id:activeId}};
  }else if(path==='/terminal/ssh/jobs'&&method==='POST'){
   started=true;activeId=req.postDataJSON().requestId;
   body={job:{...makeJob('running',initialOutput),id:activeId}};
   status=202;
  }else if(path==='/terminal/ssh/jobs/'+activeId+'/cancel'&&method==='POST'){
   body=onCancel?await onCancel():{job:makeJob('cancelled','interrompida')};
   body={job:{...body.job,id:activeId}};
  }else{
   status=503;
   body={error:'Mock não configurado: '+method+' '+path};
  }
  await route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
 });
 return {requests};
}
async function startJob(page){
 await page.goto('/angular/#terminal');
 await expect(page.getByText('Terminal SSH habilitado e configurado')).toBeVisible();
 await page.locator('#sshCommand').fill('printf teste');
 await page.getByRole('button',{name:'Preparar execução'}).click();
 await page.getByRole('button',{name:'Confirmar execução'}).click();
 await expect(page.getByRole('region',{name:'Acompanhamento da tarefa SSH'})).toContainText('Em execução');
}

test('Terminal bloqueia sobreposição de polls e ignora resposta antiga após cancelar',async({page})=>{
 let pollingCount=0,releaseOld;
 const oldResponse=new Promise(resolve=>{releaseOld=resolve;});
 const state=await fixture(page,{
  onCurrent:async()=>{
   pollingCount++;
   if(pollingCount===1){
    await oldResponse;
    return {job:makeJob('running','saída antiga')};
   }
   return {job:makeJob('cancelled','interrompida')};
  }
 });
 await startJob(page);
 await expect.poll(()=>pollingCount,{timeout:7000}).toBe(1);
 await page.getByRole('button',{name:'Atualizar saída'}).click();
 expect(pollingCount).toBe(1); // one HTTP GET per generation
 await page.getByRole('button',{name:'Solicitar interrupção'}).click();
 await page.getByRole('button',{name:'Confirmar interrupção'}).click();
 await expect(page.getByRole('region',{name:'Acompanhamento da tarefa SSH'})).toContainText('Cancelada');
 releaseOld();
 await expect(page.getByRole('region',{name:'Acompanhamento da tarefa SSH'})).not.toContainText('Em execução');
 await expect(page.getByRole('region',{name:'Resultado do terminal'})).toContainText('interrompida');
 expect(state.requests.filter(r=>r.method==='POST'&&r.path==='/terminal/ssh/jobs')).toHaveLength(1);
});

test('Terminal conserva tarefa incerta e bloqueia segunda execução quando API perde registro',async({page})=>{
 let pollCount=0;
 const state=await fixture(page,{
  onCurrent:async()=>{
   pollCount++;
   return {job:null}; // API restarted; remote command might still be active.
  }
 });
 await startJob(page);
 await expect.poll(()=>pollCount,{timeout:7000}).toBeGreaterThan(0);
 await expect(page.getByRole('alert')).toContainText('Tarefa não localizada');
 await expect(page.getByRole('region',{name:'Acompanhamento da tarefa SSH'})).toContainText('Tarefa não localizada');
 await expect(page.getByRole('button',{name:'Preparar execução'})).toBeDisabled();
 await expect(page.locator('#sshCommand')).toBeDisabled();
 expect(state.requests.filter(r=>r.method==='POST'&&r.path==='/terminal/ssh/jobs')).toHaveLength(1);
});

test('Terminal recupera atualização confirmada depois de consulta incerta',async({page})=>{
 let count=0;
 await fixture(page,{
  onCurrent:async()=>{
   count++;
   return count===1?{job:null}:{job:makeJob('completed','operação concluída')};
  }
 });
 await startJob(page);
 await expect(page.getByRole('alert')).toContainText('Tarefa não localizada',{timeout:7000});
 await page.getByRole('button',{name:'Atualizar saída'}).click();
 await expect(page.getByRole('region',{name:'Resultado do terminal'})).toContainText('operação concluída');
 await expect(page.getByRole('alert')).toHaveCount(0);
 await expect(page.getByRole('button',{name:'Preparar execução'})).toBeDisabled(); // Empty command after success.
 await page.locator('#sshCommand').fill('uptime');
 await expect(page.getByRole('button',{name:'Preparar execução'})).toBeEnabled();
});

test('Botão copiar no final da saída parcial e concluída transfere texto exato para a área de transferência',async({page,context})=>{
 await context.grantPermissions(['clipboard-read','clipboard-write']);
 const partial='linha um\n{ "status": "ok" }\n<texto puro>\n';
 const final=partial+'final: sucesso\n';
 let completed=false;
 await fixture(page,{
  initialOutput:partial,
  onCurrent:async()=>({job:makeJob(completed?'completed':'running',completed?final:partial)})
 });
 await startJob(page);
 const running=page.getByRole('region',{name:'Saída parcial do terminal'});
 await expect(running.locator('pre')).toHaveText(partial);
 const copyPartial=running.getByRole('button',{name:'Copiar saída'});
 await expect(copyPartial).toBeVisible();
 await copyPartial.click();
 await expect(running.getByRole('button',{name:/Copiado/})).toBeVisible();
 expect(await page.evaluate(()=>navigator.clipboard.readText())).toBe(partial);

 completed=true;
 await page.getByRole('button',{name:'Atualizar saída'}).click();
 const result=page.getByRole('region',{name:'Resultado do terminal'});
 await expect(result.locator('pre')).toHaveText(final);
 await expect(running).toHaveCount(0);
 const copyFinal=result.getByRole('button',{name:'Copiar saída'});
 await expect(copyFinal).toBeVisible(); // feedback reiniciado após nova saída
 await copyFinal.click();
 await expect(result.getByRole('button',{name:/Copiado/})).toBeVisible();
 expect(await page.evaluate(()=>navigator.clipboard.readText())).toBe(final);
});

test('Falha na permissão de clipboard exibe erro sem anunciar cópia concluída',async({page})=>{
 await page.addInitScript(()=>{
  Object.defineProperty(navigator,'clipboard',{
   configurable:true,value:{writeText:async()=>{throw new Error('Permissão bloqueada');}}
  });
 });
 await fixture(page,{initialOutput:'saída administrativa'});
 await startJob(page);
 const running=page.getByRole('region',{name:'Saída parcial do terminal'});
 await running.getByRole('button',{name:'Copiar saída'}).click();
 await expect(running.getByRole('alert')).toContainText('Não foi possível copiar');
 await expect(running.getByRole('button',{name:'Copiar saída'})).toBeVisible();
 await expect(running.getByRole('button',{name:/Copiado/})).toHaveCount(0);
});

test('Não oferece cópia de texto fictício enquanto saída está vazia',async({page})=>{
 await fixture(page);
 await startJob(page);
 const running=page.getByRole('region',{name:'Saída parcial do terminal'});
 await expect(running.locator('pre')).toContainText('aguardando saída');
 await expect(running.getByRole('button',{name:'Copiar saída'})).toBeDisabled();
});


test('502 após POST, recarga e recuperação pelo mesmo ID sem reenviar',async({page})=>{
 const {TerminalJobManager,handleSshTerminalJobRoute}=await import('../../server/terminal-jobs.ts');
 let idSent,posts=0,executions=0,offline=true;
 let complete;
 const done=new Promise(resolve=>{complete=resolve;});
 const manager=new TerminalJobManager(async(command,onData)=>{
  expect(command).toBe('printf teste');executions++;
  await done;onData('saída recuperada');return 0;
 });
 await page.route('**/api/**',async route=>{
  const req=route.request(),path=new URL(req.url()).pathname.slice(4);
  let status=200,body;
  if(path==='/session')body={authenticated:true,setupRequired:false};
  else if(path==='/terminal/ssh/status')body={enabled:true,configured:true};
  else if(path.startsWith('/terminal/ssh/jobs')){
   const isSubmit=path==='/terminal/ssh/jobs'&&req.method()==='POST';
   if(isSubmit){posts++;idSent=req.postDataJSON().requestId;}
   await handleSshTerminalJobRoute({url:path,method:req.method()},{},{
    manager,enabled:true,configured:true,body:async()=>req.postDataJSON(),
    send:(_res,code,data)=>{status=code;body=data;}
   });
   // Lose the actual successful API response, after the real manager accepted it.
   if(isSubmit||(offline&&path==='/terminal/ssh/jobs/'+idSent)){status=502;body={error:'gateway'};}
  }else{status=404;body={error:'missing'};}
  await route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
 });
 await page.goto('/angular/#terminal');
 await expect(page.getByText('Terminal SSH habilitado e configurado')).toBeVisible();
 await page.locator('#sshCommand').fill('printf teste');
 await page.getByRole('button',{name:'Preparar execução'}).click();
 await page.getByRole('button',{name:'Confirmar execução'}).click();
 await expect(page.getByRole('alert')).toContainText('Sem conexão com o Painel');
 await page.reload();
 await expect(page.locator('code').filter({hasText:idSent})).toBeVisible();
 expect(executions).toBe(1);
 complete();offline=false;
 await expect(page.getByRole('region',{name:'Resultado do terminal'})).toContainText('saída recuperada',{timeout:10000});
 expect(posts).toBe(1);
 expect(executions).toBe(1);
 expect(await page.evaluate(()=>localStorage.getItem('panel.terminal.ids.v1'))).toBe(JSON.stringify([idSent]));
 const persisted=await page.evaluate(()=>JSON.parse(localStorage.getItem('panel.terminal.confirmed.v1')));
 expect(Object.keys(persisted)).toEqual([idSent]);
 expect(Object.keys(persisted[idSent]).sort()).toEqual(['at','state']);
 expect(persisted[idSent].state).toBe('completed');
 expect(JSON.stringify(persisted)).not.toContain('saída recuperada');
 expect(JSON.stringify(persisted)).not.toContain('printf teste');
});


test('recupera após fechar a aba, autenticar novamente e receber 410',async({context,page})=>{
 let authenticated=true,idSent,posts=0,state='running',offline=false,expired=false;
 await context.route('**/api/**',async route=>{
  const req=route.request(),path=new URL(req.url()).pathname.slice(4),method=req.method();
  let status=200,body;
  if(path==='/session')body={authenticated,setupRequired:false};
  else if(path==='/login'&&method==='POST'){authenticated=true;body={ok:true};}
  else if(!authenticated){status=401;body={error:'Sessão necessária'};}
  else if(path==='/terminal/ssh/status')body={enabled:true,configured:true};
  else if(path==='/terminal/ssh/jobs/current')body={job:null};
  else if(path==='/terminal/ssh/jobs'&&method==='POST'){
   posts++;idSent=req.postDataJSON().requestId;status=202;body={job:{...makeJob('running','parcial'),id:idSent}};
  }else if(path==='/terminal/ssh/jobs/'+idSent){
   if(offline){status=502;body={error:'gateway'};}
   else if(expired){status=410;body={error:'Tarefa expirada.'};}
   else body={job:{...makeJob(state,state==='running'?'parcial':'saída final'),id:idSent}};
  }else{status=404;body={error:'missing'};}
  await route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
 });
 await startJob(page);
 offline=true;
 await expect(page.getByRole('alert')).toContainText('Último estado confirmado: Em execução',{timeout:7000});
 await expect(page.getByRole('region',{name:'Acompanhamento da tarefa SSH'})).toContainText('Estado não confirmado');
 await page.close();authenticated=false;offline=false;state='completed';
 const reopened=await context.newPage();await reopened.goto('/angular/#terminal');
 await expect(reopened.locator('#login-password')).toBeVisible();
 await expect(reopened.getByText('saída final')).toHaveCount(0);
 await reopened.locator('#login-password').fill('senha-de-teste-sem-credenciais-reais');
 await reopened.getByRole('button',{name:'Entrar',exact:true}).click();
 await expect(reopened.getByRole('region',{name:'Resultado do terminal'})).toContainText('saída final');
 await expect(reopened.getByRole('region',{name:'Acompanhamento da tarefa SSH'})).toContainText(idSent);
 expect(posts).toBe(1);
 expired=true;await reopened.reload();
 await expect(reopened.getByRole('alert')).toContainText('Tarefa expirada');
 await expect(reopened.getByText('saída final')).toHaveCount(0);
 expect(posts).toBe(1);
});


test('502 na sessão bloqueia dados e recupera a tarefa original após recarregar, sem nova execução',async({page})=>{
 const {TerminalJobManager,handleSshTerminalJobRoute}=await import('../../server/terminal-jobs.ts');
 const {execFile}=await import('node:child_process');
 const {promisify}=await import('node:util');
 const run=promisify(execFile);
 const command='printf tarefa-original';
 let idSent,posts=0,executions=0,sessionOffline=false,authenticated=true;
 let release;
 const gate=new Promise(resolve=>{release=resolve;});
 const requests=[];
 const manager=new TerminalJobManager(async(cmd,onData)=>{
  expect(cmd).toBe(command);executions++;
  const {stdout}=await run('printf',['%s','tarefa-original']);
  onData(stdout);await gate;return 0;
 });
 await page.route('**/api/**',async route=>{
  const req=route.request(),path=new URL(req.url()).pathname.slice(4),method=req.method();
  requests.push({path,method});let status=200,body;
  if(path==='/session'){
   if(sessionOffline){status=502;body={code:'UPSTREAM_UNAVAILABLE',error:'gateway',upstreamStatus:502};}
   else body={authenticated,setupRequired:false};
  }else if(!authenticated||sessionOffline){status=401;body={error:'Sessão necessária'};}
  else if(path==='/terminal/ssh/status')body={enabled:true,configured:true};
  else if(path.startsWith('/terminal/ssh/jobs')){
   if(path==='/terminal/ssh/jobs'&&method==='POST'){posts++;idSent=req.postDataJSON().requestId;}
   await handleSshTerminalJobRoute({url:path,method},{},{manager,enabled:true,configured:true,
    body:async()=>req.postDataJSON(),send:(_res,code,data)=>{status=code;body=data;}});
  }else{status=503;body={error:'Fixture sem métricas'};}
  await route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
 });
 try{
  await page.goto('/angular/#terminal');
  await expect(page.getByText('Terminal SSH habilitado e configurado')).toBeVisible();
  await page.locator('#sshCommand').fill(command);
  await page.getByRole('button',{name:'Preparar execução'}).click();
  await page.getByRole('button',{name:'Confirmar execução'}).click();
  await expect(page.getByRole('region',{name:'Acompanhamento da tarefa SSH'})).toContainText(idSent||'Em execução');
  await expect(page.getByRole('region',{name:'Saída parcial do terminal'})).toContainText('tarefa-original',{timeout:10000});
  sessionOffline=true;
  await page.reload();
  await expect(page.getByRole('alert')).toContainText('API indisponível — sessão não confirmada');
  await expect(page.getByRole('alert')).toContainText('UPSTREAM_UNAVAILABLE');
  await expect(page.locator('panel-vps-terminal')).toHaveCount(0);
  await expect(page.getByText(idSent,{exact:true})).toHaveCount(0);
  await expect(page.getByText('tarefa-original',{exact:true})).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Retomar última tarefa'})).toHaveCount(0);
  await expect(page.locator('#login-password')).toHaveCount(0);
  const before=requests.filter(x=>x.path.startsWith('/terminal/')).length;
  await page.getByRole('button',{name:'Verificar sessão'}).click();
  await expect(page.getByRole('alert')).toContainText('HTTP 502');
  await expect(page.getByRole('button',{name:'Verificar sessão'})).toBeEnabled();
  expect(requests.filter(x=>x.path.startsWith('/terminal/'))).toHaveLength(before);
  release();sessionOffline=false;
  await page.getByRole('button',{name:'Verificar sessão'}).click();
  await expect(page.getByRole('button',{name:'Retomar última tarefa'})).toBeEnabled();
  await page.getByRole('button',{name:'Retomar última tarefa'}).click();
  await expect(page.getByRole('region',{name:'Resultado do terminal'})).toContainText('tarefa-original');
  await expect(page.getByRole('region',{name:'Acompanhamento da tarefa SSH'})).toContainText(idSent);
  expect(requests.some(x=>x.method==='GET'&&x.path==='/terminal/ssh/jobs/'+idSent)).toBe(true);
  expect(posts).toBe(1);expect(executions).toBe(1);
  authenticated=false;await page.reload();
  await expect(page.locator('#login-password')).toBeVisible();
  await expect(page.getByRole('button',{name:'Retomar última tarefa'})).toHaveCount(0);
  await expect(page.locator('panel-vps-terminal')).toHaveCount(0);
  expect(posts).toBe(1);
 }finally{release();}
});


test('histórico somente leitura não substitui o ID pendente 404 nem libera novos comandos após recarga',async({page})=>{
 const pending='a'.repeat(32),older='b'.repeat(32),expired='c'.repeat(32);
 const history=[pending,older,expired];let authenticated=true,olderStatus=200;const requests=[];
 await page.addInitScript(({history})=>{
  if(!localStorage.getItem('panel.terminal.ids.v1'))localStorage.setItem('panel.terminal.ids.v1',JSON.stringify(history));
 },{history});
 await page.route('**/api/**',async route=>{
  const req=route.request(),path=new URL(req.url()).pathname.slice(4),method=req.method();
  requests.push({path,method});let status=200,body;
  if(path==='/session')body={authenticated,setupRequired:false};
  else if(!authenticated){status=401;body={error:'Sessão necessária'};}
  else if(path==='/terminal/ssh/status')body={enabled:true,configured:true};
  else if(path==='/terminal/ssh/jobs/'+pending){status=404;body={error:'Tarefa não encontrada.'};}
  else if(path==='/terminal/ssh/jobs/'+older){status=olderStatus;body=status===200?{job:{...makeJob('completed','saída histórica original'),id:older}}:{error:'gateway'};}
  else if(path==='/terminal/ssh/jobs/'+expired){status=410;body={error:'Tarefa expirada.'};}
  else{status=503;body={error:'Não esperado'};}
  await route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
 });
 await page.goto('/angular/#terminal');
 const blocked=page.getByRole('region',{name:'Bloqueio de novas execuções'});
 await expect(blocked).toContainText(pending);await expect(blocked).toContainText('Tarefa não localizada');
 await expect(page.locator('#terminalHistory')).toBeEnabled();
 await page.locator('#terminalHistory').selectOption(older);
 const view=page.getByRole('region',{name:'Consulta de histórico do Terminal'});
 await expect(view).toContainText(older);await expect(view.locator('pre')).toHaveText('saída histórica original');
 await expect(blocked).toContainText(pending);
 await expect(page.locator('#sshCommand')).toBeDisabled();
 await expect(page.getByRole('button',{name:'Preparar execução'})).toBeDisabled();
 // A second lookup failure must not change the original guard or show an earlier output.
 olderStatus=502;await view.getByRole('button',{name:'Atualizar consulta do histórico'}).click();
 await expect(view.getByRole('alert')).toContainText('HTTP 502');await expect(view.locator('pre')).toHaveCount(0);
 await page.locator('#terminalHistory').selectOption(expired);
 await expect(view.getByRole('alert')).toContainText('expirada (HTTP 410)');
 await expect(blocked).toContainText(pending);
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('panel.terminal.ids.v1')))).toEqual(history);
 await page.reload();
 await expect(blocked).toContainText(pending);await expect(blocked).toContainText('Tarefa não localizada');
 await expect(page.getByRole('button',{name:'Preparar execução'})).toBeDisabled();
 await expect(view).toHaveCount(0);
 olderStatus=200;await page.locator('#terminalHistory').selectOption(older);
 await expect(view.locator('pre')).toHaveText('saída histórica original');
 // A 401 on the history GET locks the shell, not just this view.
 authenticated=false;await view.getByRole('button',{name:'Atualizar consulta do histórico'}).click();
 await expect(page.locator('#login-password')).toBeVisible();
 await expect(page.locator('panel-vps-terminal')).toHaveCount(0);
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('panel.terminal.ids.v1')))).toEqual(history);
 expect(requests.filter(x=>x.method==='POST')).toHaveLength(0);
 expect(requests.some(x=>x.method==='GET'&&x.path==='/terminal/ssh/jobs/'+older)).toBe(true);
});

test('recibo real no disco do supervisor recupera saída após 502 e fechamento da aba com uma execução',async({context,page})=>{
 const {PersistentTerminalJobManager}=await import('../../server/terminal-persistent.ts');
 const {handleSshTerminalJobRoute}=await import('../../server/terminal-jobs.ts');
 const {execFile}=await import('node:child_process');
 const {promisify}=await import('node:util');
 const {mkdtemp,readFile,writeFile,rm}=await import('node:fs/promises');
 const {tmpdir}=await import('node:os');
 const {join}=await import('node:path');
 const {fileURLToPath}=await import('node:url');
 const directory=await mkdtemp(join(tmpdir(),'panel-receipt-'));
 const fixture=fileURLToPath(new URL('./fixtures/terminal-host-fixture.py',import.meta.url));
 const source=fileURLToPath(new URL('../../operations/terminal_host_jobs.py',import.meta.url));
 const command='printf "recibo-ok\\nFAKE_SECRET_DO_NOT_PERSIST\\n"; printf x >> contador; while [ ! -f liberar ]; do sleep 0.1; done';
 let idSent,posts=0,offline=false,authenticated=true,execution;
 const call=async(action,id='-')=>JSON.parse((await promisify(execFile)('python3',[fixture,source,directory,action,id],{cwd:directory,timeout:25000})).stdout);
 let manager=new PersistentTerminalJobManager(async(action,id,cmd)=>{
  if(action==='start'){
   expect(cmd).toBe(command);
   const response=await call(action,id);
   if(!execution)execution=call('run',id).then(result=>({result}),error=>({error}));
   return response;
  }
  return call(action,id);
 });
 await context.route('**/api/**',async route=>{
  const req=route.request(),path=new URL(req.url()).pathname.slice(4),method=req.method();
  let status=200,body;
  if(path==='/session')body={authenticated,setupRequired:false};
  else if(!authenticated){status=401;body={error:'Sessão necessária'};}
  else if(path==='/terminal/ssh/status')body={enabled:true,configured:true};
  else if(path.startsWith('/terminal/ssh/jobs')){
   if(method==='POST'){posts++;idSent=req.postDataJSON().requestId;}
   await handleSshTerminalJobRoute({url:path+new URL(req.url()).search,method},{},{manager,enabled:true,configured:true,body:async()=>req.postDataJSON(),send:(_res,code,data)=>{status=code;body=data;}});
   if(offline){status=502;body={error:'gateway'};}
  }else{status=503;body={error:'Fixture'};}
  await route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
 });
 try{
  await page.goto('/angular/#terminal');
  await expect(page.getByText('Terminal SSH habilitado e configurado')).toBeVisible();
  await page.locator('#sshCommand').fill(command);
  await page.getByRole('button',{name:'Preparar execução'}).click();
  await page.getByRole('button',{name:'Confirmar execução'}).click();
  await expect(page.getByRole('region',{name:'Acompanhamento da tarefa SSH'})).toContainText('Em execução');
  await expect.poll(async()=>readFile(join(directory,'contador'),'utf8').catch(()=>''),{timeout:10000}).toBe('x');
  offline=true;
  await expect(page.getByRole('alert')).toContainText('Sem conexão com o Painel',{timeout:10000});
  await expect(page.getByRole('button',{name:'Preparar execução'})).toBeDisabled();
  await page.close();
  await writeFile(join(directory,'liberar'),'ok');
  const finished=await execution;
  expect(finished.error).toBeUndefined();expect(finished.result.exitCode).toBe(0);
  // New manager and browser: only the host files carry the final result.
  manager=new PersistentTerminalJobManager((action,id)=>call(action,id));offline=false;
  const reopened=await context.newPage();await reopened.goto('/angular/#terminal');
  const tracked=reopened.getByRole('region',{name:'Acompanhamento da tarefa SSH'});
  await expect(tracked).toContainText(idSent);await expect(tracked).toContainText('Concluída');
  await tracked.getByText('Recibo da tarefa (somente leitura)',{exact:true}).click();
  const receipt=tracked.locator('details');
  await expect(receipt.locator('pre')).toHaveText('recibo-ok');
  await expect(receipt).toContainText('Código 0');
  await expect(receipt).not.toContainText('FAKE_SECRET_DO_NOT_PERSIST');
  const stored=JSON.parse(await readFile(join(directory,'job-'+idSent+'.json'),'utf8'));
  expect(stored.receipt.state).toBe('completed');expect(stored.receipt.output).toBe('recibo-ok');
  expect(stored.receipt.outputOmitted).toBe(true);expect(JSON.stringify(stored)).not.toContain('FAKE_SECRET_DO_NOT_PERSIST');
  expect(await readFile(join(directory,'contador'),'utf8')).toBe('x');expect(posts).toBe(1);
  // The same persisted receipt is accessible from historical read-only mode.
  const pending='e'.repeat(32);
  await reopened.evaluate(({pending,id})=>localStorage.setItem('panel.terminal.ids.v1',JSON.stringify([pending,id])),{pending,id:idSent});
  await reopened.reload();
  await expect(reopened.getByRole('region',{name:'Bloqueio de novas execuções'})).toContainText(pending);
  await reopened.locator('#terminalHistory').selectOption(idSent);
  const historical=reopened.getByRole('region',{name:'Consulta de histórico do Terminal'});
  await expect(historical.locator('pre')).toHaveText('recibo-ok');
  await expect(historical).not.toContainText('FAKE_SECRET_DO_NOT_PERSIST');
  expect(posts).toBe(1);
  authenticated=false;await reopened.reload();
  await expect(reopened.locator('#login-password')).toBeVisible();
  await expect(reopened.locator('panel-vps-terminal')).toHaveCount(0);
 }finally{
  await writeFile(join(directory,'liberar'),'ok').catch(()=>{});
  if(execution)await execution;
  await rm(directory,{recursive:true,force:true});
 }
});

test('nova sessão sem histórico local retoma tarefa do servidor sem POST e preserva ID até conclusão',async({page})=>{
 const original='1'.repeat(32);let offline=true,finished=false;const requests=[];
 await page.route('**/api/**',async route=>{
  const req=route.request(),path=new URL(req.url()).pathname.slice(4),method=req.method();requests.push({path,method});
  let status=200,body;
  if(path==='/session')body={authenticated:true,setupRequired:false};
  else if(path==='/terminal/ssh/status')body={enabled:true,configured:true};
  else if(path==='/terminal/ssh/jobs/current'||path==='/terminal/ssh/jobs/'+original){
   if(offline){status=502;body={error:'gateway'};}
   else body={job:{...makeJob(finished?'completed':'running',finished?'OK':'parcial'),id:original}};
  }else{status=503;body={error:'fixture'};}
  await route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
 });
 await page.goto('/angular/#overview');
 await expect(page.getByRole('button',{name:'Retomar última tarefa'})).toBeVisible();
 expect(await page.evaluate(()=>localStorage.getItem('panel.terminal.ids.v1'))).toBeNull();
 await page.getByRole('button',{name:'Retomar última tarefa'}).click();
 await expect(page.getByRole('alert')).toContainText('Sem conexão com o Painel');
 await expect(page.locator('#sshCommand')).toBeDisabled();
 offline=false;
 await page.getByRole('button',{name:'Localizar última tarefa no servidor'}).click();
 const tracked=page.getByRole('region',{name:'Acompanhamento da tarefa SSH'});
 await expect(tracked).toContainText(original);
 await expect(page.locator('#sshCommand')).toBeDisabled();
 finished=true;await page.reload();
 await expect(tracked).toContainText('Concluída');
 await expect(page.getByRole('region',{name:'Resultado do terminal'})).toContainText('OK');
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('panel.terminal.ids.v1'))[0])).toBe(original);
 expect(requests.every(r=>r.method==='GET')).toBe(true);
});

test('localizar tarefa do servidor diferente do ID pendente nunca libera bloqueio',async({page})=>{
 const pending='2'.repeat(32),other='3'.repeat(32);const requests=[];
 await page.addInitScript(id=>{if(!localStorage.getItem('panel.terminal.ids.v1'))localStorage.setItem('panel.terminal.ids.v1',JSON.stringify([id]));},pending);
 await page.route('**/api/**',async route=>{
  const req=route.request(),path=new URL(req.url()).pathname.slice(4),method=req.method();requests.push({path,method});
  let status=200,body;
  if(path==='/session')body={authenticated:true,setupRequired:false};
  else if(path==='/terminal/ssh/status')body={enabled:true,configured:true};
  else if(path==='/terminal/ssh/jobs/'+pending){status=404;body={error:'missing'};}
  else if(path==='/terminal/ssh/jobs/current'||path==='/terminal/ssh/jobs/'+other)body={job:{...makeJob('completed','OK'),id:other}};
  else{status=503;body={error:'fixture'};}
  await route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
 });
 await page.goto('/angular/#terminal');
 const blocked=page.getByRole('region',{name:'Bloqueio de novas execuções'});
 await expect(blocked).toContainText(pending);
 await page.getByRole('button',{name:'Localizar última tarefa no servidor'}).click();
 const view=page.getByRole('region',{name:'Consulta de histórico do Terminal'});
 await expect(view).toContainText(other);await expect(view.locator('pre')).toHaveText('OK');
 await expect(blocked).toContainText(pending);
 await expect(page.locator('#sshCommand')).toBeDisabled();
 await page.reload();await expect(blocked).toContainText(pending);
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('panel.terminal.ids.v1')))).toEqual([pending,other]);
 expect(requests.every(r=>r.method==='GET')).toBe(true);
});

test('recibo de tarefa concluída ausente permite comando novo, mas não reenvia o anterior',async({page})=>{
 const old='5'.repeat(32);const at='2026-12-09T04:39:40.389Z';const posts=[];
 await page.addInitScript(({id,at})=>{
  if(!localStorage.getItem('panel.terminal.ids.v1')){
   localStorage.setItem('panel.terminal.ids.v1',JSON.stringify([id]));
   localStorage.setItem('panel.terminal.confirmed.v1',JSON.stringify({[id]:{state:'completed',at}}));
  }
 },{id:old,at});
 let active=true;
 await page.route('**/api/**',async route=>{
  const req=route.request(),path=new URL(req.url()).pathname.slice(4);
  let status=200,body;
  if(path==='/session')body={authenticated:true,setupRequired:false};
  else if(path==='/terminal/ssh/status')body={enabled:true,configured:true};
  else if(path==='/terminal/ssh/jobs/'+old){status=404;body={error:'missing'};}
  else if(path==='/terminal/ssh/jobs/current')body={job:active?{...makeJob('running',''),id:'6'.repeat(32)}:null};
  else if(path==='/terminal/ssh/jobs'&&req.method()==='POST'){
   const submitted=req.postDataJSON();
   posts.push(submitted);
   body={job:{...makeJob('completed','novo'),id:submitted.requestId}};
  }else if(posts.length&&path==='/terminal/ssh/jobs/'+posts[0].requestId)body={job:{...makeJob('completed','novo'),id:posts[0].requestId}};
  else{status=503;body={error:'fixture'};}
  await route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
 });
 await page.goto('/angular/#terminal');
 await expect(page.getByRole('region',{name:'Bloqueio de novas execuções'})).toContainText(old);
 await expect(page.locator('#sshCommand')).toBeDisabled();
 expect(posts).toEqual([]);
 active=false;
 await page.reload();
 await expect(page.getByText('A tarefa anterior já tinha conclusão confirmada;', {exact:false})).toBeVisible();
 await page.locator('#sshCommand').fill('printf novo');
 await page.getByRole('button',{name:'Preparar execução'}).click();
 expect(posts).toEqual([]);
 await page.getByRole('button',{name:'Confirmar execução'}).click();
 await expect.poll(()=>posts.length).toBe(1);
 expect(posts[0].command).toBe('printf novo');
 expect(posts[0].requestId).not.toBe(old);
 await expect(page.getByRole('region',{name:'Resultado do terminal'})).toContainText('novo');
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('panel.terminal.ids.v1')))).toContain(old);
});

test('after 502 and missing ID the host can release a fresh command, never resend the old one',async({page})=>{
 const sent=[];const retirements=[];let available=false;
 await page.route('**/api/**',async route=>{
  const req=route.request(), path=new URL(req.url()).pathname.slice(4);
  let status=200, body={};
  if(path==='/session')body={authenticated:true,setupRequired:false};
  else if(path==='/terminal/ssh/status')body={enabled:true,configured:true};
  else if(path==='/terminal/ssh/jobs/current')body={job:null};
  else if(path==='/terminal/ssh/jobs'&&req.method()==='POST'){
   sent.push(req.postDataJSON());
   if(sent.length===1){status=502;body={error:'Gateway indisponível'};}
   else body={job:{...makeJob('completed','novo'),id:sent.at(-1).requestId}};
  }else if(sent.length&&path==='/terminal/ssh/jobs/'+sent[0].requestId+'/retire'&&req.method()==='POST'){
   retirements.push(req.postData());body={retired:available};
  }else{status=404;body={error:'Tarefa não encontrada'};}
  await route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
 });
 await page.goto('/angular/#terminal');
 const field=page.locator('#sshCommand');
 const submit=async command=>{
   await field.fill(command);
   await page.getByRole('button',{name:'Preparar execução'}).click();
   await page.getByRole('button',{name:'Confirmar execução'}).click();
 };
 await submit('printf antigo');
 const verify=page.getByRole('button',{name:'Verificar e liberar novo comando'});
 await verify.click();
 await expect.poll(()=>retirements.length).toBe(1);
 await expect(field).toBeDisabled();
 available=true;
 await verify.click();
 await expect(field).toBeEnabled();
 expect(sent.map(s=>s.command)).toEqual(['printf antigo']);
 await expect(field).toHaveValue('');
 await submit('printf novo');
 await expect(page.getByRole('region',{name:'Resultado do terminal'})).toContainText('novo');
 expect(sent.map(s=>s.command)).toEqual(['printf antigo','printf novo']);
 expect(sent[1].requestId).not.toBe(sent[0].requestId);
});

test('mode without persistent supervisor can leave the missing job in history and start a fresh command',async({page})=>{
 const old='6'.repeat(32), sent=[];
 let current=null, currentError=false, conflict='conflito não reconhecido';
 await page.addInitScript(id=>{
  if(!localStorage.getItem('panel.terminal.ids.v1'))localStorage.setItem('panel.terminal.ids.v1',JSON.stringify([id]));
 },old);
 await page.route('**/api/**',async route=>{
  const req=route.request(),path=new URL(req.url()).pathname.slice(4);
  let status=200,body={};
  if(path==='/session')body={authenticated:true,setupRequired:false};
  else if(path==='/terminal/ssh/status')body={enabled:true,configured:true};
  else if(path==='/terminal/ssh/jobs/current'){
   if(currentError){status=502;body={error:'indisponível'};}
   else body={job:current};
  }else if(path==='/terminal/ssh/jobs/'+old+'/retire'&&req.method()==='POST'){
   status=409;body={error:conflict};
  }else if(path==='/terminal/ssh/jobs'&&req.method()==='POST'){
   sent.push(req.postDataJSON());
   current={...makeJob('completed','compat-ok'),id:sent.at(-1).requestId};body={job:current};
  }else{status=404;body={error:'não localizada'};}
  await route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
 });
 await page.goto('/angular/#terminal');
 const field=page.locator('#sshCommand');
 const verify=page.getByRole('button',{name:'Verificar e liberar novo comando'});
 const detach=page.getByRole('button',{name:'Encerrar acompanhamento e preparar um comando novo'});
 await verify.click();
 await expect(page.getByRole('alert')).toContainText('409');
 await expect(detach).toHaveCount(0);
 conflict='A verificação exige o supervisor persistente na VPS.';
 await verify.click();
 await expect(detach).toBeVisible();
 await expect(field).toBeDisabled();
 current={...makeJob('running',''),id:'8'.repeat(32)};
 await detach.click();
 await expect(page.getByRole('alert')).toContainText('Nenhum comando novo foi liberado');
 await expect(field).toBeDisabled();
 current=null;currentError=true;
 await detach.click();
 await expect(page.getByRole('alert')).toContainText('502');
 await expect(field).toBeDisabled();
 currentError=false;
 await detach.click();
 await expect(field).toBeEnabled();
 await page.reload();
 await expect(field).toBeEnabled();
 await expect(field).toHaveValue('');
 expect(sent).toEqual([]);
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('panel.terminal.ids.v1')))).toContain(old);
 await field.fill('printf compat-ok');
 await page.getByRole('button',{name:'Preparar execução'}).click();
 expect(sent).toEqual([]);
 await page.getByRole('button',{name:'Confirmar execução'}).click();
 await expect(page.getByRole('region',{name:'Resultado do terminal'})).toContainText('compat-ok');
 expect(sent).toHaveLength(1);
 expect(sent[0].requestId).not.toBe(old);
});

test('tarefa 404 para o polling automático mas permite diagnóstico fixo independente',async({page})=>{
 const old='a'.repeat(32);let checks=0;const posts=[];
 await page.clock.install();
 await page.addInitScript(id=>localStorage.setItem('panel.terminal.ids.v1',JSON.stringify([id])),old);
 await page.route('**/api/**',async route=>{
  const req=route.request(), path=new URL(req.url()).pathname.slice(4);
  if(req.method()==='POST')posts.push({path,body:req.postDataJSON()});
  let status=200,body={};
  if(path==='/session')body={authenticated:true,setupRequired:false};
  else if(path==='/terminal/ssh/status')body={enabled:true,configured:true};
  else if(path==='/terminal/ssh/jobs/'+old){checks++;status=404;body={error:'Tarefa não encontrada'};}
  else if(path==='/terminal/ssh/diagnostics')body={
   output:req.postDataJSON().check==='terminal-supervisor'?'Modo da API: temporário':'a7-execution:core abc123',
   truncated:false};
  else{status=404;body={error:'Não esperado'};}
  await route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
 });
 await page.goto('/angular/#terminal');
 const guard=page.getByRole('region',{name:'Bloqueio de novas execuções'});
 await expect(guard).toContainText('consulta automática foi pausada');
 const before=checks;
 await page.clock.runFor(6500);
 expect(checks).toBe(before);
 await page.getByRole('button',{name:'Consultar imagens e contêineres do A7'}).click();
 await expect(page.getByRole('region',{name:'Diagnósticos da VPS'}).locator('pre')).toContainText('a7-execution:core abc123');
 await expect(page.locator('#sshCommand')).toBeDisabled();
 await expect(guard).toContainText(old);
 await page.getByRole('button',{name:'Consultar supervisor do Terminal'}).click();
 await expect(page.getByRole('region',{name:'Diagnósticos da VPS'}).locator('pre')).toContainText('Modo da API: temporário');
 await expect(page.locator('#sshCommand')).toBeDisabled();
 expect(posts).toEqual([
  {path:'/terminal/ssh/diagnostics',body:{check:'a7-inventory'}},
  {path:'/terminal/ssh/diagnostics',body:{check:'terminal-supervisor'}}
 ]);
 await page.getByRole('button',{name:'Retomar última tarefa'}).click();
 await expect.poll(()=>checks).toBeGreaterThan(before);
});

test('modo temporário oferece comando novo direto após 404 sem recuperar ou retirar tarefa antiga',async({page})=>{
 const old='b'.repeat(32), posts=[];
 let oldChecks=0,currentChecks=0,current=null;
 await page.addInitScript(id=>{
  if(!localStorage.getItem('panel.terminal.ids.v1'))localStorage.setItem('panel.terminal.ids.v1',JSON.stringify([id]));
 },old);
 await page.route('**/api/**',async route=>{
  const req=route.request(),path=new URL(req.url()).pathname.slice(4);
  let status=200,body={};
  if(req.method()==='POST')posts.push({path,body:req.postDataJSON()});
  if(path==='/session')body={authenticated:true,setupRequired:false};
  else if(path==='/terminal/ssh/status')body={enabled:true,configured:true,taskMode:'temporary'};
  else if(path==='/terminal/ssh/jobs/current'){currentChecks++;body={job:current};}
  else if(path==='/terminal/ssh/jobs/'+old){oldChecks++;status=404;body={error:'Tarefa não encontrada.'};}
  else if(path==='/terminal/ssh/jobs'&&req.method()==='POST'){
   current={...makeJob('completed','terminal-ok'),id:posts.at(-1).body.requestId};
   body={job:current};
  }else{status=404;body={error:'Não esperado'};}
  await route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
 });
 await page.goto('/angular/#terminal');
 const field=page.locator('#sshCommand');
 const detach=page.getByRole('button',{name:'Encerrar acompanhamento e preparar um comando novo'});
 await expect(detach).toBeVisible();
 await expect(page.getByRole('button',{name:'Verificar e liberar novo comando'})).toHaveCount(0);
 await expect(field).toBeDisabled();
 const before=oldChecks;
 current={...makeJob('running',''),id:'c'.repeat(32)};
 await detach.click();
 await expect(page.getByRole('alert')).toContainText('Nenhum comando novo foi liberado');
 await expect(field).toBeDisabled();
 current=null;
 await detach.click();
 await expect(field).toBeEnabled();
 expect(oldChecks).toBe(before);
 expect(currentChecks).toBe(2);
 expect(posts).toEqual([]);
 await page.reload();
 await expect(field).toBeEnabled();
 await expect(field).toHaveValue('');
 await expect(page.locator('#terminalHistory option[value="'+old+'"]')).toHaveCount(1);
 await field.fill('printf terminal-ok');
 await page.getByRole('button',{name:'Preparar execução'}).click();
 expect(posts).toEqual([]);
 await page.getByRole('button',{name:'Confirmar execução'}).click();
 await expect(page.getByRole('region',{name:'Resultado do terminal'})).toContainText('terminal-ok');
 expect(posts).toHaveLength(1);
 expect(posts[0].body.requestId).not.toBe(old);
});

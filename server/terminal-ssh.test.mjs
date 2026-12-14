import test from 'node:test';
import assert from 'node:assert/strict';
import { handleSshTerminalRoute } from './terminal-ssh.ts';

function client(execute = async command => ({
  exitCode: 0, output: 'executado: ' + command, truncated: false, timedOut: false
})) {
  const executions = [];
  const send = (_res, status, data) => { clientResult = { status, data }; };
  let clientResult;
  async function call(path, method = 'GET', body = {}, options = {}) {
    clientResult = undefined;
    const recognized = await handleSshTerminalRoute({url:path,method}, {}, {
      send, enabled:true, body: async () => body,
      execute: async command => {executions.push(command);return execute(command);},
      ...options
    });
    assert.equal(recognized, true);
    return clientResult;
  }
  return {call,executions};
}
test('SSH Linux terminal is disabled by default and has no command execution without opt-in', async() => {
  let response;
  const matched=await handleSshTerminalRoute({method:'POST',url:'/terminal/ssh/exec'}, {}, {
    send: (_res,status,data)=>{response={status,data};}, enabled:false,
    body:async()=>({command:'uptime'})
  });
  assert.equal(matched,true);assert.equal(response.status,403);
});
test('SSH Linux terminal executes with the already authenticated API session and no second password',async()=>{
  const c=client();
  const status=await c.call('/terminal/ssh/status');
  assert.equal(status.status,200);
  assert.equal(status.data.configured,true);
  assert.equal(Object.hasOwn(status.data,'expiresInSeconds'),false);
  const result=await c.call('/terminal/ssh/exec','POST',{command:'uptime'});
  assert.equal(result.status,200);assert.equal(result.data.output,'executado: uptime');
  assert.deepEqual(c.executions,['uptime']);
  assert.equal(await handleSshTerminalRoute({url:'/terminal/ssh/unlock',method:'POST'}, {}, {
    send:()=>{},body:async()=>({password:'unused'}),enabled:true,execute:async()=>result.data
  }),false);
});
test('SSH executor accepts 100KB multi-line commands and rejects invalid input',async()=>{
  const c=client(async command=>({exitCode:0,output:'length='+command.length,truncated:false,timedOut:false}));
  const script='echo start\n'+'#'.repeat(100_000)+'\necho end';
  assert.equal((await c.call('/terminal/ssh/exec','POST',{command:script})).status,200);
  assert.deepEqual(c.executions,[script]);
  const indented='  echo início\n\techo fim\n';
  assert.equal((await c.call('/terminal/ssh/exec','POST',{command:indented})).status,200);
  assert.equal(c.executions[1],indented);
  for(const command of ['z'.repeat(4*1024*1024+1),'line\u0000cmd','  ']){
    assert.equal((await c.call('/terminal/ssh/exec','POST',{command})).status,400);
  }
  assert.equal((await c.call('/terminal/ssh/exec','POST',{command:'uptime',token:'legacy'})).status,400);
  assert.equal((await c.call('/terminal/ssh/exec','POST',{command:'uptime',password:'secret'})).status,400);
  assert.equal(c.executions.length,2);
});

test('diagnostics accept only fixed checks without entering the job queue',async()=>{
  const c=client();
  const path='/terminal/ssh/diagnostics';
  assert.equal((await c.call(path,'POST',{check:'a7-inventory'})).status,200);
  assert.match(c.executions[0],/docker image ls/);
  assert.match(c.executions[0],/docker ps -a/);
  for(const input of [{check:'a7-inventory; whoami'},{check:'__proto__'},{check:'resources',command:'whoami'},{}]){
    assert.equal((await c.call(path,'POST',input)).status,400);
  }
  assert.equal((await c.call(path+'?exec=1','POST',{check:'resources'})).status,400);
  assert.equal((await c.call(path,'GET')).status,405);
  assert.equal((await c.call(path,'POST',{check:'resources'},{enabled:false})).status,403);
  assert.equal(c.executions.length,1);
});
test('diagnostics do not return partial administrative shell errors as a result',async()=>{
  const c=client(async()=>({exitCode:1,output:'private detail',truncated:false,timedOut:false}));
  const response=await c.call('/terminal/ssh/diagnostics','POST',{check:'resources'});
  assert.equal(response.status,502);
  assert.doesNotMatch(JSON.stringify(response.data),/private detail/);
});

test('supervisor diagnosis distinguishes actual API mode from read-only host checks', async () => {
  const oldMode=process.env.PANEL_TERMINAL_PERSISTENT;
  const path='/terminal/ssh/diagnostics';
  try {
    const c=client(async()=>({exitCode:0,output:'Supervisor instalado\nTimer ativo',truncated:false,timedOut:false}));
    process.env.PANEL_TERMINAL_PERSISTENT='0';
    assert.equal((await c.call('/terminal/ssh/status')).data.taskMode,'temporary');
    const local=await c.call(path,'POST',{check:'terminal-supervisor'});
    assert.equal(local.status,200);
    assert.match(local.data.output,/Modo da API: temporário/);
    assert.match(local.data.output,/Supervisor instalado/);
    assert.match(c.executions[0],/systemctl show/);
    assert.doesNotMatch(c.executions[0],/systemctl (start|restart|stop)|\b(retire|prune)\b/);
    process.env.PANEL_TERMINAL_PERSISTENT='1';
    assert.equal((await c.call('/terminal/ssh/status')).data.taskMode,'persistent');
    const broken=client(async()=>{throw Error('private host error');});
    const disconnected=await broken.call(path,'POST',{check:'terminal-supervisor'});
    assert.equal(disconnected.status,200);
    assert.match(disconnected.data.output,/Modo da API: persistente/);
    assert.match(disconnected.data.output,/VPS não respondeu/);
    assert.doesNotMatch(disconnected.data.output,/private host error/);
  } finally {
    if(oldMode===undefined)delete process.env.PANEL_TERMINAL_PERSISTENT;
    else process.env.PANEL_TERMINAL_PERSISTENT=oldMode;
  }
});

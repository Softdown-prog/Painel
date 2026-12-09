import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { validRepository, validRef, validWorkflow, handleGitHubRoute, readRepositories } from './github.ts';
import { readA7Check, workspaceChecks } from './deployment-checks.ts';

test('repository inputs reject foreign owners, routes and unsafe workflows', () => {
  assert.equal(validRepository('Softdown-prog/Painel'), true);
  assert.equal(validRepository('someone-else/Painel'), false);
  assert.equal(validRepository('Softdown-prog/Painel/../../etc'), false);
  assert.equal(validWorkflow('deploy.yml'), true);
  assert.equal(validWorkflow('../deploy.yml'), false);
  assert.equal(validRef('release/v1.0'), true);
  assert.equal(validRef('release/../main'), false);
});

test('GitHub linking and dispatch use a server-side token and registered workflow only', async () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'panel-github-'));
  const tokenPath = join(dataDir, 'token');
  writeFileSync(tokenPath, 'test-only-credential', { mode: 0o600 });
  const beforeTokenFile = process.env.PANEL_GITHUB_TOKEN_FILE;
  const beforeFetch = globalThis.fetch;
  process.env.PANEL_GITHUB_TOKEN_FILE = tokenPath;
  const requests = [];
  globalThis.fetch = async (url, options) => {
    requests.push({ url: String(url), method: options.method });
    assert.equal(options.headers.authorization, 'Bearer test-only-credential');
    if (options.method === 'POST') return new Response(null, { status: 204 });
    if (String(url).endsWith('/actions/workflows/deploy.yml'))
      return Response.json({ state: 'active' });
    if (String(url).includes('/actions/runs/7/jobs?'))
      return Response.json({ jobs: [{ id: 11, name: 'build', status: 'completed', conclusion: 'failure',
        steps: [{number: 1, name: 'Compile', status: 'completed', conclusion: 'failure'}] }] });
    if (String(url).includes('/runs?'))
      return Response.json({ workflow_runs: [{ id: 7, head_sha: 'a'.repeat(40), head_branch: 'main', status: 'completed', conclusion: 'success',
        name: 'Deploy Panel to VPS', event:'push', created_at: '2026-01-01T00:00:00Z',
        html_url: 'https://github.com/Softdown-prog/Demo/actions/runs/7' }] });
    return Response.json({});
  };
  const invoke = async (url, method = 'GET', input = {}) => {
    let reply;
    const handled = await handleGitHubRoute({ url, method }, {}, {
      dataDir,
      body: async () => input,
      send: (_res, status, data) => { reply = { status, data }; }
    });
    assert.equal(handled, true);
    assert.ok(reply);
    return reply;
  };
  try {
    const first = await invoke('/repositories');
    assert.equal(first.status, 200);
    assert.deepEqual(first.data.repositories,[]);
    assert.deepEqual(first.data.monitoredRepositories.map(repo=>repo.fullName),
      ['Softdown-prog/Painel','Softdown-prog/Terrania','Softdown-prog/A7-forge-2D-']);
    assert.equal(first.data.tokenConfigured, true);

    const forbidden = await invoke('/repositories', 'POST', { fullName: 'outside/Demo', branch: 'main', workflow: 'deploy.yml' });
    assert.equal(forbidden.status, 400);
    assert.equal(requests.length, 0);

    const connected = await invoke('/repositories', 'POST', { fullName: 'Softdown-prog/Demo', branch: 'main', workflow: 'deploy.yml' });
    assert.equal(connected.status, 201);
    assert.equal((await invoke('/repositories')).data.repositories.length, 1);
    assert.equal((await invoke('/repositories', 'POST', { fullName: 'Softdown-prog/Demo' })).status, 409);

    const dispatch = await invoke('/repositories/Softdown-prog/Demo/deploy', 'POST');
    assert.equal(dispatch.status, 202);
    assert.ok(requests.some(req => req.url.endsWith('/actions/workflows/deploy.yml/dispatches') && req.method === 'POST'));

    const runs = await invoke('/repositories/Softdown-prog/Demo/runs');
    assert.equal(runs.status, 200);
    assert.equal(runs.data.runs[0].id, 7);
    const all = await invoke('/repositories/Softdown-prog/Demo/runs-all');
    assert.equal(all.status, 200);
    assert.equal(all.data.runs[0].name, 'Deploy Panel to VPS');
    const jobs = await invoke('/repositories/Softdown-prog/Demo/runs/7/jobs');
    assert.equal(jobs.status, 200);
    assert.equal(jobs.data.jobs[0].steps[0].name, 'Compile');
    assert.equal((await invoke('/repositories/Softdown-prog/Painel', 'DELETE')).status, 409);
    assert.equal((await invoke('/repositories/Softdown-prog/Painel/deploy', 'POST')).status, 404);
    assert.equal((await invoke('/repositories/Softdown-prog/Painel/runs-all')).status, 200);
    assert.equal((await invoke('/repositories/Softdown-prog/Terrania/deploy', 'POST')).status, 404);
    assert.equal((await invoke('/repositories/Softdown-prog/A7-forge-2D-/deploy', 'POST')).status, 404);
    assert.equal((await invoke('/repositories/Softdown-prog/Terrania/runs-all')).status, 200);
    assert.equal((await invoke('/repositories/Softdown-prog/A7-forge-2D-/runs-all')).status, 200);
    assert.equal((await invoke('/repositories/Softdown-prog/Other/runs-all')).status, 404);

    assert.equal((await invoke('/repositories/Softdown-prog/Demo', 'DELETE')).status, 200);
    assert.equal((await invoke('/repositories/Softdown-prog/Demo/deploy', 'POST')).status, 404);
  } finally {
    globalThis.fetch = beforeFetch;
    if (beforeTokenFile === undefined) delete process.env.PANEL_GITHUB_TOKEN_FILE;
    else process.env.PANEL_GITHUB_TOKEN_FILE = beforeTokenFile;
    rmSync(dataDir, { recursive: true, force: true });
  }
});
test('only explicit compatibility supplies an initial legacy repository; saved projects always survive', t => {
  const dir = mkdtempSync(join(tmpdir(), 'panel-repository-profile-'));t.after(() => rmSync(dir, {recursive: true, force: true}));
  assert.deepEqual(readRepositories(dir, false), []);
  assert.equal(readRepositories(dir, true)[0].fullName, 'Softdown-prog/Softloadv4');
  const saved = [{fullName: 'Softdown-prog/OutroProjeto', branch: 'main', workflow: 'build.yml'}];
  writeFileSync(join(dir, 'github-repositories.json'), JSON.stringify(saved));
  assert.deepEqual(readRepositories(dir, true), saved);assert.deepEqual(readRepositories(dir, false), saved);
});

test('image workflow evidence is pinned to the current attempt and survives the recent runs cutoff', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'panel-github-image-'));
  t.after(() => rmSync(dir, {recursive:true, force:true}));
  const branch = 'fixtures/images';
  const repo = 'Softdown-prog/Terrania';
  writeFileSync(join(dir, 'github-repositories.json'), JSON.stringify([{fullName:repo, branch, workflow:'deploy-vps.yml'}]));
  const deploy = {id:200, path:'.github/workflows/deploy-vps.yml', head_sha:'d'.repeat(40), run_attempt:2, conclusion:'failure'};
  const shadow = {id:201, path:'.github/workflows/deploy-go-shadow.yml', head_sha:'e'.repeat(40), run_attempt:1, conclusion:'success'};
  const read = [];
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  globalThis.fetch = async (url, options) => {
    assert.equal(options.method,'GET');
    const path = new URL(String(url)).pathname;
    read.push(path);
    const step = (name, conclusion) => ({name, status:'completed', conclusion});
    if (path.endsWith('/workflows/deploy-vps.yml/runs')) return Response.json({workflow_runs:[deploy]});
    if (path.endsWith('/workflows/deploy-go-shadow.yml/runs'))
      return Response.json({workflow_runs:[{...shadow,id:202,conclusion:'skipped'},shadow]});
    if (path.endsWith('/runs/200/attempts/2/jobs')) return Response.json({jobs:[{name:'deploy',steps:[
      step('Run docker/build-push-action@v6', 'success'),
      step('Install Terrania HTTP API and verify public SHA', 'failure')
    ], runner_name:'fixture-private-name'}]});
    if (path.endsWith('/runs/201/attempts/1/jobs')) return Response.json({jobs:[{
      name:'publish',steps:[step('Publicar imagem Go imutavel para staging','success')]
    },{name:'vps',steps:[step('Deploy ou verificacao autorizada do shadow (sem shell remoto)','success')]}]});
    if (path.endsWith('/actions/runs')) return Response.json({workflow_runs:Array.from({length:20},(_,i)=>({
      id:500+i,path:'.github/workflows/ci.yml',head_sha:'c'.repeat(40),conclusion:'success'
    }))});
    assert.fail('Unexpected GitHub path: '+path);
  };
  let reply;
  await handleGitHubRoute({url:'/repositories/'+repo+'/runs-all',method:'GET'},{},{
    dataDir:dir, send:(_res,status,data)=>{reply={status,data};}
  });
  assert.equal(reply.status,200);
  assert.equal(reply.data.runs.length,22);
  assert.equal(reply.data.runs[0].image,undefined);
  assert.deepEqual(reply.data.runs.at(-2).image,{target:'http',registry:'passed',transfer:'unknown',deploymentVerified:false});
  assert.equal(reply.data.runs.at(-2).imageFocus,true);
  assert.deepEqual(reply.data.runs.at(-1).image,{target:'shadow',registry:'passed',transfer:'passed',deploymentVerified:true});
  assert.ok(read.some(path=>path.endsWith('/200/attempts/2/jobs')));
  assert.ok(!JSON.stringify(reply).includes('fixture-private-name'));
});

test('workspace evidence uses verified bot receipts and only returns the display fields', async () => {
  const sha='b'.repeat(40), jobId='a'.repeat(16), now=Date.parse('2026-11-13T16:00:00Z');
  const format='2026-11-13T07:10:45Z';
  const issue=(number,body,author=189416996)=>({number,body:JSON.stringify(body),title:'[VPS] workspace',
    comments:1,user:{id:author}});
  const comment=(id,overrides={},user=41898282)=>({
    id, user:{id:user},performed_via_github_app:{slug:'github-actions'},created_at:format,
    body:'Resultado real da VPS\n```json\n'+JSON.stringify({
      operation:'workspace',actorId:'189416996',action:'status',jobId,sourceSha:sha,
      project:'terrania',profile:'terrania-precommit',status:'failed',passed:false,exitCode:0,
      diagnostic:'private fixture should not escape',...overrides
    })+'\n```\n'
  });
  const paths=[];
  const data=await workspaceChecks(async path=>{
    paths.push(path);
    if(path.startsWith('/search/issues')) return {items:[
      issue(9,{action:'status',jobId},17), issue(8,{action:'status',jobId}),
      issue(7,{action:'status',jobId}), issue(6,{action:'status',jobId})
    ]};
    if(path.includes('/8/')) return [comment(80,{status:'passed',passed:true},77),comment(82,{jobId:'d'.repeat(16)})];
    if(path.includes('/7/')) return [comment(70)];
    if(path.includes('/6/')) return [comment(60,{project:'lhs',profile:'lhs-precommit',status:'running'})];
    assert.fail('unexpected issue lookup');
  },now);
  assert.equal(paths.some(path=>path.includes('/9/')),false);
  assert.deepEqual(data[0],{repository:'Softdown-prog/Terrania',source:'workspace',status:'failed',
    sha,observedAt:format,url:'https://github.com/Softdown-prog/Painel/issues/7#issuecomment-70'});
  assert.equal(data[1].status,'unknown');
  assert.equal(data[1].sha,sha);
  assert.ok(!JSON.stringify(data).includes('diagnostic'));
});

test('A7 remains unknown without a valid receipt and does not expose internal fields', t => {
  const dir = mkdtempSync(join(tmpdir(), 'panel-a7-ci-'));
  t.after(() => rmSync(dir,{recursive:true,force:true}));
  const path=join(dir,'status.json'), alias=join(dir,'alias.json');
  const sha='a'.repeat(40), observedAt='2026-12-09T12:00:00Z', now=Date.parse(observedAt);
  assert.equal(readA7Check(path,now).status,'unknown');
  writeFileSync(path,JSON.stringify({version:1,sha,observedAt,status:'running',log:'private-log'}));
  symlinkSync(path,alias);
  assert.equal(readA7Check(alias,now).status,'unknown');
  assert.equal(readA7Check(path,now).status,'running');
  assert.equal(readA7Check(path,now+241*60_000).status,'unknown');
  writeFileSync(path,JSON.stringify({version:1,sha,observedAt,status:'passed',log:'private-log'}));
  assert.deepEqual(readA7Check(path,now+241*60_000),{repository:'Softdown-prog/A7-forge-2D-',
    source:'a7-ci',sha,status:'passed',observedAt,url:'https://github.com/Softdown-prog/A7-forge-2D-/commit/'+sha});
  writeFileSync(path,' '.repeat(1025));
  assert.equal(readA7Check(path,now).status,'unknown');
});

import { readFileSync, writeFileSync, renameSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { legacySoftloadEnabled } from './legacy-softload-profile.ts';
import { A7_REPOSITORY, PANEL_REPOSITORY, TERRANIA_REPOSITORY, imageStages,
  imageWorkflows, readA7Check, workspaceChecks } from './deployment-checks.ts';

export type LinkedRepository = {
  fullName: string;
  branch: string;
  workflow: string;
};
type Dependencies = {
  dataDir: string;
  send: (res: ServerResponse, status: number, data: unknown) => void;
  body: (req: IncomingMessage) => Promise<Record<string, unknown>>;
};
const initial: LinkedRepository = { fullName: 'Softdown-prog/Softloadv4', branch: 'main', workflow: 'deploy.yml' };
const monitored: LinkedRepository[] = [
  {fullName: PANEL_REPOSITORY, branch: 'main', workflow: 'deploy-vps.yml'},
  {fullName: TERRANIA_REPOSITORY, branch: 'main', workflow: 'deploy-vps.yml'},
  {fullName: A7_REPOSITORY, branch: 'main', workflow: 'a7-runtime-validation.yml'}
];
const runsCache = new Map<string,{expires:number; data:unknown}>();
function visibleRepositories(saved: LinkedRepository[]): LinkedRepository[] {
  const names = new Set(monitored.map(repo => repo.fullName.toLowerCase()));
  return [
    ...monitored.filter(repo => validRepository(repo.fullName)).map(repo => {
      const savedRepo = saved.find(item => item.fullName.toLowerCase() === repo.fullName.toLowerCase());
      return savedRepo ? {...savedRepo, fullName: repo.fullName} : repo;
    }),
    ...saved.filter(repo => !names.has(repo.fullName.toLowerCase()))
  ];
}
async function cachedGithub(path:string, ttl=30000):Promise<any> {
  const last=runsCache.get(path);
  if (last && last.expires>Date.now()) return last.data;
  const data=await github(path);
  runsCache.set(path,{expires:Date.now()+ttl,data});
  if (runsCache.size>100) runsCache.clear();
  return data;
}

function workflowRuns(value: any): any[] {
  if (!Array.isArray(value?.workflow_runs)) throw new GitHubError(502, 'Execuções do GitHub indisponíveis.');
  return value.workflow_runs;
}

async function readAllRuns(repo: LinkedRepository) {
  const root = '/repos/' + repo.fullName + '/actions';
  const branch = '&branch=' + encodeURIComponent(repo.branch);
  const workflows = imageWorkflows(repo.fullName);
  const [recent, latest] = await Promise.all([
    cachedGithub(root + '/runs?per_page=20' + branch).then(workflowRuns),
    Promise.allSettled(workflows.map(workflow =>
      cachedGithub(root + '/workflows/' + workflow.file + '/runs?per_page=10' + branch).then(workflowRuns)
        .then(runs => runs.find(run => run.conclusion !== 'skipped'))))
  ]);
  const imageRuns = latest.flatMap(result => result.status === 'fulfilled' && result.value ? [result.value] : []);
  const focus = new Set(imageRuns.map(run => run.id));
  const runs = [...recent, ...imageRuns];
  const unique = new Map(runs.map(run => [run.id, run]));
  return Promise.all([...unique.values()].map(async (run, index) => {
    const workflow = workflows.find(item => run.path === '.github/workflows/' + item.file);
    const image = workflow ? await imageStages(workflow, async () => {
      if (!Number.isSafeInteger(run.id) || run.id < 1 || !Number.isSafeInteger(run.run_attempt) || run.run_attempt < 1 ||
          (index >= 8 && !focus.has(run.id))) return null;
      return cachedGithub(root + '/runs/' + run.id + '/attempts/' + run.run_attempt + '/jobs?per_page=50');
    }) : undefined;
    return {id: run.id, sha: run.head_sha, branch: run.head_branch, status: run.status,
      conclusion: run.conclusion, createdAt: run.created_at, updatedAt: run.updated_at,
      name: run.name, workflowId: run.workflow_id, event: run.event, url: run.html_url,
      ...(image ? {image, imageFocus: focus.has(run.id)} : {})};
  }));
}

const allowedOwner = process.env['PANEL_GITHUB_ALLOWED_OWNER'] || 'Softdown-prog';

function token(): string | null {
  try {
    const secret = readFileSync(process.env['PANEL_GITHUB_TOKEN_FILE'] || '/run/secrets/github-token', 'utf8').trim();
    return secret || null;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}
export function validRepository(fullName: unknown): fullName is string {
  if (typeof fullName !== 'string') return false;
  const pieces = fullName.split('/');
  const name = pieces[1];
  return pieces.length === 2 && pieces[0] === allowedOwner && typeof name === 'string' &&
    /^[A-Za-z0-9_.-]{1,100}$/.test(name) && name !== '.' && name !== '..';
}
export function validRef(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 100 &&
    /^(?!\/|.*\.\.)(?!.*\/\/)[A-Za-z0-9_./-]+$/.test(value) && !value.endsWith('/');
}
export function validWorkflow(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_.-]{1,80}\.ya?ml$/.test(value);
}
function repositoryFile(dataDir: string): string { return join(dataDir, 'github-repositories.json'); }
export function readRepositories(dataDir: string, legacy = legacySoftloadEnabled()): LinkedRepository[] {
  const path = repositoryFile(dataDir);
  if (!existsSync(path)) return legacy ? [{...initial}] : [];
  const parsed: unknown = JSON.parse(readFileSync(path, 'utf8'));
  if (!Array.isArray(parsed) || !parsed.every((r: unknown) => typeof r === 'object' && r !== null &&
    validRepository((r as LinkedRepository).fullName) && validRef((r as LinkedRepository).branch) &&
    validWorkflow((r as LinkedRepository).workflow))) throw new Error('Configuração de repositórios inválida');
  return parsed as LinkedRepository[];
}
function saveRepositories(dataDir: string, repositories: LinkedRepository[]): void {
  const target = repositoryFile(dataDir);
  const temp = join(dataDir, 'github-repositories.' + process.pid + '.tmp');
  writeFileSync(temp, JSON.stringify(repositories, null, 2) + '\n', { mode: 0o600 });
  renameSync(temp, target);
}
class GitHubError extends Error {
  readonly status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}
export async function github(path: string, method = 'GET', payload?: object): Promise<any> {
  const secret = token();
  if (method !== 'GET' && !secret) throw new GitHubError(503, 'Configure o token do GitHub na VPS para habilitar alterações.');
  const response = await fetch('https://api.github.com' + path, {
    method,
    headers: {
      accept: 'application/vnd.github+json',
      'user-agent': 'softload-console',
      'x-github-api-version': '2022-11-28',
      ...(secret ? { authorization: 'Bearer ' + secret } : {}),
      ...(payload ? { 'content-type': 'application/json' } : {})
    },
    ...(payload ? { body: JSON.stringify(payload) } : {}),
    signal: AbortSignal.timeout(10000)
  });
  if (!response.ok) {
    if (response.status === 401) throw new GitHubError(503, 'Credencial GitHub inválida ou expirada.');
    if (response.status === 403) throw new GitHubError(403, 'A credencial não tem acesso ou permissão suficiente no GitHub.');
    if (response.status === 404) throw new GitHubError(404, 'Repositório, branch ou workflow não encontrado ou sem acesso.');
    if (response.status === 422) throw new GitHubError(422, 'O workflow precisa aceitar workflow_dispatch e existir na branch padrão.');
    throw new GitHubError(502, 'GitHub indisponível (HTTP ' + response.status + ').');
  }
  return response.status === 204 ? null : response.json();
}
/** Download only a selected GitHub commit; never forward credentials to redirects. */
export async function githubArchive(repository:string,sha:string):Promise<Response>{
  if(!/^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9_.-]{1,100}$/.test(repository)||
     ['.','..'].includes(repository.split('/')[1]!)||!/^[a-f0-9]{40}$/.test(sha))throw new GitHubError(400,'Origem inválida.');
  const secret=token();if(!secret)throw new GitHubError(503,'Conecte sua conta GitHub.');
  const response=await fetch('https://api.github.com/repos/'+repository+'/tarball/'+sha,{
    redirect:'manual',signal:AbortSignal.timeout(90000),
    headers:{authorization:'Bearer '+secret,'user-agent':'softload-console','x-github-api-version':'2022-11-28'}});
  let archive=response;
  if(response.status===302){
    const url=new URL(response.headers.get('location')||'');
    if(url.protocol!=='https:'||url.hostname!=='codeload.github.com'||url.port||url.username||url.password||
       !url.pathname.startsWith('/'+repository+'/'))throw new GitHubError(502,'Destino GitHub inválido.');
    await response.body?.cancel();
    archive=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(90000),headers:{'user-agent':'softload-console'}});
  }
  if(!archive.ok||!archive.body||Number(archive.headers.get('content-length')||0)>32*1024*1024){
    await archive.body?.cancel();throw new GitHubError(409,'Cópia indisponível ou maior que 32 MiB.');
  }
  return archive;
}
export async function handleGitHubRoute(req: IncomingMessage, res: ServerResponse, deps: Dependencies): Promise<boolean> {
  const url = new URL(req.url || '/', 'http://localhost');
  const path = url.pathname;
  if (!path.startsWith('/repositories')) return false;
  const send = (status: number, data: unknown): void => deps.send(res, status, data);
  try {
    if (path === '/repositories' && req.method === 'GET') {
      const repositories = readRepositories(deps.dataDir);
      send(200, { repositories, monitoredRepositories: visibleRepositories(repositories), tokenConfigured: Boolean(token()), allowedOwner });
      return true;
    }
    if (path === '/repositories/checks' && req.method === 'GET') {
      const manual = await workspaceChecks(path => cachedGithub(path, 5 * 60_000));
      const independent = readA7Check(process.env['PANEL_A7_CI_STATUS_FILE']);
      send(200, {checks: [...manual, independent]});
      return true;
    }
    if (path === '/repositories' && req.method === 'POST') {
      if (!token()) throw new GitHubError(503, 'Configure primeiro o token do GitHub na VPS.');
      const input = await deps.body(req);
      const { fullName, branch = 'main', workflow = 'deploy.yml' } = input;
      if (!validRepository(fullName) || !validRef(branch) || !validWorkflow(workflow))
        throw new GitHubError(400, 'Informe repositório, branch e workflow válidos do proprietário autorizado.');
      const repoPath = '/repos/' + fullName;
      await github(repoPath);
      await github(repoPath + '/branches/' + encodeURIComponent(branch));
      const details = await github(repoPath + '/actions/workflows/' + encodeURIComponent(workflow));
      if (details.state !== 'active') throw new GitHubError(409, 'Workflow não está ativo.');
      const existing = readRepositories(deps.dataDir);
      if (existing.some(item => item.fullName.toLowerCase() === fullName.toLowerCase()))
        throw new GitHubError(409, 'Repositório já conectado.');
      const item = { fullName, branch, workflow };
      saveRepositories(deps.dataDir, [...existing, item]);
      console.log('GitHub repository linked: ' + fullName);
      send(201, { repository: item });
      return true;
    }
    const match = /^\/repositories\/([^/]+)\/([^/]+)(?:\/(deploy|runs|runs-all|runs\/[0-9]+\/jobs))?$/.exec(path);
    if (!match) { send(404, { error: 'Rota não encontrada' }); return true; }
    const fullName = match[1] + '/' + match[2];
    if (!validRepository(fullName)) throw new GitHubError(400, 'Repositório inválido.');
    const linked = readRepositories(deps.dataDir);
    const visible = visibleRepositories(linked);
    const repo = visible.find(item => item.fullName.toLowerCase() === fullName.toLowerCase());
    if (!repo) throw new GitHubError(404, 'Conecte este repositório antes de operá-lo.');
    const registered=linked.some(item=>item.fullName.toLowerCase()===repo.fullName.toLowerCase());
    if (!match[3] && req.method === 'DELETE') {
      if (!registered) throw new GitHubError(409, 'O repositório tem monitoramento somente para leitura.');
      saveRepositories(deps.dataDir, linked.filter(item => item.fullName.toLowerCase() !== repo.fullName.toLowerCase()));
      console.log('GitHub repository disconnected: ' + fullName);
      send(200, { ok: true });
      return true;
    }
    // Built-in monitoring is GET-only. It never authorizes workflow dispatch
    // or legacy operations unless the admin explicitly registers that repository.
    if (!registered && !['runs-all'].includes(match[3] || '') &&
        !/^runs\/[1-9][0-9]{0,15}\/jobs$/.test(match[3] || ''))
      throw new GitHubError(404, 'Conecte este repositório antes de operá-lo.');
    const root = '/repos/' + repo.fullName + '/actions/workflows/' + encodeURIComponent(repo.workflow);
    if (match[3] === 'runs' && req.method === 'GET') {
      const data = await github(root + '/runs?per_page=10&branch=' + encodeURIComponent(repo.branch));
      send(200, { runs: (data.workflow_runs || []).map((run: any) => ({
        id: run.id, sha: run.head_sha, branch: run.head_branch, status: run.status,
        conclusion: run.conclusion, createdAt: run.created_at, url: run.html_url
      })) });
      return true;
    }
    if (match[3] === 'runs-all' && req.method === 'GET') {
      send(200, {runs: await readAllRuns(repo)});
      return true;
    }
    const jobsMatch = /^runs\/([1-9][0-9]{0,15})\/jobs$/.exec(match[3] || '');
    if (jobsMatch && req.method === 'GET') {
      const id = Number(jobsMatch[1]);
      if (!Number.isSafeInteger(id)) throw new GitHubError(400, 'ID de execução inválido.');
      const data = await cachedGithub('/repos/' + repo.fullName + '/actions/runs/' + id + '/jobs?per_page=50');
      send(200, { jobs: (Array.isArray(data.jobs) ? data.jobs : []).map((job: any) => ({
        id: job.id, name: job.name, status: job.status, conclusion: job.conclusion,
        executor: Array.isArray(job.labels) && job.labels.includes('self-hosted')
          ? (job.labels.includes('lhs-vps-isolated') && repo.fullName === A7_REPOSITORY
            ? 'a7-vps' : 'self-hosted')
          : typeof job.runner_name === 'string' && job.runner_name.startsWith('GitHub Actions ') ? 'github' : 'unknown',
        startedAt: job.started_at, completedAt: job.completed_at,
        steps: (Array.isArray(job.steps) ? job.steps : []).slice(0, 30).map((step: any) => ({
          name: step.name, status: step.status, conclusion: step.conclusion, number: step.number
        }))
      })) });
      return true;
    }
    if (match[3] === 'deploy' && req.method === 'POST') {
      await github(root + '/dispatches', 'POST', { ref: repo.branch });
      console.log('GitHub workflow dispatched: ' + fullName + ' ' + repo.workflow + ' ' + repo.branch);
      send(202, { accepted: true, message: 'GitHub aceitou o pedido; acompanhe a execução no histórico.' });
      return true;
    }
    send(405, { error: 'Método não permitido' });
    return true;
  } catch (error) {
    if (error instanceof GitHubError) send(error.status, { error: error.message });
    else if (error instanceof SyntaxError) send(400, { error: 'JSON inválido' });
    else {
      console.error('GitHub integration error:', error instanceof Error ? error.message : String(error));
      send(502, { error: 'Não foi possível consultar o GitHub.' });
    }
    return true;
  }
}

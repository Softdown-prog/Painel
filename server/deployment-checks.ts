import { closeSync, constants, fstatSync, openSync, readSync } from 'node:fs';

export const PANEL_REPOSITORY = 'Softdown-prog/Painel';
export const TERRANIA_REPOSITORY = 'Softdown-prog/Terrania';
export const A7_REPOSITORY = 'Softdown-prog/A7-forge-2D-';
const OWNER_ID = 189416996;
const ACTIONS_BOT_ID = 41898282;
const SHA = /^[a-f0-9]{40}$/;
const JOB_ID = /^[a-f0-9]{16}$/;
const DATE = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/;
const RECEIPT_MAX_AGE = 4 * 60 * 60 * 1000;
const WORKSPACE_TITLE = '[VPS] workspace';
const A7_PROFILE = 'lhs-precommit';
const TERRANIA_PROFILE = 'terrania-precommit';

type GitHubRead = (path: string) => Promise<unknown>;
type Status = 'queued' | 'running' | 'passed' | 'failed' | 'busy' | 'timed_out' | 'deferred' | 'unknown';
type Check = {
  repository: string; source: 'workspace' | 'a7-ci'; status: Status;
  sha: string | null; observedAt: string | null; url: string | null;
};
const unknownCheck = (repository: string, source: Check['source']): Check =>
  ({ repository, source, status: 'unknown', sha: null, observedAt: null, url: null });

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown> : {};
}
function jsonRecord(value: string): Record<string, unknown> {
  try { return record(JSON.parse(value)); } catch { return {}; }
}
function validDate(value: unknown): value is string {
  return typeof value === 'string' && DATE.test(value) && Number.isFinite(Date.parse(value));
}
function ageLimitedStatus(status: Status, observedAt: string, now: number): Status {
  const age = now - Date.parse(observedAt);
  if (age < -60_000 || (['running', 'queued', 'busy', 'deferred'].includes(status) && age > RECEIPT_MAX_AGE))
    return 'unknown';
  return status;
}

/** Read only the compact projection written by the VPS coordinator. */
export function readA7Check(path: string | undefined, now = Date.now()): Check {
  const unknown = unknownCheck(A7_REPOSITORY, 'a7-ci');
  if (!path) return unknown;
  try {
    const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      const stat = fstatSync(fd);
      if (!stat.isFile() || stat.size === 0 || stat.size > 1024) return unknown;
      const buffer = Buffer.alloc(1025);
      const bytes = readSync(fd, buffer);
      if (bytes !== stat.size) return unknown;
      const {version, sha, status, observedAt} = jsonRecord(buffer.toString('utf8', 0, bytes));
      if (version !== 1 || typeof sha !== 'string' || !SHA.test(sha) || !validDate(observedAt)) return unknown;
      if (status !== 'running' && status !== 'passed' && status !== 'failed' &&
          status !== 'timed_out' && status !== 'deferred') return unknown;
      return {...unknown, sha, observedAt, status: ageLimitedStatus(status, observedAt, now),
        url: 'https://github.com/' + A7_REPOSITORY + '/commit/' + sha};
    } finally { closeSync(fd); }
  } catch { return unknown; }
}

function readWorkspaceReceipt(issue: Record<string, unknown>, request: Record<string, unknown>,
  comments: unknown, now: number): Check | null {
  if (!Array.isArray(comments)) return null;
  // The issue bridge emits one structured response, with the result of the fixed
  // operation authorized by the repository owner's issue. Discard all other text.
  for (const raw of comments) {
    const comment = record(raw);
    if (record(comment['user'])['id'] !== ACTIONS_BOT_ID ||
        record(comment['performed_via_github_app'])['slug'] !== 'github-actions' ||
        typeof comment['body'] !== 'string' || comment['body'].length > 4096 ||
        !Number.isSafeInteger(comment['id']) || Number(comment['id']) <= 0 ||
        !validDate(comment['created_at'])) continue;
    const match = /^Resultado (?:real )?da VPS\r?\n```json\r?\n([\s\S]+?)\r?\n```\s*$/.exec(comment['body']);
    if (!match?.[1]) continue;
    const result = jsonRecord(match[1]);
    const {operation, actorId, action, project, profile, jobId, sourceSha, status, passed, exitCode} = result;
    const repository = project === 'terrania' && profile === TERRANIA_PROFILE ? TERRANIA_REPOSITORY :
      project === 'lhs' && profile === A7_PROFILE ? A7_REPOSITORY : null;
    if (!repository || operation !== 'workspace' || String(actorId) !== String(OWNER_ID) || exitCode !== 0 ||
        action !== request['action'] || typeof jobId !== 'string' || !JOB_ID.test(jobId) ||
        typeof sourceSha !== 'string' || !SHA.test(sourceSha)) continue;
    if (action === 'start') {
      if (request['project'] !== project || request['profile'] !== profile || request['sha'] !== sourceSha ||
          status !== 'queued') continue;
    } else if (action !== 'status' || request['jobId'] !== jobId) continue;
    if (status !== 'queued' && status !== 'running' && status !== 'passed' &&
        status !== 'failed' && status !== 'busy' && status !== 'unknown') continue;
    if (passed !== (status === 'passed')) continue;
    const observedAt = comment['created_at'];
    return {repository, source: 'workspace', sha: sourceSha, observedAt,
      status: ageLimitedStatus(status, observedAt, now),
      url: 'https://github.com/' + PANEL_REPOSITORY + '/issues/' + String(issue['number']) +
        '#issuecomment-' + String(comment['id'])};
  }
  return null;
}

export async function workspaceChecks(read: GitHubRead, now = Date.now()): Promise<Check[]> {
  const defaults = [
    unknownCheck(TERRANIA_REPOSITORY, 'workspace'), unknownCheck(A7_REPOSITORY, 'workspace')
  ];
  try {
    const query = new URLSearchParams({
      q: 'repo:' + PANEL_REPOSITORY + ' is:issue author:Softdown-prog "' + WORKSPACE_TITLE + '" in:title',
      sort: 'created', order: 'desc', per_page: '16'
    });
    const { items } = record(await read('/search/issues?' + query));
    if (!Array.isArray(items)) return defaults;
    const reads = items.slice(0, 16).flatMap(raw => {
      const issue = record(raw);
      if (issue['title'] !== WORKSPACE_TITLE || record(issue['user'])['id'] !== OWNER_ID ||
          !Number.isSafeInteger(issue['number']) || Number(issue['number']) <= 0 ||
          Number(issue['comments']) < 1 || typeof issue['body'] !== 'string' || issue['body'].length > 1024) return [];
      const request = jsonRecord(issue['body']);
      if (request['action'] !== 'status' && request['action'] !== 'start') return [];
      return [read('/repos/' + PANEL_REPOSITORY + '/issues/' + String(issue['number']) + '/comments?per_page=20')
        .then(comments => readWorkspaceReceipt(issue, request, comments, now))];
    });
    const receipts = (await Promise.allSettled(reads)).flatMap(result =>
      result.status === 'fulfilled' && result.value ? [result.value] : []);
    receipts.sort((a, b) => (b.observedAt ?? '').localeCompare(a.observedAt ?? ''));
    return defaults.map(check => receipts.find(receipt => receipt.repository === check.repository) ?? check);
  } catch { return defaults; }
}

type ImageStatus = 'passed' | 'failed' | 'running' | 'unknown';
type ImageWorkflow = {
  file: string; target: 'http' | 'shadow' | 'runtime';
  publishJob: string; publishStep: string; pullStep?: {job:string; name:string};
  verifyStep?: string;
};
const IMAGE_WORKFLOWS: Readonly<Record<string, readonly ImageWorkflow[]>> = {
  [TERRANIA_REPOSITORY]: [
    {file: 'deploy-vps.yml', target: 'http', publishJob: 'deploy', publishStep: 'Run docker/build-push-action@v6',
      pullStep: {job:'deploy', name:'Install Terrania HTTP API and verify public SHA'},
      verifyStep:'Verify public HTTPS health, presence and anonymous heartbeat'},
    {file: 'deploy-go-shadow.yml', target: 'shadow', publishJob: 'publish', publishStep: 'Publicar imagem Go imutavel para staging',
      pullStep: {job:'vps', name:'Deploy ou verificacao autorizada do shadow (sem shell remoto)'}}
  ],
  [A7_REPOSITORY]: [
    {file: 'a7-runtime-release.yml', target: 'runtime', publishJob: 'publish', publishStep: 'Publish tested image and record its digest'}
  ]
};
export function imageWorkflows(repository: string): readonly ImageWorkflow[] {
  const canonical = [TERRANIA_REPOSITORY, A7_REPOSITORY].find(name => name.toLowerCase() === repository.toLowerCase());
  return canonical ? IMAGE_WORKFLOWS[canonical] ?? [] : [];
}

function stepStatus(jobs: unknown[], jobName: string, stepName: string): ImageStatus {
  for (const raw of jobs) {
    const job = record(raw);
    if (job['name'] !== jobName || !Array.isArray(job['steps'])) continue;
    const step = job['steps'].map(record).find(item => item['name'] === stepName);
    if (step?.['status'] === 'completed' && step['conclusion'] === 'success') return 'passed';
    if (step?.['status'] === 'completed' && ['failure','timed_out'].includes(String(step['conclusion']))) return 'failed';
    if (step?.['status'] === 'in_progress') return 'running';
  }
  return 'unknown';
}

export async function imageStages(workflow: ImageWorkflow, readJobs: () => Promise<unknown>) {
  const unknown = { target: workflow.target, registry: 'unknown', transfer: 'unknown', deploymentVerified:false } as const;
  try {
    const {jobs} = record(await readJobs());
    if (!Array.isArray(jobs)) return unknown;
    const registry = stepStatus(jobs, workflow.publishJob, workflow.publishStep);
    // The broker's successful deploy step implies a verified pull. Its
    // failure can occur before or after pull, so leave that stage unknown.
    const pull = workflow.pullStep;
    const transfer = registry === 'passed' && pull &&
      stepStatus(jobs, pull.job, pull.name) === 'passed' ? 'passed' : 'unknown';
    const deploymentVerified = transfer === 'passed' && pull !== undefined &&
      (!workflow.verifyStep || stepStatus(jobs, pull.job, workflow.verifyStep) === 'passed');
    return {target: workflow.target, registry, transfer, deploymentVerified};
  } catch { return unknown; }
}

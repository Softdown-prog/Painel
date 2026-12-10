import { Component, OnDestroy, OnInit, computed, signal } from '@angular/core';
import {LocalCiComponent} from './local-ci.component';
import {
  ciStatus, deliveryStatus, executorLabel, imagePublication, imageTransfer, statusIcon, validRun, vpsCheckStage, vpsStatus,
  type ActionJob, type LinkedProject, type PublicationJob, type ReleaseSnapshot,
  type Stage, type VpsCheck, type WorkflowRun
} from './deployment-status';

type Repository = {fullName:string; branch:string; workflow:string};
type RunRow = {
  key:string; sha:string; shortSha:string; runId:number; name:string; createdAt?:string;
  url:string; ci:Stage; delivery:Stage; transfer:Stage|null; imageTarget:string|null;
  deploymentVerified:boolean; vps:Stage;
};
type RepoGroup = {
  name:string; branch:string; slug:string|null; installedRevision:string|null;
  rows:RunRow[]; checks:VpsCheck[]; imageTargetsWithoutRuns:string[]; issue:string|null
};
type DurableJob={
  id:string;slug:string;repository:string;runId:number;phase:string;detail:string;
  revision:string|null;createdAt:string;updatedAt:string;
};
const DURABLE_PHASES=new Set(['queued','importing','staging','health','promoting','completed','attention','failed']);
const DURABLE_LABELS:Record<string,string>={
  queued:'Na fila',importing:'Importando imagem',staging:'Preparando candidata',
  health:'Testando saúde',promoting:'Promovendo',completed:'Concluída no worker',
  attention:'Atenção necessária',failed:'Falha na publicação'
};
const REPO = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SHA = /^[a-f0-9]{40}$/i;
const IMAGE_TARGET = {http:'API HTTP Terrania',shadow:'Terrania Go (shadow)',runtime:'Runtime A7'};
const INTERVAL_MS = 30000;

function validCheck(check: VpsCheck): boolean {
  if(!check || typeof check.repository!=='string'||!REPO.test(check.repository)||
      (check.source!=='workspace'&&check.source!=='a7-ci')||typeof check.status!=='string'||
      (check.sha!==null && (typeof check.sha!=='string'||!SHA.test(check.sha)))||
      (check.observedAt!==null && (typeof check.observedAt!=='string'||!Number.isFinite(Date.parse(check.observedAt))))) return false;
  if(check.url===null)return true;
  if(check.source==='workspace')return /^https:\/\/github\.com\/Softdown-prog\/Painel\/issues\/[1-9]\d*#issuecomment-[1-9]\d*$/.test(check.url);
  return check.sha!==null && check.url==='https://github.com/Softdown-prog/A7-forge-2D-/commit/'+check.sha;
}

@Component({
  selector:'panel-deployments',
  standalone:true,
  imports:[LocalCiComponent],
  templateUrl:'./deployments.component.html',
  styleUrl:'./deployments.component.css'
})
export class DeploymentsComponent implements OnInit, OnDestroy {
  readonly loading=signal(false);
  readonly error=signal('');
  readonly warning=signal('');
  readonly groups=signal<RepoGroup[]>([]);
  readonly publicationJobs=signal<DurableJob[]>([]);
  readonly publicationHistoryKnown=signal(false);
  readonly publicationHistoryIssue=signal('');
  readonly repositoriesKnown=signal(false);
  readonly repositoriesIssue=signal('');
  readonly publicationSummary=computed(()=>{
    const jobs=this.publicationJobs();
    return {active:jobs.filter(job=>['queued','importing','staging','health','promoting'].includes(job.phase)).length,
      attention:jobs.filter(job=>job.phase==='attention'||job.phase==='failed').length};
  });
  readonly checkedAt=signal<string|null>(null);
  readonly configured=signal(false);
  readonly automatic=signal(true);
  readonly expanded=signal<string|null>(null);
  readonly expandedJobs=signal<ActionJob[]>([]);
  readonly jobError=signal('');
  readonly jobLoading=signal(false);
  readonly summary=computed(()=>{
    const rows=this.groups().flatMap(group=>group.rows);
    return {
      running:rows.filter(row=>row.ci.tone==='running').length,
      failed:rows.filter(row=>row.ci.tone==='danger'||row.vps.tone==='danger').length,
      confirmed:rows.filter(row=>row.vps.tone==='success').length,
      tracked:rows.length
    };
  });
  readonly icon=statusIcon;
  readonly checkStage=vpsCheckStage;
  readonly executor=executorLabel;
  private timer:ReturnType<typeof setInterval>|null=null;
  private destroyed=false;

  ngOnInit():void {
    void this.refresh();
    this.timer=setInterval(()=>{
      if(this.automatic() && document.visibilityState==='visible')
        void this.refresh(true);
    },INTERVAL_MS);
  }
  ngOnDestroy():void {
    this.destroyed=true;
    if(this.timer!==null)clearInterval(this.timer);
    this.timer=null;
    this.publicationJobs.set([]);
    this.publicationHistoryKnown.set(false);
  }
  publicationStage(phase:string):Stage{
    if(phase==='attention'||phase==='failed')return {label:DURABLE_LABELS[phase]??'Falha',tone:'danger'};
    if(phase==='completed')
      return {label:'Worker concluiu; confira o container',tone:'warning'};
    if(DURABLE_PHASES.has(phase))return {label:DURABLE_LABELS[phase]??'Em andamento',tone:'running'};
    return {label:'Estado não confirmado',tone:'muted'};
  }
  checkName(check:VpsCheck):string {
    if(check.source==='a7-ci')return 'CI independente na VPS';
    return check.repository==='Softdown-prog/Terrania'?'terrania-precommit manual na VPS':'lhs-precommit manual na VPS';
  }
  private validDurableJob(raw:unknown):raw is DurableJob{
    if(!raw||typeof raw!=='object'||Array.isArray(raw))return false;
    const j=raw as Partial<DurableJob>;
    return typeof j.id==='string'&&j.id.length>0&&j.id.length<=100&&
      typeof j.slug==='string'&&SLUG.test(j.slug)&&
      typeof j.repository==='string'&&REPO.test(j.repository)&&
      Number.isSafeInteger(j.runId)&&Number(j.runId)>0&&
      typeof j.phase==='string'&&DURABLE_PHASES.has(j.phase)&&
      typeof j.detail==='string'&&j.detail.length<=5000&&
      (j.revision===null||(typeof j.revision==='string'&&SHA.test(j.revision)))&&
      typeof j.createdAt==='string'&&Number.isFinite(Date.parse(j.createdAt))&&
      typeof j.updatedAt==='string'&&Number.isFinite(Date.parse(j.updatedAt));
  }
  toggleAutomatic():void {
    this.automatic.update(value=>!value);
    if(this.automatic()) void this.refresh(true);
  }

  private async api<T>(path:string):Promise<T> {
    const response=await fetch('/api'+path,{
      credentials:'same-origin',method:'GET',cache:'no-store',redirect:'error',
      headers:{accept:'application/json'}
    });
    const body:unknown=await response.json();
    if (!body || typeof body!=='object' || Array.isArray(body))
      throw new Error('A API devolveu uma resposta inesperada.');
    if (!response.ok) {
      const error=(body as {error?:unknown}).error;
      throw new Error(response.status===401 ? 'Sua sessão expirou; entre novamente.' :
        typeof error==='string' ? error : 'Falha HTTP '+response.status);
    }
    return body as T;
  }
  async refresh(automatic=false):Promise<void> {
    if (this.loading() || this.destroyed) return;
    this.loading.set(true);
    if(!automatic)this.error.set('');
    this.warning.set('');
    this.publicationHistoryIssue.set('');
    this.publicationHistoryKnown.set(false);
    this.publicationJobs.set([]);
    this.repositoriesKnown.set(false);
    this.repositoriesIssue.set('');
    try {
      // Global publication history does not depend on the GitHub repository API.
      const [repositoriesResponse,projectResponse,historyResponse,checkResponse]=await Promise.allSettled([
        this.api<{repositories?:Repository[];monitoredRepositories?:Repository[]}>('/repositories'),
        this.api<{projects?:LinkedProject[]}>('/projects'),
        this.api<{history?:PublicationJob[]}>('/publications'),
        this.api<{checks?:VpsCheck[]}>('/repositories/checks')
      ]);
      const partial:string[]=[];
      let repos:Repository[]=[];
      if(repositoriesResponse.status==='fulfilled'&&
        Array.isArray(repositoriesResponse.value.repositories)){
        const configuredRepoList=Array.isArray(repositoriesResponse.value.monitoredRepositories)
          ? repositoriesResponse.value.monitoredRepositories : repositoriesResponse.value.repositories;
        const linkedRepos=configuredRepoList.filter(repo=>repo &&
          typeof repo.fullName==='string'&&REPO.test(repo.fullName)&&
          typeof repo.branch==='string'&&typeof repo.workflow==='string');
        const panel=linkedRepos.find(repo=>repo.fullName==='Softdown-prog/Painel') ??
          {fullName:'Softdown-prog/Painel',branch:'main',workflow:'deploy-vps.yml'};
        repos=[panel,...linkedRepos.filter(repo=>repo.fullName!==panel.fullName)].slice(0,10);
        this.repositoriesKnown.set(true);
      }else{
        this.repositoriesIssue.set('Não foi possível confirmar os repositórios GitHub nesta consulta.');
        partial.push('repositórios conectados');
      }
      const checks=checkResponse.status==='fulfilled'&&Array.isArray(checkResponse.value.checks)
        ? checkResponse.value.checks.filter(validCheck) : [];
      if(checkResponse.status==='rejected'||!Array.isArray(checkResponse.value?.checks))partial.push('validações na VPS');
      const projects=projectResponse.status==='fulfilled' &&
        Array.isArray(projectResponse.value.projects) ? projectResponse.value.projects : [];
      if(projectResponse.status==='rejected'||!Array.isArray(projectResponse.value?.projects))
        partial.push('vínculos dos projetos');
      let jobs:DurableJob[]=[];
      if(historyResponse.status==='fulfilled'&&Array.isArray(historyResponse.value.history)){
        const raw=historyResponse.value.history;
        const validated=raw.filter((item:unknown):item is DurableJob=>this.validDurableJob(item));
        if(validated.length!==raw.length){
          this.publicationHistoryIssue.set('O histórico contém registros desconhecidos ou inválidos; nenhum trabalho foi classificado.');
          partial.push('registros de publicação não confirmados');
        }else{
          this.publicationHistoryKnown.set(true);
          jobs=validated;
          this.publicationJobs.set(jobs.slice(0,12));
        }
      }else{
        this.publicationHistoryIssue.set('Histórico de publicações não confirmado. Nenhum estado de publicação pode ser presumido.');
        partial.push('histórico de publicações');
      }
      const groups=await Promise.all(repos.map(async repo=>{
        const linked=projects.find(item=>item.repository===repo.fullName &&
          typeof item.slug==='string' && SLUG.test(item.slug));
        const isPanel=repo.fullName==='Softdown-prog/Painel';
        const slug=isPanel?'panel-api':(linked?.slug??null);
        const [runsResponse,releaseResponse]=await Promise.allSettled([
          this.api<{runs?:WorkflowRun[]}>('/repositories/'+repo.fullName+'/runs-all'),
          isPanel ? this.api<ReleaseSnapshot>('/panel-version') :
          slug ? this.api<ReleaseSnapshot>('/projects/'+slug+'/releases'):Promise.resolve(null)
        ]);
        const release=releaseResponse.status==='fulfilled'?releaseResponse.value:null;
        const available=runsResponse.status==='fulfilled'&&Array.isArray(runsResponse.value.runs)
          ? runsResponse.value.runs.filter(validRun):[];
        const runs=[...available.slice(0,8), ...available.slice(8).filter(run=>run.imageFocus===true).slice(0,2)];
        const issue=runsResponse.status==='rejected' ? 'Execuções do GitHub indisponíveis.' :
          releaseResponse.status==='rejected'&&slug ? 'Não foi possível conferir a VPS.' : null;
        const rows:RunRow[]=runs.map(run=>{
          const ci=ciStatus(run);
          const image=run.image && Object.hasOwn(IMAGE_TARGET,run.image.target) ? run.image : null;
          // Shadow and A7 runtime belong to different services than the generic project link.
          const raw=image && image.target!=='http' ? {label:'Revisão ativa desconhecida',tone:'muted'} as const :
            vpsStatus(run,repo.fullName,slug,release,jobs);
          const vps=isPanel&&raw.tone==='success'
            ? {...raw,label:'API do Painel nesta revisão'} : raw;
          return {key:repo.fullName+':'+run.id,sha:run.sha,shortSha:run.sha.slice(0,9),
            runId:run.id,name:typeof run.name==='string'?run.name:'Workflow',
            ...(typeof run.createdAt === 'string' ? {createdAt:run.createdAt} : {}),
            url:'https://github.com/'+repo.fullName+'/actions/runs/'+run.id,
            ci,delivery:image?imagePublication(image):deliveryStatus(run,vps),
            transfer:image?imageTransfer(image):null,imageTarget:image?IMAGE_TARGET[image.target]:null,
            deploymentVerified:image?.deploymentVerified===true,vps};
        });
        const installedRevision=release?.current?.state==='running'&&
          typeof release.current.revision==='string'&&SHA.test(release.current.revision)
          ? release.current.revision:null;
        const targets=repo.fullName==='Softdown-prog/Terrania'?[IMAGE_TARGET.http,IMAGE_TARGET.shadow]:
          repo.fullName==='Softdown-prog/A7-forge-2D-'?[IMAGE_TARGET.runtime]:[];
        return {name:repo.fullName,branch:repo.branch,slug,installedRevision,rows,issue,
          imageTargetsWithoutRuns:targets.filter(target=>!rows.some(row=>row.imageTarget===target)),
          checks:checks.filter(check=>check.repository.toLowerCase()===repo.fullName.toLowerCase())} satisfies RepoGroup;
      }));
      if(this.destroyed)return;
      this.groups.set(groups);
      this.configured.set(repos.length>0);
      this.checkedAt.set(new Date().toISOString());
      this.error.set('');
      if(partial.length)this.warning.set('Consulta parcial: '+partial.join(', ')+'. Sem confirmação, não marcamos a VPS como atualizada.');
      if(groups.some(group=>group.issue))
        this.warning.set([this.warning(),'Alguns serviços não responderam. Veja os avisos em cada repositório.'].filter(Boolean).join(' '));
    }catch(error){
      if(this.destroyed)return;
      this.error.set(error instanceof Error?error.message:'Não foi possível consultar as publicações.');
      // Do not keep stale green statuses after the monitoring connection fails.
      this.checkedAt.set(null);
      this.groups.set([]);
      this.publicationJobs.set([]);
      this.publicationHistoryKnown.set(false);
      this.publicationHistoryIssue.set('Histórico de publicações não confirmado.');
      this.repositoriesKnown.set(false);
      this.repositoriesIssue.set('Repositórios indisponíveis.');
      this.configured.set(false);
      this.expanded.set(null);
    }finally{if(!this.destroyed)this.loading.set(false);}
  }

  async toggleJobs(row:RunRow,repository:string):Promise<void> {
    if(this.expanded()===row.key){this.expanded.set(null);this.expandedJobs.set([]);return;}
    if(this.jobLoading())return;
    this.expanded.set(row.key);
    this.expandedJobs.set([]);
    this.jobLoading.set(true);
    this.jobError.set('');
    try{
      const data=await this.api<{jobs?:ActionJob[]}>(
        '/repositories/'+repository+'/runs/'+row.runId+'/jobs');
      if(!Array.isArray(data.jobs))throw new Error('O GitHub não informou as etapas da execução.');
      if(this.destroyed||this.expanded()!==row.key)return;
      this.expandedJobs.set(data.jobs.filter(j=>Number.isSafeInteger(j.id)&&
        typeof j.name==='string'&&typeof j.status==='string'));
    }catch(error){
      if(!this.destroyed&&this.expanded()===row.key)
        this.jobError.set(error instanceof Error?error.message:'Etapas indisponíveis.');
    }finally{if(!this.destroyed)this.jobLoading.set(false);}
  }
  jobStage(status:string,conclusion:string|null):Stage{
    return ciStatus({id:1,sha:'0'.repeat(40),status,conclusion});
  }
  formatDate(value?:string|null):string {
    if(!value)return 'Sem horário confirmado';
    const date=new Date(value);
    return Number.isNaN(date.getTime())?'Sem horário confirmado':date.toLocaleString('pt-BR');
  }
}

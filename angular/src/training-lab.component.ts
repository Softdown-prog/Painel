import {Component,OnDestroy,OnInit,computed,signal} from '@angular/core';
import {TrainingCompareComponent} from './training-compare.component';
import {TrainingMetricsComponent} from './training-metrics.component';
import {TrainingWorkerComponent} from './training-worker.component';
type Source='dataset-forge'|'asset-forge-2d';
type Job={id:string;operation:string;status:string;phase:string|null;done:number|null;total:number|null;datasetId:string;runId:string|null;updatedAt:string;progressRecent:boolean};
type Dataset={id:string;kind:string|null;completedAt:string|null;splits:Record<string,number|null>|null;metadataSha256:string|null};
type Model={id:string;datasetId:string;kind:string|null;completedAt:string|null;weightsSha256:string|null;reportSha256:string|null;promotionApproved:boolean};
type Snapshot={source:Source;observedAt:string;jobs:Job[];datasets:Dataset[];models:Model[];jobCount:number;datasetCount:number;modelCount:number;invalidCount:number;submissionEnabled?:boolean};
const PENDING_KEY='panel.training.pending.dataset-forge.v1';
const TRAIN_ID=/^panel-[a-f0-9]{32}$/;
type Proposal={id:string;dataset:string;epochs:number;batchSize:number;threads:number;confirm:true};
const labels:Record<string,string>={queued:'Na fila',running:'Em execução',completed:'Concluído',failed:'Falhou',cancelled:'Cancelado',interrupted:'Interrompido',starting:'Iniciando',load_and_verify:'Verificando dataset',publish:'Salvando resultado',export:'Exportando',generate:'Gerando dados','generate:train':'Gerando treino','generate:validation':'Gerando validação','generate:test':'Gerando teste',train:'Treinamento',training:'Treinamento',epoch:'Época',validation:'Validação',checkpoint:'Checkpoint'};
@Component({selector:'panel-training-lab',standalone:true,imports:[TrainingWorkerComponent,TrainingMetricsComponent,TrainingCompareComponent],templateUrl:'./training-lab.component.html',styleUrl:'./training-lab.component.css'})
export class TrainingLabComponent implements OnInit,OnDestroy{
 readonly source=signal<Source>('dataset-forge');
 readonly snapshot=signal<Snapshot|null>(null);
 readonly issue=signal('');
 readonly selected=signal<string|null>(null);
 readonly selectedMetrics=signal<string|null>(null);
 readonly metricsModels=computed(()=>this.source()==='dataset-forge'&&!this.authLost()?(this.snapshot()?.models??[]).filter(m=>m.id===this.selectedMetrics()):[]);
 readonly query=signal('');
 readonly visibleJobs=computed(()=>{
  const q=this.query().trim().toLowerCase();
  return (this.snapshot()?.jobs??[]).filter(j=>!q||[j.id,j.datasetId,j.runId??''].some(value=>value.toLowerCase().includes(q)));
 });
 search(event:Event):void{if(event.target instanceof HTMLInputElement)this.query.set(event.target.value.slice(0,80));}
 readonly authLost=signal(false);
 readonly dataset=signal('');
 readonly epochs=signal(25);
 readonly batchSize=signal(64);
 readonly threads=signal(2);
 readonly proposal=signal<Proposal|null>(null);
 readonly pending=signal('');
 readonly sending=signal(false);
 readonly submitMessage=signal('');
 readonly advanced=computed(()=>{
  const s=this.snapshot();
  if(s?.source!=='asset-forge-2d')return null;
  const id='advanced-112-36360d7a82ea3e6322cbd0f9a7e89d17ffd2f4c9';
  const job=s.jobs.find(j=>j.id===id&&j.operation==='generate');
  const dataset=s.datasets.find(d=>d.id===id&&d.kind==='code');
  const complete=job?.status==='completed'&&job.done===16800&&job.total===16800;
  const valid=dataset?.metadataSha256&&['train','validation','test'].every(k=>dataset.splits?.[k]===3360);
  if(this.issue())return 'Leitura anterior. Atualize para confirmar o estado do lote.';
  if(complete&&valid)return 'Lote homologado na origem. 10.080 exemplos de código disponíveis. Treinamento separado.';
  if(job?.status==='running')return this.state(job)+'. Aguarde a publicação do manifesto.';
  if(job?.status==='failed'||job?.status==='interrupted'||job?.status==='cancelled'||s.invalidCount)return 'Homologação sem sucesso. Confira a execução no GitHub Actions antes de retomar.';
  if(job||dataset)return 'A confirmação do lote está incompleta. Atualize a leitura e confira o manifesto.';
  return 'Nenhuma homologação registrada para este lote. Confira o fluxo manual no GitHub Actions.';
 });
 readonly eligible=computed(()=>(this.snapshot()?.datasets??[]).filter(d=>['primitive','object','anatomy','appearance'].includes(d.kind??'')));
 readonly canPrepare=computed(()=>this.source()==='dataset-forge'&&this.snapshot()?.submissionEnabled===true&&!this.issue()&&!this.authLost()&&!this.pending()&&!this.sending()&&this.eligible().some(d=>d.id===this.dataset())&&Number.isInteger(this.epochs())&&this.epochs()>=1&&this.epochs()<=1000&&Number.isInteger(this.batchSize())&&this.batchSize()>=1&&this.batchSize()<=256&&Number.isInteger(this.threads())&&this.threads()>=1&&this.threads()<=2);
 private endSession():void{
  this.epoch++;this.controller?.abort();this.authLost.set(true);this.snapshot.set(null);
  this.proposal.set(null);this.selected.set(null);this.selectedMetrics.set(null);
  this.query.set('');this.dataset.set('');this.submitMessage.set('');
  this.issue.set('Sessão encerrada. Entre novamente.');
 }
 private restorePending():void{try{const saved=localStorage.getItem(PENDING_KEY)??'';if(TRAIN_ID.test(saved))this.pending.set(saved);}catch{/* fail closed at submit */}}
 private clearPending(expected:string):void{
  try{if(localStorage.getItem(PENDING_KEY)===expected)localStorage.removeItem(PENDING_KEY);else if(localStorage.getItem(PENDING_KEY)!==null)return;}catch{return;}
  if(this.pending()===expected)this.pending.set('');
 }
 prepare():void{
  this.restorePending();if(!this.canPrepare())return;
  this.proposal.set({id:'panel-'+crypto.randomUUID().replace(/-/g,''),dataset:this.dataset(),epochs:this.epochs(),batchSize:this.batchSize(),threads:this.threads(),confirm:true});
 }
 edit(field:'dataset'|'epochs'|'batchSize'|'threads',event:Event):void{
  if(!(event.target instanceof HTMLInputElement||event.target instanceof HTMLSelectElement))return;
  this.proposal.set(null);
  if(field==='dataset')this.dataset.set(event.target.value);
  else this[field].set(Number(event.target.value));
 }
 private acceptReceipt(job:Job,expected:string):void{
  if(job.id!==expected||job.runId!==expected||job.operation!=='train'||!['queued','running','completed','failed','cancelled','interrupted'].includes(job.status))return;
  this.clearPending(expected);this.query.set(expected);this.selected.set(expected);
  this.snapshot.update(s=>s&&s.source==='dataset-forge'&&!s.jobs.some(j=>j.id===expected)?{...s,jobs:[job,...s.jobs].slice(0,200),jobCount:Math.max(s.jobCount,Math.min(s.jobs.length+1,200))}:s);
  this.submitMessage.set('Tarefa '+expected+' registrada na origem: '+this.label(job.status)+'.');
 }
 async submit():Promise<void>{
  const p=this.proposal();this.restorePending();if(!p||!this.canPrepare())return;
  this.proposal.set(null);
  try{if(localStorage.getItem(PENDING_KEY))return;localStorage.setItem(PENDING_KEY,p.id);if(localStorage.getItem(PENDING_KEY)!==p.id)throw Error('storage');}
  catch{this.submitMessage.set('Não foi possível guardar o ID. Nenhum envio realizado.');return;}
  this.epoch++;this.controller?.abort();this.controller=null;
  this.pending.set(p.id);this.sending.set(true);this.submitMessage.set('Solicitando inclusão na fila…');
  try{
   const response=await fetch('/api/training/dataset-forge/jobs',{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{'content-type':'application/json'},body:JSON.stringify(p),signal:AbortSignal.timeout(20000)});
   if(this.closed||this.authLost())return;
   if(response.status===401){this.endSession();return;}
   const data=await response.json() as {job?:Job;code?:string};
   if(this.closed||this.authLost())return;
   if(response.ok&&data.job?.id===p.id&&data.job.datasetId===p.dataset){this.acceptReceipt(data.job,p.id);}
   else if(data.code==='not_submitted'&&!response.ok){this.clearPending(p.id);this.submitMessage.set('Envio recusado antes de entrar na fila. Confira a configuração e o dataset.');}
   else this.submitMessage.set('Envio sem confirmação. Consulte o mesmo ID; não reenvie.');
  }catch{if(!this.closed)this.submitMessage.set('Envio sem confirmação. Consulte o mesmo ID; não reenvie.');}
  finally{if(!this.closed){this.sending.set(false);void this.refresh();}}
 }
 private timer:ReturnType<typeof setInterval>|null=null;
 private controller:AbortController|null=null;
 private epoch=0;
 private closed=false;
 ngOnInit():void{this.restorePending();void this.refresh();this.timer=setInterval(()=>{if(document.visibilityState==='visible')void this.refresh();},5000);}
 ngOnDestroy():void{this.closed=true;this.epoch++;this.controller?.abort();if(this.timer!==null)clearInterval(this.timer);this.snapshot.set(null);}
 change(source:Source):void{if(this.source()===source||this.authLost()||this.sending())return;this.proposal.set(null);this.dataset.set('');this.epoch++;this.controller?.abort();this.controller=null;this.source.set(source);this.selectedMetrics.set(null);this.query.set('');this.snapshot.set(null);this.selected.set(null);this.issue.set('');void this.refresh();}
 label(v:string|null):string{return v?labels[v]??'Não informada':'Não informada';}
 state(j:Job):string{return (this.issue()||!j.progressRecent)&&j.status==='running'?'Último estado: em execução (atividade atual não confirmada)':this.label(j.status);}
 format(v:string|null):string{return v?new Date(v).toLocaleString('pt-BR'):'Não informado';}
 async refresh():Promise<void>{
  if(this.closed||this.sending()||this.controller||this.authLost())return;
  const controller=new AbortController();this.controller=controller;const epoch=this.epoch;const source=this.source();
  try{
   const r=await fetch('/api/training/'+source,{method:'GET',credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.any([controller.signal,AbortSignal.timeout(10000)])});
   if(this.closed||this.epoch!==epoch)return;
   if(r.status===401||r.status===403){this.endSession();return;}
   if(!r.ok){if(r.status===503){const data=await r.json().catch(()=>null) as {code?:string}|null;if(this.closed||this.epoch!==epoch)return;if(data?.code==='not_configured'){this.snapshot.set(null);this.proposal.set(null);this.issue.set('Integração ainda não configurada.');return;}}throw Error('unavailable');}
   const data=await r.json() as Snapshot;
   if(this.closed||this.epoch!==epoch)return;
   if(data.source!==source||!Array.isArray(data.jobs)||!Array.isArray(data.datasets)||!Array.isArray(data.models))throw Error('invalid response');
   this.snapshot.set(data);this.issue.set('');
   if(!data.submissionEnabled||!this.eligible().some(d=>d.id===this.dataset())){
    this.proposal.set(null);this.dataset.set('');
   }
   if(source==='dataset-forge'&&!this.sending()){
    this.restorePending();const pending=this.pending();
    if(pending){
     const found=data.jobs.find(j=>j.id===pending);
     if(found)this.acceptReceipt(found,pending);
     else{
      try{
       const receipt=await fetch('/api/training/dataset-forge/jobs/'+pending,{method:'GET',credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.any([controller.signal,AbortSignal.timeout(10000)])});
       if(this.closed||this.epoch!==epoch)return;
       if(receipt.status===401||receipt.status===403){this.endSession();return;}
       if(receipt.ok){const value=await receipt.json() as {job?:Job};if(!this.closed&&this.epoch===epoch&&value.job)this.acceptReceipt(value.job,pending);}
      }catch{/* Pending ID is deliberately preserved. */}
     }
    }
   }
  }catch{if(!this.closed&&this.epoch===epoch)this.issue.set('Atualização temporariamente indisponível. Mantendo a última leitura, quando disponível.');}
  finally{if(this.controller===controller)this.controller=null;}
 }
}

import {Component,OnDestroy,OnInit,computed,signal} from '@angular/core';
type Source='dataset-forge'|'asset-forge-2d';
type Job={id:string;operation:string;status:string;phase:string|null;done:number|null;total:number|null;datasetId:string;runId:string|null;updatedAt:string;progressRecent:boolean};
type Dataset={id:string;kind:string|null;completedAt:string|null;splits:Record<string,number|null>|null;metadataSha256:string|null};
type Model={id:string;datasetId:string;kind:string|null;completedAt:string|null;weightsSha256:string|null;reportSha256:string|null;promotionApproved:boolean};
type Snapshot={source:Source;observedAt:string;jobs:Job[];datasets:Dataset[];models:Model[];jobCount:number;datasetCount:number;modelCount:number;invalidCount:number};
const labels:Record<string,string>={queued:'Na fila',running:'Em execução',completed:'Concluído',failed:'Falhou',cancelled:'Cancelado',interrupted:'Interrompido',starting:'Iniciando',load_and_verify:'Verificando dataset',publish:'Salvando resultado',export:'Exportando',generate:'Gerando dados','generate:train':'Gerando treino','generate:validation':'Gerando validação','generate:test':'Gerando teste',train:'Treinamento',training:'Treinamento',epoch:'Época',validation:'Validação',checkpoint:'Checkpoint'};
@Component({selector:'panel-training-lab',standalone:true,templateUrl:'./training-lab.component.html',styleUrl:'./training-lab.component.css'})
export class TrainingLabComponent implements OnInit,OnDestroy{
 readonly source=signal<Source>('dataset-forge');
 readonly snapshot=signal<Snapshot|null>(null);
 readonly issue=signal('');
 readonly selected=signal<string|null>(null);
 readonly query=signal('');
 readonly visibleJobs=computed(()=>{
  const q=this.query().trim().toLowerCase();
  return (this.snapshot()?.jobs??[]).filter(j=>!q||[j.id,j.datasetId,j.runId??''].some(value=>value.toLowerCase().includes(q)));
 });
 search(event:Event):void{if(event.target instanceof HTMLInputElement)this.query.set(event.target.value.slice(0,80));}
 readonly authLost=signal(false);
 private timer:ReturnType<typeof setInterval>|null=null;
 private controller:AbortController|null=null;
 private epoch=0;
 private closed=false;
 ngOnInit():void{void this.refresh();this.timer=setInterval(()=>{if(document.visibilityState==='visible')void this.refresh();},5000);}
 ngOnDestroy():void{this.closed=true;this.epoch++;this.controller?.abort();if(this.timer!==null)clearInterval(this.timer);this.snapshot.set(null);}
 change(source:Source):void{if(this.source()===source||this.authLost())return;this.epoch++;this.controller?.abort();this.controller=null;this.source.set(source);this.query.set('');this.snapshot.set(null);this.selected.set(null);this.issue.set('');void this.refresh();}
 label(v:string|null):string{return v?labels[v]??'Não informada':'Não informada';}
 state(j:Job):string{return (this.issue()||!j.progressRecent)&&j.status==='running'?'Último estado: em execução (atividade atual não confirmada)':this.label(j.status);}
 format(v:string|null):string{return v?new Date(v).toLocaleString('pt-BR'):'Não informado';}
 async refresh():Promise<void>{
  if(this.closed||this.controller||this.authLost())return;
  const controller=new AbortController();this.controller=controller;const epoch=this.epoch;const source=this.source();
  try{
   const r=await fetch('/api/training/'+source,{method:'GET',credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.any([controller.signal,AbortSignal.timeout(10000)])});
   if(this.closed||this.epoch!==epoch)return;
   if(r.status===401||r.status===403){this.authLost.set(true);this.query.set('');this.snapshot.set(null);this.selected.set(null);this.issue.set('Sessão encerrada. Entre novamente.');return;}
   if(!r.ok){if(r.status===503){const data=await r.json().catch(()=>null) as {code?:string}|null;if(this.closed||this.epoch!==epoch)return;if(data?.code==='not_configured'){this.issue.set('Integração ainda não configurada.');return;}}throw Error('unavailable');}
   const data=await r.json() as Snapshot;
   if(this.closed||this.epoch!==epoch)return;
   if(data.source!==source||!Array.isArray(data.jobs)||!Array.isArray(data.datasets)||!Array.isArray(data.models))throw Error('invalid response');
   this.snapshot.set(data);this.issue.set('');
  }catch{if(!this.closed&&this.epoch===epoch)this.issue.set('Atualização temporariamente indisponível. Mantendo a última leitura, quando disponível.');}
  finally{if(this.controller===controller)this.controller=null;}
 }
}

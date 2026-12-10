import {Component,OnInit,OnDestroy,computed,signal} from '@angular/core';
type Step={id:string;status:string};
type Run={id:string;sha:string;branch:string;status:string;observedAt:string;queuedAt:string;finishedAt:string|null;
 exitCode:number|null;durationSeconds:number|null;currentStage:string|null;stages:Step[];logCount:number;omittedLines:number;fresh:boolean};
type Snapshot={project:string;branch:string;commits:string[];observedAt:string;runs:Run[]};
type Line={seq:number;line:string};
const root='/api/local-ci/asset-forge-2d';
const states:Record<string,string>={queued:'Na fila',running:'Rodando',passed:'Passou',failed:'Falhou',cancelled:'Cancelado',timed_out:'Tempo esgotado',deferred:'Adiado (recursos)',pending:'Não iniciada',unknown:'Sem confirmação'};
const labels:Record<string,string>={admission:'Admissão',checkout:'Checkout',selection:'Seleção de testes',unit:'Testes unitários',wheel:'Pacote e compatibilidade',browser:'Navegador',cleanup:'Limpeza'};
@Component({selector:'panel-local-ci',standalone:true,templateUrl:'./local-ci.component.html',styleUrl:'./local-ci.component.css'})
export class LocalCiComponent implements OnInit,OnDestroy{
 readonly snapshot=signal<Snapshot|null>(null);
 readonly selected=signal<string|null>(null);
 readonly logs=signal<Line[]>([]);
 readonly issue=signal('');
 readonly detailIssue=signal('');
 readonly authLost=signal(false);
 readonly clock=signal(Date.now());
 readonly loading=signal(false);
 readonly detail=signal<Run|null>(null);
 readonly groups=computed(()=>{
  const s=this.snapshot();if(!s)return [];
  return [...new Set([...s.commits,...s.runs.map(r=>r.sha)])].map(sha=>({sha,runs:s.runs.filter(r=>r.sha===sha)}));
 });
 private timer:ReturnType<typeof setInterval>|null=null;
 private closed=false;
 private busy=false;
 private epoch=0;
 private controller:AbortController|null=null;
 private cursor=0;
 ngOnInit():void{void this.refresh();this.timer=setInterval(()=>{this.clock.set(Date.now());if(document.visibilityState==='visible')void this.refresh();},2000);}
 ngOnDestroy():void{this.closed=true;this.epoch++;this.controller?.abort();if(this.timer!==null)clearInterval(this.timer);this.logs.set([]);this.snapshot.set(null);this.detail.set(null);}
 label(s:string):string{return states[s]??'Sem confirmação';}
 stage(s:string):string{return labels[s]??'Não informada';}
 elapsed(r:Run):string{
  const end=r.fresh&&!this.issue()&&!this.detailIssue()?this.clock():Date.parse(r.observedAt);
  const secs=r.durationSeconds??Math.max(0,Math.floor((end-Date.parse(r.queuedAt))/1000));
  return Math.floor(secs/60)+'m '+secs%60+'s';
 }
 status(r:Run):string{return (!r.fresh||this.issue()||this.detailIssue())&&['queued','running'].includes(r.status)?'Último estado: '+this.label(r.status)+' (não confirmado agora)':this.label(r.status);}
 private async get<T>(path:string,signal:AbortSignal):Promise<T>{
  const res=await fetch(path,{method:'GET',credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.any([signal,AbortSignal.timeout(10000)])});
  if(res.status===401||res.status===403){this.authLost.set(true);this.snapshot.set(null);this.logs.set([]);this.detail.set(null);this.selected.set(null);this.cursor=0;throw Error('Sessão não autorizada. Entre novamente.');}
  if(!res.ok)throw Error('HTTP '+res.status);
  return await res.json() as T;
 }
 async select(id:string):Promise<void>{
  if(this.closed||this.authLost()||!this.snapshot()?.runs.some(r=>r.id===id))return;
  this.epoch++;this.controller?.abort();this.selected.set(id);this.cursor=0;this.logs.set([]);this.detail.set(null);this.detailIssue.set('');
  // A single loop owns reads; an aborted old request will release it.
  if(!this.busy)await this.refresh();
 }
 async refresh():Promise<void>{
  if(this.closed||this.busy||this.authLost())return;
  this.busy=true;this.loading.set(true);const epoch=this.epoch;
  const controller=new AbortController();this.controller=controller;
  try{
   const s=await this.get<Snapshot>(root,controller.signal);
   if(this.closed||epoch!==this.epoch)return;
   if(s.project!=='asset-forge-2d'||!Array.isArray(s.runs)||!Array.isArray(s.commits))throw Error('Resposta inválida');
   this.snapshot.set(s);this.issue.set('');
   const id=this.selected();
   if(id){
    try{
     const d=await this.get<{run:Run;logs:Line[];nextCursor:number}>(root+'/runs/'+encodeURIComponent(id)+'?after='+this.cursor,controller.signal);
     if(this.closed||epoch!==this.epoch||this.selected()!==id)return;
     if(d.run?.id!==id||!Array.isArray(d.logs)||d.nextCursor!==this.cursor+d.logs.length||d.logs.some((l,i)=>l.seq!==this.cursor+i+1||typeof l.line!=='string'))throw Error('Cursor inválido');
     this.logs.update(lines=>[...lines,...d.logs]);this.cursor=d.nextCursor;this.detail.set(d.run);this.detailIssue.set('');
    }catch(err){if(!this.closed&&epoch===this.epoch)this.detailIssue.set('Atualização da execução temporariamente indisponível. Mantendo os dados recebidos.');}
   }
  }catch(err){if(!this.closed&&epoch===this.epoch)this.issue.set(this.authLost()?'Sessão não autorizada. Entre novamente.':'Atualização temporariamente indisponível. Mantendo o último estado conhecido.');}
  finally{this.busy=false;this.loading.set(false);if(this.controller===controller)this.controller=null;}
 }
}

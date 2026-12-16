import {Component,OnDestroy,OnInit,signal,computed} from '@angular/core';
type Receipt={id:string;status:string;updated:string};
const KEY='panel.training.worker.pending.v1';
const ID=/^worker-[a-f0-9]{32}$/;
const PATH='/api/training/dataset-forge/worker';
const READINESS:Record<string,string>={
 ready:'Pronto para preparar a próxima tarefa. O estado será conferido de novo ao confirmar.',
 queue_empty:'A fila está vazia. Primeiro coloque um treinamento na fila.',
 queue_running:'Já há uma tarefa em execução registrada na fila. Confira o histórico.',
 memory_low:'A VPS não tem memória livre suficiente para iniciar agora.',
 disk_low:'A VPS não tem espaço livre suficiente para iniciar agora.',
 image_unverified:'A imagem de treinamento configurada ainda não foi verificada.',
 worker_exists:'Já existe um container do executor. Confira o resultado anterior.',
 docker_unavailable:'Não foi possível consultar o Docker local.',
 attempt_unresolved:'A solicitação anterior ainda precisa ser acompanhada.',
 unavailable:'Não foi possível confirmar se o executor pode iniciar.'
};
@Component({selector:'panel-training-worker',standalone:true,template: 
`<section aria-label="Executor de treinamento">
 <h2>Container de treinamento</h2>
 <p>Executa uma única tarefa da fila original, por ordem de chegada, que pode ser geração ou treinamento. O estado do container não comprova o resultado da tarefa.</p>
 <p role="status">{{message()}}</p>
 @if(latest();as r){<p>Última solicitação: {{r.id}} — {{label(r.status)}}</p>}
 @if(pending()){<p>ID aguardando confirmação: {{pending()}}. Não reenvie.</p>}
 <button type="button" (click)="refresh()">Consultar executor</button>
 <button type="button" [disabled]="!available()||checking()||busy()||!!pending()" (click)="check()">Verificar se pode iniciar</button>
 @if(checkMessage()){<p aria-live="polite">{{checkMessage()}}</p>}
 <button type="button" [disabled]="!canStart()" (click)="prepare()">Preparar início do container</button>
 @if(proposal()){<p>Confirma processar a próxima tarefa da fila? Limites: 2 vCPUs e 2 GiB.</p>
 <button type="button" [disabled]="!canStart()" (click)="start()">Confirmar início do container</button>
 <button type="button" (click)="proposal.set(null)">Cancelar preparação</button>}
 </section>`})
export class TrainingWorkerComponent implements OnInit,OnDestroy{
 readonly latest=signal<Receipt|null>(null);
 readonly available=signal(false);
 readonly checking=signal(false);
 readonly ready=signal(false);
 readonly checkMessage=signal('');
 readonly pending=signal('');
 readonly busy=signal(false);
 readonly proposal=signal<{id:string;expected:string|null}|null>(null);
 readonly message=signal('Consultando executor…');
 readonly canStart=computed(()=>this.available()&&this.ready()&&!this.checking()&&!this.pending()&&!this.busy()&&(!this.latest()||this.latest()?.status==='finished'));
 private timer:ReturnType<typeof setInterval>|null=null;
 private closed=false;
 private reading=false;
 private revision=0;
 private restore():void{try{const v=localStorage.getItem(KEY)??'';if(ID.test(v))this.pending.set(v);}catch{this.available.set(false);}}
 ngOnInit():void{this.restore();void this.refresh();this.timer=setInterval(()=>{if(document.visibilityState==='visible')void this.refresh();},5000);}
 ngOnDestroy():void{this.closed=true;if(this.timer!==null)clearInterval(this.timer);}
 label(status:string):string{return ({accepted:'Solicitação registrada',running:'Executor em atividade',finished:'Invocação encerrada; confira a fila',uncertain:'Resultado incerto; revisão do operador necessária'} as Record<string,string>)[status]??'Não confirmado';}
 prepare():void{this.restore();if(this.canStart())this.proposal.set({id:'worker-'+crypto.randomUUID().replace(/-/g,''),expected:this.latest()?.id??null});}
 private clear(id:string):void{try{if(localStorage.getItem(KEY)===id)localStorage.removeItem(KEY);if(!localStorage.getItem(KEY)&&this.pending()===id)this.pending.set('');}catch{/* remain blocked */}}
 private accept(data:{latest:Receipt|null;receipt:Receipt|null},id:string):void{
  if(this.latest()?.id!==data.latest?.id||this.latest()?.status!==data.latest?.status){this.ready.set(false);this.checkMessage.set('');}
  this.latest.set(data.latest);this.available.set(true);
  if(this.proposal()&&this.proposal()?.expected!==(data.latest?.id??null))this.proposal.set(null);
  if(id&&data.receipt?.id===id)this.clear(id);
  this.message.set(data.latest?this.label(data.latest.status):'Controle disponível; nenhuma solicitação registrada. A admissão é verificada ao iniciar.');
 }
 async check():Promise<void>{
  if(this.closed||!this.available()||this.checking()||this.busy()||this.pending())return;
  this.ready.set(false);this.proposal.set(null);this.checking.set(true);this.checkMessage.set('Verificando fila e recursos…');
  const stamp=this.revision;
  try{
   const r=await fetch(PATH+'/preflight',{credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(8000)});
   const data=await r.json() as {readiness?:string};
   if(this.closed||stamp!==this.revision)return;
   const state=r.ok&&typeof data.readiness==='string'?data.readiness:'unavailable';
   this.ready.set(state==='ready');this.checkMessage.set(READINESS[state]??READINESS['unavailable']!);
  }catch{if(!this.closed)this.checkMessage.set(READINESS['unavailable']!);}
  finally{this.checking.set(false);}
 }
 async refresh():Promise<void>{
  if(this.closed||this.reading||this.busy())return;
  this.reading=true;this.restore();const id=this.pending(),revision=this.revision;
  try{
   const r=await fetch(PATH+(id?'/'+id:''),{credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(8000)});
   const data=await r.json();
   if(this.closed||this.busy()||revision!==this.revision)return;
   if(!r.ok){this.available.set(false);this.ready.set(false);this.proposal.set(null);if(r.status===401||r.status===403)this.latest.set(null);this.message.set(data.code==='worker_disabled'?'Executor ainda não habilitado na VPS.':'Atualização do executor indisponível. Último estado não confirmado.');return;}
   this.accept(data,id);
  }catch{if(!this.closed&&revision===this.revision){this.available.set(false);this.proposal.set(null);this.message.set('Atualização do executor indisponível. Último estado não confirmado.');}}
  finally{this.reading=false;}
 }
 async start():Promise<void>{
  const p=this.proposal();this.restore();if(!p||!this.canStart()||p.expected!==(this.latest()?.id??null))return;
  this.proposal.set(null);
  try{if(localStorage.getItem(KEY))return;localStorage.setItem(KEY,p.id);if(localStorage.getItem(KEY)!==p.id)throw Error('storage');}
  catch{this.message.set('Não foi possível guardar o ID. Nenhum envio realizado.');return;}
  this.revision++;this.ready.set(false);this.checkMessage.set('');this.pending.set(p.id);this.busy.set(true);this.message.set('Solicitando executor…');
  try{
   const r=await fetch(PATH,{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{'content-type':'application/json'},body:JSON.stringify({...p,confirm:true}),signal:AbortSignal.timeout(8000)});
   const data=await r.json();
   if(this.closed)return;
   if(r.ok&&data.receipt?.id===p.id)this.accept(data,p.id);
   else if(!r.ok&&data.code==='not_started'){this.clear(p.id);this.message.set('Nenhuma nova execução solicitada. Consulte o estado atualizado.');this.checkMessage.set(READINESS[data.readiness]??READINESS['unavailable']!);this.available.set(false);}
   else{this.available.set(false);this.message.set('Envio sem confirmação. Consulte o mesmo ID; não reenvie.');}
  }catch{if(!this.closed){this.available.set(false);this.message.set('Envio sem confirmação. Consulte o mesmo ID; não reenvie.');}}
  finally{if(!this.closed){this.busy.set(false);void this.refresh();}}
 }
}

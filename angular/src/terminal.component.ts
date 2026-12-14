import { Component, OnInit, OnDestroy, signal, output as angularOutput } from '@angular/core';
import {confirmedTerminalCommand,validTerminalCommand} from './terminal-command';

const HISTORY_KEY='panel.terminal.ids.v1';
const DETACHED_KEY='panel.terminal.detached.v1';
const PERSISTENT_REQUIRED='A verificação exige o supervisor persistente na VPS.';
const ID=/^[a-f0-9]{32}$/;
class TerminalHttpError extends Error {constructor(readonly status:number,readonly memoryOnly=false){super('HTTP '+status);}}

type SshStatus={enabled:boolean;configured:boolean;taskMode?:'temporary'|'persistent'};
type Execution={exitCode:number|null;output:string;truncated:boolean;timedOut:boolean};
type TerminalReceipt={id:string;state:TerminalJob['state'];confirmedAt:string;startedAt:string;finishedAt:string|null;exitCode:number|null;output:string;outputOmitted:boolean;truncated:boolean;retentionSeconds:number;retentionMaxJobs:number};
type TerminalJob={id:string;state:'running'|'completed'|'failed'|'cancelled'|'timed_out';
 startedAt:string;finishedAt:string|null;exitCode:number|null;output:string;
 truncated:boolean;durationMs:number;error:string|null;fingerprint:string;stateConfirmed?:boolean;receipt?:TerminalReceipt|null};
@Component({selector:'panel-vps-terminal',standalone:true,
  templateUrl:'./terminal.component.html',styleUrl:'./terminal.component.css'})
export class TerminalComponent implements OnInit,OnDestroy {
  readonly status=signal<SshStatus|null>(null);
  readonly busy=signal(false);
  readonly checking=signal(false);
  readonly command=signal('');
  readonly pending=signal(false);
  readonly output=signal('');
  readonly copyFeedback=signal<'idle'|'copied'|'failed'>('idle');
  readonly result=signal<Execution|null>(null);
  readonly job=signal<TerminalJob|null>(null);
  readonly stopping=signal(false);
  readonly stopPending=signal(false);
  private polling:ReturnType<typeof setInterval>|null=null;
  private jobEpoch=0;
  private pollInFlightEpoch:number|null=null;
  readonly uncertain=signal(true);
  readonly trackedId=signal<string|null>(null);
  readonly history=signal<string[]>([]);
  // trackedId is the execution guard; history selection never changes it or its storage.
  readonly viewedId=signal<string|null>(null);
  readonly viewedJob=signal<TerminalJob|null>(null);
  readonly historyLoading=signal(false);
  readonly serverRecovery=signal(false);
  readonly serverRecoveryMessage=signal('');
  private serverRecoveryEpoch=0;
  readonly historyError=signal('');
  readonly historyLastReceipt=signal<TerminalReceipt|null>(null);
  readonly historyCopy=signal<'idle'|'copied'|'failed'>('idle');
  private historyEpoch=0;
  private historyAbort:AbortController|null=null;
  readonly confirmedAt=signal<string|null>(null);
  readonly missing=signal(false);
  readonly expired=signal(false);
  readonly verifyingMissing=signal(false);
  readonly lastConfirmed=signal<TerminalJob['state']|null>(null);
  private static readonly META_KEY='panel.terminal.confirmed.v1';
  private restoreConfirmation(id:string|null):void{
    this.confirmedAt.set(null);this.lastConfirmed.set(null);
    if(!id)return;
    try{
      const all=JSON.parse(localStorage.getItem(TerminalComponent.META_KEY)??'{}') as Record<string,{state:TerminalJob['state'];at:string}>;
      const record=all[id];
      if(record&&['running','completed','failed','cancelled','timed_out'].includes(record.state)&&Number.isFinite(Date.parse(record.at))){this.confirmedAt.set(record.at);this.lastConfirmed.set(record.state);}
    }catch{/* Metadata is optional; the original ID remains authoritative. */}
  }
  private saveConfirmation(job:TerminalJob,at:string):void{
    this.lastConfirmed.set(job.state);this.confirmedAt.set(at);
    try{
      const all=JSON.parse(localStorage.getItem(TerminalComponent.META_KEY)??'{}') as Record<string,unknown>;
      all[job.id]={state:job.state,at};
      const bounded=Object.fromEntries(this.readHistory().filter(id=>Object.hasOwn(all,id)).map(id=>[id,all[id]]));
      localStorage.setItem(TerminalComponent.META_KEY,JSON.stringify(bounded));
    }catch{/* Never discard a server-confirmed result due to optional metadata. */}
  }
  readonly offerNewCommand=signal(false);
  readonly detached=signal(false);
  canDetachMissing():boolean{
    const mode=this.status()?.taskMode;
    // Older API revisions showed this option only after the explicit 409.
    return mode==='temporary'||(mode===undefined&&this.offerNewCommand());
  }
  private canReconcile():boolean{
    return !this.destroyed&&!this.serverRecovery()&&!this.viewedId()&&this.missing()&&this.uncertain()&&
      !this.busy()&&!this.checking()&&!this.verifyingMissing()&&this.status()?.configured===true&&this.status()?.enabled===true;
  }
  async detachMissing():Promise<void>{
    const id=this.trackedId();
    if(!id||!ID.test(id)||!this.canDetachMissing()||!this.canReconcile())return;
    this.verifyingMissing.set(true);
    const epoch=++this.jobEpoch;
    try{
      const {job:current}=await this.api<{job:TerminalJob|null}>('/terminal/ssh/jobs/current');
      if(this.destroyed||epoch!==this.jobEpoch||this.trackedId()!==id)return;
      if(current!==null){
        this.validateJob(current);
        if(current.state==='running'||current.stateConfirmed===false){
          this.error.set('A API indica uma tarefa ativa ou não confirmada. Nenhum comando novo foi liberado.');return;
        }
      }
      if(this.readHistory()[0]!==id){this.error.set('O acompanhamento mudou em outra aba. Atualize o Terminal.');return;}
      localStorage.setItem(DETACHED_KEY,id);
      this.trackedId.set(null);this.restoreConfirmation(null);this.job.set(null);
      this.result.set(null);this.output.set('');this.command.set('');this.cancel();
      this.missing.set(false);this.expired.set(false);this.uncertain.set(false);
      this.offerNewCommand.set(false);this.detached.set(true);this.error.set('');
    }catch(error){
      if(!this.destroyed&&epoch===this.jobEpoch)this.communicationLost(error);
    }finally{this.verifyingMissing.set(false);}
  }
  async releaseMissing():Promise<void>{
    const id=this.trackedId();
    if(!id||this.canDetachMissing()||!this.canReconcile())return;
    this.offerNewCommand.set(false);
    this.verifyingMissing.set(true);
    const epoch=++this.jobEpoch; // Ignore observations started before host reconciliation.
    try{
      const {retired}=await this.api<{retired:boolean}>('/terminal/ssh/jobs/'+id+'/retire','POST');
      if(this.destroyed||epoch!==this.jobEpoch||this.trackedId()!==id)return;
      if(retired!==true){
        this.error.set('A VPS não liberou uma nova execução. Ainda pode haver uma tarefa em andamento.');
        return;
      }
      this.job.set(null);this.output.set('');this.result.set(null);this.command.set('');this.cancel();
      this.uncertain.set(false);this.error.set('');
      this.missingReleased.set(true);
    }catch(error){
      if(!this.destroyed&&epoch===this.jobEpoch){
        if(error instanceof TerminalHttpError&&error.memoryOnly){
          this.offerNewCommand.set(true);
          this.error.set('O Painel está em modo temporário, sem supervisor persistente.');
        }else this.communicationLost(error);
      }
    }finally{this.verifyingMissing.set(false);}
  }
  readonly missingReleased=signal(false);
  readonly sessionExpired=angularOutput<void>();
  readonly stateLabel=(state:TerminalJob['state']):string=>({running:'Em execução',completed:'Concluída',failed:'Finalizada com falha',cancelled:'Cancelada',timed_out:'Tempo limite atingido'})[state];
  static hasStoredTask():boolean{
    try{
      const value:unknown=JSON.parse(localStorage.getItem(HISTORY_KEY)??'[]');
      return Array.isArray(value)&&value.some(id=>typeof id==='string'&&ID.test(id));
    }catch{return false;}
  }
  private readHistory():string[]{
    const value:unknown=JSON.parse(localStorage.getItem(HISTORY_KEY)??'[]');
    return Array.isArray(value)?value.filter((id):id is string=>typeof id==='string'&&ID.test(id)).slice(0,12):[];
  }
  private remember(id:string):void{
    const ids=[id,...this.readHistory().filter(item=>item!==id)].slice(0,12);
    localStorage.setItem(HISTORY_KEY,JSON.stringify(ids));
    this.history.set(ids);this.trackedId.set(id);
  }
  async selectHistory(event:Event):Promise<void>{
    const target=event.target;
    if(!(target instanceof HTMLSelectElement)||this.destroyed||this.busy()||this.stopping()||this.serverRecovery())return;
    if(!target.value||target.value===this.trackedId()){this.closeHistory();return;}
    if(!ID.test(target.value)||!this.history().includes(target.value))return;
    this.cancel();this.stopPending.set(false);
    this.historyLastReceipt.set(null);
    this.viewedId.set(target.value);
    await this.refreshHistory();
  }
  closeHistory():void{
    this.historyEpoch++;
    this.historyAbort?.abort();this.historyAbort=null;
    this.viewedId.set(null);this.viewedJob.set(null);this.historyLoading.set(false);
    this.historyError.set('');this.historyCopy.set('idle');this.historyLastReceipt.set(null);
  }
  async resumeLastTask():Promise<void>{
    this.closeHistory();await this.refresh();
  }
  async recoverFromServer():Promise<void>{
    if(this.destroyed||this.busy()||this.stopping()||this.serverRecovery())return;
    const epoch=++this.serverRecoveryEpoch;
    const tracked=this.trackedId();
    this.serverRecovery.set(true);this.serverRecoveryMessage.set('');
    this.cancel();this.stopPending.set(false);
    try{
      const response=await this.api<{job:TerminalJob|null}>('/terminal/ssh/jobs/current?receipt=1');
      if(this.destroyed||epoch!==this.serverRecoveryEpoch)return;
      const job=response.job;
      if(!job){
        this.serverRecoveryMessage.set('Nenhuma tarefa localizada no servidor. Isso não confirma que um comando anterior terminou ou que nunca foi executado. Não reenvie um comando incerto.');
        return;
      }
      this.validateJob(job);
      if(tracked===job.id&&this.trackedId()===tracked){
        this.closeHistory();
        await this.refresh();
        this.serverRecoveryMessage.set('Identificador localizado no servidor: '+job.id+'. Confira o estado confirmado no acompanhamento.');
        return;
      }
      if(!tracked&&!this.trackedId()){
        // A new browser may recover the server-owned ID. Persist before polling it.
        this.jobEpoch++;this.remember(job.id);this.restoreConfirmation(job.id);
        this.applyJob(job);
        if(job.stateConfirmed===false)this.communicationLost();else{this.uncertain.set(false);this.error.set('');}
        this.serverRecoveryMessage.set('Tarefa localizada no servidor: '+job.id+'. Nenhum comando foi reenviado.');
        return;
      }
      // A different ID is a read-only discovery, never proof that the
      // originally tracked job has ended. Keep history[0] and guard intact.
      if(this.trackedId()===job.id){this.closeHistory();await this.refresh();return;}
      const ids=[...this.readHistory().filter(id=>id!==job.id),job.id];
      const bounded=ids.length>12?[...ids.slice(0,11),job.id]:ids;
      localStorage.setItem(HISTORY_KEY,JSON.stringify(bounded));this.history.set(bounded);
      this.closeHistory();this.viewedId.set(job.id);
      this.viewedJob.set(job);this.historyLastReceipt.set(job.receipt??null);
      if(job.stateConfirmed===false)this.historyError.set('Estado atual não confirmado pelo supervisor.');
      this.serverRecoveryMessage.set('Outra tarefa foi localizada no servidor. O acompanhamento original permanece preservado.');
    }catch(error){
      if(!this.destroyed&&epoch===this.serverRecoveryEpoch)
        this.serverRecoveryMessage.set('Não foi possível consultar a última tarefa no servidor'+this.connectionDetail(error)+'. Não reenvie o comando.');
    }finally{
      if(epoch===this.serverRecoveryEpoch)this.serverRecovery.set(false);
    }
  }
  async refreshHistory():Promise<void>{
    const id=this.viewedId();
    if(!id||this.destroyed||!this.history().includes(id))return;
    const epoch=++this.historyEpoch;
    this.historyAbort?.abort();
    const controller=new AbortController();this.historyAbort=controller;
    this.viewedJob.set(null);this.historyError.set('');this.historyCopy.set('idle');
    this.historyLoading.set(true);
    try{
      const response=await this.api<{job:TerminalJob|null}>('/terminal/ssh/jobs/'+id+'?receipt=1','GET',undefined,
        AbortSignal.any([controller.signal,AbortSignal.timeout(25000)]));
      if(this.destroyed||epoch!==this.historyEpoch)return;
      if(!response.job){this.historyError.set('Tarefa do histórico não localizada. A retenção não foi confirmada.');return;}
      this.validateJob(response.job);
      if(response.job.id!==id)throw Error('Identificador divergente.');
      // Only this read-only view changes. Never call remember, applyJob or saveConfirmation here.
      this.viewedJob.set(response.job);
      this.historyLastReceipt.set(response.job.receipt??null);
      if(response.job.stateConfirmed===false)this.historyError.set('Estado atual não confirmado pelo supervisor. Consulte o último recibo confirmado.');
    }catch(error){
      if(this.destroyed||epoch!==this.historyEpoch)return;
      if(error instanceof TerminalHttpError&&error.status===404)
        this.historyError.set('Tarefa do histórico não localizada (HTTP 404). A retenção não foi confirmada.');
      else if(error instanceof TerminalHttpError&&error.status===410){
        this.historyLastReceipt.set(null);
        this.historyError.set('Tarefa do histórico expirada (HTTP 410). A retenção terminou.');
      }
      else this.historyError.set('Falha de conexão ao consultar o histórico'+this.connectionDetail(error)+'. Tente consultar novamente.');
    }finally{
      if(epoch===this.historyEpoch){this.historyLoading.set(false);this.historyAbort=null;}
    }
  }
  async copyHistoryOutput():Promise<void>{
    const job=this.viewedJob();
    const output=job?.receipt?.output??job?.output;
    if(!output||this.destroyed)return;
    this.historyCopy.set('idle');
    try{
      await navigator.clipboard.writeText(output);
      if(!this.destroyed&&this.viewedJob()===job)this.historyCopy.set('copied');
    }catch{if(!this.destroyed&&this.viewedJob()===job)this.historyCopy.set('failed');}
  }
  private connectionDetail(error:unknown):string{
    return error instanceof TerminalHttpError?' (HTTP '+error.status+')':
      error instanceof Error&&error.name==='TimeoutError'?' (tempo limite/timeout)':'';
  }
  private communicationLost(error?:unknown):void{
    this.uncertain.set(true);this.stopPending.set(false);this.cancel();
    const state=this.lastConfirmed(),at=this.confirmedAt();
    this.error.set('Sem conexão com o Painel. Último estado confirmado: '+(state&&at?this.stateLabel(state)+' às '+at:'nenhum; envio ou execução não confirmados.')+this.connectionDetail(error));
  }
  readonly error=signal('');
  readonly executedAt=signal<string|null>(null);
  private preparedCommand:string|null=null;
  private destroyed=false;
  readonly snippets=['uname -a','df -h /','free -h','docker ps --format "{{.Names}}: {{.Status}}"'];
  ngOnInit():void {
    try{const ids=this.readHistory();
      const detached=!!ids[0]&&localStorage.getItem(DETACHED_KEY)===ids[0];
      this.detached.set(detached);
      this.history.set(ids);this.trackedId.set(detached?null:ids[0]??null);this.restoreConfirmation(this.trackedId());}
    catch{this.uncertain.set(true);this.error.set('Histórico indisponível. A execução fica bloqueada até validar a recuperação.');}
    this.polling=setInterval(()=>{if(!this.busy()&&!this.destroyed&&!this.missing()&&(this.uncertain()||this.job()?.state==='running')){if(this.status()?.configured)void this.pollJob();else void this.refresh();}},2000);
    void this.refresh();
  }
  ngOnDestroy():void {
    this.destroyed=true;
    this.serverRecoveryEpoch++;
    this.closeHistory();
    this.jobEpoch++;
    if(this.polling!==null)clearInterval(this.polling);
    this.polling=null;
    this.cancel();
    this.command.set('');
    this.output.set('');
    this.copyFeedback.set('idle');
    this.result.set(null);
    this.job.set(null);
    this.status.set(null);
  }
  private async api<T>(path:string,method='GET',data?:object,requestSignal=AbortSignal.timeout(25000)):Promise<T>{
    const response=await fetch('/api'+path,{method,credentials:'same-origin',
      cache:'no-store',redirect:'error',signal:requestSignal,headers:data?{'content-type':'application/json'}:{accept:'application/json'},
      ...(data?{body:JSON.stringify(data)}:{})});
    if(response.status===401){if(!this.destroyed)this.sessionExpired.emit();throw new TerminalHttpError(401);}
    if(!response.ok){
      let memoryOnly=false;
      if(response.status===409&&/\/terminal\/ssh\/jobs\/[a-f0-9]{32}\/retire$/.test(path)){
        try{memoryOnly=(await response.json())?.error===PERSISTENT_REQUIRED;}catch{/* unknown response */}
      }
      throw new TerminalHttpError(response.status,memoryOnly);
    }
    let json:unknown;
    try{json=await response.json();}catch{throw Error('Resposta JSON inválida da VPS.');}
    if(!json||typeof json!=='object'||Array.isArray(json))throw Error('Resposta inválida da VPS.');
    return json as T;
  }
  async refresh():Promise<void>{
    if(this.checking()||this.busy())return;
    this.checking.set(true);
    try{
      const status=await this.api<SshStatus>('/terminal/ssh/status');
      if(typeof status.enabled!=='boolean'||typeof status.configured!=='boolean'||
        (status.taskMode!==undefined&&status.taskMode!=='temporary'&&status.taskMode!=='persistent'))throw Error('Estado SSH inválido.');
      if(this.destroyed)return;
      this.status.set(status);
      if(!status.enabled||!status.configured){this.cancel();this.uncertain.set(true);}
      else await this.pollJob();
    }catch(error){if(!this.destroyed){this.status.set(null);this.cancel();this.communicationLost(error);}}
    finally{this.checking.set(false);}
  }
  readonly diagnosticLoading=signal(false);
  readonly diagnosticResult=signal<string|null>(null);
  readonly diagnosticError=signal('');
  async diagnose(check:'resources'|'a7-inventory'|'terminal-supervisor'):Promise<void>{
    if(this.destroyed||this.diagnosticLoading()||!this.status()?.configured||!this.status()?.enabled)return;
    this.diagnosticLoading.set(true);
    this.diagnosticResult.set(null);
    this.diagnosticError.set('');
    try{
      const result=await this.api<{output:string;truncated:boolean}>('/terminal/ssh/diagnostics','POST',{check});
      if(typeof result.output!=='string'||typeof result.truncated!=='boolean')throw Error('Diagnóstico inválido.');
      if(!this.destroyed)this.diagnosticResult.set(result.output+(result.truncated?'\n[Saída truncada pelo servidor.]':''));
    }catch{
      if(!this.destroyed)this.diagnosticError.set('Não foi possível consultar a VPS. O acompanhamento anterior não foi alterado.');
    }finally{this.diagnosticLoading.set(false);}
  }
  choose(value:string):void {
    if(this.busy()||this.destroyed||this.viewedId()||this.uncertain()||this.job()?.state==='running')return;
    this.command.set(value);
    this.cancel();
  }
  updateCommand(event:Event):void {
    if(this.busy()||this.destroyed||this.viewedId()||this.uncertain()||this.job()?.state==='running')return;
    const field=event.target;
    if(!(field instanceof HTMLTextAreaElement))return;
    this.command.set(field.value);
    this.cancel();
  }
  prepare(event:Event):void {
    event.preventDefault();
    if(this.busy()||this.checking()||this.serverRecovery()||this.destroyed||this.viewedId()||this.uncertain()||
       this.job()?.state==='running'||!this.status()?.configured||!this.status()?.enabled)return;
    const value=this.command();
    if(!validTerminalCommand(value)){
      this.cancel();
      this.error.set('Comando vazio, inválido ou maior que 4 MB.');return;
    }
    this.error.set('');
    this.preparedCommand=value;
    this.pending.set(true);
  }
  cancel():void {this.pending.set(false);this.preparedCommand=null;}
  async execute():Promise<void>{
    if(this.busy()||this.checking()||this.stopping()||this.serverRecovery()||this.destroyed||this.viewedId()||this.uncertain()||this.job()?.state==='running')return;
    const value=this.command();
    const status=this.status();
    if(!confirmedTerminalCommand(this.preparedCommand,value,
      status?.enabled===true,status?.configured===true,this.pending())){
      this.cancel();
      this.error.set('O comando mudou ou perdeu a confirmação. Revise e prepare novamente.');
      return;
    }
    // Reserve and persist the identity BEFORE the first and only POST.
    const id=crypto.randomUUID().replace(/-/g,'');
    try{this.remember(id);}catch{this.cancel();this.error.set('Não foi possível guardar o identificador. Nenhum comando enviado.');return;}
    this.job.set(null);this.restoreConfirmation(null);this.missing.set(false);this.expired.set(false);this.missingReleased.set(false);
    this.detached.set(false);this.offerNewCommand.set(false);
    this.cancel();
    this.jobEpoch++; // Invalidate any GET started before this command.
    this.busy.set(true);this.error.set('');
    this.result.set(null);this.output.set('');this.copyFeedback.set('idle');
    try{
      const response=await this.api<{job:TerminalJob}>('/terminal/ssh/jobs','POST',{command:value,requestId:id});
      if(this.destroyed)return;
      if(response.job?.id!==id)throw Error('Identificador divergente.');
      this.applyJob(response.job);
      if(response.job.stateConfirmed===false)this.communicationLost();else this.uncertain.set(false);
      this.command.set('');
    }catch(error){if(!this.destroyed){this.command.set('');this.communicationLost(error);}}
    finally{this.busy.set(false);}
  }
  async pollJob():Promise<void>{
    if(this.destroyed||this.busy()||this.stopping()||this.verifyingMissing()||!this.status()?.configured)return;
    const epoch=this.jobEpoch;
    if(this.pollInFlightEpoch===epoch)return; // One poll per generation.
    this.pollInFlightEpoch=epoch;
    try{
      const id=this.trackedId();
      const response=await this.api<{job:TerminalJob|null}>('/terminal/ssh/jobs/'+(id??'current'));
      if(this.destroyed||epoch!==this.jobEpoch)return;
      if(response.job){
        if(id&&response.job.id!==id)throw Error('Identificador divergente.');
        if(!id&&this.detached()&&response.job.state!=='running'&&response.job.stateConfirmed!==false){
          this.validateJob(response.job);this.uncertain.set(false);this.error.set('');return;
        }
        if(!id){this.remember(response.job.id);this.detached.set(false);}
        this.applyJob(response.job);
        this.missing.set(false);this.expired.set(false);this.offerNewCommand.set(false);
        if(response.job.stateConfirmed===false)this.communicationLost();else {this.uncertain.set(false);this.error.set('');}
      }else if(id){
        await this.checkMissingJob(id,epoch);
      }else{
        // No known submission and no server job. Verify storage is usable.
        localStorage.setItem(HISTORY_KEY,JSON.stringify(this.readHistory()));
        this.uncertain.set(false);this.error.set('');
      }
    }catch(e){
      if(!this.destroyed&&epoch===this.jobEpoch){
        if(e instanceof TerminalHttpError&&e.status===410&&this.trackedId()){
          this.job.set(null);this.result.set(null);this.output.set('');this.expired.set(true);this.missing.set(false);this.uncertain.set(false);this.error.set('Tarefa expirada. A retenção do servidor terminou; a saída não está mais disponível.');
        }else if(e instanceof TerminalHttpError&&e.status===404&&this.trackedId())await this.checkMissingJob(this.trackedId()!,epoch);
        else this.communicationLost(e);
      }
    }finally{
      if(this.pollInFlightEpoch===epoch)this.pollInFlightEpoch=null;
    }
  }
  private async checkMissingJob(id:string,epoch:number):Promise<void>{
    // A missing receipt is not an uncertain execution if this exact ID
    // previously reached a server-confirmed successful terminal state.
    if(this.lastConfirmed()!=='completed'||!this.confirmedAt()){
      this.markMissing();
      return;
    }
    try{
      const {job:current}=await this.api<{job:TerminalJob|null}>('/terminal/ssh/jobs/current');
      if(this.destroyed||epoch!==this.jobEpoch||this.trackedId()!==id)return;
      if(current!==null){
        this.validateJob(current);
        if(current.state==='running'||current.stateConfirmed===false){
          this.markMissing();
          return;
        }
      }
      // Keep the old ID and confirmation in history. A new, explicitly
      // confirmed submission will allocate its own ID through execute().
      this.job.set(null);this.result.set(null);this.output.set('');
      this.missing.set(true);this.expired.set(false);
      this.uncertain.set(false);this.error.set('');
    }catch(error){
      if(!this.destroyed&&epoch===this.jobEpoch&&this.trackedId()===id)this.communicationLost(error);
    }
  }
  private markMissing():void{
    this.missingReleased.set(false);this.missing.set(true);this.expired.set(false);this.uncertain.set(true);this.stopPending.set(false);
    if(!this.offerNewCommand())this.error.set('Tarefa não localizada (pode ter expirado ou não ter sido recebida). A execução não pode ser confirmada. Não reenvie o comando sem verificar a VPS.');
  }
  private validateJob(job:TerminalJob):void{
    if(!job||!/^[a-f0-9]{32}$/.test(job.id)||
      !['running','completed','failed','cancelled','timed_out'].includes(job.state)||
      typeof job.output!=='string'||typeof job.truncated!=='boolean'||
      !Number.isFinite(job.durationMs)||typeof job.startedAt!=='string')
      throw Error('Estado da tarefa SSH inválido.');
  }
  private applyJob(job:TerminalJob):void{
    this.validateJob(job);
    if(this.job()?.id!==job.id||this.output()!==job.output)this.copyFeedback.set('idle');
    this.job.set(job);
    if(job.stateConfirmed!==false)this.saveConfirmation(job,job.receipt?.confirmedAt??new Date().toISOString());
    else if(job.receipt){this.lastConfirmed.set(job.receipt.state);this.confirmedAt.set(job.receipt.confirmedAt);}
    if(job.state!=='running')this.stopPending.set(false);
    this.output.set(job.output);
    this.executedAt.set(job.startedAt);
    if(job.state==='running')this.result.set(null);
    else this.result.set({exitCode:job.exitCode,output:job.output,
      truncated:job.truncated,timedOut:job.state==='timed_out'});
  }
  requestStop():void{
    if(!this.serverRecovery()&&!this.viewedId()&&this.job()?.state==='running'&&!this.busy()&&!this.uncertain())this.stopPending.set(true);
  }
  async stopJob():Promise<void>{
    const job=this.job();
    if(this.serverRecovery()||this.viewedId()||!job||job.state!=='running'||!this.stopPending()||this.busy()||this.uncertain())return;
    this.stopPending.set(false);
    this.jobEpoch++; // Reject polls that predate this cancellation request.
    this.stopping.set(true);this.error.set('');
    try{
      const response=await this.api<{job:TerminalJob}>('/terminal/ssh/jobs/'+job.id+'/cancel','POST');
      if(!this.destroyed){if(response.job?.id!==job.id)throw Error('Identificador divergente.');this.applyJob(response.job);if(response.job.stateConfirmed===false)this.communicationLost();}
    }catch(error){if(!this.destroyed)this.communicationLost(error);}
    finally{this.stopping.set(false);}
  }
  clear():void {
    if(this.viewedId()||this.job()?.state==='running'||this.uncertain())return;
    this.result.set(null);this.output.set('');this.error.set('');
    this.copyFeedback.set('idle');
  }
  async copyOutput():Promise<void>{
    const value=this.output();
    if(!value||this.destroyed||this.viewedId())return;
    const jobId=this.job()?.id;
    this.copyFeedback.set('idle');
    try{
      if(!navigator.clipboard?.writeText)throw Error('Área de transferência indisponível');
      await navigator.clipboard.writeText(value);
      if(!this.destroyed&&this.job()?.id===jobId&&this.output()===value)this.copyFeedback.set('copied');
    }catch{
      if(!this.destroyed&&this.job()?.id===jobId&&this.output()===value)this.copyFeedback.set('failed');
    }
  }
}
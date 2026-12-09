import { Component, OnInit, OnDestroy, signal, output as angularOutput } from '@angular/core';
import {confirmedTerminalCommand,validTerminalCommand} from './terminal-command';

const HISTORY_KEY='panel.terminal.ids.v1';
const ID=/^[a-f0-9]{32}$/;
class TerminalHttpError extends Error {constructor(readonly status:number){super('HTTP '+status);}}

type SshStatus={enabled:boolean;configured:boolean};
type Execution={exitCode:number|null;output:string;truncated:boolean;timedOut:boolean};
type TerminalJob={id:string;state:'running'|'completed'|'failed'|'cancelled'|'timed_out';
 startedAt:string;finishedAt:string|null;exitCode:number|null;output:string;
 truncated:boolean;durationMs:number;error:string|null;fingerprint:string};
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
  readonly confirmedAt=signal<string|null>(null);
  readonly missing=signal(false);
  readonly expired=signal(false);
  readonly releasePending=signal(false);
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
  async releaseMissing():Promise<void>{
    if(!this.releasePending()||!this.missing()||!this.uncertain()||this.busy())return;
    const id=this.trackedId();
    try{const ids=this.readHistory().filter(item=>item!==id);localStorage.setItem(HISTORY_KEY,JSON.stringify(ids));this.history.set(ids);}
    catch{return;}
    this.releasePending.set(false);this.jobEpoch++;this.trackedId.set(null);this.job.set(null);this.output.set('');this.result.set(null);this.restoreConfirmation(null);this.missing.set(false);this.expired.set(false);this.command.set('');this.cancel();
    // A fresh current query still discovers any active job. No POST is issued.
    await this.pollJob();
  }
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
    if(!(target instanceof HTMLSelectElement)||!ID.test(target.value)||this.busy()||this.stopping()||this.uncertain()||this.job()?.state==='running')return;
    this.jobEpoch++;this.job.set(null);this.result.set(null);this.output.set('');this.restoreConfirmation(target.value);this.expired.set(false);this.missing.set(false);
    this.trackedId.set(target.value);this.uncertain.set(true);await this.pollJob();
  }
  private communicationLost():void{
    this.uncertain.set(true);this.stopPending.set(false);
    const state=this.lastConfirmed(),at=this.confirmedAt();
    this.error.set('Sem conexão com o Painel. Último estado confirmado: '+(state&&at?this.stateLabel(state)+' às '+at:'nenhum; envio ou execução não confirmados.'));
  }
  readonly error=signal('');
  readonly executedAt=signal<string|null>(null);
  private preparedCommand:string|null=null;
  private destroyed=false;
  readonly snippets=['uname -a','df -h /','free -h','docker ps --format "{{.Names}}: {{.Status}}"'];
  ngOnInit():void {
    try{const ids=this.readHistory();this.history.set(ids);this.trackedId.set(ids[0]??null);this.restoreConfirmation(ids[0]??null);if(ids.length)this.uncertain.set(true);}
    catch{this.uncertain.set(true);this.error.set('Histórico indisponível. A execução fica bloqueada até validar a recuperação.');}
    this.polling=setInterval(()=>{if(!this.busy()&&!this.destroyed&&(this.uncertain()||this.job()?.state==='running')){if(this.status()?.configured)void this.pollJob();else void this.refresh();}},2000);
    void this.refresh();
  }
  ngOnDestroy():void {
    this.destroyed=true;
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
  private async api<T>(path:string,method='GET',data?:object):Promise<T>{
    const response=await fetch('/api'+path,{method,credentials:'same-origin',
      cache:'no-store',redirect:'error',signal:AbortSignal.timeout(25000),headers:data?{'content-type':'application/json'}:{accept:'application/json'},
      ...(data?{body:JSON.stringify(data)}:{})});
    if(response.status===401){if(!this.destroyed)this.sessionExpired.emit();throw new TerminalHttpError(401);}
    if(!response.ok)throw new TerminalHttpError(response.status);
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
      if(typeof status.enabled!=='boolean'||typeof status.configured!=='boolean')throw Error('Estado SSH inválido.');
      if(this.destroyed)return;
      this.status.set(status);
      if(!status.enabled||!status.configured){this.cancel();this.uncertain.set(true);}
      else await this.pollJob();
    }catch{if(!this.destroyed){this.status.set(null);this.cancel();this.communicationLost();}}
    finally{this.checking.set(false);}
  }
  choose(value:string):void {
    if(this.busy()||this.destroyed)return;
    this.command.set(value);
    this.cancel();
  }
  updateCommand(event:Event):void {
    if(this.busy()||this.destroyed)return;
    const field=event.target;
    if(!(field instanceof HTMLTextAreaElement))return;
    this.command.set(field.value);
    this.cancel();
  }
  prepare(event:Event):void {
    event.preventDefault();
    if(this.busy()||this.checking()||this.destroyed||this.uncertain()||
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
    if(this.busy()||this.destroyed||this.uncertain()||this.job()?.state==='running')return;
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
    this.job.set(null);this.restoreConfirmation(null);this.missing.set(false);this.expired.set(false);
    this.cancel();
    this.jobEpoch++; // Invalidate any GET started before this command.
    this.busy.set(true);this.error.set('');
    this.result.set(null);this.output.set('');this.copyFeedback.set('idle');
    try{
      const response=await this.api<{job:TerminalJob}>('/terminal/ssh/jobs','POST',{command:value,requestId:id});
      if(this.destroyed)return;
      if(response.job?.id!==id)throw Error('Identificador divergente.');
      this.applyJob(response.job);this.uncertain.set(false);
      this.command.set('');
    }catch{if(!this.destroyed){this.command.set('');this.communicationLost();}}
    finally{this.busy.set(false);}
  }
  async pollJob():Promise<void>{
    if(this.destroyed||this.busy()||this.stopping()||!this.status()?.configured)return;
    const epoch=this.jobEpoch;
    if(this.pollInFlightEpoch===epoch)return; // One poll per generation.
    this.pollInFlightEpoch=epoch;
    try{
      const id=this.trackedId();
      const response=await this.api<{job:TerminalJob|null}>('/terminal/ssh/jobs/'+(id??'current'));
      if(this.destroyed||epoch!==this.jobEpoch)return;
      if(response.job){
        if(id&&response.job.id!==id)throw Error('Identificador divergente.');
        if(!id)this.remember(response.job.id);
        this.applyJob(response.job);
        this.missing.set(false);this.expired.set(false);this.releasePending.set(false);this.uncertain.set(false);this.error.set('');
      }else if(id){
        this.markMissing();
      }else{
        // No known submission and no server job. Verify storage is usable.
        localStorage.setItem(HISTORY_KEY,JSON.stringify(this.readHistory()));
        this.uncertain.set(false);this.error.set('');
      }
    }catch(e){
      if(!this.destroyed&&epoch===this.jobEpoch){
        if(e instanceof TerminalHttpError&&e.status===410&&this.trackedId()){
          this.job.set(null);this.result.set(null);this.output.set('');this.expired.set(true);this.missing.set(false);this.uncertain.set(false);this.releasePending.set(false);this.error.set('Tarefa expirada. A retenção do servidor terminou; a saída não está mais disponível.');
        }else if(e instanceof TerminalHttpError&&e.status===404&&this.trackedId())this.markMissing();
        else this.communicationLost();
      }
    }finally{
      if(this.pollInFlightEpoch===epoch)this.pollInFlightEpoch=null;
    }
  }
  private markMissing():void{
    this.missing.set(true);this.expired.set(false);this.uncertain.set(true);this.stopPending.set(false);
    this.error.set('Tarefa não localizada (pode ter expirado ou não ter sido recebida). A execução não pode ser confirmada. Não reenvie o comando sem verificar a VPS.');
  }
  private applyJob(job:TerminalJob):void{
    if(!job||!/^[a-f0-9]{32}$/.test(job.id)||
      !['running','completed','failed','cancelled','timed_out'].includes(job.state)||
      typeof job.output!=='string'||typeof job.truncated!=='boolean'||
      !Number.isFinite(job.durationMs)||typeof job.startedAt!=='string')
      throw Error('Estado da tarefa SSH inválido.');
    if(this.job()?.id!==job.id||this.output()!==job.output)this.copyFeedback.set('idle');
    this.job.set(job);this.saveConfirmation(job,new Date().toISOString());
    if(job.state!=='running')this.stopPending.set(false);
    this.output.set(job.output);
    this.executedAt.set(job.startedAt);
    if(job.state==='running')this.result.set(null);
    else this.result.set({exitCode:job.exitCode,output:job.output,
      truncated:job.truncated,timedOut:job.state==='timed_out'});
  }
  requestStop():void{
    if(this.job()?.state==='running'&&!this.busy()&&!this.uncertain())this.stopPending.set(true);
  }
  async stopJob():Promise<void>{
    const job=this.job();
    if(!job||job.state!=='running'||!this.stopPending()||this.busy()||this.uncertain())return;
    this.stopPending.set(false);
    this.jobEpoch++; // Reject polls that predate this cancellation request.
    this.stopping.set(true);this.error.set('');
    try{
      const response=await this.api<{job:TerminalJob}>('/terminal/ssh/jobs/'+job.id+'/cancel','POST');
      if(!this.destroyed){if(response.job?.id!==job.id)throw Error('Identificador divergente.');this.applyJob(response.job);}
    }catch{if(!this.destroyed)this.communicationLost();}
    finally{this.stopping.set(false);}
  }
  clear():void {
    if(this.job()?.state==='running'||this.uncertain())return;
    this.result.set(null);this.output.set('');this.error.set('');
    this.copyFeedback.set('idle');
  }
  async copyOutput():Promise<void>{
    const value=this.output();
    if(!value||this.destroyed)return;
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
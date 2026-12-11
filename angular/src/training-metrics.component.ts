import {Component,OnInit,OnDestroy,computed,input,signal} from '@angular/core';
type Model={id:string;datasetId:string;kind:string|null;weightsSha256:string|null;reportSha256:string|null};
type Metrics={checkpoint:string;datasetId:string;kind:string;reportSha256:string;weightsSha256:string;completedAt:string;loss:number[];trainingSeconds:number|null;trainSamples:number|null;validationSamples:number|null;evidence:string};
@Component({selector:'panel-training-metrics',standalone:true,styles:[`:host{display:block;min-width:0}svg{display:block;width:100%;height:auto;max-height:260px}p{overflow-wrap:anywhere}.summary{display:flex;flex-wrap:wrap;gap:12px}.summary span{min-width:100px}details{margin-top:8px}table{width:100%;text-align:left}button{max-width:100%}`],template:`
<section aria-label="Métricas do checkpoint">
 <h3>Curva de loss — {{model().id}}</h3>
 <p>Histórico registrado após a conclusão. Não é loss ao vivo nem prova de qualidade visual.</p>
 <button type="button" (click)="refresh()" [disabled]="loading()">Consultar métricas</button>
 <p role="status">{{message()}}</p>
 @if(data();as d){
  <p>Relatório exportado e vinculado aos hashes do catálogo. Concluído em {{formatDate(d.completedAt)}}.</p>
  @if(d.loss.length){
   <div class="summary"><span>Épocas: <strong>{{d.loss.length}}</strong></span><span>Loss inicial: <strong>{{format(d.loss[0])}}</strong></span><span>Loss final: <strong>{{format(d.loss[d.loss.length-1])}}</strong></span></div>
   <svg viewBox="0 0 340 170" role="img" aria-label="Gráfico da loss de treinamento por época">
    <path d="M55 12 V135 H328" fill="none" stroke="currentColor" opacity=".6"/>
    <text x="52" y="15" text-anchor="end" font-size="10" fill="currentColor">{{format(range().max)}}</text>
    <text x="52" y="138" text-anchor="end" font-size="10" fill="currentColor">{{format(range().min)}}</text>
    <polyline [attr.points]="points()" fill="none" stroke="#0ea5e9" stroke-width="2" stroke-linejoin="round"/>
    @if(d.loss.length===1){<circle cx="55" [attr.cy]="75" r="3" fill="#0ea5e9"/>}
    <text x="55" y="151" font-size="10" fill="currentColor">1</text><text x="328" y="151" text-anchor="end" font-size="10" fill="currentColor">{{d.loss.length}}</text>
    <text x="190" y="165" text-anchor="middle" font-size="10" fill="currentColor">Época</text>
   </svg>
   <details><summary>Valores por época</summary><table><thead><tr><th>Época</th><th>Loss</th></tr></thead><tbody>@for(value of d.loss;track $index){<tr><td>{{$index+1}}</td><td>{{format(value)}}</td></tr>}</tbody></table></details>
  }@else{<p>O relatório não registra loss por época.</p>}
  <p>Duração do treinamento: {{d.trainingSeconds===null?'Não informada':format(d.trainingSeconds)+' s'}}.</p>
  <p>Amostras de treino: {{d.trainSamples??'Não informado'}} · Validação: {{d.validationSamples??'Não informado'}}.</p>
  <p>Loss de validação por época não disponível neste contrato; não confundir com loss de treino.</p>
 }
</section>`})
export class TrainingMetricsComponent implements OnInit,OnDestroy{
 readonly model=input.required<Model>();
 readonly data=signal<Metrics|null>(null);
 readonly message=signal('Consultando relatório…');
 readonly loading=signal(false);
 readonly range=computed(()=>{const loss=this.data()?.loss??[];return loss.length?{min:Math.min(...loss),max:Math.max(...loss)}:{min:0,max:0};});
 readonly points=computed(()=>{const loss=this.data()?.loss??[],{min,max}=this.range();return loss.map((v,i)=>(55+273*i/Math.max(1,loss.length-1))+','+(max===min?75:12+123*(1-(v-min)/(max-min)))).join(' ');});
 private controller:AbortController|null=null;
 private closed=false;
 ngOnInit():void{void this.refresh();}
 ngOnDestroy():void{this.closed=true;this.controller?.abort();this.data.set(null);}
 format(n:number|undefined):string{return n===undefined?'—':n.toLocaleString('pt-BR',{maximumSignificantDigits:6});}
 formatDate(s:string):string{return new Date(s).toLocaleString('pt-BR');}
 async refresh():Promise<void>{
  if(this.closed||this.controller)return;
  const controller=new AbortController();this.controller=controller;this.loading.set(true);
  const m=this.model();
  try{
   const r=await fetch('/api/training/dataset-forge/metrics/'+encodeURIComponent(m.id),{credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.any([controller.signal,AbortSignal.timeout(8000)])});
   const raw=await r.json();
   if(this.closed)return;
   if(r.status===401||r.status===403){this.data.set(null);this.message.set('Sessão encerrada. Entre novamente.');return;}
   if(!r.ok){
    if(raw.code==='metrics_disabled'||raw.code==='metrics_missing'){this.data.set(null);this.message.set(raw.code==='metrics_disabled'?'Exportação de métricas ainda não configurada.':'Nenhum relatório exportado para este checkpoint.');return;}
    throw Error('unavailable');
   }
   const d=raw as Metrics;
   if(!m.reportSha256||!m.weightsSha256||d.checkpoint!==m.id||d.datasetId!==m.datasetId||d.kind!==m.kind||d.reportSha256!==m.reportSha256||d.weightsSha256!==m.weightsSha256||d.evidence!=='completed_export'||!Array.isArray(d.loss)||d.loss.length>10000||d.loss.some(v=>typeof v!=='number'||!Number.isFinite(v)||v<0)){this.data.set(null);this.message.set('Relatório não corresponde ao checkpoint registrado.');return;}
   this.data.set(d);this.message.set('Histórico de treinamento recebido.');
  }catch{if(!this.closed)this.message.set(this.data()?'Atualização indisponível. Exibindo o último relatório recebido.':'Relatório temporariamente indisponível.');}
  finally{if(!this.closed){this.loading.set(false);this.controller=null;}}
 }
}

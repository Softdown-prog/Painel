import {Component,OnDestroy,input,signal,computed} from '@angular/core';
type Model={id:string;datasetId:string;kind:string|null;reportSha256:string|null;weightsSha256:string|null};
type Summary={checkpoint:string;datasetId:string;kind:string;reportSha256:string;weightsSha256:string;epochs:number;finalLoss:number|null;trainingSeconds:number|null};
type Comparison={comparable:boolean;reasons:string[];reference:Summary;candidate:Summary;codeRevisionKnown:boolean;validation:{key:string;reference:number;candidate:number;delta:number}[]};
@Component({selector:'panel-training-compare',standalone:true,styles:[`:host{display:block;min-width:0}section{display:grid;gap:8px}select{max-width:100%;min-width:0}p{overflow-wrap:anywhere}.scroll{overflow-x:auto}table{width:100%;border-collapse:collapse}td,th{padding:6px;text-align:left;vertical-align:top}td:first-child{overflow-wrap:anywhere}`],template:`
<section aria-label="Comparação de checkpoints">
 <h3>Comparar checkpoints</h3>
 <p>Referência e candidato devem compartilhar o treinador e os dados de treino e validação. Nenhuma promoção automática.</p>
 <label for="compare-reference">Checkpoint de referência</label>
 <select id="compare-reference" [value]="reference()" (change)="choose('reference',$event)"><option value="">Selecione</option>@for(m of models();track m.id){<option [value]="m.id">{{m.id}}</option>}</select>
 <label for="compare-candidate">Checkpoint candidato</label>
 <select id="compare-candidate" [value]="candidate()" (change)="choose('candidate',$event)"><option value="">Selecione</option>@for(m of models();track m.id){<option [value]="m.id">{{m.id}}</option>}</select>
 <button type="button" [disabled]="!canCompare()||loading()" (click)="compare()">Comparar relatórios</button>
 <p role="status">{{message()}}</p>
 @if(validResult();as c){
  @if(c.comparable){
   <p>Mesmo contrato registrado e mesmos hashes dos dados. {{c.codeRevisionKnown?'Revisões de código registradas.':'Revisão de código ausente; equivalência exata do código não comprovada.'}}</p>
   <div class="scroll"><table><thead><tr><th>Medida</th><th>Referência</th><th>Candidato</th></tr></thead><tbody>
    <tr><td>Épocas</td><td>{{c.reference.epochs}}</td><td>{{c.candidate.epochs}}</td></tr>
    <tr><td>Loss final de treino</td><td>{{format(c.reference.finalLoss)}}</td><td>{{format(c.candidate.finalLoss)}}</td></tr>
    <tr><td>Tempo (s)</td><td>{{format(c.reference.trainingSeconds)}}</td><td>{{format(c.candidate.trainingSeconds)}}</td></tr>
   </tbody></table></div>
   <h4>Métricas finais de validação</h4>
   @if(!c.validation.length){<p>Não há métricas de validação comuns registradas.</p>}
   @else{<div class="scroll"><table><thead><tr><th>Métrica</th><th>Referência</th><th>Candidato</th><th>Diferença</th></tr></thead><tbody>@for(v of c.validation;track v.key){<tr><td>{{label(v.key)}}</td><td>{{format(v.reference)}}</td><td>{{format(v.candidate)}}</td><td>{{format(v.delta)}}</td></tr>}</tbody></table></div>}
   <p>Diferença = candidato menos referência. Erros em casos válidos precisam ser interpretados junto com a cobertura. Menor loss não comprova ganho visual ou generalização; configurações de treino podem diferir.</p>
  }@else{<p>Comparação bloqueada: {{reasons(c.reasons)}}.</p>}
 }
</section>`})
export class TrainingCompareComponent implements OnDestroy{
 readonly models=input.required<Model[]>();
 readonly reference=signal('');
 readonly candidate=signal('');
 readonly loading=signal(false);
 readonly message=signal('Selecione dois checkpoints.');
 readonly result=signal<Comparison|null>(null);
 readonly canCompare=computed(()=>this.reference()!==this.candidate()&&[this.reference(),this.candidate()].every(id=>this.models().some(m=>m.id===id&&m.reportSha256&&m.weightsSha256)));
 readonly validResult=computed(()=>{const c=this.result();return c&&this.matches(c.reference,this.reference())&&this.matches(c.candidate,this.candidate())?c:null;});
 private controller:AbortController|null=null;
 private closed=false;
 private matches(s:Summary,id:string):boolean{return this.models().some(m=>m.id===id&&s.checkpoint===id&&s.datasetId===m.datasetId&&s.kind===m.kind&&s.reportSha256===m.reportSha256&&s.weightsSha256===m.weightsSha256&&!!m.reportSha256&&!!m.weightsSha256);}
 choose(field:'reference'|'candidate',event:Event):void{if(!(event.target instanceof HTMLSelectElement))return;this.controller?.abort();this.controller=null;this.loading.set(false);this[field].set(event.target.value);this.result.set(null);this.message.set('Selecione dois checkpoints e compare.');}
 format(n:number|null):string{return n===null?'—':n.toLocaleString('pt-BR',{maximumSignificantDigits:6});}
 label(k:string):string{return ({coverage:'Cobertura',condition_match_rate_all:'Condição correta',mask_iou_all_invalid_zero:'IoU da máscara (inválidos = 0)',condition_matched_iou_all:'IoU com condição correta',mask_f1_all_invalid_zero:'F1 da máscara (inválidos = 0)',material_accuracy_all:'Acurácia de material',item_accuracy_all:'Acurácia de item',silhouette_iou_all:'IoU da silhueta',equipment_iou_all:'IoU do equipamento','errors_valid_only.joint_error_px':'Erro de juntas (px, válidos)','errors_valid_only.center_error_px':'Erro de centro (px, válidos)','errors_valid_only.angle_error_deg':'Erro angular (graus, válidos)','errors_valid_only.radii_mae_px':'Erro de raios (px, válidos)','errors_valid_only.bone_length_error_px':'Erro de ossos (px, válidos)'} as Record<string,string>)[k]??'Métrica não identificada';}
 reasons(keys:string[]):string{return keys.map(k=>({same_checkpoint:'mesmo checkpoint',trainer:'treinador incompatível ou não identificado',architecture:'arquitetura ou revisão diferente',dataset:'dados ou contagens diferentes'} as Record<string,string>)[k]??'protocolo não confirmado').join('; ');}
 ngOnDestroy():void{this.closed=true;this.controller?.abort();this.result.set(null);}
 async compare():Promise<void>{
  if(!this.canCompare()||this.controller||this.closed)return;
  const a=this.reference(),b=this.candidate(),controller=new AbortController();this.controller=controller;this.loading.set(true);
  try{
   const r=await fetch('/api/training/dataset-forge/metrics/compare/'+encodeURIComponent(a)+'/'+encodeURIComponent(b),{credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.any([controller.signal,AbortSignal.timeout(10000)])});
   if(this.closed||this.controller!==controller)return;
   if(r.status===401||r.status===403){this.result.set(null);this.message.set('Sessão encerrada. Entre novamente.');return;}
   if(!r.ok){if(r.status===503){const error=await r.json().catch(()=>null);if(this.closed||this.controller!==controller)return;if(error?.code==='metrics_disabled'||error?.code==='metrics_missing'){this.result.set(null);this.message.set('Os dois relatórios exportados são necessários.');return;}}throw Error('unavailable');}
   const c=await r.json() as Comparison;
   if(this.closed||this.controller!==controller)return;
   if(!c.reference||!c.candidate||!this.matches(c.reference,a)||!this.matches(c.candidate,b)||typeof c.comparable!=='boolean'||!Array.isArray(c.reasons)||!Array.isArray(c.validation)){this.result.set(null);this.message.set('Relatórios não correspondem aos checkpoints registrados.');return;}
   this.result.set(c);this.message.set(c.comparable?'Comparação recebida.':'Protocolos incompatíveis.');
  }catch{if(!this.closed&&this.controller===controller)this.message.set(this.validResult()?'Atualização indisponível. Exibindo última comparação.':'Comparação indisponível.');}
  finally{if(this.controller===controller){this.controller=null;this.loading.set(false);}}
 }
}

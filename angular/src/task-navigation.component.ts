import {Component,computed,input,signal} from '@angular/core';
import {findPanelTasks} from './task-navigation';
@Component({
 selector:'panel-task-navigation',
 standalone:true,
 templateUrl:'./task-navigation.component.html',
 styleUrl:'./task-navigation.component.css'
})
export class TaskNavigationComponent {
 readonly currentPage=input.required<string>();
 readonly query=signal('');
 readonly tasks=computed(()=>findPanelTasks(this.query()));
 readonly showAll=signal(false);
 readonly visibleTasks=computed(()=>this.query().trim()||this.showAll()?this.tasks():this.tasks().slice(0,4));
 search(event:Event):void{
  if(event.target instanceof HTMLInputElement)this.query.set(event.target.value.slice(0,120));
 }
}

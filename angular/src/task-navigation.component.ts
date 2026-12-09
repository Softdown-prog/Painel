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
 search(event:Event):void{
  if(event.target instanceof HTMLInputElement)this.query.set(event.target.value.slice(0,120));
 }
}

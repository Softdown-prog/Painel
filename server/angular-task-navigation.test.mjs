import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PANEL_TASKS,findPanelTasks} from '../angular/src/task-navigation.ts';
test('task search supports Portuguese accents, operational synonyms and multiple terms',()=>{
 assert.deepEqual(findPanelTasks('erro 502').map(x=>x.route),['terminal']);
 assert.ok(findPanelTasks('MEMORIA').some(x=>x.route==='overview'));
 assert.deepEqual(findPanelTasks('PostgreSQL').map(x=>x.route),['database']);
 assert.ok(findPanelTasks('github terrania').some(x=>x.route==='projects'));
 assert.deepEqual(findPanelTasks('does-not-exist'),[]);
 assert.equal(findPanelTasks('  ').length,PANEL_TASKS.length);
});
test('catalog contains only unique existing read-only navigation destinations',()=>{
 const shell=readFileSync(new URL('../angular/src/app.component.ts',import.meta.url),'utf8');
 const html=readFileSync(new URL('../angular/src/task-navigation.component.html',import.meta.url),'utf8');
 const code=readFileSync(new URL('../angular/src/task-navigation.component.ts',import.meta.url),'utf8');
 assert.equal(new Set(PANEL_TASKS.map(x=>x.route)).size,PANEL_TASKS.length);
 for(const task of PANEL_TASKS){
  assert.match(task.route,/^[a-z]+$/);
  assert.ok(shell.includes("hash === '"+task.route+"'"));
  assert.ok(task.next.length>0);
 }
 assert.doesNotMatch(code,/fetch\(|localStorage|sessionStorage|POST/);
 assert.match(html,/\[href\]="'#'\+task.route"/);
});

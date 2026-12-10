import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,rmSync,symlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {handleLocalCi} from './local-ci.ts';
const sha='a'.repeat(40),other='b'.repeat(40),id=sha+'.ABC123',date='2026-12-10T00:00:00Z';
const run={version:2,project:'asset-forge-2d',id,sha,branch:'main',status:'running',queuedAt:date,observedAt:date,finishedAt:null,exitCode:null,durationSeconds:null,currentStage:'unit',stages:['admission','checkout','selection','unit','wheel','browser','cleanup'].map(id=>({id,status:'pending'})),logs:['A7_CI_EVENT unit start','2 passed in 0.50s'],omittedLines:1};
function fixture(t){const dir=mkdtempSync(join(tmpdir(),'live-ci-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));writeFileSync(join(dir,'commits.json'),JSON.stringify({version:2,project:'asset-forge-2d',branch:'main',observedAt:date,shas:[sha,other]}));writeFileSync(join(dir,id+'.json'),JSON.stringify(run));return dir;}
function get(dir,path='',method='GET',time=Date.parse(date)){let result;assert.equal(handleLocalCi({url:'/local-ci/asset-forge-2d'+path,method},{},(_,status,body)=>{result={status,body}},dir,time),true);return result;}
test('local CI lists commits and separate attempts, never invents approval, and resumes cursor',t=>{
 const dir=fixture(t);const second=sha+'.DEF456';writeFileSync(join(dir,second+'.json'),JSON.stringify({...run,id:second,status:'failed',exitCode:1,finishedAt:date,durationSeconds:5}));
 const list=get(dir);assert.equal(list.status,200);assert.deepEqual(list.body.commits,[sha,other]);assert.equal(list.body.runs.length,2);assert.ok(list.body.runs.every(r=>r.sha===sha&&!('logs' in r)));
 const first=get(dir,'/runs/'+id+'?after=0');assert.equal(first.body.nextCursor,2);
 const repeat=get(dir,'/runs/'+id+'?after=2');assert.deepEqual(repeat.body.logs,[]);
 assert.equal(get(dir,'/runs/'+id+'?after=3').status,409);
 assert.equal(get(dir,'','POST').status,405);
 assert.equal(get(dir,'', 'GET',Date.parse(date)+20000).body.runs.find(r=>r.id===id).fresh,false);
});
test('rejects arbitrary log strings and symlinks rather than leaking secrets',t=>{
 const dir=fixture(t);writeFileSync(join(dir,id+'.json'),JSON.stringify({...run,logs:['SECRET=example']}));
 assert.equal(get(dir,'/runs/'+id).status,503);
 rmSync(join(dir,id+'.json'));symlinkSync(join(dir,'commits.json'),join(dir,id+'.json'));assert.equal(get(dir).status,503);
});

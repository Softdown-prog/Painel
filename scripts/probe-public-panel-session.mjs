/** Credential-free public diagnostic: only allowlisted codes/statuses, no bodies, cookies or redirects. */
const targets=[
 ['public-custom','https://panel.analysepro.com/api/session'],
 ['pages-direct','https://softload-vps-panel.pages.dev/api/session'],
 ['private-origin-without-credentials','https://panel-api.analysepro.com/session']
];
const allowedCodes=new Set(['EDGE_NOT_CONFIGURED','UPSTREAM_ACCESS','UPSTREAM_TIMEOUT','UPSTREAM_UNAVAILABLE','UPSTREAM_INVALID_RESPONSE','API_UNAVAILABLE']);
const outcomes=await Promise.all(targets.map(async([hop,target])=>{
 const started=Date.now();
 try{
  const response=await fetch(target,{redirect:'manual',cache:'no-store',headers:{accept:'application/json'},signal:AbortSignal.timeout(12000)});
  const type=response.headers.get('content-type')||'';
  const jsonType=/^application\/(?:[\w.-]+\+)?json(?:\s*;|$)/i.test(type);
  let valid=false,code=null,upstreamStatus=null;
  if(jsonType&&response.body){
   const reader=response.body.getReader();let size=0;const chunks=[];
   try{
    while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>32768){await reader.cancel();break;}chunks.push(Buffer.from(value));}
    if(size<=32768){const obj=JSON.parse(Buffer.concat(chunks).toString('utf8'));
     valid=response.status===200&&obj&&typeof obj.authenticated==='boolean'&&typeof obj.setupRequired==='boolean';
     if(allowedCodes.has(obj?.code))code=obj.code;
     if(Number.isInteger(obj?.upstreamStatus)&&obj.upstreamStatus>=100&&obj.upstreamStatus<=599)upstreamStatus=obj.upstreamStatus;
    }
   }catch{/* no raw response output */}
  }else if(response.body){await response.body.cancel();}
  const ray=response.headers.get('cf-ray')||'';
  return {hop,target,status:response.status,jsonType,sessionContract:Boolean(valid),code,upstreamStatus,
   cfRay:/^[a-f0-9]{8,32}-[A-Z]{3}$/i.test(ray)?ray:null,elapsedMs:Date.now()-started};
 }catch{return {hop,target,status:null,jsonType:false,sessionContract:false,networkError:true,elapsedMs:Date.now()-started};}
}));
console.log(JSON.stringify({schema_version:2,checkedAt:new Date().toISOString(),probes:outcomes,
 productionVerified:outcomes[0]?.sessionContract===true,
 note:'Private origin is probed WITHOUT credentials; Access denial is expected and does not diagnose the tunnel.'},null,2));

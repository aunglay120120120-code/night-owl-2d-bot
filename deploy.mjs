import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root=dirname(fileURLToPath(import.meta.url));
const name='night-owl-2d-bot-db';
const workerName='night-owl-2d-bot';
const npx=process.platform==='win32'?'npx.cmd':'npx';
const temporary=resolve(root,'wrangler.deploy.json');
const base=resolve(root,'wrangler.jsonc');
function cli(args,capture=false){
  const r=spawnSync(npx,['wrangler',...args],{cwd:root,env:process.env,encoding:'utf8',stdio:capture?['inherit','pipe','pipe']:'inherit'});
  if(r.error||r.status!==0)throw new Error('Wrangler failed: '+args.join(' ')+'\n'+(r.stderr||r.error?.message||''));
  return r.stdout||'';
}
try{
  const config=JSON.parse(readFileSync(base,'utf8'));
  if(config.name!==workerName||config.d1_databases?.length!==1||config.d1_databases[0].database_name!==name||config.d1_databases[0].binding!=='DB')throw new Error('Refusing deployment: standalone Worker/D1 name changed.');
  const output=cli(['d1','list','--json'],true);
  let raw;
  for(const start of [output.indexOf('['),output.indexOf('{')].filter(i=>i>=0).sort((a,b)=>a-b)){
    for(const stop of [output.lastIndexOf(']'),output.lastIndexOf('}')].filter(i=>i>=start).sort((a,b)=>b-a)){
      try{raw=JSON.parse(output.slice(start,stop+1));break;}catch{}
    }
    if(raw)break;
  }
  const list=Array.isArray(raw)?raw:raw?.result||raw?.databases;
  if(!Array.isArray(list))throw new Error('Could not verify Cloudflare D1 inventory.');
  const d=list.find(x=>x.name===name||x.database_name===name);
  const id=d?.uuid||d?.id||d?.database_id;
  if(!id)throw new Error('Create the NEW standalone D1 first: npm run db:create');
  const configured=config.d1_databases[0].database_id;
  if(configured!=='00000000-0000-0000-0000-000000000000'&&configured!==id)throw new Error('D1 ID mismatch. Deployment stopped.');
  config.d1_databases[0].database_id=id;
  if(process.env.NIGHTOWL_PUBLIC_API==='1')delete config.services;
  writeFileSync(temporary,JSON.stringify(config,null,2));
  console.log('Verified standalone D1:',name);
  cli(['d1','execute',name,'--remote','--file=schema.sql','--config',temporary,'--yes']);
  cli(['deploy','--config',temporary]);
  console.log('Standalone Night Owl Worker deployed. Configure four secrets and open /setup.');
}catch(e){console.error(e.message);process.exitCode=1;}
finally{rmSync(temporary,{force:true});}

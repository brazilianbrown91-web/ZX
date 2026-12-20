const fs=require('fs');
const wf=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
const ids={}; let i=0;
const val=(v)=>{
  if(typeof v==='string'){ if(v.startsWith('={{')||v.startsWith('=')&&v.includes('{{')) return 'expr('+JSON.stringify(v.slice(1))+')'; return JSON.stringify(v); }
  if(Array.isArray(v)) return '['+v.map(val).join(',')+']';
  if(v&&typeof v==='object') return '{'+Object.entries(v).map(([k,x])=>JSON.stringify(k)+':'+val(x)).join(',')+'}';
  return JSON.stringify(v);
};
const credFor=(t)=> t==='n8n-nodes-base.telegram'?'{telegramApi:newCredential("Telegram account")}':t.startsWith('n8n-nodes-base.gmail')?'{gmailOAuth2:newCredential("Gmail account")}':null;
let out=[];
for(const n of wf.nodes){
  if(n.type==='n8n-nodes-base.stickyNote'){ ids[n.name]='s'+(i++); out.push(`const ${ids[n.name]}=sticky(${JSON.stringify(n.parameters.content)},[],{color:4,width:${n.parameters.width},height:${n.parameters.height},position:${JSON.stringify(n.position)}});`); continue; }
  const id='n'+(i++); ids[n.name]=id;
  const isTrig=/webhook$|Trigger$/.test(n.type);
  const cfg=['name:'+JSON.stringify(n.name),'parameters:'+val(n.parameters),'position:'+JSON.stringify(n.position)];
  for(const k of ['onError','alwaysOutputData','retryOnFail','maxTries','waitBetweenTries','disabled','notes','notesInFlow','webhookId']) if(n[k]!==undefined) cfg.push(k+':'+JSON.stringify(n[k]));
  const c=credFor(n.type); if(c) cfg.push('credentials:'+c);
  out.push(`const ${id}=${isTrig?'trigger':'node'}({type:${JSON.stringify(n.type)},version:${n.typeVersion},config:{${cfg.join(',')}}});`);
}
let chain=`export default workflow("ai-agents-hub",${JSON.stringify(wf.name)},{settings:{executionOrder:"v1",saveManualExecutions:true}})`;
const added=new Set();
for(const [src,c] of Object.entries(wf.connections)) c.main.forEach((arr,k)=>arr.forEach(t=>{chain+=`\n.add(${ids[src]}.output(${k}).to(${ids[t.node]}))`;added.add(src);added.add(t.node);}));
for(const n of wf.nodes) if(!added.has(n.name)) chain+=`\n.add(${ids[n.name]})`;
chain+=';';
fs.writeFileSync(process.argv[3],"import { workflow, node, trigger, sticky, newCredential, expr } from '@n8n/workflow-sdk';\n"+out.join('\n')+'\n'+chain+'\n');
console.log('bytes',fs.statSync(process.argv[3]).size);

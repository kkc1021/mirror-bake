// SPDX-License-Identifier: Apache-2.0
// A narrow, offline client for the CLI and MCP versions recorded in pnpm-lock.yaml.
import {existsSync,realpathSync,mkdirSync,readFileSync,writeFileSync,mkdtempSync,rmSync} from "node:fs";
import {spawn,spawnSync} from "node:child_process";
import {createRequire} from "node:module";
import {join,dirname,basename} from "node:path";
import {tmpdir} from "node:os";
import {createInterface} from "node:readline";
import {createHash} from "node:crypto";
import {fileURLToPath} from "node:url";
import assert from "node:assert/strict";

export const root=fileURLToPath(new URL("../",import.meta.url));
export const json=path=>JSON.parse(readFileSync(path,"utf8"));
export const save=(path,obj)=>writeFileSync(path,JSON.stringify(obj,null,2)+"\n","utf8");
export const digest=bytes=>createHash("sha256").update(bytes).digest("hex");

function binary(pkg, name) {
  const wanted=json(join(root,"package.json"));
  const expected=wanted.dependencies[pkg]??wanted.devDependencies[pkg];
  const folders=createRequire(import.meta.url).resolve.paths(pkg);
  const base=folders.map(f=>join(f,pkg)).find(f=>existsSync(join(f,"package.json")));
  if (!base) throw new Error("Missing "+pkg+". Run pnpm install --frozen-lockfile --ignore-scripts");
  const info=json(join(base,"package.json"));
  assert.equal(info.version,expected,"Use the pinned "+pkg);
  return join(base,info.bin[name]);
}

// Box discovery runs only inside an empty, disposable home populated by the caller.
export async function scratch(job) {
  const parent=realpathSync(tmpdir());
  const home=mkdtempSync(join(parent,"mirror-bake-"));
  const env={HOME:home,USERPROFILE:home,TMPDIR:home,TEMP:home,TMP:home,
    LANG:"C.UTF-8", ...(process.env.SystemRoot?{SystemRoot:process.env.SystemRoot}:{})};
  const opts={cwd:home,env,windowsHide:true};
  const run=(exe,...args)=>{
    const r=spawnSync(process.execPath,[exe,...args],
      {...opts,encoding:"utf8",timeout:30000,maxBuffer:8*1024*1024});
    if(r.error) throw r.error;
    if(r.status!==0) throw new Error("Knolo "+args[0]+" failed. "+(r.stderr||r.stdout).slice(0,512));
    return r.stdout.trim();
  };
  const cli=(...args)=>run(binary("@knolo/cli","knolo"),...args);
  const box=(...args)=>run(binary("@knolo/box","knolo-box"),...args);
  try {return await job({home,cli,box,opts})}
  finally {
    const actual=realpathSync(home);
    assert(actual===home && dirname(actual)===parent && /^mirror-bake-[a-zA-Z0-9]{6}$/.test(basename(actual)));
    rmSync(actual,{recursive:true,force:true,maxRetries:3,retryDelay:100});
  }
}

export function build(ctx,cards) {
  const {home,box,cli}=ctx;
  const skills=join(home,"input"), managed=join(home,"empty"), config=join(home,"box.json");
  mkdirSync(skills);mkdirSync(managed);
  for (const [name,text] of Object.entries(cards)) {
    assert.match(name,/^[a-z0-9-]+$/);
    const p=join(skills,name);
    mkdirSync(p);
    writeFileSync(join(p,"SKILL.md"),text.replace(/\r\n/g,"\n"),"utf8");
  }
  box("init","--config",config,"--skills",skills,"--managed-skills",managed,"--agent","mirror");
  const conf=json(config);
  assert.deepEqual(conf.scopes.skills.roots,[skills,managed]);
  for (const scope of ["memory","transcripts","files"]) assert.deepEqual(conf.scopes[scope].roots,[]);
  box("build","--config",config);
  const image=join(conf.output,"skills.v5");
  const policy=join(conf.output,"policy.json");
  const built=json(join(conf.output,"pins.json"));
  assert.deepEqual(Object.keys(built.scopes),["skills"]);
  assert.deepEqual(built.skipped,[]);
  const {sha256,stateRoot}=built.scopes.skills;
  assert.equal(digest(readFileSync(image)),sha256);
  const v=JSON.parse(cli("verify",image));
  assert(v.verified && v.format==="v5-knowledge-image");
  assert.equal(v.stateRoot,stateRoot);
  return {image,policy,pin:{sha256,stateRoot}};
}

export function mount(ctx,pack) {
  const {image,policy,pin}=pack;
  const config=join(ctx.home,"knolo-mcp.json");
  const audit=join(ctx.home,"audit");
  const status=JSON.parse(ctx.cli("mount","add","sha256:"+pin.sha256,"--config",config,
    "--policy",policy,"--path",image,"--id","mirror","--agent","mirror","--audit-dir",audit));
  assert.equal(status.stateRoot,pin.stateRoot);
  assert.equal(status.principal,"box:reader");
  return {config,audit};
}

export async function withServer(ctx,config,job) {
  const child=spawn(process.execPath,[binary("@knolo/mcp","knolo-mcp"),"--config",config],
    {...ctx.opts,stdio:["pipe","pipe","pipe"]});
  const lines=createInterface({input:child.stdout});
  let counter=0,stderr="";
  const pending=new Map();
  const exited=new Promise(resolve=>child.once("close",resolve));
  child.stderr.on("data",chunk=>{stderr=(stderr+chunk).slice(-640)});
  const abort=err=>{for (const p of pending.values()) p.reject(err);pending.clear()};
  child.on("error",abort);
  child.stdin.on("error",abort);
  child.on("close",()=>abort(new Error("MCP closed. "+stderr)));
  lines.on("line",line=>{
    let r;
    try {r=JSON.parse(line)} catch(e) {abort(e);return}
    const p=pending.get(r.id);
    if(!p) return;
    pending.delete(r.id);
    if(r.error || r.result?.isError) p.reject(new Error(JSON.stringify(r.error??r.result).slice(0,550)));
    else p.resolve(r.result);
  });
  function rpc(method,params={}) {
    const id=++counter;
    return new Promise((resolve,reject)=>{
      if(child.exitCode!==null) return reject(new Error("MCP exited. "+stderr));
      const t=setTimeout(()=>{pending.delete(id); reject(new Error("MCP timeout"))},15000);
      pending.set(id,{resolve:x=>{clearTimeout(t);resolve(x)},reject:e=>{clearTimeout(t);reject(e)}});
      child.stdin.write(JSON.stringify({jsonrpc:"2.0",method,params,id})+"\n");
    });
  }
  async function call(name,args={}) {
    const result=await rpc("tools/call",{name,arguments:args});
    return result.structuredContent??JSON.parse(result.content[0].text);
  }
  try {
    await rpc("initialize",{protocolVersion:"2025-11-25",capabilities:{},
      clientInfo:{name:"mirror-bake",version:"1.0.0"}});
    child.stdin.write(JSON.stringify({jsonrpc:"2.0",method:"notifications/initialized"})+"\n");
    return await job({rpc,call});
  } finally {
    child.stdin.end();
    const hardStop=setTimeout(()=>child.kill(),1500);
    await exited;
    clearTimeout(hardStop);
  }
}

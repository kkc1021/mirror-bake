// SPDX-License-Identifier: Apache-2.0
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,writeFileSync,existsSync} from "node:fs";
import {join} from "node:path";
import {spawnSync} from "node:child_process";
import {root,json,digest,scratch} from "../lib/knolo.mjs";
import {forAsset,matchesCase} from "../lib/case.mjs";

const input=join(root,"examples","mirrors.gltf"), proof=join(root,"proof");
const solver=join(root,"scripts","evidence.mjs");
const bytes=readFileSync(input), sample=forAsset(bytes);
const invoke=(...args)=>spawnSync(process.execPath,[solver,...args],
  {cwd:root,encoding:"utf8",windowsHide:true,timeout:60000});
const text=readFileSync(join(proof,"case.md"),"utf8");
const report=json(join(proof,"plan.json"));

test("the demonstration proof replays offline, including seven positive lookups and a miss",()=>{
  const result=invoke();
  assert.equal(result.status,0,result.stderr);
  const s=JSON.parse(result.stdout);
  assert(s.fileBound);
  assert.equal(s.topics,7);
  assert.equal(s.rule,"sharing");
  assert.deepEqual(s.pin,json(join(proof,"pin.json")));
  assert.deepEqual(s.receipts.map(r=>r.decision),["allow","allow"]);
});

test("the exact file is part of the case even if the decision is identical",()=>{
  const samePlanNewFile=forAsset(Buffer.concat([bytes,Buffer.from(" ")]));
  assert.deepEqual(samePlanNewFile.report,sample.report);
  assert.throws(()=>matchesCase(samePlanNewFile,report,text),/CASE_MISMATCH/);
});

test("the scene choice is bound even when geometry and the file digest agree",()=>{
  const doc=JSON.parse(bytes);
  doc.scenes.push({...doc.scenes[0]});
  const b=Buffer.from(JSON.stringify(doc));
  const left=forAsset(b,{scene:0}),right=forAsset(b,{scene:1});
  assert.equal(left.assetSha256,right.assetSha256);
  assert.notEqual(left.planSha256,right.planSha256);
  assert.throws(()=>matchesCase(right,left.report,left.cards.instance),/CASE_MISMATCH/);
});

test("a stale plan is refused even with a current case card",()=>{
  const prior=structuredClone(report);
  prior.instances[1].primitives[0].order="keep";
  assert.throws(()=>matchesCase(sample,prior,text),/PLAN_MISMATCH/);
});

test("a trace with private strings never sends them to the pack builder",()=>{
  const data=JSON.parse(bytes);
  for (const n of data.nodes) n.name="PRIVATE-ARTIST";
  data.extras={notes:"PRIVATE-ARTIST"};
  data.buffers[0].uri="PRIVATE-ARTIST.bin";
  const {report,cards}=forAsset(Buffer.from(JSON.stringify(data)));
  assert(!JSON.stringify({report,cards}).includes("PRIVATE-ARTIST"));
  for(const kind of ["scene","rule"]) {
    const b=json(join(proof,kind+".receipt.json"));
    assert(b.redacted.caller);
    assert(!JSON.stringify(b).includes("PRIVATE-ARTIST"));
  }
});

test("the portable proof remains valid while a different asset fails the local binding",async()=>{
  await scratch(async ({cli,home})=>{
    const image=join(proof,"mirror.v5");
    const receipt=join(proof,"scene.receipt.json");
    const v=JSON.parse(cli("receipt","verify",receipt,"--pack",image));
    assert(v.ok);
    const doc=JSON.parse(bytes);
    doc.nodes[1].matrix[0]=1;
    const changed=join(home,"different.gltf");
    writeFileSync(changed,JSON.stringify(doc));
    const result=invoke("--verify",changed,proof);
    assert.equal(result.status,1);
    assert.match(result.stderr,/CASE_MISMATCH/);
  });
});

test("recording uses only a new destination, and replay binds the two receipts to their jobs",async()=>{
  await scratch(async ({home})=>{
    const data=JSON.parse(bytes);
    data.nodes[1].matrix[0]=0;
    const f=join(home,"hold.gltf");
    const dir=join(home,"published");
    writeFileSync(f,JSON.stringify(data));
    const result=invoke("--record",f,dir);
    assert.equal(result.status,2,result.stderr);
    assert.equal(JSON.parse(result.stdout).rule,"conditioning");
    const blob=readFileSync(join(dir,"mirror.v5"));
    const again=invoke("--record",input,dir);
    assert.equal(again.status,1);
    assert.match(again.stderr,/new or empty/);
    assert.equal(digest(blob),digest(readFileSync(join(dir,"mirror.v5"))));
    // Both proofs were actually emitted by the same server and independently verify.
    // Pointing the case slot at the guide receipt must still be rejected.
    writeFileSync(join(dir,"scene.receipt.json"),readFileSync(join(dir,"rule.receipt.json")));
    const mismatch=invoke("--verify",f,dir);
    assert.equal(mismatch.status,1);
    assert.match(mismatch.stderr,/UNRELATED_QUERY/);
  });
});

test("CLI contract distinguishes an unsupported file from a verified result",async()=>{
  await scratch(async ({home})=>{
    const d=JSON.parse(bytes);
    d.animations=[{}];
    const file=join(home,"unsupported.gltf"), output=join(home,"no-output");
    writeFileSync(file,JSON.stringify(d));
    const r=invoke("--record",file,output);
    assert.equal(r.status,2);
    assert.match(r.stderr,/animated-file/);
    assert(!existsSync(output));
  });
});

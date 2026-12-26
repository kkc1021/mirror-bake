// SPDX-License-Identifier: Apache-2.0
// Build from six explicit cards and one computed card, or replay a supplied proof.
import {join,resolve} from "node:path";
import {existsSync,readdirSync,mkdirSync,copyFileSync,readFileSync,writeFileSync} from "node:fs";
import assert from "node:assert/strict";
import {scratch,build,mount,withServer,json,root,save,digest} from "../lib/knolo.mjs";
import {readCase,matchesCase,topics} from "../lib/case.mjs";

function checkReceipt(ctx,pack,file) {
  const verify=JSON.parse(ctx.cli("receipt","verify",file,"--pack",pack.image));
  const cite=JSON.parse(ctx.cli("receipt","cite",file,"--pack",pack.image));
  assert.equal(verify.ok,true);
  assert.equal(verify.decision,"allow");
  assert.equal(verify.redactedCaller,true);
  assert.equal(verify.integrity,"record-and-replay");
  assert.equal(verify.stateRoot,pack.pin.stateRoot);
  assert.equal(verify.byteSha256,pack.pin.sha256);
  assert.equal(verify.principal,"box:reader");
  assert.equal(cite.version,"knolo-verified-answer-v1");
  assert.equal(cite.bundleSha256,"sha256-"+digest(readFileSync(file)));
  assert.equal(cite.pack.byteSha256,pack.pin.sha256);
  assert.equal(cite.pack.stateRoot,pack.pin.stateRoot);
  return {verify,cite};
}

async function query(call,pack,word,name,content) {
  const r=await call("knolo_search",{query:word,imageIds:["mirror"],limit:4});
  assert.equal(r.hits.length,1,"Expected one result for "+word);
  const {imageId,objectId,stateRoot,receiptId}=r.hits[0];
  assert.equal(imageId,"mirror");
  assert.equal(stateRoot,pack.pin.stateRoot);
  const hit=await call("knolo_get",{imageId,objectId,stateRoot});
  assert.equal(hit.objectId,objectId);
  assert.equal(hit.stateRoot,stateRoot);
  assert(hit.content.includes("source: input/"+name+"/SKILL.md"));
  assert(hit.content.trimEnd().endsWith(content.trim()),"Wrong guide returned for "+word);
  return {receiptId,objectId};
}

async function run(asset,folder,record,scene) {
  // The two checks are independent. A valid Knolo receipt for an old file
  // still verifies against its original pack. Only the local binding can say
  // whether this is the requested file, selected scene and computed plan.
  const data=readCase(asset,{scene});
  if(record) {
    if(existsSync(folder)) assert.equal(readdirSync(folder).length,0,"Choose a new or empty output directory");
  } else {
    matchesCase(data,json(join(folder,"plan.json")),readFileSync(join(folder,"case.md"),"utf8"));
  }
  await scratch(async ctx=>{
    const rebuilt=build(ctx,data.cards);
    let pack=rebuilt;
    if (!record) {
      pack={image:join(folder,"mirror.v5"),policy:join(folder,"policy.json"),pin:json(join(folder,"pin.json"))};
      assert.deepEqual(pack.pin,rebuilt.pin,"PACK_SOURCE_MISMATCH");
      assert.equal(digest(readFileSync(pack.image)),rebuilt.pin.sha256,"PACK_BYTES_MISMATCH");
      assert.deepEqual(json(pack.policy),json(rebuilt.policy),"POLICY_MISMATCH");
    }
    const {config}=mount(ctx,pack);
    const receipts=[];
    await withServer(ctx,config,async ({call})=>{
      const status=await call("knolo_verify",{imageId:"mirror"});
      assert.equal(status.results.length,1);
      const checked=status.results[0];
      assert(checked.valid && checked.byteSha256===pack.pin.sha256 && checked.stateRoot===pack.pin.stateRoot);
      const hits={};
      for(const [name,word] of Object.entries({instance:data.token,...topics})) {
        hits[name]=await query(call,pack,word,name,data.cards[name]);
      }
      const absent=await call("knolo_search",{query:"mbabsentquery",imageIds:["mirror"]});
      assert.deepEqual(absent.hits,[]);
      for(const [kind,key,word] of [["scene","instance",data.token],["rule",data.topic,topics[data.topic]]]) {
        const {receiptId,objectId}=hits[key];
        const path=join(record?ctx.home:folder,kind+".receipt.json");
        if(record) {
          const info=JSON.parse(ctx.cli("receipt","export",receiptId,"--config",config,"--out",path,"--redact"));
          assert(info.ok && info.redactedCaller);
        }
        const result=checkReceipt(ctx,pack,path);
        const bundle=json(path);
        assert.equal(bundle.receipt.query,word,"UNRELATED_QUERY");
        assert.equal(bundle.receipt.imageId,"mirror");
        assert.equal(bundle.receipt.receiptId,result.verify.receiptId);
        assert.deepEqual(bundle.receipt.returned.map(h=>h.objectId),[objectId],"WRONG_EVIDENCE");
        assert.deepEqual(bundle.policy,json(pack.policy));
        if(!record) {
          assert.deepEqual(json(join(folder,kind+".verify.json")),result.verify,"VERIFY_OUTPUT_MISMATCH");
          assert.deepEqual(json(join(folder,kind+".cite.json")),result.cite,"CITE_OUTPUT_MISMATCH");
        }
        receipts.push({kind,path,result});
      }
    });
    if(record) {
      if(!existsSync(folder)) mkdirSync(folder);
      for(const [src,name] of [[pack.image,"mirror.v5"],[pack.policy,"policy.json"]])
        copyFileSync(src,join(folder,name));
      save(join(folder,"pin.json"),pack.pin);
      save(join(folder,"plan.json"),data.report);
      writeFileSync(join(folder,"case.md"),data.cards.instance,"utf8");
      for(const {kind,path,result} of receipts) {
        copyFileSync(path,join(folder,kind+".receipt.json"));
        save(join(folder,kind+".verify.json"),result.verify);
        save(join(folder,kind+".cite.json"),result.cite);
      }
    }
    console.log(JSON.stringify({mode:record?"record":"replay",fileBound:true,
      rule:data.topic,totals:data.report.totals,pin:pack.pin,topics:7,
      receipts:receipts.map(({kind,result})=>({kind,id:result.verify.receiptId,
        decision:result.verify.decision,bundle:result.cite.bundleSha256}))},null,2));
  });
  return data.report.totals.hold?2:0;
}

const [mode="--demo",file,out,flag,n,...extra]=process.argv.slice(2);
const demo=mode==="--demo";
if((demo && file!==undefined) ||
   (!demo && (!["--record","--verify"].includes(mode) || !file || !out ||
    (flag!==undefined && (flag!=="--scene" || !/^(0|[1-9]\d*)$/.test(n))) || extra.length))) {
  console.error("Usage: node scripts/evidence.mjs [--record|--verify ASSET PROOF_DIR [--scene N]]");
  process.exitCode=1;
} else {
  try {
    process.exitCode=await run(demo?join(root,"examples","mirrors.gltf"):resolve(file),
      demo?join(root,"proof"):resolve(out),mode==="--record",n===undefined?undefined:Number(n));
  } catch (error) {
    console.error(error.message.split("\n")[0].slice(0,320));
    process.exitCode=error.name==="Unsupported"?2:1;
  }
}

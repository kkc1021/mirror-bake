// SPDX-License-Identifier: Apache-2.0
import {readFileSync,statSync} from "node:fs";
import {join} from "node:path";
import assert from "node:assert/strict";
import {parseFile,plan} from "./plan.mjs";
import {root,digest} from "./knolo.mjs";

export const topics = {parity:"mborientation",frame:"mbtangentframe",sharing:"mbsharedmesh",
  conditioning:"mbhold",corners:"mbcorners",limits:"mbreadonly"};

function explain(report) {
  if (report.totals.hold) return "conditioning";
  if (report.shared.some(group=>group.mixedParity)) return "sharing";
  if (report.instances.some(i=>i.worldSign<0 && i.primitives.some(p=>p.tangent))) return "frame";
  if (report.instances.some(i=>i.worldSign<0 && i.primitives.some(p=>!p.indexed))) return "corners";
  return "parity";
}

export function forAsset(bytes,options={}) {
  const report=plan(parseFile(bytes),options);
  const assetSha256=digest(bytes);
  const planSha256=digest(JSON.stringify(report));
  const token="mbcase"+digest(assetSha256+":"+planSha256).slice(0,24);
  const topic=explain(report);
  const {instances,keep,reverse,hold}=report.totals;
  const card=[
    "# Static scene "+report.scene+" / flatten to identity",
    "",
    "Lookup: "+token,
    "Asset file SHA-256: "+assetSha256,
    "Plan SHA-256 (compact JSON): "+planSha256,
    "Instances: "+instances+". Keep: "+keep+". Reverse: "+reverse+". Hold: "+hold+".",
    "Relevant guide: "+topic+". See plan.json for per-primitive actions.",
    "The asset digest covers only the supplied file. External resources are not read.",
    "The receipt checks retrieval integrity. Geometry still needs independent tests.",
  ].join("\n")+"\n";
  const cards={instance:card};
  for (const name of Object.keys(topics)) {
    cards[name]=readFileSync(join(root,"guide",name+".md"),"utf8").replace(/\r\n/g,"\n");
  }
  return {report,cards,token,assetSha256,planSha256,topic};
}

export function readCase(file, options={}) {
  const info=statSync(file);
  assert(info.isFile() && info.size<=256*1024*1024,"Choose a file no larger than 256 MiB");
  return forAsset(readFileSync(file),options);
}

export function matchesCase(expected,stored,caseText) {
  // Do not treat a valid bundle for an older asset as evidence for the current one.
  assert.equal(caseText.replace(/\r\n/g,"\n"),expected.cards.instance,"CASE_MISMATCH");
  assert.deepEqual(stored,expected.report,"PLAN_MISMATCH");
}

// SPDX-License-Identifier: Apache-2.0
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {join} from "node:path";
import validator from "gltf-validator";
import {parseFile,plan} from "../lib/plan.mjs";

const dir=process.argv[2]??"blender-check";
const reference=JSON.parse(readFileSync(join(dir,"blender-reference.json"),"utf8"));
const exported=readFileSync(join(dir,"blender-export.glb"));
const inspected=await validator.validateBytes(exported);
assert.equal(inspected.issues.numErrors,0);
assert.equal(inspected.issues.numWarnings,0);
const converted=parseFile(exported);
const observed=plan(converted);
const sample=plan(parseFile(readFileSync(new URL("../examples/mirrors.gltf",import.meta.url))));
assert.deepEqual(reference.original.map(q=>q.worldSign),sample.instances.map(q=>q.worldSign));
assert.deepEqual(reference.original.map(q=>q.reversedBefore),sample.instances.map(
  row=>row.worldSign<0?row.primitives[0].triangles:0));
assert.deepEqual(reference.original.map(q=>q.wrongBitangentsBefore),sample.instances.map(
  row=>row.primitives[0].tangentW==="negate"?row.primitives[0].triangles:0));
assert.deepEqual(observed.totals,reference.expectedAfterExport);
const added=observed.instances.find(row=>converted.nodes[row.node].name===reference.extraInstance);
assert(added && added.localSign===1 && added.worldSign===-1);
console.log(JSON.stringify({blender:reference.blender,source:sample.totals,exported:observed.totals,
  matchingReference:true,validation:{errors:0,warnings:0}},null,2));

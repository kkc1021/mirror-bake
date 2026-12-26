// SPDX-License-Identifier: Apache-2.0
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {parseFile,plan,linear,multiply,orientation} from "../lib/plan.mjs";
const bytes=readFileSync(new URL("../examples/mirrors.gltf",import.meta.url));
const example=()=>parseFile(bytes);
const check=(doc,code)=>assert.throws(()=>plan(doc),e=>e.code===code);

test("fixture passes the independent Khronos validator",async()=>{
  const {default:validator}=await import("gltf-validator");
  const r=await validator.validateBytes(bytes);
  assert.deepEqual(r.issues.messages,[]);
});

test("parent reflection inverts only the middle instance",()=>{
  const d=example(), frozen=JSON.stringify(d), r=plan(d);
  assert.deepEqual(r.instances.map(t=>[t.localSign,t.worldSign]),[[1,1],[1,-1],[-1,1]]);
  assert.deepEqual(r.instances.map(t=>t.path),[[0],[1,2],[3,4]]);
  assert.deepEqual(r.shared,[{mesh:0,nodes:[0,2,4],mixedParity:true}]);
  assert.deepEqual(r.totals,{instances:3,keep:2,reverse:1,hold:0});
  assert.deepEqual(r.instances.map(t=>t.primitives[0].order),["keep","swap-indices","keep"]);
  assert.deepEqual(r.instances.map(t=>t.primitives[0].tangentW),["keep","negate","keep"]);
  assert.equal(JSON.stringify(d),frozen);
});

test("a change to an ancestor can invalidate the report with no mesh edits",()=>{
  const d=example();
  d.nodes[1].matrix[0]=1;
  const out=plan(d);
  assert.equal(out.shared[0].mixedParity,false);
  assert.equal(out.totals.reverse,0);
});

test("two-sided flags and missing tangents",()=>{
  const d=example();
  d.materials[0].doubleSided=true;
  delete d.meshes[0].primitives[0].attributes.TANGENT;
  const p=plan(d).instances[1].primitives[0];
  assert(p.doubleSided);
  assert.equal(p.order,"swap-indices");
  assert.equal(p.tangentW,"absent");
});

test("non-indexed triangle requires a full per-attribute row swap",()=>{
  const d=example(),p=d.meshes[0].primitives[0];
  delete p.indices;
  for (let i=0;i<4;i++) d.accessors[i].count=6;
  const m=plan(d).instances[1].primitives[0];
  assert.equal(m.order,"swap-attribute-rows");
  assert.equal(m.triangles,2);
});

test("mixed primitive streams do not inherit each other's attributes",()=>{
  const d=example(),p=d.meshes[0].primitives;
  p.push({indices:4,attributes:{POSITION:0}});
  const q=plan(d).instances[1].primitives;
  assert.deepEqual(q.map(x=>x.tangentW),["negate","absent"]);
  assert.deepEqual(q.map(x=>x.normal),[true,false]);
});

test("singular and near-flat shapes are held, including nodes with children",()=>{
  const d=example();
  d.nodes[1].matrix[0]=0;
  d.nodes[3].scale=[1,1,1e-12];
  const q=plan(d);
  assert.equal(q.totals.hold,2);
  assert.equal(q.instances[2].primitives[0].order,"hold");
  assert.equal(q.instances[1].primitives[0].tangentW,"hold");
  assert.equal(orientation([1,0,0,0,1,0,0,0,1e-10]),0);
  assert.equal(orientation([1,0,0,0,1,0,0,0,-2e-10]),-1);
});

test("tiny uniform scale is not collapse and repeated scale factors do not overflow",()=>{
  for (const x of [1e-220,1e-30,1,1e30,1e220]) {
    const d=example();
    d.nodes[3].scale=[-x,x,x];
    d.nodes[4].scale=[-x,x,x];
    assert.equal(plan(d).instances[2].worldSign,1);
  }
});

test("scene selection is explicit when no default is given",()=>{
  const d=example();
  d.scenes.push({nodes:[0]});
  delete d.scene;
  check(d,"choose-scene");
  assert.equal(plan(d,{scene:1}).totals.instances,1);
  assert.throws(()=>plan(d,{scene:3}),/bad-index/);
});

test("the JSON parser handles GLB framing and Uint8Array subviews",()=>{
  let s=bytes.toString();
  s+=" ".repeat((4-Buffer.byteLength(s)%4)%4);
  const b=Buffer.alloc(20+Buffer.byteLength(s));
  b.write("glTF"); b.writeUInt32LE(2,4); b.writeUInt32LE(b.length,8);
  b.writeUInt32LE(b.length-20,12); b.write("JSON",16); b.write(s,20);
  const sub=Buffer.concat([Buffer.alloc(5),b]).subarray(5);
  assert.deepEqual(plan(parseFile(sub)),plan(example()));
  for (const offset of [4,8,12,16]) {
    const damaged=Buffer.from(sub);
    damaged.writeUInt32LE(1,offset);
    assert.throws(()=>parseFile(damaged),/bad-glb/);
  }
  assert.throws(()=>parseFile(Buffer.from("glTF")),/bad-glb/);
  assert.throws(()=>parseFile(Buffer.from([0xff,0xfb])),/invalid-json/);
});

test("plan is metadata-only. It does not need any URI or payload",()=>{
  const d=example(),reference=plan(d);
  d.buffers[0].uri="file-not-present.bin";d.images[0].uri="absent.png";
  assert.deepEqual(plan(d),reference);
});

const invalid=[
  ["gltf-2-only",d=>d.asset.version="1.0"],
  ["animated-file",d=>d.animations=[{}]],
  ["required-extension",d=>d.extensionsRequired=["EXT_custom"]],
  ["morph-targets",d=>d.meshes[0].primitives[0].targets=[{}]],
  ["deformed-node",d=>d.nodes[0].skin=0],
  ["gpu-instancing",d=>d.nodes[0].extensions={EXT_mesh_gpu_instancing:{}}],
  ["mixed-matrix-and-trs",d=>d.nodes[1].scale=[1,1,1]],
  ["local-shear",d=>d.nodes[1].matrix[4]=.25],
  ["non-affine",d=>d.nodes[1].matrix[3]=.5],
  ["non-unit-rotation",d=>d.nodes[0].rotation=[0,0,0,0]],
  ["bad-vector",d=>d.nodes[0].scale=[0,1,Infinity]],
  ["node-revisited",d=>d.nodes[2].children=[1]],
  ["node-revisited",d=>d.nodes[4].children=[2]],
  ["bad-index",d=>d.nodes[2].mesh=77],
  ["triangles-only",d=>d.meshes[0].primitives[0].mode=5],
  ["index-type",d=>d.accessors[4].componentType=5126],
  ["triangle-count",d=>d.accessors[4].count=5],
  ["attribute-count",d=>d.accessors[1].count=3],
  ["tangent-without-normal",d=>delete d.meshes[0].primitives[0].attributes.NORMAL],
  ["empty-scene",d=>d.scenes[0].nodes=[]],
  ["no-mesh",d=>d.scenes[0].nodes=[d.nodes.push({})-1]]
];
for(const [code,change] of invalid) test("refusal: "+code,()=>{
  const d=example(); change(d); check(d,code);
});

test("4,096 rotated and non-uniform transform chains vs an independent geometric oracle",()=>{
  let seed=114572;
  const rand=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
  const dot=(v,w)=>v.reduce((s,x,i)=>s+x*w[i],0);
  const cross=([x,y,z],[u,v,w])=>[y*w-z*v,z*u-x*w,x*v-y*u];
  const unit=v=>v.map(x=>x/Math.hypot(...v));
  const shape=()=>({
    scale:[0,1,2].map(()=> (rand()<.5?-1:1)*(.35+2*rand())),
    rotation:unit([rand()-.5,rand()-.5,rand()-.5,rand()-.5])
  });
  // Independent vector oracle using q v q*, no matrix or determinant calculations.
  function move(v,{rotation:[x,y,z,w],scale},normal=false) {
    const a=v.map((u,i)=>normal?u/scale[i]:u*scale[i]);
    const q=[x,y,z], p=cross(q,a), r=cross(q,p);
    return a.map((u,i)=>u+2*(w*p[i]+r[i]));
  }
  for(let i=0;i<4096;i++){
    const a=shape(), b=shape(), c=shape();
    const apply=(v,n)=>move(move(move(v,c,n),b,n),a,n);
    const t=apply([1,0,0]), y=apply([0,1,0]), n=unit(apply([0,0,1],true));
    const expected=Math.sign(dot(cross(t,y),n));
    const actual=orientation(multiply(multiply(linear(a),linear(b)),linear(c)));
    assert.equal(actual,expected);
    for (const w of [-1,1]) {
      const ref=y.map(x=>w*x);
      const reconstructed=cross(n,unit(t)).map(x=>x*w*actual);
      assert(dot(ref,reconstructed)>0);
    }
  }
});

test("world multiplication is parent times child",()=>{
  const x=linear({scale:[1,1,.0001]});
  const y=linear({rotation:[0,Math.SQRT1_2,0,Math.SQRT1_2],scale:[1,1,.0001]});
  // Column-major product: z of the child goes to x with only one small scale.
  const xy=multiply(x,y),yx=multiply(y,x);
  assert(Math.abs(xy[6]-1e-4)<1e-14);
  assert(Math.abs(yx[6]-1e-8)<1e-14);
});

// SPDX-License-Identifier: Apache-2.0
// Static glTF 2.0, metadata only. No URIs are followed. Matrices are column-major.
export class Unsupported extends Error {
  constructor(code, at) {
    super(code + " at " + at);
    this.name = "Unsupported";
    this.code = code;
    this.at = at;
  }
}

function check(ok, code, location) {
  if (!ok) throw new Unsupported(code, location);
}

const ID = [1,0,0, 0,1,0, 0,0,1];
const col = (m, i) => m.slice(3*i,3*i+3);
const dot = (a,b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
const cross = ([a,b,c],[d,e,f]) => [b*f-c*e,c*d-a*f,a*e-b*d];
const norm = v => Math.hypot(...v);
const mulVec = (m,[x,y,z]) => [0,1,2].map(i => m[i]*x + m[i+3]*y + m[i+6]*z);
export const multiply = (a,b) => [0,1,2].flatMap(i => mulVec(a,col(b,i)));
function scaled(m) {
  // Remove a positive uniform factor before multiplying. Only shape and sign matter.
  const s = Math.max(...m.map(Math.abs));
  return s ? m.map(x => x/s) : m;
}

export const VOLUME_FLOOR = 1e-10;
export function orientation(m) {
  const a = scaled(m);
  const cols = [0,1,2].map(i => col(a,i));
  const length = Math.max(...cols.map(norm));
  const volume = dot(cols[0],cross(cols[1],cols[2]));
  // An explicit refusal band, not a claim to measure a condition number.
  if (!length || Math.abs(volume) <= VOLUME_FLOOR*length**3) return 0;
  return Math.sign(volume);
}

function vector(x, n, at) {
  check(Array.isArray(x) && x.length===n && x.every(Number.isFinite), "bad-vector", at);
  return x;
}

export function linear(node, at="node") {
  if (node.matrix!==undefined) {
    check(!["translation","scale","rotation"].some(k=>k in node),"mixed-matrix-and-trs",at);
    const m = vector(node.matrix,16,at);
    check(m[3]===0 && m[7]===0 && m[11]===0 && m[15]===1,"non-affine",at);
    const a = scaled([m[0],m[1],m[2], m[4],m[5],m[6], m[8],m[9],m[10]]);
    // glTF requires a locally decomposable matrix. A composed world matrix may shear.
    for (const [i,j] of [[0,1],[1,2],[0,2]]) {
      const x=col(a,i), y=col(a,j);
      check(Math.abs(dot(x,y))<=1e-5*norm(x)*norm(y),"local-shear",at);
    }
    return a;
  }
  if (node.translation!==undefined) vector(node.translation,3,at);
  const s=scaled(vector(node.scale===undefined?[1,1,1]:node.scale,3,at));
  const q=vector(node.rotation===undefined?[0,0,0,1]:node.rotation,4,at);
  const n=norm(q);
  check(Math.abs(n-1)<=1e-5,"non-unit-rotation",at);
  const [x,y,z,w]=q.map(v=>v/n);
  const r=[
    1-2*(y*y+z*z), 2*(x*y+z*w), 2*(x*z-y*w),
    2*(x*y-z*w), 1-2*(x*x+z*z), 2*(y*z+x*w),
    2*(x*z+y*w), 2*(y*z-x*w), 1-2*(x*x+y*y),
  ];
  return r.map((v,i)=>v*s[Math.floor(i/3)]);
}

function lookup(list, id, label) {
  check(Array.isArray(list) && Number.isSafeInteger(id) && id>=0 &&
    id<list.length && list[id] && typeof list[id]==="object" && !Array.isArray(list[id]),
    "bad-index",label);
  return list[id];
}

function nonemptyOptionalArray(value, name) {
  if (value===undefined) return false;
  check(Array.isArray(value),"bad-array",name);
  return value.length>0;
}

function accessor(doc, key, type, at) {
  const a=lookup(doc.accessors,key,at);
  check(a.type===type && Number.isSafeInteger(a.count) && a.count>0,"accessor-shape",at);
  return a;
}

function inspect(doc,p,at,sign) {
  check(p && typeof p==="object" && (p.mode===undefined || p.mode===4),"triangles-only",at);
  check(!nonemptyOptionalArray(p.targets,at+".targets"),"morph-targets",at);
  const attrs=p.attributes;
  check(attrs && typeof attrs==="object" && !Array.isArray(attrs),"attributes",at);
  const pos=accessor(doc,attrs.POSITION,"VEC3",at+".POSITION");
  let count=pos.count;
  const indexed=p.indices!==undefined;
  if (indexed) {
    const indices=accessor(doc,p.indices,"SCALAR",at+".indices");
    check([5121,5123,5125].includes(indices.componentType),"index-type",at);
    count=indices.count;
  }
  check(count%3===0,"triangle-count",at);
  for (const [name,key] of Object.entries(attrs)) {
    check(lookup(doc.accessors,key,at+".attribute").count===pos.count,"attribute-count",at);
    if (name==="NORMAL" || name==="TANGENT") {
      accessor(doc,key,name==="NORMAL"?"VEC3":"VEC4",at+"."+name);
    }
    check(!/^(JOINTS|WEIGHTS)_/.test(name),"skin-attributes",at);
  }
  const normal=attrs.NORMAL!==undefined, tangent=attrs.TANGENT!==undefined;
  check(!tangent || normal,"tangent-without-normal",at);
  const mat=p.material===undefined?{}:lookup(doc.materials,p.material,at+".material");
  const doubleSided=mat.doubleSided===true;
  return {
    triangles:count/3, indexed, doubleSided, normal, tangent,
    order: !sign?"hold":sign>0?"keep":indexed?"swap-indices":"swap-attribute-rows",
    tangentW:!sign?"hold":!tangent?"absent":sign<0?"negate":"keep",
  };
}

export function plan(doc, opts={}) {
  check(doc?.asset?.version==="2.0","gltf-2-only","asset");
  check(!nonemptyOptionalArray(doc.animations,"animations"),"animated-file","animations");
  check(!nonemptyOptionalArray(doc.extensionsRequired,"extensionsRequired"),"required-extension","extensionsRequired");
  const scene=opts.scene!==undefined?opts.scene:doc.scene!==undefined?doc.scene:
    (doc.scenes?.length===1?0:undefined);
  check(scene!==undefined,"choose-scene","scenes");
  const roots=lookup(doc.scenes,scene,"scene").nodes;
  check(Array.isArray(roots) && roots.length>0,"empty-scene","scene.nodes");
  const stack=roots.map(id=>({id,parent:ID,path:[]})).reverse();
  const seen=new Set(), instances=[], byMesh=new Map();
  let samples=0;
  while(stack.length) {
    const {id,parent,path}=stack.pop();
    const n=lookup(doc.nodes,id,"nodes");
    const at="nodes["+id+"]";
    check(!seen.has(id),"node-revisited",at);
    check(path.length<256 && seen.size<100000,"scene-limit",at);
    seen.add(id);
    check(n.skin===undefined && n.weights===undefined,"deformed-node",at);
    check(n.extensions?.EXT_mesh_gpu_instancing===undefined,"gpu-instancing",at);
    const next=path.concat(id);
    const local=linear(n,at), world=scaled(multiply(parent,local));
    if (n.mesh!==undefined) {
      const m=lookup(doc.meshes,n.mesh,at+".mesh"), sign=orientation(world);
      check(m.weights===undefined,"morph-weights",at);
      check(Array.isArray(m.primitives) && m.primitives.length,"missing-primitives",at);
      samples+=m.primitives.length;
      check(samples<=50000,"primitive-limit",at);
      const primitives=m.primitives.map((p,i)=>inspect(doc,p,at+".primitive["+i+"]",sign));
      instances.push({node:id,path:next,mesh:n.mesh,localSign:orientation(local),worldSign:sign,primitives});
      if (!byMesh.has(n.mesh)) byMesh.set(n.mesh,[]);
      byMesh.get(n.mesh).push([id,sign]);
    }
    if (n.children!==undefined) {
      check(Array.isArray(n.children) && n.children.length<=100000,"bad-children",at);
      check(stack.length+n.children.length<=100000,"scene-limit",at);
      for (let j=n.children.length-1;j>=0;j--)
        stack.push({id:n.children[j],parent:world,path:next});
    }
  }
  check(instances.length,"no-mesh","scene");
  const shared=[];
  for(const [mesh,uses] of byMesh) {
    if (uses.length>1) shared.push({mesh,nodes:uses.map(([i])=>i),
      mixedParity:uses.some(([,s])=>s===1) && uses.some(([,s])=>s===-1)});
  }
  const count=s=>instances.filter(row=>row.worldSign===s).length;
  return {schema:"mirror-bake/1",scene,operation:"flatten-to-identity",volumeFloor:VOLUME_FLOOR,
    totals:{instances:instances.length,keep:count(1),reverse:count(-1),hold:count(0)},
    shared,instances};
}

// Accept an embedded GLB JSON chunk or UTF-8 glTF. No accessor payloads are read.
export function parseFile(bytes) {
  const data = new Uint8Array(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  let json=data;
  if (data.length>=4 && data[0]===103 && data[1]===108 && data[2]===84 && data[3]===70) {
    const d=new DataView(data.buffer,data.byteOffset,data.byteLength);
    const get=i=>d.getUint32(i,true);
    check(data.length>=20 && get(4)===2 && get(8)===data.length &&
      get(16)===0x4e4f534a && get(12)%4===0 && get(12)<=data.length-20,"bad-glb","header");
    json=data.subarray(20,20+get(12));
  }
  check(json.length<=32*1024*1024,"json-over-32-mib","header");
  let doc;
  try {doc=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(json))}
  catch {throw new Unsupported("invalid-json","header")}
  return doc;
}

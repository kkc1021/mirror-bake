// SPDX-License-Identifier: Apache-2.0
// An original asymmetric enamel direction sign. Local +Z points toward the viewer.
import {writeFileSync} from "node:fs";
import {crc32,deflateSync} from "node:zlib";

// Tilted tangent-space normals make a sign error visible even with two-sided shading.
function normalMap() {
  const u32=v=>{const b=Buffer.alloc(4); b.writeUInt32BE(v);return b};
  const chunk=(name,bytes)=>{
    const message=Buffer.concat([Buffer.from(name),bytes]);
    return Buffer.concat([u32(bytes.length),message,u32(crc32(message))]);
  };
  const rows=Array.from({length:8},(_,y)=>{
    const rgb=Array.from({length:8},(_,x)=>[128, y<3?191:64, x<4?238:237]);
    return Buffer.from([0,...rgb.flat()]);
  });
  return Buffer.concat([
    Buffer.from([137,80,78,71,13,10,26,10]),
    chunk("IHDR",Buffer.concat([u32(8),u32(8),Buffer.from([8,2,0,0,0])])),
    chunk("IDAT",deflateSync(Buffer.concat(rows))),chunk("IEND",Buffer.alloc(0))
  ]).toString("base64");
}
const points=[[-1,-.23],[.2,-.23],[.2,-.62],[1,0],[.2,.62],[.2,.23],[-1,.23]];
// The shaft terminates against the head. Split the head at shaft height.
const indices=[0,1,5,0,5,6,2,3,1,1,3,5,5,3,4];
const arrays=[
  new Float32Array(points.flatMap(([x,y])=>[x,y,0])),
  new Float32Array(points.flatMap(()=>[0,0,1])),
  new Float32Array(points.flatMap(()=>[1,0,0,1])),
  new Float32Array(points.flatMap(([x,y])=>[(x+1)/2,(y+1)/2])),
  new Uint16Array(indices)
];
const bufferViews=[];
let offset=0;
for(const [i,a] of arrays.entries()){
  bufferViews.push({buffer:0,byteOffset:offset,byteLength:a.byteLength,target:i===4?34963:34962});
  offset+=a.byteLength;
}
const data=Buffer.concat(arrays.map(a=>Buffer.from(a.buffer)));
const accessors=arrays.map((a,i)=>({
  bufferView:i,componentType:i===4?5123:5126,count:i===4?indices.length:points.length,
  type:["VEC3","VEC3","VEC4","VEC2","SCALAR"][i],
  ...(i===0?{min:[-1,Math.fround(-.62),0],max:[1,Math.fround(.62),0]}:{})
}));
const doc={
  asset:{version:"2.0",generator:"Mirror Bake fixture"},scene:0,scenes:[{nodes:[0,1,3]}],
  nodes:[
    {name:"East",mesh:0,translation:[-2.45,0,0]},
    {name:"Reflected parent",matrix:[-1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1],children:[2]},
    {name:"West",mesh:0},
    {name:"Reflected parent B",scale:[-1,1,1],translation:[2.45,0,0],children:[4]},
    {name:"East again",scale:[-1,1,1],mesh:0},
  ],
  meshes:[{name:"Enamel sign",primitives:[{attributes:{POSITION:0,NORMAL:1,TANGENT:2,TEXCOORD_0:3},indices:4,material:0}]}],
  images:[{uri:"data:image/png;base64,"+normalMap()}],
  textures:[{source:0}],
  materials:[{normalTexture:{index:0},pbrMetallicRoughness:{baseColorFactor:[0.02,0.44,0.31,1],metallicFactor:.2,roughnessFactor:.43}}],
  accessors, bufferViews, buffers:[{byteLength:data.length,uri:"data:application/octet-stream;base64,"+data.toString("base64")}]
};
writeFileSync(new URL("../examples/mirrors.gltf",import.meta.url),JSON.stringify(doc,null,2)+"\n");

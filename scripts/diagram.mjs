// SPDX-License-Identifier: Apache-2.0
// A static, inspectable comparison in the README. All polygons come from mirrors.gltf.
import {readFileSync,writeFileSync} from "node:fs";
import {plan} from "../lib/plan.mjs";
const scene=JSON.parse(readFileSync(new URL("../examples/mirrors.gltf",import.meta.url),"utf8"));
const {instances}=plan(scene);
const v=scene.bufferViews;
const bytes=Buffer.from(scene.buffers[0].uri.split(",")[1],"base64");
const point=id=>[bytes.readFloatLE(v[0].byteOffset+12*id),bytes.readFloatLE(v[0].byteOffset+12*id+4)];
const ink="#e6f7ed",mute="#adcbc1",green="#70edc3",peach="#ffb287";
const out=['<svg xmlns="http://www.w3.org/2000/svg" width="1100" height="448" viewBox="0 0 1100 448" role="img" aria-labelledby="title description">',
  '<title id="title">Three signs share one mesh</title>',
  '<desc id="description">After flattening a nested scene, five triangles in the middle sign face away from the viewer. Swap two corners and negate its tangent sign. Two reflections on the right cancel.</desc>',
  '<defs><pattern id="grid" width="18" height="18" patternUnits="userSpaceOnUse"><circle cx="9" cy="9" r=".85" fill="#b3ffe1" opacity=".12"/></pattern></defs>',
  '<rect width="1100" height="448" fill="#143633" rx="16"/><rect width="1100" height="448" fill="url(#grid)" rx="16"/>',
  '<g font-family="Segoe UI, Helvetica, Arial, sans-serif">'];
function text(x,y,label,size,col=ink,anchor="middle",weight=400) {
  out.push('<text x="'+x+'" y="'+y+'" font-size="'+size+'" fill="'+col+'" text-anchor="'+anchor+'" font-weight="'+weight+'">'+label+'</text>');
}
text(37,39,"MIRROR  /  BAKE",16,green,"start",700);
text(1062,39,"glTF 2.0     ·     mesh 0     ·     5 triangles per instance",16,mute,"end");
out.push('<path d="M36 63H1064 M36 256H1064 M223 84V415" stroke="#42665d"/>');
text(38,166,"Raw bake",23,ink,"start",600); text(38,192,"10 / 15 visible",17,peach,"start");
text(38,326,"Corrected",23,ink,"start",600); text(38,352,"15 / 15 visible",17,green,"start");
for(const [i,row] of instances.entries()) {
  const x=366+i*274,p=row.primitives[0];
  const caption=["Original","One reflection","Two reflections"][i];
  text(x,95,caption,19,ink,"middle",600);
  text(x,120,"path "+row.path.join(" / ")+"     ·     det "+(row.worldSign<0?"−":"+"),15,mute);
  for(const fixed of [false,true]) {
    const y=fixed?329:185;
    const project=([a,b])=>[x+81*a+14*b,y-76*b+6*a].map(t=>t.toFixed(2)).join(",");
    const pos=n=>{const [a,b]=point(n);return [a*row.worldSign,b]};
    const outline=Array.from({length:7},(_,n)=>project(pos(n))).join(" ");
    const shades=["#4ad5ac","#57dfb7","#65e9bd","#39be98","#6becc2"];
    if(fixed||row.worldSign===1)
      out.push('<polygon points="'+outline+'" transform="translate(0 6)" fill="#17775f"/>');
    for(let f=0;f<5;f++) {
      const c=[0,1,2].map(n=>pos(bytes.readUInt16LE(v[4].byteOffset+2*(3*f+n))));
      if(fixed&&p.order==="swap-indices") [c[1],c[2]]=[c[2],c[1]];
      const [[a,b],[u,w],[m,n]]=c;
      const front=(u-a)*(n-b)-(w-b)*(m-a)>0;
      const style=front?'fill="'+shades[f]+'" stroke="#bcf7d9"':'fill="#955038" fill-opacity=".14" stroke="#ffb084" stroke-dasharray="5 4"';
      out.push('<polygon points="'+c.map(project).join(" ")+'" '+style+' stroke-linejoin="round"/>');
    }
  }
  const rev=row.worldSign<0;
  text(x,412,rev?"Swap 1 ↔ 2, negate w":"Keep order and w",17,rev?peach:mute,"middle",rev?600:400);
}
out.push('</g></svg>\n');
writeFileSync(new URL("../examples/signs.svg",import.meta.url),out.join("\n"));

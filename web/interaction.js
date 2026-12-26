// SPDX-License-Identifier: Apache-2.0
// Inlined by scripts/viewer.mjs. The diagram always uses the built-in sign, never user content.
const $=id=>document.getElementById(id);
const samplePlan=plan(fixture);
let zh=navigator.language.toLowerCase().startsWith("zh"), corrected=false;
let model=fixture, fileName="mirrors.gltf", chosen=0, report=null, page=0, failure="", generation=0;
const PAGE=20;
const say=(en,cn)=>zh?cn:en;
function set(id,en,cn){$(id).textContent=say(en,cn)}

function arrow(instance) {
  const prim=fixture.meshes[0].primitives[0],sign=instance.worldSign;
  const raw=Uint8Array.from(atob(fixture.buffers[0].uri.split(",")[1]),ch=>ch.charCodeAt(0));
  const data=new DataView(raw.buffer);
  const pos=fixture.accessors[prim.attributes.POSITION],base=fixture.bufferViews[pos.bufferView].byteOffset;
  const ind=fixture.accessors[prim.indices],ib=fixture.bufferViews[ind.bufferView].byteOffset;
  const point=i=>[sign*data.getFloat32(base+i*12,true),data.getFloat32(base+i*12+4,true)];
  const project=([x,y])=>[144+100*x+20*y,79-91*y+9*x].map(v=>v.toFixed(1)).join(",");
  let faces="",visible=0;
  const fills=["#4bd5ad","#54dfb9","#65e9bd","#36be99","#70edc3"];
  for(let i=0;i<ind.count;i+=3) {
    const corners=[0,1,2].map(n=>point(data.getUint16(ib+2*(i+n),true)));
    if(corrected && instance.primitives[0].order==="swap-indices")
      [corners[1],corners[2]]=[corners[2],corners[1]];
    const [[a,b],[c,d],[e,f]]=corners;
    const front=(c-a)*(f-b)-(d-b)*(e-a)>0;
    visible+=Number(front);
    const color=front?'fill="'+fills[i/3]+'" stroke="#b8f6da"':'fill="#703f2c" fill-opacity=".19" stroke="#ffb084" stroke-dasharray="5 4"';
    faces+='<polygon points="'+corners.map(project).join(" ")+'" '+color+' stroke-linejoin="round"/>';
  }
  const outline=Array.from({length:pos.count},(_,i)=>project(point(i))).join(" ");
  return {visible,art:'<svg viewBox="0 0 288 160" aria-hidden="true">'+
    '<path d="M12 79H276 M144 8V152" stroke="#cae6db" opacity=".18" stroke-dasharray="4 5"/>'+
    (visible?'<polygon points="'+outline+'" transform="translate(0 7)" fill="#167b64"/>':'')+faces+
    '<polygon points="'+outline+'" fill="none" stroke="'+(visible?'#bdffe3':'#ffc39f')+'" stroke-width="1.5" stroke-linejoin="round"/>'+
    '</svg>'};
}

function board() {
  $("raw").setAttribute("aria-pressed",String(!corrected));
  $("correct").setAttribute("aria-pressed",String(corrected));
  $("board").replaceChildren();
  for (const [i,row] of samplePlan.instances.entries()) {
    const {visible,art}=arrow(row);
    const x=document.createElement("div");
    x.className="copy"+(!visible?" bad":"");
    const label=[say("Original","原始实例"),say("One reflection","一次镜像"),say("Two reflections","两次镜像")][i];
    // All interpolated values here are from the embedded fixture and fixed labels.
    x.innerHTML='<div class="label"><span class="small">0'+(i+1)+'　'+label+'</span><span class="dot">'+
      (row.worldSign<0?"−":"+")+'</span></div>'+art+
      '<div class="status">'+(visible?say("5 of 5 faces visible","5 个面均可见"):say("0 of 5 faces visible","5 个面全部被剔除"))+'</div>'+
      '<div class="explain">'+(row.worldSign>0?say("Keep order and w","保留面顺序和 w"):
      corrected?say("Swap 1 ↔ 2 and negate w","交换角点 1 与 2，w 取反"):say("Back faces shown in outline","虚线勾出被剔除的面"))+'</div>';
    $("board").append(x);
  }
  if (corrected) set("help","The westbound sign now faces the camera. In a bake, also negate its tangent w so normal-map lighting follows the reflection.","朝西的路标现在正面朝向相机。实际烘焙时还要把它的切线 w 取反，让法线贴图的光照方向正确。");
  else set("help","The middle sign faces away after flattening. The third sign survives because the second reflection cancels the first.","直接烘焙后，中间的路标背对相机。最右侧的两次镜像互相抵消，所以仍然可见。");
}

function addText(parent,tag,content,cls=""){
  const e=document.createElement(tag);e.textContent=content;
  if(cls)e.className=cls;
  parent.append(e);return e;
}

function inspectSelection() {
  report=null;page=0;
  if (model && chosen!==null) {
    try {report=plan(model,{scene:chosen});failure=""}
    catch(e){failure=e instanceof Unsupported?e.code:"input-error"}
  }
  render();
}
function render() {
  const current=$("select");
  current.replaceChildren();
  const N=Array.isArray(model?.scenes)?model.scenes.length:0;
  current.hidden=N<=1;
  if (N>1) {
    if(chosen===null) current.add(new Option(say("Choose a scene","选择要分析的场景"),""));
    for(let i=0;i<N;i++) current.add(new Option(say("Scene ","场景 ")+i,String(i)));
    current.value=chosen===null?"":String(chosen);
  }
  $("filename").textContent=fileName;
  $("reset").hidden=model===fixture;
  $("save").disabled=!report;
  $("table").hidden=!report;
  $("stats").replaceChildren();
  $("pager").hidden=true;$("items").replaceChildren();$("heads").replaceChildren();
  const msg=$("message");msg.hidden=true;
  if(!report) {
    msg.hidden=false;
    msg.textContent=chosen===null&&model?say("Choose a scene above to compute a plan.","请先在上方选择场景。"):
      say("No plan produced. Check the format and the supported scope below. ","未生成方案，请检查格式及下方的适用范围。")+failure;
    return;
  }
  const labels=[say("instances","个实例"),say("keep","个保留"),say("reverse","个翻面"),say("hold","个暂缓")];
  ["instances","keep","reverse","hold"].forEach((key,i)=>{
    const span=addText($("stats"),"span","");
    addText(span,"strong",report.totals[key],report.totals[key]&&i>=2?"warn":"");
    span.append(labels[i]);
  });
  const notes=[];
  if (report.totals.hold) notes.push(say("Hold the affected instances. A transform is collapsed or too close to the volume limit.","请暂缓处理标记的实例。变换已经塌缩或接近体积阈值。"));
  const mixed=report.shared.filter(entry=>entry.mixedParity).length;
  if(mixed) notes.push(say(mixed+" shared mesh group(s) have opposite winding. Write separate outputs for each baked transform.",mixed+" 组共用网格的实例朝向相反。按变换分别写到新网格，避免直接修改共享数据。"));
  if(notes.length) {msg.hidden=false;msg.textContent=notes.join(" ")}
  const h=document.createElement("tr");$("heads").append(h);
  for(const title of [say("Node path","节点路径"),say("Mesh / primitive","网格 / 图元"),say("Local → world","局部 → 世界"),say("Triangle order","面顺序"),say("Tangent w","切线 w")])
    addText(h,"th",title).scope="col";
  const sign=v=>v===1?"+":v===-1?"−":"?";
  const dict={keep:say("Keep","保留"),negate:say("Negate","取反"),hold:say("Hold","暂缓"),absent:say("Absent","无此属性"),
    "swap-indices":say("Swap indices 1 ↔ 2","交换索引 1 ↔ 2"),"swap-attribute-rows":say("Swap all rows 1 ↔ 2","交换整行属性 1 ↔ 2")};
  let cursor=0;
  for(const row of report.instances) {
    for(const [i,p] of row.primitives.entries()){
      const at=cursor++;
      if(at<page*PAGE || at>=(page+1)*PAGE)continue;
      const r=document.createElement("tr");$("items").append(r);
      addText(r,"td",row.path.join(" / "));
      addText(r,"td",row.mesh+" / "+i);
      addText(r,"td",sign(row.localSign)+" → "+sign(row.worldSign));
      addText(r,"td",dict[p.order],row.worldSign===1?"good":"warn");
      addText(r,"td",dict[p.tangentW]);
    }
  }
  $("pager").hidden=cursor<=PAGE;
  $("prev").disabled=page===0;$("next").disabled=(page+1)*PAGE>=cursor;
  $("range").textContent=(page*PAGE+1)+"–"+Math.min((page+1)*PAGE,cursor)+" / "+cursor;
}

function language(){
  document.documentElement.lang=zh?"zh-CN":"en";
  $("language").textContent=zh?"English":"中文";
  set("kicker","01  /  THREE COPIES OF ONE MESH","01  /  共用一份网格的三个实例");
  set("raw","Raw bake","直接烘焙");set("correct","Corrected bake","按方案修正");
  set("title","Which sign disappears?","哪一块路标会消失？");
  set("lead","This example bakes every transform into vertex positions, then resets the nodes. The camera looks along −Z. The dashed outline marks triangles removed by back-face culling.","示例将所有层级的变换写入顶点坐标，再把节点变换重置。相机朝 −Z 方向看，虚线表示背面剔除后消失的三角面。");
  set("filelabel","02  /  STATIC BAKE PLAN","02  /  静态模型烘焙方案");
  set("open","Open glTF or GLB","打开 glTF 或 GLB");set("reset","Use example","恢复示例");
  set("save","Save plan","保存方案");set("next","Next","下一页");set("prev","Previous","上一页");
  set("what","When to use the plan","适用时机");
  set("method","Apply these steps only when flattening geometry to identity. For a scene rendered with its original node transforms, leave the mesh intact. Corners use zero-based numbering. The diagram above always shows the included example.","只有把变换烘焙进网格并重置为单位矩阵时才适用。若渲染时仍保留原来的节点变换，请保持网格原状。角点从 0 编号。上图始终展示内置示例。");
  set("scope","Read-only scope","只读检查范围");
  set("limits","One static glTF 2.0 scene, independent triangles. No animation, skin, morph targets, GPU instancing or required extensions. Reads metadata only. Files up to 256 MiB, with at most 32 MiB of JSON. Use the CLI for Knolo evidence.","检查单个静态 glTF 2.0 场景的独立三角面。暂不支持动画、蒙皮、形态键、GPU 实例及必需扩展。仅分析元数据。文件上限 256 MiB，JSON 上限 32 MiB。Knolo 回执需使用命令行生成。");
  set("local","Offline · Files stay on this device · No asset writes","离线运行 · 不上传文件 · 不修改模型");
  board();render();
}

$("language").onclick=()=>{zh=!zh;language()};
$("raw").onclick=()=>{corrected=false;board()};
$("correct").onclick=()=>{corrected=true;board()};
$("prev").onclick=()=>{page--;render()};
$("next").onclick=()=>{page++;render()};
$("open").onclick=()=>$("input").click();
$("select").onchange=()=>{chosen=$("select").value===""?null:Number($("select").value);inspectSelection()};
$("reset").onclick=()=>{generation++;model=fixture;fileName="mirrors.gltf";chosen=0;inspectSelection()};
$("input").onchange=async()=>{
  const file=$("input").files[0];if(!file)return;
  $("input").value="";
  const sequence=++generation;
  $("save").disabled=true;
  try {
    if (file.size>256*1024*1024)throw new Unsupported("file-limit","file");
    const b=await file.arrayBuffer();
    if(sequence!==generation)return;
    model=parseFile(new Uint8Array(b));
    if(!Array.isArray(model?.scenes)||!model.scenes.length||model.scenes.length>4096)
      throw new Unsupported("scene-count","file");
    chosen=Number.isInteger(model.scene)?model.scene:model.scenes.length===1?0:null;
    failure="";
  } catch(e){
    if(sequence!==generation)return;
    failure=e instanceof Unsupported?e.code:"input-error";model=null;chosen=0;
  }
  fileName=file.name;inspectSelection();
};
$("save").onclick=()=>{
  if(!report)return;
  const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)+"\n"],{type:"application/json"}));
  const a=document.createElement("a");a.href=url;a.download="mirror-plan.json";a.click();
  setTimeout(()=>URL.revokeObjectURL(url),5000);
};
report=samplePlan;language();

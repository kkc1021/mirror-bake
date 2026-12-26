// SPDX-License-Identifier: Apache-2.0
import {test} from "node:test";
import {strict as assert} from "node:assert";
import {readFileSync} from "node:fs";
import {spawnSync} from "node:child_process";
import {runInNewContext} from "node:vm";

const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
const source=html.match(/<script type="module">([\s\S]+?)<\/script>/)[1];

test("parse the actual viewer as an ES module, including all inlined declarations",()=>{
  const r=spawnSync(process.execPath,["--input-type=module","--check"],{input:source,encoding:"utf8"});
  assert.equal(r.status,0,r.stderr);
});

// Deliberately tiny DOM double. It only exposes IDs present in the published HTML.
class Element {
  children=[]; attrs={};
  append(x){this.children.push(x)}
  replaceChildren(){this.children=[]}
  setAttribute(k,v){this.attrs[k]=v}
  add(x){this.append(x)}
}
function viewer(language) {
  const el=Object.fromEntries(Array.from(html.matchAll(/\sid="([^"]+)"/g),m=>[m[1],new Element()]));
  const document={getElementById:id=>el[id],createElement:()=>new Element(),documentElement:{}};
  runInNewContext(source,{document,navigator:{language},atob,TextDecoder,Option:class{}},{timeout:3000});
  return el;
}
test("inlined viewer counts the middle sign, preserves the plan and switches language",()=>{
  const e=viewer("en-GB");
  assert.equal(e.items.children.length,3);
  assert.equal(e.board.children.filter(c=>c.innerHTML.includes("0 of 5")).length,1);
  assert.equal(e.items.children[1].children[4].textContent,"Negate");
  e.correct.onclick();
  assert.equal(e.board.children.filter(c=>c.innerHTML.includes("5 of 5")).length,3);
  assert.equal(e.correct.attrs["aria-pressed"],"true");
  e.language.onclick();
  assert.equal(e.items.children[1].children[4].textContent,"取反");
  e.raw.onclick();
  assert.match(e.board.children[1].innerHTML,/全部被剔除/);
});
test("loading invalid data clears the previous plan, then reset restores it",async()=>{
  const e=viewer("zh-CN");
  assert.equal(e.save.disabled,false);
  e.input.files=[{name:"bad.glb",size:4,arrayBuffer:async()=>new ArrayBuffer(4)}];
  await e.input.onchange();
  assert.equal(e.save.disabled,true);
  assert.equal(e.items.children.length,0);
  assert.equal(e.filename.textContent,"bad.glb");
  assert.match(e.message.textContent,/未生成方案/);
  e.reset.onclick();
  assert.equal(e.items.children.length,3);
  assert.equal(e.save.disabled,false);
});

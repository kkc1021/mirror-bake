// SPDX-License-Identifier: Apache-2.0
import {readFileSync,writeFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {join} from "node:path";
import {strict as assert} from "node:assert";

const root=fileURLToPath(new URL("../",import.meta.url));
const read=f=>readFileSync(join(root,f),"utf8").replace(/\r\n/g,"\n");
const fixture=JSON.stringify(JSON.parse(read("examples/mirrors.gltf"))).replaceAll("<","\\u003c");
const scripts=[read("lib/plan.mjs").replace(/^export /gm,""),"const fixture="+fixture+";",read("web/interaction.js")].join("\n");
assert(!/<\/script/i.test(scripts));
const html=read("web/layout.html").replace("/* MODULES */",()=>scripts);
if(process.argv.includes("--check"))assert.equal(read("index.html"),html);
else writeFileSync(join(root,"index.html"),html,"utf8");

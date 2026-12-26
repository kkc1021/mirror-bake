// SPDX-License-Identifier: Apache-2.0
import {readFileSync,statSync} from "node:fs";
import {plan,parseFile,Unsupported} from "./lib/plan.mjs";

function main(args) {
  const [file,flag,scene]=args;
  if (!file || file==="--help" || !(args.length===1 ||
      (args.length===3 && flag==="--scene" && /^(0|[1-9]\d*)$/.test(scene)))) {
    console.error("Usage: node cli.mjs asset.gltf|asset.glb [--scene N]");
    console.error("Read-only plan for static TRIANGLES flattened to identity. Exit 2 means hold or unsupported.");
    return file==="--help"?0:1;
  }
  const info=statSync(file);
  if (!info.isFile() || info.size>256*1024*1024) throw new Unsupported("file-limit","input");
  const report=plan(parseFile(readFileSync(file)),scene===undefined?{}:{scene:Number(scene)});
  console.log(JSON.stringify(report,null,2));
  return report.totals.hold?2:0;
}
try {process.exitCode=main(process.argv.slice(2))}
catch(e) {
  console.error(e instanceof Unsupported ? e.message : (e.code??"Input error"));
  process.exitCode=e instanceof Unsupported?2:1;
}

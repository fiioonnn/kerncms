import test from "node:test";
import assert from "node:assert/strict";
import { zipSync, strToU8 } from "fflate";
import sharp from "sharp";
import { decodePackage } from "../src/server/plugin-package";
import { resolveEndpoints } from "../src/server/plugin-endpoints";

async function pack(changes:Record<string,unknown>={},extra:Record<string,Uint8Array>={}) {
  const img = await sharp({create:{width:10,height:10,channels:3,background:"blue"}}).png().toBuffer();
  const data = {id:"beratung",name:"Beratung",version:"1.0.0",description:"Kurz",details:"Lang",title:"Titel",text:"Text",logo:"logo.png",screenshots:["bilder/1.png"],...changes};
  return Buffer.from(zipSync({"manifest.json":strToU8(JSON.stringify(data)),"logo.png":img,"bilder/1.png":img,...extra}));
}

test("package exposes only the requested content and normalized images",async()=>{
  const {manifest,assets} = await decodePackage(await pack());
  assert.equal(manifest.pages.length,0);
  assert.deepEqual(manifest.scopes,[]);
  assert.equal(manifest.blocks[0].type,"addon-beratung");
  assert.equal((await sharp(assets[1]).metadata()).format,"webp");
  const {manifest:p} = await decodePackage(await pack({pageSlug:"test",bookingEndpoint:"anfragen"}));
  assert.equal(p.pages[0].path,"/test");
  assert.deepEqual(p.scopes,["storage"]);
  assert.equal(resolveEndpoints(p.id,["anfragen"],p.endpoint)[0].method,"POST");
  assert.equal(resolveEndpoints(p.id,["requests"],p.endpoint).length,0);
});

test("rejects reserved IDs, code, unsafe paths and invalid galleries",async()=>{
  for (const change of [{id:"booking"},{id:"../x"},{version:"latest"},{script:"test-kit"},{screenshots:[]},{screenshots:Array(6).fill("logo.png")},{logo:"missing.png"},{pageSlug:"../page"}])
    await assert.rejects(decodePackage(await pack(change)));
  await assert.rejects(decodePackage(await pack({},{"../bad.png":new Uint8Array(2)})));
});

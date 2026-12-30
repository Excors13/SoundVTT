import {test} from "node:test";
import assert from "node:assert/strict";
import {buildCatalog} from "../catalog.js";

const root="modules/soundfxlibrary";
const scan=(browse,extra="")=>buildCatalog(browse,extra,new AbortController().signal);
function filesystem(paths) {
  const dirs=new Map();
  for(const path of paths) {
    const parts=path.split("/");
    for(let i=1;i<parts.length;i++) {
      const parent=parts.slice(0,i).join("/");
      if(!dirs.has(parent)) dirs.set(parent,{dirs:[],files:[]});
      const key=i===parts.length-1?"files":"dirs";
      dirs.get(parent)[key].push(encodeURI(parent+"/"+parts[i]));
    }
  }
  return path=>dirs.get(path);
}
test("pack order, nested folders, decoded labels and natural file numbers", async()=>{
  const {sections,tracks,warnings}=await scan(filesystem([
    root+"/Nature/Loops/Forest Night/forest-night-1.mp3",
    root+"/Combat/Single/Melee Hit/melee-hit-10.mp3",
    root+"/Combat/Single/Melee Hit/melee-hit-2.mp3",
    root+"/Nature/Single/Thunder/thunder-1.mp3",root+"/img/icon.png",
    root+"/Creatures/Animals/Wolf Howl/wolf-howl-1.mp3",
    "My Audio/Дождь/Loops/Гроза 01.ogg","My Audio/стук.wav"
  ]),"My%20Audio/");
  assert.deepEqual(warnings,[]);
  assert.deepEqual(sections.filter(s=>!s.depth).map(s=>s.name),["Combat","Creatures","Nature","Мои звуки"]);
  assert.deepEqual(sections[0].files,[0,1]);
  assert.equal(tracks[0].name,"Удар в ближнем бою 2");
  assert.equal(tracks[2].repeat,false);
  assert.equal(tracks[3].path,root+"/Nature/Loops/Forest%20Night/forest-night-1.mp3");
  assert.equal(tracks[3].repeat,true);
  assert.equal(tracks[4].repeat,false);
  assert.equal(tracks.length,7);
  assert.ok(tracks.some(t=>t.name==="Гроза 01" && t.repeat && t.path.startsWith("My%20Audio/")));
});
test("restrict results to selected folders",async()=>{
  const {tracks,warnings}=await scan(dir=>{
    assert.equal(dir,root);
    return {dirs:["outside",root+"/.."],files:["outside/foo.mp3",root+"/%2e%2e/foo.mp3",root+"/ok.wav"]};
  },"../escape");
  assert.equal(tracks.length,1);
  assert.equal(warnings.length,1);
});
test("closing the panel cancels traversal",async()=>{
  const controller=new AbortController();
  await assert.rejects(buildCatalog(()=>{
    controller.abort();
    return {dirs:[root+"/Nature"],files:[]};
  },"",controller.signal),{name:"AbortError"});
});

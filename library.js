import { LibraryPanel } from "./panel.js";
import { SOURCE, buildCatalog } from "./catalog.js";

const ID = "anbennar-sounds";
const LABEL = "Библиотека звуков";
const TYPE = "AnbennarSound";
const gm = () => game.user?.isGM === true;
const route = path => foundry.utils.getRoute(path);
let catalog, panel, pending, drag;
function close() {
  pending?.abort();
  pending = null;
  drag = null;
  panel?.destroy();
  panel = null;
}
async function load() {
  const token = pending = new AbortController();
  panel.loading();
  drag=null;
  try {
    const picker=foundry.applications.apps.FilePicker.implementation;
    const result=await buildCatalog(dir=>picker.browse("data",dir),
      game.settings.get(ID,"extraFolder"),token.signal);
    if(pending!==token || !gm() || !canvas.ready) return;
    catalog=result;
    panel.populate(catalog);
  } catch(e) {
    if(token.signal.aborted) return;
    console.error(ID,e);
    close();
    ui.notifications.error("Не удалось прочитать папки. Проверьте права на просмотр файлов.");
  } finally { if (pending===token) pending=null; }
}
function open() {
    if(!game.modules.has(SOURCE)) {
      ui.notifications.warn("Установите SoundFx Library и перезапустите Foundry.");
      return;
    }
    panel = new LibraryPanel({
      close, refresh:load, url: track => route(track.path),
      favorites: game.settings.get(ID,"favorites").paths,
      save: paths => game.settings.set(ID,"favorites",{paths}),
      start(event,track) {
        if (!gm() || !canvas.ready || !canvas.scene || !event.dataTransfer) return event.preventDefault();
        drag = {key:foundry.utils.randomID(), track, scene:canvas.scene};
        event.dataTransfer.effectAllowed = "copy";
        event.dataTransfer.setData("text/plain",JSON.stringify({type:TYPE,key:drag.key}));
      },
      end() { drag = null; }
    });
    if(catalog) panel.populate(catalog);
    else void load();
}
function toggle() {
  if (!gm() || !canvas?.ready || !canvas.scene) return false;
  if (panel || pending) close();
  else void open();
  return true;
}
Hooks.once("init", () => {
  game.settings.register(ID,"extraFolder",{
    name:"Мои звуки — папка в Data", scope:"world",config:true,type:String,default:"",
    hint:"Например, SoundVTT. Все вложенные папки появятся в меню. Для повторяющихся записей создайте подпапку Loops. Оставьте поле пустым для работы только с SoundFx Library.",
    onChange:()=>{catalog=null;close()}
  });
  game.settings.register(ID,"favorites",{scope:"client",config:false,type:Object,default:{paths:[]}});
  game.keybindings.register(ID,"toggle",{
    name:LABEL, hint:"Открыть или закрыть библиотеку звуков сцены.",
    restricted:true,editable:[{key:"KeyS",modifiers:["Shift"]}],
    onDown: event => !event.repeat && toggle()
  });
});
Hooks.on("getSceneControlButtons", controls => {
  if (!gm()) return;
  const tools = (controls.sounds ?? Object.values(controls).find(c=>c.layer==="sounds"))?.tools;
  if (tools) tools[ID]={name:ID,title:LABEL,icon:"fa-solid fa-headphones",button:true,
    order:Object.keys(tools).length,visible:true,onChange:toggle};
});
Hooks.on("canvasTearDown", close);
Hooks.on("updateUser", user=>{ if (user.id===game.user.id && !gm()) close(); });

// Validate the local source with the browser's decoder, without playing it.
function checkAudio(path) {
  return new Promise((resolve,reject)=>{
    const audio=new Audio();
    const timeout=setTimeout(()=>finish(false),12000);
    function finish(ok) {
      clearTimeout(timeout);
      audio.onloadedmetadata=audio.onerror=null;
      audio.removeAttribute("src");
      audio.load();
      if(ok) resolve();
      else reject(Error("Недоступен файл "+path));
    }
    audio.preload="metadata";
    audio.onloadedmetadata=()=>finish(true);
    audio.onerror=()=>finish(false);
    audio.src=route(path);
  });
}
async function place(c,scene,track,x,y) {
  const {path,repeat}=track;
  await checkAudio(path);
  if (!gm() || !c.ready || c.scene!==scene) return;
  const distance=Number(scene.grid?.distance)||1;
  const [doc] = await scene.createEmbeddedDocuments("AmbientSound",[{
    name:track.name,path,x:Math.round(x),y:Math.round(y),radius:distance*(repeat?12:5),
    repeat,volume:0.5,walls:true,easing:true,hidden:false
  }]);
  if(!doc) throw Error("Источник не создан");
  if(gm() && c.ready && c.scene===scene) c.sounds?.activate();
}
Hooks.on("dropCanvasData",(c,data)=>{
  if (data?.type!==TYPE) return;
  if (!gm() || !panel || !drag || data.key!==drag.key || !c.ready || c.scene!==drag.scene) return false;
  const {scene,track} = drag;
  drag=null;
  if(!Number.isFinite(data.x) || !Number.isFinite(data.y)) return false;
  if(c.dimensions?.rect && !c.dimensions.rect.contains(data.x,data.y)) return false;
  panel.stop();
  void place(c,scene,track,data.x,data.y).catch(e=>{
    console.error(ID,e);
    ui.notifications.error("Не удалось разместить звук. Проверьте файл и права на изменение сцены.");
  });
  return false;
});

import { LibraryPanel } from "./panel.js";
import { SOURCE, buildCatalog } from "./catalog.js";

const ID = "anbennar-sounds";
const LABEL = "Библиотека звуков";
const gm = () => game.user?.isGM === true;
const route = path => foundry.utils.getRoute(path);
let catalog, panel, pending;
function close() {
  pending?.abort();
  pending = null;
  panel?.destroy();
  panel = null;
}
async function load() {
  const token = pending = new AbortController();
  panel.loading();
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
      start: beginPlacement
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

// Capture the viewed scene and level at mouse-down. No native drop hook is needed.
function beginPlacement(track) {
  const {scene,level}=canvas;
  const levelId=level?.id;
  const source=panel;
  const active=()=>gm() && canvas.ready && scene && canvas.scene===scene &&
    canvas.level?.id===levelId && panel===source;
  if(!active()) return;

  function target({clientX,clientY}) {
    if(!active()) return null;
    // Pointer capture keeps event.target on the row even over the board.
    const hit=document.elementFromPoint(clientX,clientY);
    const board=document.getElementById("board") ?? canvas.app?.canvas ?? canvas.app?.view;
    if(!hit || !board || (hit!==board && !board.contains(hit))) return null;
    const {x,y}=canvas.canvasCoordinatesFromClient({x:clientX,y:clientY});
    if(!Number.isFinite(x) || !Number.isFinite(y)) return null;
    const rect=canvas.dimensions?.rect;
    if(rect?.contains && !rect.contains(x,y)) return null;
    return {x:Math.round(x),y:Math.round(y)};
  }

  async function place(point) {
    if(!active()) return;
    source.stop();
    const {name,path,repeat}=track;
    const distance=Number(scene.grid?.distance)||1;
    const data={...point,name,path,radius:distance*(repeat?12:5),repeat,
      volume:0.5,walls:true,easing:true,hidden:false};
    if(levelId) {
      data.levels=[levelId];
      const elevation=level.clampElevation?.(0);
      if(Number.isFinite(elevation)) data.elevation=elevation;
    }
    // Use the catalog path verbatim. Preview decoding must never block placement.
    const [doc]=await scene.createEmbeddedDocuments("AmbientSound",[data]);
    if(!doc) throw Error("Foundry отклонил создание источника.");
    if(!active()) return;
    source.placed(name);
    try { await canvas.sounds?.activate(); }
    catch(error) {
      console.warn(ID,error);
      ui.notifications.warn("Источник создан. Откройте слой звуков для настройки.");
    }
  }
  return {target,place};
}

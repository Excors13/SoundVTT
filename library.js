import { LibraryPanel } from "./panel.js";

const ID = "anbennar-sounds";
const LABEL = "Библиотека звуков";
const TYPE = "AnbennarSound";
const DEFAULT_ROOT = "https://raw.githubusercontent.com/Excors13/anbennar-sounds/audio-v1/";
const gm = () => game.user?.isGM === true;
const route = path => foundry.utils.getRoute(path);
let catalog, panel, pending, drag;
function root() {
  const path = game.settings.get(ID, "baseUrl").trim() || DEFAULT_ROOT;
  if (!/^https:\/\//i.test(path) && !/^[\w-]+(?:\/[\w.-]+)*\/?$/.test(path))
    throw Error("Проверьте адрес библиотеки в настройках модуля.");
  return path.replace(/\/+$/, "") + "/";
}
function resolve(path) {
  return path.startsWith("https://") ? path : route(path);
}
function close() {
  pending = null;
  drag = null;
  panel?.destroy();
  panel = null;
}
async function open() {
  const token = pending = {};
  try {
    if (!catalog) {
      const response = await fetch(new URL("catalog.json",import.meta.url));
      if (!response.ok) throw Error("Каталог не найден.");
      catalog = await response.json();
    }
    if (pending !== token || !gm() || !canvas.ready) return;
    panel = new LibraryPanel(catalog, {
      close, url: track => resolve(root() + track.path),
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
  } catch (e) {
    console.error(ID,e);
    if (pending===token) ui.notifications.error("Не удалось открыть библиотеку звуков. Проверьте установку модуля.");
  } finally { if (pending===token) pending=null; }
}
function toggle() {
  if (!gm() || !canvas?.ready || !canvas.scene) return false;
  if (panel || pending) close();
  else void open();
  return true;
}
Hooks.once("init", () => {
  game.settings.register(ID,"baseUrl",{
    name:"Папка со звуками", scope:"world",config:true,type:String,default:"",
    hint:"Пустое поле — GitHub. Можно указать HTTPS-адрес с поддержкой CORS или путь к каталогу в Data, например Sound. Уже размещённые источники сохраняют прежние пути.",
    onChange:close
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

// The URL comes exclusively from the installed catalog, never from drag data.
async function place(c,scene,track,x,y) {
  const path = root()+track.path;
  const response = await fetch(resolve(path),{headers:{Range:"bytes=0-3"},signal:AbortSignal.timeout(12000)});
  if (!response.ok || !response.body) throw Error("HTTP "+response.status);
  const reader = response.body.getReader();
  const header = [];
  try {
    while (header.length<4) {
      const {value,done} = await reader.read();
      if(done) break;
      header.push(...value.subarray(0,4-header.length));
    }
  } finally { void reader.cancel().catch(()=>{}); }
  if(String.fromCharCode(...header)!=="OggS") throw Error("Ожидался файл OGG");
  if (!gm() || !c.ready || c.scene!==scene) return;
  const distance=Number(scene.grid?.distance)||1;
  const [doc] = await scene.createEmbeddedDocuments("AmbientSound",[{
    name:track.name,path,x:Math.round(x),y:Math.round(y),radius:distance*(track.stereo?12:5),
    repeat:true,volume:0.5,walls:true,easing:true,hidden:false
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
    ui.notifications.error("Не удалось разместить звук. Проверьте доступ к OGG и адрес папки в настройках модуля.");
  });
  return false;
});

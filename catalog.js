export const SOURCE = "soundfxlibrary";
const root = "modules/" + SOURCE;
// SoundFx Library 1.0.3 packRegistry.js order. Discover new folders at runtime.
const order = ["Combat", "Creatures", "Misc", "Nature", "Tavern", "Town"];
const collator = new Intl.Collator("en", {numeric:true, sensitivity:"base"});
const labels = new Map(Object.entries({
  Combat:"Бой", Creatures:"Существа", Misc:"Разное", Nature:"Природа", Tavern:"Таверна", Town:"Город",
  Animals:"Животные", Monsters:"Монстры", Loops:"Зацикленные", Single:"Одиночные",
  "Fight Yells":"Крики боя", Swordfight:"Бой на мечах", "Swordfight Yells":"Звон мечей и крики",
  "Arrow Fly-By":"Свист стрелы", "Arrow Impact":"Попадание стрелы", "Battle Cry":"Боевой клич",
  "Melee Hit":"Удар в ближнем бою", "Melee Miss":"Промах", "Shield Hit":"Удар по щиту",
  "Spell Impact":"Попадание заклинания", "Spell Impact Lightning":"Удар молнии",
  "Spell Whoosh":"Свист заклинания", "Throw Hit":"Попадание при броске",
  "Bear Groan":"Рёв медведя", "Crow Moo":"Мычание коровы", "Dog Howl":"Вой собаки", Donkey:"Осёл",
  "Horse Gallop":"Галоп лошади", "Horse Whinny":"Ржание лошади", Rooster:"Петух",
  "Wolf Growl":"Рычание волка", "Wolf Howl":"Вой волка", "Angry Noises":"Злобные звуки",
  Growl:"Рычание", Moan:"Стон", Zombie:"Зомби", Fire:"Огонь", "Door Close":"Закрытие двери",
  Impact:"Удар", "Squeaky Door Open":"Скрип двери", "Squeaky Door Open Slow":"Долгий скрип двери",
  "Water Splash":"Всплеск воды", "Forest Day":"Дневной лес", "Forest Night":"Ночной лес",
  Ocean:"Океан", Rain:"Дождь", River:"Река", Stream:"Ручей", "Water Drips":"Капли воды",
  "Water Drips Echo":"Капли воды с эхом", Waterfall:"Водопад", Wind:"Ветер", Thunder:"Гром",
  "Tree Falling":"Падение дерева", Chatter:"Гул разговоров", Blacksmith:"Кузница", Market:"Рынок"
}));

function decode(path) {
  try { return decodeURIComponent(path); } catch { return path; }
}
function safe(path) {
  return !/[\\:?#\x00-\x1f]/.test(path) && path.split("/").every(p=>p && !p.startsWith("."));
}
function children(paths, parent) {
  const prefix=parent+"/";
  return [...new Set(paths.map(p=>decode(p).replace(/\/$/,"")).filter(p=>
    safe(p) && p.startsWith(prefix) && !p.slice(prefix.length).includes("/")))];
}

async function scan(base, browse, signal) {
  const queue=[base];
  const paths=[], failures=[];
  while (queue.length) {
    signal.throwIfAborted();
    const batch=queue.splice(0,4);
    await Promise.all(batch.map(async dir=>{
      try {
        const {dirs,files}=await browse(dir);
        queue.push(...children(dirs,dir));
        paths.push(...children(files,dir).filter(p=>/\.(mp3|ogg|flac|wav|webm|m4a|opus|aac)$/i.test(p)));
      } catch (error) {
        console.warn("SoundVTT", dir, error);
        failures.push(dir);
      }
    }));
  }
  signal.throwIfAborted();
  return {paths,failures};
}

export async function buildCatalog(browse, extra, signal) {
  const tracks=[], sections=[], warnings=[];
  async function addSource(base, custom) {
    const {paths,failures}=await scan(base,browse,signal);
    if(failures.length) warnings.push("Нет доступа к папке "+failures[0]+(failures.length>1?" и другим":"")+".");
    else if(!paths.length) warnings.push("В папке "+base+" нет аудиофайлов.");
    const folders=new Map();
    function rank(p) {
      const i=order.indexOf(p.slice(base.length+1).split("/")[0]);
      return i<0?order.length:i;
    }
    paths.sort((a,b)=>{
      if(!custom && rank(a)!==rank(b)) return rank(a)-rank(b);
      const left=a.split("/"), right=b.split("/");
      for(let i=0;i<Math.min(left.length,right.length);i++) {
        const diff=collator.compare(left[i],right[i]);
        if(diff) return diff;
      }
      return left.length-right.length;
    });
    for (const path of paths) {
      const parts=path.slice(base.length+1).split("/");
      const file=parts.pop().replace(/\.[^.]+$/,"");
      const names=custom?["Мои звуки",...parts]:parts.length?parts:["SoundFx Library"];
      const index=tracks.length;
      let parent=null;
      for (let depth=0;depth<names.length;depth++) {
        const key=names.slice(0,depth+1).join("/");
        if(!folders.has(key)) {
          folders.set(key,sections.length);
          sections.push({name:names[depth],depth,parent,files:[]});
        }
        parent=folders.get(key);
        sections[parent].files.push(index);
      }
      const translated=!custom && labels.get(parts.at(-1));
      const number=file.match(/\d+$/)?.[0];
      const name=translated?[translated,number].filter(Boolean).join(" "):file.replace(/[_-]+/g," ");
      const repeat=parts.findLast(p=>/^(loops|single)$/i.test(p))?.toLowerCase()==="loops";
      tracks.push({path:path.split("/").map(encodeURIComponent).join("/"),name,repeat,
        group:names.join(" / "),keywords:[file,...(custom?[]:parts.map(p=>labels.get(p)))].join(" ")});
    }
  }
  await addSource(root,false);
  if(extra) {
    const base=decode(extra.trim().replace(/\/+$/,""));
    if(!safe(base) || base==="modules" || base===root || base.startsWith(root+"/"))
      warnings.push("Укажите отдельную папку в Data, например SoundVTT.");
    else await addSource(base,true);
  }
  return {tracks,sections,warnings};
}

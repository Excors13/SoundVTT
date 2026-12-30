const norm = text => text.toLowerCase().replaceAll("ё","е");
const time = n => Math.floor(n/60)+":"+String(Math.floor(n%60)).padStart(2,"0");
const mark = (el,value) => el.setAttribute("aria-pressed", String(value));
function button(text,label,action) {
  const b=document.createElement("button");
  b.type="button"; b.title=label; b.ariaLabel=label; b.textContent=text; b.onclick=action;
  return b;
}
const template = `
<header>
  <svg aria-hidden="true" viewBox="0 0 34 32" width="32" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M2 14v4m5-9v14m5-20v26m5-18v10m5-15v20m5-16v12m5-8v4"/></svg>
  <div><small>ВЕТРА СУДЬБЫ</small><strong>Библиотека звуков</strong></div>
  <button class="refresh" title="Обновить список файлов">↻ Обновить</button>
  <button class="close" title="Закрыть" aria-label="Закрыть">×</button>
</header>
<div class="search"><input type="search" aria-label="Поиск по всем разделам" placeholder="Поиск по всем разделам" autocomplete="off">
  <div class="filters"><button data-mode="all">Все</button><button data-mode="bg">Зацикленные</button><button data-mode="fx">Одиночные</button></div>
</div>
<main><nav aria-label="Разделы"></nav><section><h2></h2><div class="warning" role="status" hidden></div><div class="list"></div></section></main>
<footer>
  <button class="stop" aria-label="Остановить" title="Остановить">■</button>
  <div class="current"><b role="status"></b><input type="range" class="seek" min="0" max="1" step="0.1" value="0" aria-label="Позиция"></div>
  <output>0:00</output>
  <label>Только мастер<input type="range" class="volume" min="0" max="1" step="0.01" value="0.45" aria-label="Громкость предпрослушивания"></label>
</footer>`;

export class LibraryPanel {
  constructor(actions) {
    this.actions=actions;
    this.fav=new Set(actions.favorites);
    this.mode="all"; this.category=-1;
    const host=this.host=document.createElement("div");
    host.id="anbennar-sounds-window";
    host.setAttribute("role","dialog");
    host.ariaLabel="Библиотека звуков";
    const shadow=host.attachShadow({mode:"open"});
    shadow.innerHTML=template;
    const css=document.createElement("link");
    css.rel="stylesheet"; css.href=new URL("panel.css",import.meta.url).href;
    shadow.prepend(css);
    const $=this.$=sel=>shadow.querySelector(sel);
    $("button.close").onclick=actions.close;
    $(".refresh").onclick=actions.refresh;
    $(".stop").onclick=()=>this.stop();
    $(".volume").oninput=e=>{if(this.audio)this.audio.volume=Number(e.target.value)};
    $(".seek").oninput=e=>{if(this.audio?.readyState)this.audio.currentTime=Number(e.target.value)};
    $(".search input").oninput=()=>this.draw();
    for(const b of $(".filters").children) b.onclick=()=>{this.mode=b.dataset.mode;this.draw()};
    shadow.addEventListener("keydown",e=>{
      if(e.key==="Escape") {e.preventDefault();actions.close()}
      if(e.target.matches("input")||e.key==="Escape"||e.key===" ")e.stopPropagation();
    });
    this.initPosition($("header"));
    document.body.append(host);
    this.stop();
  }
  loading() {
    this.cancelDrag?.();
    this.stop();
    this.tracks=null;
    this.$(".refresh").disabled=true;
    this.$("nav").replaceChildren();
    this.$(".list").replaceChildren();
    this.$(".warning").hidden=true;
    this.$("h2").textContent="Читаю папки со звуками…";
  }
  populate({sections,tracks,warnings}) {
    const $=this.$;
    this.sections=sections;
    this.tracks=tracks;
    this.category=-1;
    this.ids=tracks.map((_,i)=>i);
    this.index=tracks.map(t=>norm([t.name,t.keywords,t.group].join(" ")));
    $(".refresh").disabled=false;
    $(".warning").hidden=!warnings.length;
    $(".warning").textContent=warnings.join(" ");
    const parents=new Set(sections.map(s=>s.parent));
    const add=(name,idx,n,depth=0)=>{
      const b=button(name,name,()=>{
        this.category=this.category===idx && parents.has(idx)?sections[idx].parent??-1:idx;
        $(".search input").value="";
        this.draw();
      });
      b.dataset.id=idx;
      b.style.paddingLeft=9+Math.min(4,depth)*13+"px";
      if(parents.has(idx)) b.classList.add("folder");
      b.append(document.createElement("span")); b.lastChild.textContent=n;
      $("nav").append(b);
    };
    add("Все звуки",-1,tracks.length);add("★ Избранное",-2,0);
    sections.forEach((s,i)=>add(s.name,i,s.files.length,s.depth));
    this.draw();
  }
  initPosition(handle) {
    const host=this.host;
    let offset;
    const move=(x,y)=>{
      host.style.left=Math.max(0,Math.min(x,innerWidth-host.offsetWidth))+"px";
      host.style.top=Math.max(0,Math.min(y,innerHeight-host.offsetHeight))+"px";
    };
    handle.onpointerdown=e=>{
      if(e.button!==0 || e.target.closest("button"))return;
      offset=[e.clientX-host.offsetLeft,e.clientY-host.offsetTop];
      handle.setPointerCapture(e.pointerId);
    };
    handle.onpointermove=e=>{if(handle.hasPointerCapture(e.pointerId))move(e.clientX-offset[0],e.clientY-offset[1])};
    this.fit=()=>move(host.offsetLeft,host.offsetTop);
    window.addEventListener("resize",this.fit);
  }
  startDrag(event,track) {
    if(event.button!==0 || !event.isPrimary || this.cancelDrag) return;
    const placement=this.actions.start(track);
    if(!placement) return;
    const row=event.currentTarget;
    const pointer=event.pointerId;
    const listeners=new AbortController();
    const options={capture:true,signal:listeners.signal};
    let badge;
    const cancel=this.cancelDrag=()=>{
      listeners.abort();
      this.cancelDrag=null;
      badge?.remove();
      row.classList.remove("dragging");
      if(row.hasPointerCapture(pointer)) row.releasePointerCapture(pointer);
    };
    const fail=error=>{
      console.error("SoundVTT",error);
      ui.notifications.error("Не удалось создать источник звука. "+error.message);
    };
    const moved=e=>Math.hypot(e.clientX-event.clientX,e.clientY-event.clientY)>=5;
    window.addEventListener("pointermove",e=>{
      if(e.pointerId!==pointer) return;
      if(!(e.buttons&1)) return cancel();
      if(!badge && !moved(e)) return;
      e.stopPropagation();
      try {
        if(!badge) {
          // Delay capture until movement so normal play and favourite clicks still work.
          row.setPointerCapture(pointer);
          row.classList.add("dragging");
          badge=document.createElement("div");
          badge.id="anbennar-sounds-drag";
          badge.style.cssText="position:fixed;pointer-events:none;z-index:2147483647;max-width:260px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;padding:7px 12px;border-radius:6px;border:1px solid currentColor;background:#191c20;font:600 14px/1.3 sans-serif;box-shadow:0 3px 14px #0008";
          document.body.append(badge);
        }
        const valid=placement.target(e);
        badge.textContent=(valid?"＋ ":"↗ На карту · ")+track.name;
        badge.style.color=valid?"#97e4c5":"#efca8b";
        badge.style.left=Math.max(0,Math.min(innerWidth-badge.offsetWidth-5,e.clientX+16))+"px";
        badge.style.top=(e.clientY>50?e.clientY-45:e.clientY+16)+"px";
      } catch(error) { cancel();fail(error); }
    },options);
    window.addEventListener("pointerup",e=>{
      if(e.pointerId!==pointer) return;
      if(!badge && !moved(e)) return cancel();
      e.preventDefault();
      e.stopPropagation();
      cancel();
      try {
        const point=placement.target(e);
        if(point) void placement.place(point).catch(fail);
        else ui.notifications.warn("Отпустите ЛКМ над картой, вне окон и панелей.");
      } catch(error) { fail(error); }
    },options);
    const interrupted=e=>{if(e.pointerId===pointer)cancel()};
    window.addEventListener("pointercancel",interrupted,options);
    row.addEventListener("lostpointercapture",interrupted,options);
    window.addEventListener("blur",cancel,{signal:listeners.signal});
    window.addEventListener("keydown",e=>{
      if(e.key!=="Escape")return;
      e.preventDefault();e.stopPropagation();cancel();
    },options);
  }
  placed(name) {
    if(!this.audio) this.$(".current b").textContent="Источник создан · "+name;
  }
  draw() {
    this.cancelDrag?.();
    if(!this.tracks) return;
    const $=this.$;
    const query=norm($(".search input").value.trim());
    const words=query.split(/\s+/);
    const cat=query?-1:this.category;
    const section=this.sections[cat];
    const ids=(section?.files??this.ids).filter(i=>
      (cat!==-2 || this.fav.has(this.tracks[i].path)) &&
      (this.mode==="all" || this.tracks[i].repeat===(this.mode==="bg")) &&
      words.every(w=>this.index[i].includes(w)));
    const branch=new Set();
    for(let i=this.category;i!=null && i>=0;i=this.sections[i].parent) branch.add(i);
    for(const b of $("nav").children) {
      const i=Number(b.dataset.id);
      const parent=this.sections[i]?.parent;
      b.hidden=parent!=null && !branch.has(parent);
      mark(b,i===cat);
      if(b.classList.contains("folder")) b.setAttribute("aria-expanded",String(branch.has(i)));
    }
    for(const b of $(".filters").children) mark(b,b.dataset.mode===this.mode);
    const favorites=$("nav").children[1].lastChild;
    favorites.textContent=this.tracks.filter(t=>this.fav.has(t.path)).length;
    $("h2").textContent=(query?"Результаты":section?.name??(cat===-2?"Избранное":"Все звуки"))+" · "+ids.length;
    const list=$(".list");list.replaceChildren();list.scrollTop=0;
    if(!ids.length) {
      const p=document.createElement("p");
      if(!this.tracks.length) p.textContent="Проверьте установку SoundFx Library и нажмите «Обновить».";
      else if(cat===-2 && favorites.textContent==="0") p.textContent="Нажмите звезду рядом со звуком, чтобы сохранить его здесь.";
      else p.textContent="Нет совпадений. Попробуйте другой запрос или фильтр.";
      list.append(p);return;
    }
    const frag=document.createDocumentFragment();
    for(const i of ids) {
      const t=this.tracks[i],row=document.createElement("article");
      row.dataset.i=i;
      row.title=[t.name,decodeURIComponent(t.path),"Зажмите ЛКМ и перетащите на карту"].join("\n");
      row.onpointerdown=e=>this.startDrag(e,t);
      const play=button("▶","Прослушать · "+t.name,()=>this.play(i));
      play.className="play";
      const desc=document.createElement("div");
      const title=document.createElement("b");title.textContent=t.name;
      const info=document.createElement("span");
      info.textContent=t.group;
      desc.append(title,info);
      const duration=document.createElement("time");
      duration.textContent=t.seconds!=null?time(t.seconds):t.repeat?"↻":"1×";
      duration.title=t.repeat?"С повтором":"Один раз";
      const star=button("★","Избранное · "+t.name,()=>{
        if(this.fav.has(t.path))this.fav.delete(t.path);else this.fav.add(t.path);
        mark(star,this.fav.has(t.path));
        favorites.textContent=Number(favorites.textContent)+(this.fav.has(t.path)?1:-1);
        if(cat===-2)this.draw();
        void this.actions.save([...this.fav]).catch(()=>ui.notifications.warn("Не удалось сохранить избранное."));
      });
      star.className="star";mark(star,this.fav.has(t.path));
      row.append(play,desc,duration,star);frag.append(row);
    }
    list.append(frag);this.highlight();
  }
  highlight() {
    const old=this.$("article.active");
    if(old){old.classList.remove("active");old.firstChild.textContent="▶"}
    if(this.current==null)return;
    const row=this.$('article[data-i="'+this.current+'"]');
    if(row){row.classList.add("active");row.firstChild.textContent="■"}
  }
  play(i) {
    const same=this.current===i;
    this.stop();
    if(same)return;
    const t=this.tracks[i], $=this.$;
    const a=this.audio=new Audio();
    this.current=i; this.highlight();
    a.loop=t.repeat;a.volume=Number($(".volume").value);
    a.crossOrigin="anonymous";
    $(".current b").textContent=t.name;
    $(".stop").disabled=false;
    $(".seek").disabled=true;
    a.onloadedmetadata=()=>{
      if(this.audio!==a || !Number.isFinite(a.duration)) return;
      t.seconds=a.duration;
      $(".seek").max=t.seconds;
      $(".seek").disabled=false;
      const duration=$('article[data-i="'+i+'"] time');
      if(duration) duration.textContent=time(t.seconds);
    };
    a.onended=()=>{if(this.audio===a)this.stop()};
    a.ontimeupdate=()=>{
      if(this.audio!==a)return;
      $(".seek").value=a.currentTime;$("output").textContent=time(a.currentTime);
    };
    const fail=()=>{
      if(this.audio!==a)return;
      this.stop();$(".current b").textContent="Звук недоступен. Проверьте файл.";
    };
    a.onerror=fail;
    try{a.src=this.actions.url(t);a.play().catch(fail)}catch{fail()}
  }
  stop() {
    const a=this.audio;
    this.audio=null;this.current=null;
    if(a){a.onerror=a.ontimeupdate=a.onloadedmetadata=a.onended=null;a.pause();a.removeAttribute("src");a.load()}
    this.$(".current b").textContent="Зажмите ЛКМ и перетащите звук на карту";
    this.$(".stop").disabled=true;
    this.$(".seek").disabled=true;
    this.$(".seek").value=0;
    this.$("output").textContent="0:00";this.highlight();
  }
  destroy() {
    this.cancelDrag?.();
    window.removeEventListener("resize",this.fit);
    this.stop();this.host.remove();
  }
}

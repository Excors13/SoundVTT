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
  <button class="close" title="Закрыть" aria-label="Закрыть">×</button>
</header>
<div class="search"><input type="search" aria-label="Поиск по всем разделам" placeholder="Поиск по всем разделам" autocomplete="off">
  <div class="filters"><button data-mode="all">Все</button><button data-mode="bg">Фоны</button><button data-mode="fx">Источники</button></div>
</div>
<main><nav aria-label="Разделы"></nav><section><h2></h2><div class="list"></div></section></main>
<footer>
  <button class="stop" aria-label="Остановить" title="Остановить">■</button>
  <div class="current"><b role="status"></b><input type="range" class="seek" min="0" max="1" step="0.1" value="0" aria-label="Позиция"></div>
  <output>0:00</output>
  <label>Только мастер<input type="range" class="volume" min="0" max="1" step="0.01" value="0.45" aria-label="Громкость предпрослушивания"></label>
</footer>`;

export class LibraryPanel {
  constructor({sections,tracks},actions) {
    this.actions=actions;
    this.sections=sections;
    this.tracks=tracks;
    this.fav=new Set(actions.favorites);
    this.mode="all"; this.category=0;
    this.ids=tracks.map((_,i)=>i);
    this.index=tracks.map(t=>norm([t.name,t.desc,t.group,t.path].join(" ")));
    sections.forEach(s=>s.files.forEach(i=>this.index[i]+=" "+norm(s.name)));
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
    $(".stop").onclick=()=>this.stop();
    $(".volume").oninput=e=>{if(this.audio)this.audio.volume=Number(e.target.value)};
    $(".seek").oninput=e=>{if(this.audio?.readyState)this.audio.currentTime=Number(e.target.value)};
    $(".search input").oninput=()=>this.draw();
    for(const b of $(".filters").children) b.onclick=()=>{this.mode=b.dataset.mode;this.draw()};
    const add=(name,idx,n)=>{
      const b=button(name,name,()=>{
        this.category=idx;$(".search input").value="";this.draw();
      });
      b.dataset.id=idx;b.append(document.createElement("span")); b.lastChild.textContent=n;
      $("nav").append(b);
    };
    add("Все звуки",-1,tracks.length);add("★ Избранное",-2,this.fav.size);
    sections.forEach((s,i)=>add(s.name,i,s.files.length));
    shadow.addEventListener("keydown",e=>{
      if(e.key==="Escape") {e.preventDefault();actions.close()}
      if(e.target.matches("input")||e.key==="Escape"||e.key===" ")e.stopPropagation();
    });
    this.initPosition($("header"));
    document.body.append(host);
    this.draw();
    this.stop();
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
  draw() {
    const $=this.$;
    const query=norm($(".search input").value.trim());
    const words=query.split(/\s+/);
    const cat=query?-1:this.category;
    const section=this.sections[cat];
    const ids=(section?.files??this.ids).filter(i=>
      (cat!==-2 || this.fav.has(this.tracks[i].path)) &&
      (this.mode==="all" || this.tracks[i].stereo===(this.mode==="bg")) &&
      words.every(w=>this.index[i].includes(w)));
    for(const b of $("nav").children) mark(b,Number(b.dataset.id)===cat);
    for(const b of $(".filters").children) mark(b,b.dataset.mode===this.mode);
    $("nav").children[1].lastChild.textContent=this.fav.size;
    $("h2").textContent=(query?"Результаты":section?.name??(cat===-2?"Избранное":"Все звуки"))+" · "+ids.length;
    const list=$(".list");list.replaceChildren();list.scrollTop=0;
    if(!ids.length) {
      const p=document.createElement("p");
      p.textContent=cat===-2 && !this.fav.size?"Нажмите звезду рядом со звуком, чтобы сохранить его здесь.":"Нет совпадений. Попробуйте другой запрос или фильтр.";
      list.append(p);return;
    }
    const frag=document.createDocumentFragment();
    for(const i of ids) {
      const t=this.tracks[i],row=document.createElement("article");
      row.draggable=true;row.dataset.i=i;
      row.title=[t.name,t.desc,"Перетащите на сцену"].filter(Boolean).join("\n");
      row.ondragstart=e=>this.actions.start(e,t);
      row.ondragend=this.actions.end;
      const play=button("▶","Прослушать · "+t.name,()=>this.play(i));
      play.className="play";
      const desc=document.createElement("div");
      const title=document.createElement("b");title.textContent=t.name;
      const info=document.createElement("span");
      const source=t.path.startsWith("Shared/Workshops/")?"Мастерские":
        this.sections[parseInt(t.path,10)-1]?.name;
      const hint=t.desc || (t.group==="Готовые фоны"?"":t.group);
      info.textContent=[t.stereo?"Фон":"Источник",cat<0?source:"",hint].filter(Boolean).join(" · ");
      desc.append(title,info);
      const duration=document.createElement("time");duration.textContent=time(t.seconds);
      const star=button("★","Избранное · "+t.name,()=>{
        if(this.fav.has(t.path))this.fav.delete(t.path);else this.fav.add(t.path);
        mark(star,this.fav.has(t.path));
        $("nav").children[1].lastChild.textContent=this.fav.size;
        if(cat===-2)row.remove();
        if(!list.children.length)this.draw();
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
    a.loop=true;a.volume=Number($(".volume").value);
    a.crossOrigin="anonymous";
    $(".current b").textContent=t.name;
    $(".stop").disabled=false;
    $(".seek").max=t.seconds;
    a.ontimeupdate=()=>{
      if(this.audio!==a)return;
      $(".seek").value=a.currentTime;$("output").textContent=time(a.currentTime);
    };
    const fail=()=>{
      if(this.audio!==a)return;
      this.stop();$(".current b").textContent="Звук недоступен. Проверьте адрес аудио.";
    };
    a.onerror=fail;
    try{a.src=this.actions.url(t);a.play().catch(fail)}catch{fail()}
  }
  stop() {
    const a=this.audio;
    this.audio=null;this.current=null;
    if(a){a.onerror=a.ontimeupdate=null;a.pause();a.removeAttribute("src");a.load()}
    this.$(".current b").textContent="Перетащите звук на сцену";
    this.$(".stop").disabled=true;
    this.$(".seek").value=0;
    this.$("output").textContent="0:00";this.highlight();
  }
  destroy() {
    window.removeEventListener("resize",this.fit);
    this.stop();this.host.remove();
  }
}

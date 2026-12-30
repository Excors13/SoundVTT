const {chromium}=require("playwright");
const assert=require("node:assert/strict");

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.BROWSER_PATH,headless:true});
  try {
    const page=await browser.newPage({viewport:{width:1280,height:840}});
    page.setDefaultTimeout(3000);
    const errors=[];
    page.on("pageerror",error=>errors.push(error.message));
    let requests=0;
    await page.route("**/*",route=>{
      const file=new URL(route.request().url()).pathname.slice(1);
      if(!file) return route.fulfill({contentType:"text/html",body:
        '<body style="margin:0;background:#222"><canvas id="board" width="1280" height="840"></canvas><aside style="position:fixed;right:0;top:0;width:150px;height:100%"></aside></body>'});
      if(!["library.js","panel.js","catalog.js","panel.css"].includes(file)){
        requests++;
        return route.abort();
      }
      return route.fulfill({path:file,contentType:file.endsWith(".js")?"application/javascript":"text/css"});
    });
    await page.goto("https://example.test/");
    await page.evaluate(async()=>{
      const root="modules/soundfxlibrary";
      const paths=[root,root+"/Nature",root+"/Nature/Loops",root+"/Nature/Loops/Forest Day"];
      const picker={browse:async(_,path)=>{
        const i=paths.indexOf(path);
        if(i<0) throw Error(path);
        return i<3?{dirs:[encodeURI(paths[i+1])],files:[]}:
          {dirs:[],files:[encodeURI(path+"/forest-day-1.mp3")]};
      }};
      Object.assign(window,{
        events:{},settings:{},created:[],messages:[],activated:0,nativeDrags:0,
        Hooks:{on:(n,fn)=>events[n]=fn,once:(n,fn)=>events[n]=fn},
        game:{user:{id:"gm",isGM:true},modules:new Map([["soundfxlibrary",{}]]),
          settings:{register:(_,k,o)=>settings[k]=o.default,get:(_,k)=>settings[k],set:async(_,k,v)=>settings[k]=v},
          keybindings:{register:(_,k,v)=>window.toggle=()=>v.onDown({})}},
        foundry:{applications:{apps:{FilePicker:{implementation:picker}}},utils:{getRoute:p=>p}},
        ui:{notifications:{error:t=>messages.push(t),warn:t=>messages.push(t)}},
        canvas:{
          ready:true,app:{view:document.querySelector("#board")},
          canvasCoordinatesFromClient:({x,y})=>({x:(x+101)/2,y:(y-41)/2}),
          dimensions:{rect:{contains:(x,y)=>x>=0 && y>=0 && x<600 && y<400}},
          level:{id:"level1",clampElevation:()=>20},
          scene:{grid:{distance:5},createEmbeddedDocuments:async(kind,[data])=>{
            if(window.deny) throw Error("Нет доступа");
            created.push({kind,...data});
            return [data];
          }},
          sounds:{activate:()=>activated++}
        }
      });
      // Deliberately disable native HTML drops and do not simulate dropCanvasData.
      window.addEventListener("dragstart",e=>{nativeDrags++;e.preventDefault()},true);
      await import("/library.js");
      events.init();
      toggle();
    });
    const row=page.locator("article").first();
    await row.waitFor();
    const drag=async(selector="b",x=985,y=321)=>{
      const box=await row.locator(selector).boundingBox();
      await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
      await page.mouse.down();
      await page.mouse.move(x,y,{steps:10});
    };
    const up=async()=>{
      await page.mouse.up();
      assert.equal(await page.locator("#anbennar-sounds-drag").count(),0);
    };
    const count=()=>page.evaluate(()=>created.length);
    await row.locator("b").click();
    await row.locator(".star").click();
    assert.equal(await count(),0);
    assert.equal(await row.locator(".star").getAttribute("aria-pressed"),"true");
    await drag();
    assert.match(await page.locator("#anbennar-sounds-drag").textContent(),/^＋ Дневной лес 1/);
    assert.equal(await count(),0);
    await up();
    assert.deepEqual(await page.evaluate(()=>created),[{
      kind:"AmbientSound",name:"Дневной лес 1",path:"modules/soundfxlibrary/Nature/Loops/Forest%20Day/forest-day-1.mp3",
      x:543,y:140,levels:["level1"],elevation:20,radius:60,repeat:true,volume:0.5,walls:true,easing:true,hidden:false
    }]);
    assert.match(await page.locator(".current b").textContent(),/Источник создан/);
    await drag(".play");await up();
    assert.equal(await count(),2);
    assert.equal(requests,0);
    await drag("b",1140,321);await up(); // sidebar, inside scene bounds
    await drag("b",985,20);await up(); // outside scene
    await drag("b",400,415);await up(); // panel
    await drag();await page.keyboard.press("Escape");await up();
    await drag();await page.evaluate(()=>canvas.level.id="level2");await up();
    await drag();await page.evaluate(()=>events.canvasTearDown());await up();
    assert.equal(await count(),2);
    await page.evaluate(()=>{window.deny=true;toggle()});
    await row.waitFor();
    await drag();await up();
    assert.match(await page.evaluate(()=>messages.at(-1)),/Нет доступа/);
    await page.evaluate(()=>{window.deny=false});
    await drag();await page.evaluate(()=>{game.user.isGM=false;events.updateUser(game.user)});await up();
    assert.deepEqual(await page.evaluate(()=>[created.length,activated,nativeDrags]),[2,2,0]);
    assert.deepEqual(errors,[]);
    console.log("PASS pointer placement, attached audio, transformed coordinates, levels, cancellation and errors");
  } finally {await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});

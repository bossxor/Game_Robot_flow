// Optional local browser test for web preview attempt replacement (not Android).
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const base=process.env.ROBO_TEST_BASE || fileURLToPath(new URL("../",import.meta.url));
const tiny={levelId:1,name:"합성 작업",difficulty:0,theme:0,autoFinish:false,board:{width:3,height:3},
 slotCount:2,revealDepth:5,reward:50,powerRobotChance:0,megaRobot:{requiredGauge:100,blockCount:2},
 blocks:[{x:0,y:0,color:"red"}],containers:[{id:1,color:"red",robotCount:1,depth:0,lane:0}]};
let levelRequests=0, releaseRestart;
const mime={html:"text/html",js:"text/javascript",css:"text/css",json:"application/json",svg:"image/svg+xml",png:"image/png"};
const server=createServer(async(req,res)=>{
 const p=new URL(req.url,"http://127.0.0.1").pathname.slice(1)||"index.html";
 if(!/^(?:[\w.-]+\/)*[\w.-]+$/.test(p)||p.split("/").includes(".."))return res.writeHead(400).end();
 if(p==="public/construction-levels/level-01.json"){
  if(++levelRequests===2)await new Promise(resolve=>{releaseRestart=resolve;});
  return res.writeHead(200,{"Content-Type":"application/json","Cache-Control":"no-store"}).end(JSON.stringify(tiny));
 }
 try {const b=await readFile(join(base,p));res.writeHead(200,{"Content-Type":mime[p.split(".").pop()]||"application/octet-stream","Cache-Control":"no-store"}).end(b);}catch{res.writeHead(404).end()}
});
const browser=await chromium.launch(process.env.CHROMIUM_BIN?{executablePath:process.env.CHROMIUM_BIN,args:["--no-sandbox","--disable-dev-shm-usage"]}:{});
try{
 await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
 const url="http://127.0.0.1:"+server.address().port;
 for(const width of [320,1440]){
  levelRequests=0;releaseRestart=undefined;
  const context=await browser.newContext({viewport:{width,height:width===320?568:900},reducedMotion:"reduce"});
  const p=await context.newPage();
  await p.clock.install();
  const pageErrors=[];p.on("pageerror",e=>pageErrors.push(e.message));
  await p.goto(url);
  await p.getByRole("button",{name:"플레이",exact:true}).click();
  await p.getByRole("button",{name:/레드 컨테이너/}).waitFor();
  const record=()=>p.evaluate(()=>JSON.parse(localStorage.getItem("robot-flow.save.v2")));
  assert.equal((await record()).highestUnlockedLevel,1);
  // These are the visible UI actions, sequenced between animation frames to
  // isolate the short path a quick pause/restart would take.
  await p.evaluate(()=>{
    document.querySelector('#queue button[data-action="container"]').click();
    document.querySelector('[data-action="pause"]').click();
  });
  await p.getByRole("button",{name:"다시 시작"}).click();
  for(let i=0;i<20&&!releaseRestart;i++)await new Promise(r=>setTimeout(r,50));
  assert.equal(typeof releaseRestart,"function");
  await p.clock.runFor(4600);
  const observed=await record();
  const loading=await p.getByText("로봇을 준비하고 있어요…",{exact:true}).count();
  const oldWin=await p.getByRole("dialog",{name:"작업 완료"}).count();
  releaseRestart();releaseRestart=undefined;
  await p.getByRole("heading",{name:"Level 1"}).waitFor();
  console.log(width, {loading,oldWin,unlocked:observed.highestUnlockedLevel,coins:observed.coins,pageErrors});
  assert.equal(observed.highestUnlockedLevel,1,"abandoned attempt must not unlock the next level while restart loads");
  assert.equal(observed.coins,300,"abandoned attempt must not award coins");
  assert.equal(oldWin,0,"old completion must not cover loading or restarted board");
  await p.getByRole("button",{name:/레드 컨테이너/}).click();
  await p.clock.runFor(4600);
  assert.equal((await record()).highestUnlockedLevel,2,"a legitimately completed fresh attempt still unlocks");
  assert.equal((await record()).coins,350,"a legitimately completed fresh attempt awards once");
  assert.deepEqual(pageErrors,[]);
  await context.close();
 }
}finally{if(releaseRestart)releaseRestart();await browser.close();server.close()}

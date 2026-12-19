import {Game,COLORS,PALETTE,COLOR_NAMES} from './engine.js';
import {loadSave,storeSave,recordWin,nextSpeed,claimDaily} from './storage.js';
import {TOTAL_LEVELS,FINISH_SPEED} from './config.js';
import {AudioSystem} from './audio.js';
import {containerLinks,splitLink} from './container-links.js';
import {ConstructionRenderer} from './construction-renderer.js';
const warning=document.querySelector('#storage-warning');
let readable=true;
const app=document.querySelector('#app'),save=loadSave(undefined,()=>{readable=false;warning.hidden=false;}),audio=new AudioSystem(save.settings);
const keys=['extraSlot','colorClear','shuffle','pullOut'],names=['작업 공간 추가','컬러 제거','셔플','꺼내기'];
let game,renderer,speed=save.gameSpeed||1,mode=null,page=0,last=performance.now(),uiTime=0,token=0,secret=[];
const flights=new Map(),seenActive=new Set();
function clearFlights(){for(const f of flights.values()){f.animation?.cancel();f.clone.remove();}flights.clear();seenActive.clear();}
function finishFlight(id){const f=flights.get(id);if(!f)return;f.clone.remove();flights.delete(id);document.querySelector(`#active [data-id="${id}"]`)?.classList.remove('flight-hidden');drawContainerLinks();}
function flyContainer(c,slot,source){
 if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
 const controls=document.querySelector('.controls'),bounds=controls.getBoundingClientRect(),target=document.querySelectorAll('#active .position')[slot].getBoundingClientRect();
 const clone=source?source.cloneNode(true):document.createElement('div');
 if(!source){clone.className='card';clone.textContent=c.remaining;clone.style.setProperty('--color',QUEUE_COLORS[c.color]);clone.dataset.digits=String(c.remaining).length;}
 const origin=source?source.getBoundingClientRect():{left:bounds.left+(controls.clientWidth-(4*target.width+3*(target.width/4)))/2+c.lane*(target.width+(target.width/4)),top:bounds.top+72*bounds.width/384};
 clone.removeAttribute('data-id');clone.removeAttribute('data-action');clone.setAttribute('aria-hidden','true');clone.disabled=true;clone.classList.remove('rear','linked','risky','flight-hidden');clone.classList.add('container-rocket');
 clone.style.left=`${target.left-bounds.left}px`;clone.style.top=`${target.top-bounds.top}px`;clone.style.width=`${target.width}px`;clone.style.height=`${target.width}px`;
 let layer=controls.querySelector('.container-flight-layer');if(!layer){layer=document.createElement('div');layer.className='container-flight-layer';layer.setAttribute('aria-hidden','true');controls.append(layer);}layer.append(clone);
 const dx=origin.left-target.left,dy=origin.top-target.top,tilt=Math.sign(-dx)*10;
 const transform=(x,y,r,sx=1,sy=1)=>`translate(${x}px,${y}px) rotate(${r}deg) scale(${sx},${sy})`;
 const animation=clone.animate([{transform:transform(dx,dy,0),offset:0},{transform:transform(dx,dy,0,1.03,.94),offset:.08},{transform:transform(dx*.5,dy*.5-14,tilt),offset:.45},{transform:transform(0,0,0),offset:.82},{transform:transform(0,1,0,1.03,.94),offset:.91},{transform:'none',offset:1}],{duration:420,easing:'ease-in-out'});
 const flight={clone,animation,capsule:c};flights.set(c.id,flight);animation.onfinish=()=>{if(flights.get(c.id)===flight)finishFlight(c.id);};
}

// If the initial read was denied, a later write must not replace an unseen save with defaults.
const persist=()=>{const ok=readable&&storeSave(save);warning.hidden=ok;return ok;},esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const paths=[
 '<path d="M9 30V24a15 15 0 0 1 30 0v6" fill="#ffa052"/><path d="M23 10v15M5 31h39" stroke="#f4ca60" stroke-width="6"/><path d="M35 31v13m-6-6h12" stroke="#353b43" stroke-width="4"/>',
 '<path d="m14 36 22-24" stroke="#353b43" stroke-width="6"/><circle cx="12" cy="37" r="9" fill="#61ace2"/><circle cx="35" cy="12" r="9" fill="#ed96bc"/>',
 '<rect x="4" y="8" width="20" height="23" rx="5" fill="#61ace2"/><rect x="25" y="21" width="20" height="23" rx="5" fill="#ffa052"/><path d="M9 35h23l-6-5m13-16H17l6 5" fill="none" stroke="#353b43" stroke-width="3"/>',
 '<path d="M24 6v21M11 39l3-16h20l3 16" fill="none" stroke="#61ace2" stroke-width="6"/><circle cx="24" cy="10" r="7" fill="#ffa052"/>',
 '<path d="m17 10 23 14-23 14z" fill="#353b43"/>',
 '<path d="M17 11v27m14-27v27" stroke="#353b43" stroke-width="7" stroke-linecap="round"/>',
 '<path d="M20 10 8 24h8v15h17V24h8L29 10z" fill="#ffa052"/>',
 '<path d="M35 18a16 16 0 1 0 2 17M35 7v13H22" fill="none" stroke="#353b43" stroke-width="5"/>',
 '<path d="M14 19 5 29h11l7 11V8l-7 11zM31 15q15 9 0 18" fill="none" stroke="#353b43" stroke-width="4"/>'
];
const icon=i=>`<svg viewBox="0 0 48 48" aria-hidden="true">${paths[i]}</svg>`;
const btn=(label,action,body,extra='')=>`<button data-action="${action}" aria-label="${esc(label)}" ${extra}>${body}</button>`;
function toast(s,sticky=false){
 const el=document.querySelector('#toast');el.textContent=s;el.classList.add('show');
 clearTimeout(toast.timer);el.dataset.sticky=String(sticky);
 if(!sticky)toast.timer=setTimeout(()=>el.classList.remove('show'),2300);
}
function setMode(next){
 if(mode==='colorClear'&&next!=='colorClear'){
  const el=document.querySelector('#toast');
  if(el.dataset.sticky==='true'){el.classList.remove('show');el.textContent='';el.dataset.sticky='false';}
 }
 mode=next;renderer?.setClearMode(next==='colorClear');if(game)game.paused=next==='colorClear';
}
let modalInvoker=null;
function close(){
 const layer=document.querySelector('#modal-layer');
 if(layer){
  const invoker=modalInvoker;modalInvoker=null;layer.remove();
  if(invoker?.isConnected&&!invoker.disabled)invoker.focus({preventScroll:true});
 }
 if(game)game.paused=mode==='colorClear';
}
function modal(title,body){
 if(mode==='colorClear')setMode(null);
 const previous=document.querySelector('#modal-layer');
 if(!previous){
  const active=document.activeElement;
  modalInvoker=active instanceof HTMLElement&&active!==document.body?active:null;
 }
 previous?.remove();
 if(game)game.paused=true;
 const el=document.createElement('div');el.id='modal-layer';
 el.innerHTML=`<section class="modal" role="dialog" aria-modal="true" aria-label="${title||'일시정지'}">${title?`<header><h2 data-action="secret">${title}</h2>${btn('닫기','close','×')}</header>`:''}${body}</section>`;
 app.append(el);el.querySelector('button:not(:disabled),input:not(:disabled)')?.focus();
}
function home(){clearFlights();token++;close();game=null;renderer=null;const dailyReady=save.lastDailyDay!==Math.floor(Date.now()/86_400_000);app.innerHTML=`<main class="home theme-${Math.floor((save.lastLevel-1)/10)%3}"><div class="coins">◈ ${save.coins}</div><h1 class="toy-logo"><span>ROBO</span><span>RELAY</span></h1><div class="factory-hero" aria-label="로봇 작업팀과 대기 트럭"><div class="stage-balloon">LEVEL<strong>${save.lastLevel}</strong></div><div class="sun"></div><div class="crane"></div><svg class="courier" viewBox="0 0 100 140"><defs><radialGradient id="courier-body" cx="30%" cy="18%" r="90%"><stop stop-color="#c1f2b8"/><stop offset=".5" stop-color="#70cfab"/><stop offset="1" stop-color="#3e9b9c"/></radialGradient><linearGradient id="toy-cream" x2="0" y2="1"><stop stop-color="#fffef4"/><stop offset="1" stop-color="#edc98a"/></linearGradient></defs><path d="M31 85Q4 78 7 24M69 85Q96 78 93 24" fill="none" stroke="url(#courier-body)" stroke-width="12" stroke-linecap="round"/><circle cx="7" cy="20" r="8" fill="url(#toy-cream)"/><circle cx="93" cy="20" r="8" fill="url(#toy-cream)"/><rect x="25" y="100" width="18" height="24" rx="7" fill="url(#toy-cream)"/><rect x="57" y="100" width="18" height="24" rx="7" fill="url(#toy-cream)"/><rect x="30" y="69" width="40" height="39" rx="18" fill="url(#courier-body)"/><rect x="12" y="21" width="76" height="62" rx="29" fill="url(#courier-body)"/><rect x="22" y="41" width="56" height="23" rx="9" fill="#353b43"/><ellipse cx="37" cy="51" rx="6" ry="7" fill="#fffef4"/><circle cx="38" cy="52" r="3" fill="#273749"/><circle cx="36" cy="49" r="1.5" fill="white"/><ellipse cx="62" cy="51" rx="6" ry="7" fill="#fffef4"/><circle cx="63" cy="52" r="3" fill="#273749"/><circle cx="61" cy="49" r="1.5" fill="white"/><ellipse cx="27" cy="66" rx="5" ry="3" fill="#f4a3a0"/><ellipse cx="73" cy="66" rx="5" ry="3" fill="#f4a3a0"/><path d="M44 67q6 6 12 0" fill="none" stroke="#fffef4" stroke-width="2.5" stroke-linecap="round"/><path d="M9 34Q9 4 50 4T91 34Z" fill="url(#toy-cream)"/><rect x="43" y="8" width="14" height="19" rx="4" fill="#ffa052"/></svg><svg class="builder" viewBox="0 0 130 130"><defs><radialGradient id="builder-body" cx="28%" cy="20%" r="90%"><stop stop-color="#fff4a1"/><stop offset=".55" stop-color="#f9cb50"/><stop offset="1" stop-color="#e79532"/></radialGradient></defs><rect x="9" y="89" width="100" height="24" rx="18" fill="#353b43"/><path d="M26 94h70" stroke="#fff3df" stroke-width="5" stroke-dasharray="8 6"/><rect x="19" y="54" width="83" height="38" rx="18" fill="url(#builder-body)"/><rect x="34" y="18" width="52" height="55" rx="23" fill="url(#builder-body)"/><rect x="41" y="35" width="39" height="22" rx="7" fill="#353b43"/><circle cx="51" cy="46" r="3" fill="url(#toy-cream)"/><circle cx="68" cy="46" r="3" fill="url(#toy-cream)"/><path d="M101 97V56h20" stroke="#ffa052" stroke-width="8" fill="none"/><circle cx="76" cy="15" r="6" fill="#ffa052"/></svg><div class="home-truck">▰ ▰ ▰</div></div><p class="home-stage difficulty difficulty-${save.lastLevel%10===0?2:save.lastLevel%5===0?1:0}">${save.lastLevel%10===0?'Super Hard':save.lastLevel%5===0?'Hard':'Normal'}</p>${btn('플레이','play','▶ 플레이','class="primary"')}${btn(dailyReady?'일일 보상 받기 · ◈ 50':'일일 보상 · 내일 다시','daily',dailyReady?'◈ 50':'완료',dailyReady?'class="primary"':'disabled')}<nav>${btn('스테이지','stages','<i>▦</i><span>스테이지</span>')}${btn('로봇','robots','<i>▣</i><span>로봇</span>')}${btn('아이템','items',icon(0)+'<span>아이템</span>')}${btn('설정','settings','<i>⚙</i><span>설정</span>')}</nav></main>`;}
async function start(id){if(id<1||id>save.highestUnlockedLevel)return;
 clearFlights();const request=++token;
 // Detach the retired attempt before closing the pause sheet. A slow level
 // fetch must not let the old board continue or award a completion.
 game=null;renderer=null;mode=null;close();app.innerHTML='<main class="home">로봇을 준비하고 있어요…</main>';
 try{const res=await fetch(`./public/construction-levels/level-${String(id).padStart(2,'0')}.json`);if(!res.ok)throw Error('레벨을 불러올 수 없어요.');const level=await res.json();if(request!==token)return;
  game=new Game(level,{onEvent:e=>{audio.effect(e.type);if(e.type==='select'&&document.querySelector('#active'))update();if(e.type==='won'){const reward=recordWin(save,id,game.time,game.moves,level.reward);persist();const finished=game;setTimeout(()=>{if(game===finished)modal('작업 완료',`<p class="reward">+${reward} ◈</p>${btn('다음 스테이지','next','▶','class="primary"')}${btn('메인','home',icon(6),'class="round"')}`);},850);}if(e.type==='finishRush')toast('마지막 작업 · 10배속');if(e.type==='lost')modal('작업 공간이 꽉 찼어요',`${btn('다시 시작','restart',icon(7),'class="round"')}${btn('메인','home',icon(6),'class="round"')}`);}});
  game.unlimitedItems=save.unlimitedItems;speed=save.gameSpeed||1;page=0;mode=null;save.lastLevel=id;persist();
  app.innerHTML=`<main class="play-screen theme-${level.theme||0}"><header class="game-header">${btn('일시정지','pause',icon(5))}<div><h1>Level ${id}</h1><small class="difficulty difficulty-${level.difficulty||0}">${['Normal','Hard','Super Hard'][level.difficulty||0]}</small></div>${btn('배속','speed',`▶ ${speed}×`,'id="speed"')}</header><canvas id="board" role="img" aria-label="그림 블록과 로봇, 공용 트럭"></canvas><section class="controls"><div id="active" aria-label="작업 중 컨테이너"></div><div id="queue" aria-label="컨테이너 대기열"></div><div id="dock"></div></section></main>`;
  renderer=new ConstructionRenderer(document.querySelector('#board'),game);const board=document.querySelector('#board');let touch;board.addEventListener('pointerdown',e=>{if(mode!=='colorClear')return;touch={x:e.clientX,y:e.clientY,startX:e.clientX,startY:e.clientY,dragged:false};board.setPointerCapture(e.pointerId);});board.addEventListener('pointermove',e=>{if(!touch||mode!=='colorClear')return;if(Math.hypot(e.clientX-touch.startX,e.clientY-touch.startY)>8)touch.dragged=true;if(touch.dragged)renderer.pan(e.clientX-touch.x,e.clientY-touch.y);touch.x=e.clientX;touch.y=e.clientY;});board.addEventListener('pointerup',e=>{if(touch&&mode==='colorClear'&&!touch.dragged){const r=board.getBoundingClientRect(),color=renderer.pick(e.clientX-r.left,e.clientY-r.top);if(color)use('colorClear',color);}touch=null;});board.addEventListener('pointercancel',()=>touch=null);update();if(level.difficulty)toast(level.difficulty===2?'SUPER HARD · 묶음 작업에 도전하세요':'HARD · 작업 순서를 살펴보세요');
 }catch(error){if(request===token){home();toast(error.message);}}}
const QUEUE_COLORS=PALETTE;
const card=(c,front,active=false)=>{const count=active?Math.max(0,c.robotCount-c.loaded):c.remaining,visible=active||game.isVisible(c),locked=!active&&game.keyLocked(c);return btn(`${visible?COLOR_NAMES[c.color]+' 컨테이너 '+count+'개':'미공개 컨테이너'}${locked?' 열쇠 필요':''}${c.group?' 묶음':''}${front?'':' 뒤쪽'}`,'container',`${visible?count:'?'}${locked?'<i class="lock" aria-hidden="true">●</i>':''}`,`class="card ${front?'front':'rear'} ${!active&&front&&game.risky(c)?'risky':''} ${active&&flights.has(c.id)?'flight-hidden':''}" data-id="${c.id}" data-digits="${String(count).length}" style="--color:${visible?QUEUE_COLORS[c.color]:'#646779'}" ${active?'disabled':''}`);};
function replace(el,html){
 if(el.dataset.html===html)return;
 const active=document.activeElement;
 const focused=active instanceof HTMLButtonElement&&el.contains(active)?active:null;
 const before=new Map([...document.querySelectorAll('[data-id]')].map(e=>[e.dataset.id,e.getBoundingClientRect()]));
 el.innerHTML=html;el.dataset.html=html;
 for(const e of el.querySelectorAll('[data-id]')){
  const old=before.get(e.dataset.id);
  if(old&&!e.classList.contains('flight-hidden')){
   const at=e.getBoundingClientRect();
   if(!matchMedia('(prefers-reduced-motion: reduce)').matches&&(old.x!==at.x||old.y!==at.y)) e.animate(
    [{transform:`translate(${old.x-at.x}px,${old.y-at.y}px)`},{transform:'none'}],
    {duration:280,easing:'ease-out'},
   );
  }
 }
 if(focused&&!focused.isConnected&&document.activeElement===document.body){
  const buttons=[...el.querySelectorAll('button:not(:disabled)')];
  const same=buttons.find(button=>focused.dataset.id
   ?button.dataset.id===focused.dataset.id
   :button.dataset.action===focused.dataset.action);
  const next=same||(el.id==='queue'?el.querySelector('button.front:not(:disabled)'):null)||buttons[0];
  next?.focus({preventScroll:true});
 }
}
function update(){if(!game||!document.querySelector('#active'))return;const lanes=Array.from({length:4},(_,i)=>game.queue.filter(c=>!c.taken&&c.lane===i).sort((a,b)=>a.depth-b.depth));const control=document.querySelector('.controls'),scale=control.clientWidth/384;
 if(!control.dataset.maxHeight)control.dataset.maxHeight=control.clientHeight;const maxHeight=Number(control.dataset.maxHeight),capacity=Math.max(1,Math.min(3,Math.floor((maxHeight/scale-72-68-57)/60)+1)),rows=Math.min(capacity,Math.max(0,...lanes.map(l=>l.length)));control.style.height=`${maxHeight-(capacity-rows)*60*scale}px`;page=0;
 const launches=game.slots.flatMap((c,slot)=>c&&!seenActive.has(c.id)?[{c,slot,source:document.querySelector(`#queue [data-id="${c.id}"]`)}]:[]);
 for(const {c} of launches)seenActive.add(c.id);
 replace(document.querySelector('#active'),game.slots.map(c=>`<div class="position">${c?card(c,true,true):''}</div>`).join(''));
 for(const {c,slot,source} of launches){flyContainer(c,slot,source);if(flights.has(c.id))document.querySelector(`#active [data-id="${c.id}"]`)?.classList.add('flight-hidden');}
 const live=lanes.filter(l=>l.length);
 replace(document.querySelector('#queue'),live.map((l,column)=>`<div class="queue-lane">${l.slice(page,page+rows).map((c,row)=>card(c,game.isUnlocked(c))).join('')}</div>`).join(''));
 replace(document.querySelector('#dock'),keys.map((k,i)=>btn(names[i],`item-${k}`,`${icon(i)}<b>${save.unlimitedItems?'∞':save.boosters[k]}</b>`,`class="item ${mode===k?'selected':''}"`)).join(''));
 document.querySelector('#speed').textContent=`▶ ${game.finishing?FINISH_SPEED:speed}×`;document.querySelector('#board').classList.toggle('clear-target',mode==='colorClear');drawContainerLinks();}
function drawContainerLinks(){
 const controls=document.querySelector('.controls');if(!game||!controls)return;
 const bounds=controls.getBoundingClientRect(),scale=bounds.width/384;
 let svg=controls.querySelector('.container-links');if(!svg){svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.classList.add('container-links');svg.setAttribute('aria-hidden','true');controls.append(svg);}
 svg.setAttribute('viewBox',`0 0 ${bounds.width} ${bounds.height}`);
 const node=(c,el)=>{const r=el.getBoundingClientRect();return {id:c.id,group:c.group,color:game.isVisible(c)?QUEUE_COLORS[c.color]:'#646779',count:c.taken?Math.max(0,c.robotCount-c.loaded):c.remaining,visible:game.isVisible(c)||c.taken,x:r.left-bounds.left,y:r.top-bounds.top,size:r.width};};
 const queued=[],active=[],byId=new Map(game.queue.map(c=>[String(c.id),c]));
 for(const el of document.querySelectorAll('#queue [data-id]')){const c=byId.get(el.dataset.id);if(c?.group)queued.push(node(c,el));}
 for(const c of game.slots){if(!c?.group||flights.has(c.id))continue;const el=document.querySelector(`#active [data-id="${c.id}"]`);if(el)active.push(node(c,el));}
 for(const f of flights.values())if(f.capsule.group)active.push(node(f.capsule,f.clone));
 const path=points=>points.length?`M${points.map(p=>p.map(n=>n.toFixed(2)).join(',')).join(' L')}`:'';
 let html=[...containerLinks(queued),...containerLinks(active)].map(({a,b,points})=>{
  if(points.length<2)return '';const [first,second]=splitLink(points),start=points[0],end=points.at(-1);
  return `<path d="${path(points)}" stroke="#404c64" stroke-opacity=".34" stroke-width="${16*scale}" stroke-linecap="round"/><path d="${path(first)}" stroke="${a.color}"/><path d="${path(second)}" stroke="${b.color}"/><circle cx="${start[0]}" cy="${start[1]}" r="${6*scale}" fill="${a.color}"/><circle cx="${end[0]}" cy="${end[1]}" r="${6*scale}" fill="${b.color}"/><path d="${path(points)}" stroke="white" stroke-opacity=".4" stroke-width="${2*scale}" stroke-linecap="round"/>`;
 }).join('');
 const numbers=[...queued,...active].map(n=>`<text x="${n.x+n.size/2}" y="${n.y+n.size*.69}" fill="white" stroke="#263344" stroke-width="${3*scale}" paint-order="stroke fill" text-anchor="middle" font-size="${28*scale}" font-family="Arial Rounded MT Bold, sans-serif" font-weight="900">${n.visible?n.count:'?'}</text>`).join('');html+=numbers;svg.style.setProperty('--link-width',`${12*scale}px`);if(svg.dataset.html!==html){svg.innerHTML=html;svg.dataset.html=html;}
}
const colorBoardHint='판에서 없앨 색의 블록을 누르세요. 드래그로 이동 · 컬러 제거 버튼이나 Esc로 취소';
function chooseColorClear(){
 if(!game||game.status==='won')return;
 if(game.colorClearUsed&&!game.unlimitedItems){toast('이 스테이지에서는 이미 컬러 제거를 사용했어요.');return;}
 const counts=new Map();
 for(const block of game.blocks){
  if(!block.removed&&!game.sealed(block))counts.set(block.color,(counts.get(block.color)||0)+1);
 }
 if(!counts.size){toast('제거할 수 있는 블록이 없어요.');return;}
 const choices=COLORS.filter(color=>counts.has(color)).map(color=>{
  const label=`${COLOR_NAMES[color]} ${counts.get(color)}개 제거`;
  return btn(label,'color',`<span class="color-choice-swatch" aria-hidden="true" style="--swatch:${PALETTE[color]}"></span><span>${esc(label)}</span>`,`data-color="${color}"`);
 }).join('');
 modal('제거할 색 선택',`<p>이름으로 색을 고르면 표시된 블록을 없애고 아이템 1개를 사용해요.</p>
  <div class="color-choices">${choices}</div>
  ${btn('판에서 직접 고르기','color-board','판에서 직접 고르기')}`);
}

function settings(){modal('설정',`<div class="settings">${[['music','음악'],['soundEffect','효과음'],['vibration','진동']].map(([k,n])=>`<label>${n}<input type="checkbox" data-setting="${k}" ${save.settings[k]?'checked':''}></label>`).join('')}${[['musicVolume','음악 음량'],['sfxVolume','효과음 음량']].map(([k,n])=>`<label>${n}<input type="range" min="0" max="1" step=".05" data-setting="${k}" value="${save.settings[k]}"></label>`).join('')}</div>`);}
const STAGES_PER_RANGE=20;
function stageRangeStart(range){return range*STAGES_PER_RANGE+1;}
function stageRangeEnd(range){return Math.min(TOTAL_LEVELS,(range+1)*STAGES_PER_RANGE);}
function stageButtons(range){
 const begin=stageRangeStart(range),end=stageRangeEnd(range);
 return Array.from({length:end-begin+1},(_,i)=>{
  const id=begin+i,unlocked=id<=save.highestUnlockedLevel;
  return btn(`스테이지 ${id}${unlocked?'':' · 미해금'}`,'stage',unlocked?id:'?',
   `data-id="${id}" ${unlocked?'':'disabled'} ${id===save.lastLevel?'aria-current="true"':''}`);
 }).join('');
}
function stages(){
 const count=Math.ceil(save.highestUnlockedLevel/STAGES_PER_RANGE);
 const current=Math.floor((save.lastLevel-1)/STAGES_PER_RANGE);
 const ranges=count>1?`<div class="stage-range"><label for="stage-range">스테이지 구간</label>
  <select id="stage-range" data-stage-range>${Array.from({length:count},(_,i)=>
   `<option value="${i}" ${i===current?'selected':''}>${stageRangeStart(i)}–${stageRangeEnd(i)}</option>`).join('')}</select></div>`:'';
 modal('스테이지',`${ranges}<div class="stages">${stageButtons(current)}</div>`);
}
function items(){
 const stock=keys.map((key,i)=>{
  const price=[100,200,80,120][i];
  return `<div class="store-item">${icon(i)}<span>${names[i]} <b data-item-count>${save.unlimitedItems?'∞':save.boosters[key]}</b></span>
   ${btn(`${names[i]} 구매 · ${price} 코인`,'buy',`${price} ◈`,`data-key="${key}" data-price="${price}" ${save.unlimitedItems?'disabled':''}`)}</div>`;
 }).join('');
 modal('아이템',`<p class="shop-coins">보유 코인 ${save.coins}</p>${stock}`);
}
function buyItem(button){
 const {key,price}=button.dataset,cost=Number(price);
 if(save.coins<cost){toast('코인이 부족해요.');return;}
 save.coins-=cost;save.boosters[key]++;persist();
 // The same button stays focused, including when the shop is scrolled.
 button.closest('.store-item').querySelector('[data-item-count]').textContent=save.boosters[key];
 document.querySelector('.shop-coins').textContent=`보유 코인 ${save.coins}`;
 const homeBalance=app.querySelector('.home .coins');
 if(homeBalance)homeBalance.textContent=`◈ ${save.coins}`;
 toast(`${names[keys.indexOf(key)]} 1개 구매 · 보유 코인 ${save.coins}`);
}
function use(key,value){if(!game)return;if(!save.unlimitedItems&&!save.boosters[key]){toast('보유한 아이템이 없어요.');return;}if(mode==='colorClear')game.paused=false;const ok=key==='extraSlot'?game.extraSlot():key==='shuffle'?game.shuffle():key==='pullOut'?game.pullOut(value):game.clearColor(value);if(!ok){game.paused=mode==='colorClear';toast(mode==='colorClear'?`지금은 사용할 수 없어요. ${colorBoardHint}`:'지금은 사용할 수 없어요.',mode==='colorClear');return;}if(!save.unlimitedItems)save.boosters[key]--;persist();setMode(null);update();}
function pause(){if(!game||game.status!=='playing')return;modal('',`<div class="pause-grid">${btn('계속 플레이','close',icon(4))}${btn('사운드 진동 설정','settings',icon(8))}${btn('다시 시작','restart',icon(7))}${btn('메인','home',icon(6))}</div>`);}
document.addEventListener('click',e=>{const b=e.target.closest('[data-action]');if(!b||b.disabled)return;const a=b.dataset.action;audio.unlock();
 if(a==='home')home();else if(a==='play')start(save.lastLevel);else if(a==='stage')start(Number(b.dataset.id));else if(a==='next')start(Math.min(TOTAL_LEVELS,game.level.levelId+1));
 else if(a==='pause')pause();else if(a==='close')close();else if(a==='restart')start(game.level.levelId);else if(a==='settings')settings();else if(a==='stages')stages();else if(a==='items')items();
 else if(a==='daily'){const gained=claimDaily(save);if(gained){persist();toast(`일일 보상 ◈ ${gained}`);}home();}
 else if(a==='robots')modal('작업팀',`<div class="team"><p>운반 로봇 · 컨테이너 색 본체<br>손·얼굴만 흰색</p><div class="swatches">${COLORS.map(c=>`<i style="background:${PALETTE[c]}"></i>`).join('')}</div></div>`);
 else if(a==='speed'){if(game.finishing)return;speed=nextSpeed(speed);save.gameSpeed=speed;persist();b.textContent=`▶ ${speed}×`;}
 else if(a==='container'){if(mode==='pullOut')use(mode,Number(b.dataset.id));else if(!game.select(Number(b.dataset.id)))toast(game.slots.includes(null)?'이 열의 맨 앞 컨테이너를 선택하세요.':'작업 중인 컨테이너가 끝나면 선택할 수 있어요.');update();}
 else if(a.startsWith('item-')){const key=a.slice(5);if(!save.unlimitedItems&&!save.boosters[key]){toast('보유한 아이템이 없어요.');return;}if(key==='colorClear'){if(mode===key){setMode(null);update();}else chooseColorClear();}else if(key==='pullOut'){setMode(mode===key?null:key);update();if(mode)toast('뒤쪽 컨테이너를 선택하세요.');}else{setMode(null);use(key);}}
 else if(a==='color'){close();use('colorClear',b.dataset.color);}
 else if(a==='color-board'){close();setMode('colorClear');update();toast(colorBoardHint,true);}
 else if(a==='buy')buyItem(b);
 else if(a==='secret'&&b.textContent==='설정'){const now=performance.now();if(!secret.length||now-secret.at(-1)>1200||now-secret[0]>5000)secret=[];secret.push(now);if(secret.length===7){secret=[];save.unlimitedItems=!save.unlimitedItems;if(game)game.unlimitedItems=save.unlimitedItems;persist();update();toast(`아이템 무제한 모드 ${save.unlimitedItems?'On':'Off'}`);}}
});
document.addEventListener('change',e=>{
 const control=e.target;
 if(!(control instanceof HTMLSelectElement)||!control.hasAttribute('data-stage-range'))return;
 const grid=control.closest('.modal').querySelector('.stages');
 grid.innerHTML=stageButtons(Number(control.value));
});
document.addEventListener('input',e=>{const k=e.target.dataset.setting;if(k){save.settings[k]=e.target.type==='checkbox'?e.target.checked:Number(e.target.value);persist();}});
document.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.repeat&&e.target instanceof HTMLButtonElement&&e.target.dataset.action==='buy'){e.preventDefault();return;}if(e.key==='Escape'){if(document.querySelector('#modal-layer'))close();else if(mode==='colorClear'){setMode(null);update();}else pause();}if(e.key==='Tab'){const el=document.querySelector('#modal-layer');if(!el)return;const list=[...el.querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled)')];if(e.shiftKey&&document.activeElement===list[0]){e.preventDefault();list.at(-1)?.focus();}else if(!e.shiftKey&&document.activeElement===list.at(-1)){e.preventDefault();list[0]?.focus();}}});
document.addEventListener('visibilitychange',()=>{if(document.hidden){pause();audio.suspend();}});
function frame(now){const dt=Math.min(.04,(now-last)/1000);last=now;if(game){for(let i=0;i<(game.finishing?FINISH_SPEED:speed);i++)game.update(dt);renderer?.draw();drawContainerLinks();uiTime+=dt;if(uiTime>.15){update();uiTime=0;}}requestAnimationFrame(frame);}
home();requestAnimationFrame(frame);

window.addEventListener('resize',()=>{const c=document.querySelector('.controls');if(c){delete c.dataset.maxHeight;c.style.height='';update();}});

import {picture,paint,protectArtwork} from './pictures.js';
import {advance,layout,release,scrollIntent,settle} from './motion.js';
protectArtwork();
const {words,works}=JSON.parse(document.getElementById('catalogue-data').textContent);
const $=q=>document.querySelector(q);
const room=$('#room'),flat=$('#flat'),gallery=$('#gallery'),tip=$('#tooltip'),catalog=$('#catalog'), detail=$('#detail'), zoom=$('#zoom');
const reduce=matchMedia('(prefers-reduced-motion: reduce)');
const fmt=n=>String(n).padStart(2,'0');
const mod=(n,l)=>((n%l)+l)%l;
const all=works;
let list=[],filter='',grid=false,scene=null,selected=0,position=0,target=0,last=-1;
let moving=0,previous=0,gesture=null,toastTimer,loadPromise;
function toast(message){
  const el=$('#toast');el.textContent=message;el.hidden=false;
  clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.hidden=true,4200);
}
let velocity=0,wheelEnd=0,wheel=null,travelScale=1,flatVersion=0,stageVersion=0,stageReady=false;
function animate(el,frames,duration,delay=0){
  if(reduce.matches)return;
  return el.animate(frames,{duration,delay,fill:'backwards',easing:'cubic-bezier(.22,.74,.18,1)'});
}
function reveal(){
  if(stageReady)return;
  stageReady=true;room.classList.add('visible');
  animate($('#intro'),[{opacity:0,transform:'translateY(16px)'},{opacity:1,transform:'none'}],720,80);
}
function fallback(){
  if(scene)scene.setActive(false);
  scene=null;gallery.hidden=true;flat.hidden=false;
  $('.tip').textContent=words.плоскийВид;
  last=-1;draw();
}
async function flatImage(item){
  const token=++flatVersion;
  try{
    const preview=await picture(item);
    if(token!==flatVersion)return;
    const c=$('#flat canvas');
    paint(c,preview,item.title);
    reveal();animate(c,[{opacity:.42,transform:'scale(.98)'},{opacity:1,transform:'none'}],310);
    const high=await picture(item,'view');
    if(token===flatVersion)paint(c,high,item.title);
  }catch{if(token===flatVersion)toast(words.ошибкаКартинки)}
}
function draw(){
  if(!list.length)return;
  scene?.update(position);
  const i=mod(Math.round(position),list.length);
  if(last===i)return;
  last=i;
  $('#position span').textContent=fmt(i+1);$('#position span:last-child').textContent=fmt(list.length);
  $('#position').ariaLabel=words.открыть+' «'+list[i].title+'»';
  if(!flat.hidden)flatImage(list[i]);
}
function clearWheel(){
  clearTimeout(wheelEnd);wheel=null;
}
function stopMotion(){
  clearWheel();
  velocity=0;target=position;
}
function queueFrame(){
  if(!moving&&!grid){previous=performance.now();moving=requestAnimationFrame(tick)}
}
function tick(time){
  const dt=(time-previous)/1000;
  moving=0;
  if(grid)return;
  if(position!==target||velocity){
    [position,velocity]=reduce.matches?[target,0]:advance(position,velocity,target,dt,gesture?.moved,travelScale);
  }
  draw();
  if(position!==target||velocity)queueFrame();
  previous=time;
}
function walk(value){
  if(list.length<2||grid||document.querySelector('dialog[open]'))return;
  tip.hidden=true;target=value;
  queueFrame();
}
function step(n){
  clearWheel();
  if(Math.sign(target-position)===-n&&Math.abs(target-position)>.5)target=Math.round(position);
  walk(Math.round(target)+n);
}
room.addEventListener('wheel',e=>{
  if(e.ctrlKey||grid||gesture||list.length<2||document.querySelector('dialog[open]'))return;
  e.preventDefault();
  const intent=scrollIntent(e,position,target,wheel,e.timeStamp,travelScale);
  if(!intent)return;
  wheel=intent;
  walk(intent.goal);
  clearTimeout(wheelEnd);
  wheelEnd=setTimeout(()=>{
    if(wheel!==intent)return;
    wheel=null;
    walk(intent.notch?Math.round(target):settle(intent.start,target));
  },intent.notch?135:88);
},{passive:false});
function locate(x,y,padding=0){
  if(scene)return scene.locate(x,y,padding);
  if(flat.hidden)return null;
  const r=$('#flat canvas').getBoundingClientRect();
  return x>=r.left&&x<=r.right&&y>=r.top&&y<=r.bottom?{i:last,rect:r}:null;
}
for(const surface of [gallery,flat]){
  surface.addEventListener('pointerdown',e=>{
    if(!e.isPrimary || e.button!==0 || !list.length)return;
    stopMotion();tip.hidden=true;
    const touch=e.pointerType==='touch';
    gesture={speed:0,time:e.timeStamp,point:0,x:e.clientX,y:e.clientY,start:position,id:e.pointerId,moved:false,touch,
      hit:locate(e.clientX,e.clientY,touch?10:4)};
    surface.setPointerCapture(e.pointerId);
  });
  surface.addEventListener('pointermove',e=>{
    if(gesture && gesture.id===e.pointerId){
      const x=gesture.x-e.clientX, y=gesture.y-e.clientY;
      if(!gesture.moved && Math.hypot(x,y)>(gesture.touch?13:9)){
        gesture.moved=true;gesture.axis=Math.abs(x)>Math.abs(y)?'x':'y';
        surface.classList.add('dragging');
      }
      if(gesture.moved){
        const delta=(gesture.axis==='x'?x:y)/Math.max(180,innerWidth*.265)/Math.sqrt(travelScale);
        const ms=Math.max(1,e.timeStamp-gesture.time);
        const speed=Math.max(-7,Math.min(7,1000*(delta-gesture.point)/ms));
        gesture.speed+=(speed-gesture.speed)*(1-Math.exp(-ms/38));
        gesture.time=e.timeStamp;gesture.point=delta;
        walk(gesture.start+delta);
      }
    }else if(scene && e.pointerType==='mouse' && list.length && !moving){
      const hit=locate(e.clientX,e.clientY,3);
      tip.hidden=!hit;surface.style.cursor=hit?'pointer':'grab';
      if(hit){tip.textContent=list[hit.i].title;tip.style.left=Math.min(e.clientX+16,innerWidth-tip.offsetWidth-12)+'px';tip.style.top=Math.min(e.clientY+16,innerHeight-65)+'px'}
    }
  });
  surface.addEventListener('pointerleave',()=>tip.hidden=true);
  for(const name of ['pointerup','pointercancel','lostpointercapture'])surface.addEventListener(name,e=>{
    if(gesture?.id!==e.pointerId)return;
    const g=gesture;gesture=null;surface.classList.remove('dragging');
    if(g.moved){
      walk(name==='pointerup'?release(g.start,target,g.speed,e.timeStamp-g.time):Math.round(position));
      return;
    }
    if(name!=='pointerup')return;
    const hit=g.hit||locate(e.clientX,e.clientY,g.touch?10:4);
    if(hit)openItem(hit.i,hit.rect);
    else walk(Math.round(position));
  });
}
$('#flat button').onclick=e=>{if(e.detail===0)openItem(last)};
$('#walk .next').onclick=()=>step(1);
$('#walk .prev').onclick=()=>step(-1);
$('#position').onclick=()=>openItem(last);
function closeMenu(){
  $('#choose').setAttribute('aria-expanded','false');$('#sections').hidden=true;
}
$('#choose').onclick=()=>{
  const open=$('#sections').hidden;
  $('#choose').setAttribute('aria-expanded',String(open));$('#sections').hidden=!open;
};
document.addEventListener('click',e=>{if(!e.target.closest('#series-box'))closeMenu()});
function menu(){
  const s=$('#sections');s.replaceChildren();
  const sections=[...new Set(all.map(w=>w.series))];
  for(const name of ['',...sections]){
    const count=name?all.filter(w=>w.series===name).length:all.length;
    if(!count)continue;
    const b=document.createElement('button'),small=document.createElement('small');
    b.textContent=name||words.все;small.textContent=count;b.append(small);
    b.setAttribute('aria-current',String(filter===name));
    b.onclick=()=>{closeMenu();choose(name);$('#choose').focus()};
    s.append(b);
  }
  $('#choose span').textContent=$('.catalog-head h2').textContent=filter||words.все;
}
function matches(){
  const text=$('#query').value.trim().toLowerCase().replaceAll('ё','е');
  return all.filter(w=>(!filter||w.series===filter)&&(!text||[w.title,w.series,w.caption].join(' ').toLowerCase().replaceAll('ё','е').includes(text)));
}
const observeCards=new IntersectionObserver(entries=>{
  for(const e of entries)if(e.isIntersecting){
    const c=e.target;
    observeCards.unobserve(c);
    picture(c.item).then(art=>{
      if(!c.isConnected)return;
      paint(c,art,c.item.title);c.style.opacity=1;
    }).catch(()=>{if(c.isConnected)c.parentNode.title=words.ошибкаПревью});
  }
},{root:catalog,rootMargin:'480px'});
function renderCards(){
  observeCards.disconnect();
  const cards=$('#cards');cards.replaceChildren();
  $('#none').hidden=!!list.length;
  list.forEach((item,i)=>{
    const card=document.createElement('button');card.className='card';
    const img=document.createElement('canvas');img.item=item;img.setAttribute('aria-hidden','true');img.style.opacity=0;
    observeCards.observe(img);
    const title=document.createElement('span'),sub=document.createElement('small');
    title.textContent=item.title;sub.textContent=item.series;
    card.append(img,title,sub);card.onclick=()=>openItem(i,img.getBoundingClientRect());cards.append(card);
  });
}
function choose(name='',focusId){
  filter=name&&all.some(w=>w.series===name)?name:'';
  $('#query').value='';
  stopMotion();gesture=null;++detailVersion;++stageVersion;
  list=matches();
  if(!grid && !filter){
    list.sort((a,b)=>(a.rank||Infinity)-(b.rank||Infinity));
  }
  travelScale=layout(list.length).scale;
  position=target=Math.max(0,list.findIndex(w=>w.id===focusId));
  last=-1;tip.hidden=true;menu();
  $('#walk').style.visibility=list.length>1?'visible':'hidden';
  if(grid){renderCards();catalog.scrollTop=0}
  else {
    if(scene){
      const version=stageVersion;
      scene.display(list,position).then(()=>{
        if(version!==stageVersion||grid)return;
        if(stageReady)animate(gallery,[{opacity:.55},{opacity:1}],330);
        reveal();
      });
    }
    draw();
  }
}
function changeView(asGrid,id){
  closeMenu();grid=asGrid;
  document.body.classList.toggle('grid-view',grid);room.hidden=grid;catalog.hidden=!grid;
  $('#hall').setAttribute('aria-pressed',String(!grid));$('#grid').setAttribute('aria-pressed',String(grid));
  scene?.setActive(!grid);
  choose(filter,id);
}
$('#grid').onclick=()=>{if(!grid)changeView(true)};
$('#hall').onclick=()=>{if(grid)changeView(false)};
$('#home').onclick=()=>{filter='';changeView(false)};
$('#find').onclick=()=>{filter='';changeView(true);$('#query').focus()};
$('#query').oninput=()=>{++detailVersion;list=matches();renderCards();catalog.scrollTop=0};
$('#about-button').onclick=()=>$('#about').showModal();

for(const d of document.querySelectorAll('dialog')){
  d.querySelector('.exit').onclick=()=>d.close();
  d.addEventListener('click',e=>{
    if(e.target!==d)return;
    const r=d.getBoundingClientRect();
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)d.close();
  });
}
let detailVersion=0,shown=-1,fromRect=null,closing=false;
const full=$('#full'),caption=$('#caption'),info=$('.art-info');
function imageCanvas(item,source){
  const c=document.createElement('canvas');
  c.setAttribute('role','img');
  paint(c,source,item.title);
  return c;
}
function fitImage(c,item){
  const narrow=innerWidth<=760;
  const w=narrow?innerWidth-40:Math.min(innerWidth*.83-320,innerWidth*.83*1.8/2.8);
  const h=narrow?innerHeight*.55:innerHeight-168;
  const scale=Math.min(w/item.width,h/item.height,1.25);
  c.style.width=Math.max(1,item.width*scale)+'px';
  c.style.height=Math.max(1,item.height*scale)+'px';
}
function flight(source,bounds){
  if(!source || source.width<8||source.height<8)return 'scale(.94)';
  const x=source.left+source.width/2-bounds.left-bounds.width/2;
  const y=source.top+source.height/2-bounds.top-bounds.height/2;
  return 'translate('+x+'px,'+y+'px) scale('+Math.max(.09,source.width/bounds.width)+','+Math.max(.09,source.height/bounds.height)+')';
}
function updateLabels(item){
  $('#detail .meta').textContent=item.series;
  $('#detail h2').textContent=item.title;
  caption.textContent=item.caption;caption.hidden=!item.caption;
  $('#number').textContent=fmt(shown+1)+' / '+fmt(list.length);
  $('#detail .steps').hidden=list.length<=1;
}
async function openItem(i,rect=null,dir=1){
  if(!list.length||i<0||closing)return;
  stopMotion();tip.hidden=true;
  const token=++detailVersion;
  const next=mod(i,list.length),item=list[next];selected=next;
  const first=!detail.open;
  if(first)fromRect=rect;
  // Do not advance the caption or reuse the last canvas while the new
  // image is being decoded. Superseded requests cannot paint a later page.
  try{
    const source=await picture(item);
    if(token!==detailVersion)return;
    const old=full.querySelector('canvas'),now=imageCanvas(item,source);
    const oldRect=old.getBoundingClientRect();
    fitImage(now,item);
    shown=next;
    old.replaceWith(now);updateLabels(item);
    if(first){
      detail.showModal();detail.scrollTop=0;
      const bounds=now.getBoundingClientRect();
      animate(detail,[{backgroundColor:'rgba(23,23,25,0)'},{backgroundColor:'#171719'}],460);
      animate(now,[{transform:flight(fromRect,bounds),opacity:.86},{transform:'none',opacity:1}],540);
      animate(info,[{opacity:0,transform:'translateY(16px)'},{opacity:1,transform:'none'}],440,115);
    }else{
      detail.scrollTop=0;fromRect=null;
      if(!reduce.matches){
        old.setAttribute('aria-hidden','true');old.className='departing';
        Object.assign(old.style,{left:oldRect.left+'px',top:oldRect.top+'px',width:oldRect.width+'px',height:oldRect.height+'px'});
        detail.append(old);
        const leave=animate(old,[{opacity:1,transform:'none'},{opacity:0,transform:'translateX('+(-dir*28)+'px)'}],255);
        leave.finished.finally(()=>old.remove());
      }
      animate(now,[{opacity:0,transform:'translateX('+(dir*30)+'px)'},{opacity:1,transform:'none'}],335);
      for(const el of info.querySelectorAll('.meta,h2,#caption'))animate(el,[{opacity:0,transform:'translateY(6px)'},{opacity:1,transform:'none'}],270,55);
    }
    // Upgrade the same canvas in place without moving the layout.
    picture(item,'view').then(high=>{
      if(token===detailVersion&&now.isConnected){
        paint(now,high,item.title);
        if(zoom.open)paint($('#zoom canvas'),high,item.title);
      }
    }).catch(()=>{});
    if(list.length>1)for(const d of [-1,1])picture(list[mod(next+d,list.length)]).catch(()=>{});
  }catch{
    if(token===detailVersion){selected=shown;toast(words.ошибкаРаботы)}
  }
}
function nextDetail(dir){openItem(mod(selected+dir,list.length),null,dir)}
function hideDetail(){
  if(closing||!detail.open)return;
  ++detailVersion;closing=true;
  const finish=()=>{detail.close();closing=false;fromRect=null;shown=-1};
  if(reduce.matches){finish();return}
  const c=full.querySelector('canvas');
  detail.classList.add('returning');
  const end=flight(fromRect,c.getBoundingClientRect());
  animate(c,[{transform:'none',opacity:1},{transform:end,opacity:fromRect?.width ? .6 : 0}],320);
  animate(info,[{opacity:1},{opacity:0,transform:'translateY(8px)'}],260);
  const leave=animate(detail,[{backgroundColor:'#171719',opacity:1},{backgroundColor:'rgba(23,23,25,0)',opacity:0}],330);
  leave.finished.finally(()=>{finish();detail.classList.remove('returning')});
}
detail.oncancel=e=>{e.preventDefault();hideDetail()};
$('#detail .exit').onclick=hideDetail;
$('#detail .prev').onclick=()=>nextDetail(-1);
$('#detail .next').onclick=()=>nextDetail(1);
full.onclick=()=>{
  if(shown<0||closing)return;
  paint($('#zoom canvas'),full.querySelector('canvas'),list[shown].title);
  zoom.showModal();
};
zoom.onclick=()=>zoom.close();
addEventListener('resize',()=>{if(detail.open&&shown>=0){fromRect=null;fitImage(full.querySelector('canvas'),list[shown])}});
let touch=null;
full.addEventListener('touchstart',e=>{touch=e.touches.length===1?e.touches[0]:null},{passive:true});
full.addEventListener('touchend',e=>{
  if(!touch)return;
  const dx=e.changedTouches[0].clientX-touch.clientX,dy=e.changedTouches[0].clientY-touch.clientY;
  if(Math.abs(dx)>55&&Math.abs(dx)>Math.abs(dy)*1.5){e.preventDefault();nextDetail(-Math.sign(dx))}
  touch=null;
},{passive:false});
document.addEventListener('keydown',e=>{
  if($('#about').open||zoom.open)return;
  if(e.key==='Escape'){
    if(!detail.open)++detailVersion;
    if(!$('#sections').hidden){closeMenu();$('#choose').focus()}
    else if(grid&&!detail.open){if($('#query').value){$('#query').value='';$('#query').oninput()}else changeView(false)}
    return;
  }
  if(e.target.matches('input,textarea,select'))return;
  if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k' && !detail.open){e.preventDefault();$('#find').click();return}
  if(!$('#sections').hidden)return;
  const d=e.key==='ArrowRight'||e.key==='ArrowDown'?1:e.key==='ArrowLeft'||e.key==='ArrowUp'?-1:0;
  if(d&&detail.open&&['ArrowLeft','ArrowRight'].includes(e.key))nextDetail(d);
  else if(d&&!grid&&!detail.open)step(d);
  else if(e.key==='Enter'&&e.target===document.body&&!grid&&!detail.open)openItem(last);
});
async function load(){
  choose('');
  try{
    const {makeRoom}=await loadPromise;
    scene=makeRoom($('#gl'),fallback,queueFrame);
    if(grid)scene.setActive(false);
    else {await scene.display(list,position);reveal()}
  }catch{fallback()}
}
loadPromise=import('./room.js');loadPromise.catch(()=>{});
load().catch(()=>toast(words.ошибкаЗала));

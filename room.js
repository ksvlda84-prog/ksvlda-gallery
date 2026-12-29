import * as T from './lib/three.module.min.js';
import {picture} from './pictures.js';
import {smooth,bay,layout,wrap,phase,study} from './motion.js';

// The two concentric walls follow the print-gallery template. Visible bays are
// recycled as the viewer moves, so an arbitrary archive fits in the same room.
export function makeRoom(canvas, onLost, schedule) {
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'});
  const scene=new T.Scene(), camera=new T.PerspectiveCamera(54,1,.05,70);
  scene.background=new T.Color('#232126');
  scene.fog=new T.FogExp2('#262529',.049);
  const R=18, inner=12.2, H=6.4, center=2.06;
  const box=new T.BoxGeometry(1,1,1);
  const basic=options=>new T.MeshBasicMaterial(options);
  const make=(parent,geometry,material,x,y,z)=>{
    const mesh=new T.Mesh(geometry,material);mesh.position.set(x,y,z);parent.add(mesh);return mesh;
  };
  const makeCanvas=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c};
  function texture(c){
    const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());return t;
  }
  function gradient(ctx,h,stops) {
    const g=ctx.createLinearGradient(0,0,0,h);for(const [p,col] of stops)g.addColorStop(p,col);return g;
  }
  function noise(x,w,h,amount) {
    const pixels=x.getImageData(0,0,w,h),a=pixels.data;
    let seed=127;
    for(let i=0;i<a.length;i+=4) {
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      const n=(seed/4294967296-.5)*amount;
      for(let j=0;j<3;j++)a[i+j]+=n;
    }
    x.putImageData(pixels,0,0);
  }
  function wallMap(n) {
    const c=makeCanvas(768,1024),x=c.getContext('2d');
    x.fillStyle=gradient(x,1024,[[0,'#1c1c21'],[.32,'#39383e'],[.67,'#48474b'],[.94,'#38373b'],[1,'#28272a']]);x.fillRect(0,0,768,1024);
    x.save();x.translate(384,506);x.scale(1,1.56);
    const g=x.createRadialGradient(0,0,8,0,0,402);
    for(const [k,a] of [[0,.82],[.28,.6],[.6,.24],[.92,.025],[1,0]])g.addColorStop(k,'rgba(250,231,201,'+a+')');
    x.fillStyle=g;x.fillRect(-384,-343,768,700);x.restore();
    x.fillStyle='#120f1359';x.fillRect(0,1008,768,16);
    x.fillStyle='#fcf1da2f';x.fillRect(0,1007,768,1);
    noise(x,768,1024,13);
    const t=texture(c);t.wrapS=T.RepeatWrapping;t.repeat.x=n;return t;
  }
  function wall(r,n,inward) {
    const mat=basic({map:wallMap(n),side:inward?T.BackSide:T.FrontSide});
    const geo=new T.CylinderGeometry(r,r,H,n*10,1,true,Math.PI/2-Math.PI/n);
    return make(scene,geo,mat,0,H/2,0);
  }
  const outside=wall(R,28,true),pillar=wall(inner,19,false);
  const fc=makeCanvas(1024,1024),fx=fc.getContext('2d');
  const g=fx.createRadialGradient(512,512,512*inner/R,512,512,512);
  for(const [o,c] of [[0,'#252426'],[.045,'#454246'],[.35,'#343337'],[.68,'#313034'],[.95,'#49464a'],[1,'#262528']])g.addColorStop(o,c);
  fx.fillStyle=g;fx.fillRect(0,0,1024,1024);noise(fx,1024,1024,9);
  make(scene,new T.CircleGeometry(R,256),basic({map:texture(fc)}),0,0,0).rotation.x=-Math.PI/2;
  make(scene,new T.CircleGeometry(R,192),basic({color:'#212125',side:T.BackSide}),0,H,0).rotation.x=-Math.PI/2;
  const sc=makeCanvas(256,256),sx=sc.getContext('2d');
  sx.shadowColor='#000d';sx.shadowBlur=14;sx.fillStyle='#000';sx.fillRect(23,23,210,210);
  const shadow=texture(sc);
  const layer=options=>basic({transparent:true,depthWrite:false,...options});
  const frames=[],surfaces=[];
  const ray=new T.Raycaster(),ndc=new T.Vector2();
  const cache=new Map(),reduced=matchMedia('(prefers-reduced-motion: reduce)');
  let active=true,staging=false,items=[],position=0,version=0,cycle=0,plan=layout(70);
  const backlog=new Set();
  // One animation clock owns camera movement, transfers and opacity changes.
  // Hidden pictures are uploaded in small batches instead of all at once.
  function upload(record){
    if(!record?.map||record.resident)return;
    renderer.initTexture(record.map);record.resident=true;backlog.delete(record);
  }
  const fades=new Set();
  const corner=new T.Vector3();
  function composite(f){
    const alpha=f.angleOpacity*f.loaded;
    f.group.visible=alpha>0;
    f.alpha=alpha;
    if(alpha<=0)return;
    for(const mesh of f.group.children)mesh.material.opacity=mesh===f.sh ? .73*alpha : alpha;
    // Keep lettering clear of the lower-left masthead while the nearest
    // print exits. Use the actual projected bottom of the label.
    if(f.inside){
      corner.fromBufferAttribute(f.card.geometry.attributes.position,25);
      f.card.localToWorld(corner).project(camera);
      const screenY=(1-corner.y)*.5*innerHeight;
      f.card.material.opacity*=1-smooth(config.safe-30,config.safe+9,screenY);
    }
  }
  function paint(now=performance.now()) {
    if(!active||!items.length)return;
    for(const f of fades){
      const progress=reduced.matches?1:Math.min(1,Math.max(0,(now-f.since)/270));
      f.loaded=smooth(0,1,progress);composite(f);
      if(progress>=1)fades.delete(f);
    }
    if(backlog.size)upload(backlog.values().next().value);
    renderer.render(scene,camera);
    if(fades.size||backlog.size)schedule();
  }
  function art(item) {
    const key=item.id,old=cache.get(key);
    if(old){cache.delete(key);cache.set(key,old);return old}
    const record={map:null};
    record.ready=picture(item).then(canvas=>{
      if(!cache.has(key)||cache.get(key)!==record)return;
      record.map=texture(canvas);
      // Upload during prefetch instead of stalling the first visible frame.
      backlog.add(record);if(active&&!staging)schedule();
      return record.map;
    }).catch(()=>{if(cache.get(key)===record)cache.delete(key);return null});
    cache.set(key,record);return record;
  }
  function mount(f,record){
    const show=(map,fade)=>{
      if(f.record!==record||!map)return;
      f.print.material.map=map;
      f.loaded=fade?0:1;
      if(fade){f.since=performance.now();fades.add(f);schedule()}
    };
    fades.delete(f);
    f.record=record;
    if(record.map)show(record.map,false);
    else{f.loaded=0;record.ready.then(map=>show(map,true))}
  }
  // Three concentric backing surfaces share one buffer and one draw call.
  // Use hard, duplicated edges so that the mount and dark inset remain crisp.
  const metal=new T.Color('#b8b2a7'),ink=new T.Color('#131314'),paper=new T.Color('#f1efe9');
  function borderGeometry(){
    const geo=new T.BufferGeometry();
    for(const attr of ['position','color'])geo.setAttribute(attr,new T.BufferAttribute(new Float32Array(20*3),3));
    const indices=[];
    for(const start of [0,8])for(let i=0;i<4;i++){
      const a=start+i,b=start+(i+1)%4;
      indices.push(a,b,b+4,a,b+4,a+4);
    }
    indices.push(16,17,18,16,18,19);geo.setIndex(indices);return geo;
  }
  function border(geo,w,h,light){
    const {position:p,color:c}=geo.attributes;
    function quad(index,extra,color){
      for(let j=0;j<4;j++){
        p.setXYZ(index+j,(j===1||j===2 ? .5 : -.5)*(w+extra),(j>=2 ? .5 : -.5)*(h+extra),0);
        c.setXYZ(index+j,color.r,color.g,color.b);
      }
    }
    quad(0,.09,metal);quad(4,.035,metal);quad(8,.035,ink);quad(12,0,ink);quad(16,0,light?paper:ink);
    p.needsUpdate=c.needsUpdate=true;geo.computeBoundingSphere();
  }
  function buildFrame(inside,slot) {
    const group=new T.Group();scene.add(group);
    const sh=make(group,new T.PlaneGeometry(1,1,32,1),layer({map:shadow}),0,-.055,0);
    const side=make(group,box,layer({color:'#252426'}),0,0,.052);
    const board=make(group,borderGeometry(),layer({vertexColors:true}),0,0,.114);
    const print=make(group,new T.PlaneGeometry(1,1),layer({}),0,0,.117);
    const label=makeCanvas(640,128),context=label.getContext('2d');
    const card=make(group,new T.PlaneGeometry(1,1,24,1),layer({map:texture(label)}),0,0,0);
    // Order transparent layers inside each frame, then draw whole frames back to front.
    group.children.forEach((mesh,i)=>mesh.renderOrder=i);
    const frame={inside,slot,group,sh,side,board,print,card,label,context,idx:-1,loaded:0,alpha:0,angleOpacity:0};
    for(const mesh of [side,print,card]){mesh.userData.frame=frame;surfaces.push(mesh)}
    frames.push(frame);
  }
  // Alternate which side is populated first so the nearest images load first.
  for(let i=0;i<11;i++){buildFrame(false,i);if(i<6)buildFrame(true,i)}
  function setArt(f,item) {
    const ratio=item.width/item.height;
    const width=Math.min(f.inside?2.84:2.84*Math.sqrt(plan.scale),(f.inside?1.935:plan.outerHeight)*ratio),height=width/ratio;
    f.sh.scale.set((width+.10)*1.21,(height+.09)*1.23,1);
    // A flat shadow intersects the curved wall and leaves a rectangular cutoff.
    const coords=f.sh.geometry.attributes.position;
    const r=f.inside?inner:R;
    for(let i=0;i<coords.count;i++){
      const dx=coords.getX(i)*f.sh.scale.x;
      const curve=r-Math.sqrt(r*r-dx*dx);
      coords.setZ(i,f.inside?-.007-curve:curve-.012);
    }
    coords.needsUpdate=true;
    f.side.scale.set(width+.104,height+.104,.11);
    border(f.board.geometry,width,height,item.light);
    f.print.scale.set(width,height,1);
    mount(f,art(item));
    // Conform the label to the cylinder instead of hiding it at a fixed angle.
    const dx0=f.inside ? Math.max(-.04,-width*.5+.84) : -width*.5+.71;
    f.card.scale.set(1.42,.284,1);f.card.position.set(dx0,-height*.5-.29,0);
    const cardPos=f.card.geometry.attributes.position;
    for(let i=0;i<cardPos.count;i++){
      const dx=dx0+cardPos.getX(i)*1.42;
      const depth=r-Math.sqrt(r*r-dx*dx);
      cardPos.setZ(i,.014+(f.inside?-depth:depth));
    }
    cardPos.needsUpdate=true;
    f.card.geometry.computeBoundingSphere();
    const x=f.context;
    x.clearRect(0,0,640,128);x.fillStyle='#fffef8';
    x.font='500 43px Arial';x.fillText(item.title,0,45,634);
    x.font='32px Arial';x.fillStyle='#eeeae5';x.fillText(item.series,0,100,634);
    f.card.material.map.needsUpdate=true;
  }
  const config={};
  function resize(){
    const w=innerWidth,h=innerHeight,ratio=w/h;
    const narrow=ratio<.75;
    const framingChanged=config.narrow!==narrow;
    config.narrow=narrow;
    if(items.length&&framingChanged){plan=planFor(items.length);lights(outside,plan.outer,28);lights(pillar,plan.inner,19);for(const f of frames)f.idx=-1}
    renderer.setPixelRatio(Math.min(1.75,devicePixelRatio,Math.sqrt(2950000/(w*h))));renderer.setSize(w,h,false);
    camera.aspect=ratio;
    camera.fov=narrow?Math.min(89,Math.max(58,Math.atan(.435/ratio)*360/Math.PI)):Math.max(53,Math.atan(.747/ratio)*360/Math.PI);
    camera.updateProjectionMatrix();
    const yaw=narrow?1.164:Math.max(-.20,Math.min(-.112,.377-Math.atan(ratio*.32)));
    const pitch=narrow?-.16:-.108;
    camera.position.set(narrow?13.97:15.32,2.18,0);
    camera.lookAt(camera.position.x+Math.sin(yaw),camera.position.y+pitch,-Math.cos(yaw));
    camera.updateMatrixWorld();
    const intro=document.getElementById('intro');
    if(intro.offsetHeight)config.safe=intro.offsetTop;
    config.outer=narrow ? .094 : .293;config.inner=.404;
    update(position);
  }
  function update(value) {
    position=value;
    if(!items.length||!active||staging)return;
    const turn=position*plan.pitch;
    outside.rotation.y=phase(false,config.outer,plan)-turn;
    pillar.rotation.y=config.inner-turn;
    for(const f of frames){
      const {idx,theta,alpha,warm}=bay(f.inside,f.slot,position,items.length,f.inside?config.inner:config.outer,plan);
      f.angleOpacity=alpha;
      f.warm=warm;
      if(!warm){f.group.visible=false;f.alpha=0;continue}
      if(f.idx!==idx||!cache.has(items[idx].id)||cache.get(items[idx].id)!==f.record){
        setArt(f,items[idx]);f.idx=idx;
      }
      if(alpha<=0){f.group.visible=false;f.alpha=0;continue}
      const detail=study(f.inside,items.length,theta);
      const dx=detail*(f.inside ? .45 : smooth(.60,1.17,theta)*.7+.15),dy=detail*(f.inside ? .63 : .36);
      if(f.cropX!==dx||f.cropY!==dy||f.detail!==detail){
        const uv=f.print.geometry.attributes.uv;
        uv.setXY(0,dx,1-detail+dy);uv.setXY(1,1-detail+dx,1-detail+dy);
        uv.setXY(2,dx,dy);uv.setXY(3,1-detail+dx,dy);
        uv.needsUpdate=true;f.cropX=dx;f.cropY=dy;f.detail=detail;
      }
      const r=f.inside?inner+.017:R-.023;
      f.group.position.set(r*Math.cos(theta),center+(f.inside ? .09 : 0),-r*Math.sin(theta));
      f.group.rotation.y=theta+(f.inside?Math.PI/2:-Math.PI/2);
      f.group.renderOrder=-f.group.position.distanceToSquared(camera.position);
      composite(f);
    }
    const main=Math.round(value);
    if(main!==cycle){
      cycle=main;
      for(const delta of [-1,1,7,8,-2]){
        if(Math.abs(delta)<items.length)art(items[wrap(main+delta,items.length)]);
      }
      if(cache.size>25){
        const used=new Set(frames.filter(f=>f.warm).map(f=>f.record));
        for(const [key,record] of cache){
          if(!used.has(record)){backlog.delete(record);record.map?.dispose();cache.delete(key)}
          if(cache.size<=20)break;
        }
      }
    }
    paint();
  }
  function hitAt(x,y){
    ndc.set(2*x/innerWidth-1,1-2*y/innerHeight);ray.setFromCamera(ndc,camera);
    const hits=ray.intersectObjects(surfaces,false);
    return hits.find(h=>h.object.visible&&h.object.parent.visible&&h.object.material.opacity>.15)?.object.userData.frame;
  }
  function locate(x,y,padding=0){
    if(staging||!active)return null;
    let frame=hitAt(x,y);
    if(!frame&&padding)for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
      frame=hitAt(x+padding*dx,y+padding*dy);
      if(frame)break;
    }
    if(!frame)return null;
    const points=[[-.5,-.5],[-.5,.5],[.5,-.5],[.5,.5]].map(([u,v])=>
      new T.Vector3(u,v,0).applyMatrix4(frame.side.matrixWorld).project(camera));
    const xs=points.map(p=>(p.x+1)*innerWidth/2),ys=points.map(p=>(1-p.y)*innerHeight/2);
    const left=Math.max(0,Math.min(...xs)),top=Math.max(0,Math.min(...ys));
    return {i:frame.idx,rect:{left,top,width:Math.min(innerWidth,Math.max(...xs))-left,height:Math.min(innerHeight,Math.max(...ys))-top}};
  }
  const planFor=n=>config.narrow?{...layout(70),outerHeight:2.41,offset:layout(n).offset}:layout(n);
  function lights(wall,count,base){
    const t=wall.material.map;
    t.repeat.x=count;t.offset.x=.5-.5*count/base;
  }
  async function display(list,p){
    const current=++version;
    staging=true;position=p;
    const next=planFor(list.length);
    // Keep the previous complete scene on screen until the visible set is ready.
    const first=new Set();
    for(const f of frames){
      const v=bay(f.inside,f.slot,p,list.length,f.inside?config.inner:config.outer,next);
      if(v.alpha>0)first.add(art(list[v.idx]).ready);
    }
    let timer;
    await Promise.race([Promise.all(first),new Promise(resolve=>{timer=setTimeout(resolve,1350)})]);
    clearTimeout(timer);
    if(version!==current)return;
    staging=false;items=list;plan=planFor(list.length);cycle=NaN;
    lights(outside,plan.outer,28);lights(pillar,plan.inner,19);
    fades.clear();
    for(const f of frames){f.idx=-1;f.warm=false;f.group.visible=false;f.angleOpacity=0}
    update(position);
  }
  canvas.addEventListener('webglcontextlost',event=>{event.preventDefault();active=false;onLost()});
  addEventListener('resize',resize);
  document.fonts.ready.then(resize);
  resize();
  return {update,locate,display,setActive(a){active=a;if(a)resize()}};
}

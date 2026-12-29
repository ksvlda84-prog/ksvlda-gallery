const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
export const smooth=(a,b,x)=>{
  const t=clamp((x-a)/(b-a),0,1);
  return t*t*(3-2*t);
};
export const wrap=(v,n)=>((v%n)+n)%n;
const TAU=Math.PI*2;


// Keep the two walls in phase in smaller exhibitions. One step still moves
// exactly one artwork, regardless of spacing or the size of the collection.
export function layout(length){
  const outer=length<=4?16:length===5?20:length===6?24:28;
  const inner=length<=5?outer:19;
  const pitch=TAU/outer;
  return {outer,inner,pitch,innerPitch:TAU/inner,scale:28/outer,
    outerHeight:length<=4?2.41:length<=6?2.29:2.09,
    offset:length<=6?length-1:Math.min(7,length-1)};
}

// Integrate a critically damped spring in seconds. Limit the spring's reach
// instead of clipping the position or zeroing the velocity on a reversal.
export function advance(x,velocity,target,dt,drag=false,scale=1){
  const w=drag?37:13.6;
  const cruise=(drag?10.4:4.15)/Math.sqrt(scale);
  const reach=2*cruise/w;
  // Limit angular acceleration as well as cruise speed. A rapid reversal
  // should take several frames to brake, even on a 30 Hz display.
  const acceleration=(drag?286:52)/Math.sqrt(scale);
  let remain=clamp(dt,0,.065);
  while(remain>1e-8){
    const t=Math.min(1/120,remain),delta=clamp(x-target,-reach,reach);
    const decay=Math.exp(-w*t),c=velocity+w*delta;
    const next=(velocity-w*c*t)*decay;
    const change=clamp(next-velocity,-acceleration*t,acceleration*t);
    x+=Math.abs(next-velocity)>acceleration*t
      ? (velocity+.5*change)*t
      : delta*(decay-1)+c*t*decay;
    velocity+=change;
    remain-=t;
  }
  if(Math.abs(x-target)<.00025&&Math.abs(velocity)<.005)return [target,0];
  return [x,velocity];
}
export function wheelDelta(event){
  const raw=Math.abs(event.deltaY)>=Math.abs(event.deltaX)?event.deltaY:event.deltaX;
  if(!raw)return 0;
  if(event.deltaMode===2)return Math.sign(raw);
  if(event.deltaMode===1)return clamp(raw/3,-1,1);
  return clamp(raw/425,-.32,.32);
}
export function settle(start,goal){
  const n=Math.round(goal)||0;
  if(Math.abs(goal-start)>.16&&n===Math.round(start))return n+Math.sign(goal-start);
  return n;
}
export function release(start,goal,speed,elapsed){
  const coast=clamp(speed,-4,4)*.105*(1-smooth(24,118,elapsed));
  return settle(start,goal+coast);
}
// Coarse mouse notches and trackpad impulses have very different units.
// Follow the latter continuously, then let the same spring finish the snap.
export function scrollIntent(e,current,goal,state,now,scale=1){
  const raw=Math.abs(e.deltaY)>=Math.abs(e.deltaX)?e.deltaY:e.deltaX;
  const dir=Math.sign(raw),delta=wheelDelta(e);
  if(!dir)return null;
  const apart=!state||now-state.time>145;
  const changed=!apart&&dir!==state.dir;
  const notch=e.deltaMode===2||(e.deltaMode===1&&Math.abs(raw)>=3)||
    (e.deltaMode===0&&[100,120].includes(Math.abs(raw))&&(apart||state.notch));
  const start=apart||changed?Math.round(current):state.start;
  const base=changed?current:goal;
  const travel=notch?Math.round(base)+dir:base+delta/Math.sqrt(scale);
  const bound=notch?2.1:1.28;
  return {start,time:now,dir,notch,goal:clamp(travel,current-bound,current+bound)};
}

export const phase=(inside,origin,plan)=>!inside&&origin>.2?origin+Math.min(.047,(plan.scale-1)*.075):origin;

// Only very short collections need detail studies. Their main print always
// keeps its original composition. A click on a study opens the same full work.
export function study(inside,count,theta){
  if(count>3)return 0;
  if(inside)return count===1 ? .49 : .38;
  if(count===1)return .55*smooth(.42,.67,theta);
  return count===2 ? .44*smooth(.75,1.08,theta):0;
}
// Reuse only bays hidden beyond the frustum, including for a one-work show.
// The centre of the first frame coincides with the centre of its pool of light.
export function bay(inside,slot,position,length,origin,plan=layout(length)){
  const pitch=inside?plan.innerPitch:plan.pitch,angle=position*plan.pitch;
  const near=Math.floor(angle/pitch)-2;
  const k=near+wrap(slot-near,inside?6:11);
  const centre=phase(inside,origin,plan);
  const theta=centre+k*pitch-angle;
  const idx=wrap(k+(inside?plan.offset:0),length);
  const far=plan.outer===16?1.514:1.825;
  const alpha=inside ? smooth(-.18,.02,theta)*(1-smooth(.48,.655,theta))
                     : smooth(-.19,-.045,theta)*(1-smooth(far-.265,far,theta));
  return {theta,idx,alpha,warm:inside ? theta>-.38&&theta<1.10 : theta>-.29&&theta<1.94};
}

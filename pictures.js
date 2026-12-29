// Display copies only. A single decode supplies several neighbouring frames.
const sheets=new Map(), thumbs=new Map(), large=new Map();
function memo(cache,key,limit,load) {
  let promise=cache.get(key);
  if(promise)cache.delete(key);
  else {
    promise=Promise.resolve().then(load);
    promise.catch(()=>{if(cache.get(key)===promise)cache.delete(key)});
  }
  cache.set(key,promise);
  if(cache.size>limit)cache.delete(cache.keys().next().value);
  return promise;
}
async function decode(url){
  const img=new Image();
  img.decoding='async';img.src=url;
  await img.decode();return img;
}
function crop(image,x,y,w,h,limit){
  const canvas=document.createElement('canvas');
  const scale=Math.min(1,limit/Math.max(w,h));
  canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));
  const ctx=canvas.getContext('2d');
  ctx.drawImage(image,x,y,w,h,0,0,canvas.width,canvas.height);
  return canvas;
}
export function picture(item,kind='wall'){
  const high=kind==='view';
  return memo(high?large:thumbs,item.id,high?4:26,async()=>{
    const [url,...area]=item[kind];
    const sheet=await memo(sheets,url,4,()=>decode(url));
    return crop(sheet,...area,high?1152:536);
  });
}
export function paint(target,source,title){
  target.width=source.width;target.height=source.height;
  target.setAttribute('aria-label',title);
  target.getContext('2d').drawImage(source,0,0);
}
export function protectArtwork(){
  const area='#gallery,#flat,.card,#full,#zoom';
  for(const name of ['contextmenu','dragstart','selectstart']){
    document.addEventListener(name,e=>{if(e.target.closest?.(area))e.preventDefault()},true);
  }
  document.addEventListener('copy',e=>{
    if(e.target.closest?.(area) || (document.querySelector('#detail[open],#zoom[open]') &&
      !e.target.closest?.('input,textarea,[contenteditable=true]') && !String(getSelection()).trim()))e.preventDefault();
  });
}

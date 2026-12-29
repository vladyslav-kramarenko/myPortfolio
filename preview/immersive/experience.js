// Progressive scroll-driven enhancement on desktop, tablet and phone.
// Only schedule work on scroll, pointer movement, viewport changes or scene entry.
const hero = document.querySelector('.hero');
const scene = hero?.querySelector('.scene');
const bridge = document.querySelector('.desk-paper-bridge');
const projects = document.getElementById('featuredProjects');
const archive = document.querySelector('#experience .timeline');
const industries = [...document.querySelectorAll('.industry-scene')];
const orbit = document.querySelector('.prolisok-orbit');
const orbitSheets = [...(orbit?.querySelectorAll('.orbit-sheet')||[])];
const justcat = document.querySelector('.justcat-preview');
const justcatSheets = [...(justcat?.querySelectorAll('.justcat-strip')||[])];
const motion = matchMedia('(prefers-reduced-motion: no-preference)');
const desktop = matchMedia('(min-width: 981px)');
const finePointer = matchMedia('(pointer: fine) and (hover: hover)');
const root = document.documentElement;
const clamp = (n,min=0,max=1) => Math.min(max,Math.max(min,n));
const ease = n => n*n*(3-2*n);

let frame=0,pointerX=0,pointerY=0,heroVisible=true;
let track=null, lastPaper=-1;
// Chrome's mobile address bar changes innerHeight without changing the document's scroll path.
// The fold has one scroll range per layout width; never reset it on toolbar resize or visibility changes.
function measureTrack(){
  if(!bridge)return;
  const width=root.clientWidth;
  if(track&&track.width===width)return;
  const height=innerHeight;
  const top=bridge.getBoundingClientRect().top+scrollY;
  const start=Math.max(0,top-height*.94);
  const end=Math.max(start+90,top-height*.48);
  track={width,start,end,height};
  lastPaper=-1;
}
function updatePaper(){
  if(!bridge)return;
  measureTrack();
  const progress=clamp((scrollY-track.start)/(track.end-track.start));
  const eased=ease(progress);
  if(eased===lastPaper)return;
  lastPaper=eased;
  const wide=track.width>=981;
  const left=(wide?53:31)*(1-eased);
  const right=(wide?83:69)+(wide?17:31)*eased;
  bridge.style.setProperty('--paper-left',left.toFixed(2)+'%');
  bridge.style.setProperty('--paper-right',right.toFixed(2)+'%');
}
let arts=[];
const visibleArts=new Set();
const resetProperties=(element,keys)=>keys.forEach(key=>element?.style.removeProperty(key));
let observer;
function clearArt(art) {
  art.classList.remove('immersive-flow-active');
  resetProperties(art,['--chart-scale','--chart-opacity','--image-offset','--image-scale','--lagrange-progress','--lagrange-curve-offset','--leo-drive-first','--leo-x']);
  if(art.classList.contains('art-leo')){art.dataset.leoFrame='0';art.dataset.leoSheet='0'}
}
function update(){
  frame=0;
  if(document.hidden||!motion.matches)return;
  measureTrack();
  const viewport=track?.height??innerHeight;
  const wide=desktop.matches&&finePointer.matches;
  if(heroVisible&&hero&&scene){
    const rect=hero.getBoundingClientRect();
    const progress=clamp(-rect.top/Math.max(1,rect.height*(wide ? .75 : .62)));
    const eased=ease(progress);
    // On touch devices, keep a stronger, slower camera drift as the page scrolls.
    scene.style.setProperty('--camera-x',`${wide?pointerX*(1-progress):0}px`);
    scene.style.setProperty('--camera-y',`${wide?pointerY*(1-progress)-progress*18:eased*48}px`);
    scene.style.setProperty('--camera-scale',(1+eased*(wide ? .055 : .14)).toFixed(3));
  }
  // Always settle the fold, even after a fast swipe that skips the whole bridge.
  updatePaper();
  // Stable layout viewport; no text animation and no timers. Recompute on fast swipes.
  if(archive){
    const rect=archive.getBoundingClientRect();
    archive.style.setProperty('--archive-progress',clamp((viewport*.68-rect.top)/Math.max(1,rect.height)).toFixed(3));
  }
  for(const industry of industries){
    const rect=industry.getBoundingClientRect();
    const progress=ease(clamp((viewport*.92-rect.top)/Math.max(1,viewport*.5)));
    industry.style.setProperty('--industry-progress',progress.toFixed(3));
    if(industry===orbit){
      // The 35 original aerial frames are packed in seven lazy-loaded five-frame strips.
      // Skip updates until the requested strip is decoded; retain the last visible frame.
      const index=Math.round(progress*34), sheet=Math.floor(index/5);
      if(orbitSheets[sheet]?.complete&&orbitSheets[sheet].naturalWidth){
        orbit.dataset.orbitFrame=String(index);
        orbit.dataset.orbitSheet=String(sheet);
        orbit.style.setProperty('--orbit-x',(-20*(index%5))+'%');
      }
    } else if(industry===justcat){
      const index=Math.round(progress*39), sheet=Math.floor(index/5);
      if(justcatSheets[sheet]?.complete&&justcatSheets[sheet].naturalWidth){
        justcat.dataset.videoFrame=String(index);
        justcat.dataset.videoSheet=String(sheet);
        justcat.style.setProperty('--video-x',(-20*(index%5))+'%');
      }
    }
  }
  for(const art of visibleArts){
    if(!art.isConnected)continue;
    const rect=art.getBoundingClientRect();
    // A card's visible progress is tied to actual scrolling, not a one-time timer.
    const progress=clamp((viewport*.93-rect.top)/Math.max(1,viewport*.48));
    const smooth=ease(progress);
    if(art.classList.contains('art-data')){
      art.style.setProperty('--chart-scale',(.2+.8*smooth).toFixed(3));
      art.style.setProperty('--chart-opacity',(.6+.4*smooth).toFixed(3));
    }
    if(art.classList.contains('art-lagrange')){
      // Reveal the four knots first, then trace the actual interpolation curve.
      // Progress uses the stable layout viewport so mobile toolbar changes cannot restart it.
      art.style.setProperty('--lagrange-progress',clamp(progress/.36).toFixed(3));
      art.style.setProperty('--lagrange-curve-offset',(1-ease(clamp((progress-.30)/.70))).toFixed(3));
    }
    if(art.classList.contains('art-leo')){
      // Scrub the actual recorded start and gameplay, not a video player or engine.
      const index=Math.round(clamp((progress-.15)/.85)*54), sheet=Math.floor(index/5);
      const image=art.querySelector('.leo-film-strip[data-sheet="'+sheet+'"]');
      if(image?.complete&&image.naturalWidth){
        art.dataset.leoFrame=String(index);
        art.dataset.leoSheet=String(sheet);
        art.style.setProperty('--leo-x',(-20*(index%5))+'%');
        art.style.setProperty('--leo-drive-first',ease(clamp(index/6)).toFixed(3));
      }
    }
    if(art.classList.contains('art-live')){
      art.style.setProperty('--image-scale',(1.035+.07*smooth).toFixed(3));
      art.style.setProperty('--image-offset',`${(smooth-.5)*10}px`);
    }
  }
}
function schedule(){
  if(!frame&&!document.hidden&&motion.matches&&(heroVisible||bridge||visibleArts.size)){
    frame=requestAnimationFrame(update);
  }
}
function resetCamera(){
  if(frame)cancelAnimationFrame(frame);
  frame=0;pointerX=pointerY=0;
  resetProperties(scene,['--camera-x','--camera-y','--camera-scale']);
  // Preserve paper geometry while switching pointer modes or when the app is backgrounded.
}
function bindArts(){
  if(!projects)return;
  for(const art of arts){observer?.unobserve(art);clearArt(art)}
  visibleArts.clear();
  arts=[...projects.querySelectorAll('.art-data,.art-rag,.art-live,.art-lagrange')];
  for(const art of arts)for(const image of art.querySelectorAll('.leo-film-strip'))image.addEventListener('load',schedule,{once:true});
  if(observer)for(const art of arts)observer.observe(art);
  else for(const art of arts)visibleArts.add(art);
  schedule();
}
function configure(){
  root.classList.toggle('desk-motion',motion.matches);
  if(!motion.matches){
    resetCamera();
    resetProperties(bridge,['--paper-left','--paper-right']);
    lastPaper=-1;
    resetProperties(archive,['--archive-progress']);
    for(const industry of industries)resetProperties(industry,['--industry-progress']);
    if(orbit){orbit.dataset.orbitFrame='0';orbit.dataset.orbitSheet='0';resetProperties(orbit,['--orbit-x'])}
    if(justcat){justcat.dataset.videoFrame='0';justcat.dataset.videoSheet='0';resetProperties(justcat,['--video-x'])}
  }
  bindArts();
  schedule();
}
if('IntersectionObserver' in window){
  observer=new IntersectionObserver(entries=>{
    for(const entry of entries){
      const target=entry.target;
      if(target===hero)heroVisible=entry.isIntersecting;
      else if(arts.includes(target)){
        if(entry.isIntersecting){
          visibleArts.add(target);
          if(entry.intersectionRatio>=.25&&motion.matches&&!document.hidden)target.classList.add('immersive-flow-active');
        }else{
          visibleArts.delete(target);
          clearArt(target);
        }
      }
    }
    schedule();
  },{threshold:[0,.25],rootMargin:'0px'});
  if(hero)observer.observe(hero);
}
if(projects){
  // Existing script can rebuild cards from featured-projects.json.
  const mutations=new MutationObserver(bindArts);
  mutations.observe(projects,{childList:true});
}
for(const sheet of [...orbitSheets,...justcatSheets])sheet.addEventListener('load',schedule,{once:true});
addEventListener('scroll',schedule,{passive:true});
addEventListener('resize',schedule,{passive:true});
// Some Android browsers also resize the visual viewport without firing window.resize.
window.visualViewport?.addEventListener('resize',schedule,{passive:true});
hero?.addEventListener('pointermove',event=>{
  if(!finePointer.matches||event.pointerType==='touch'||!desktop.matches||!motion.matches)return;
  const rect=hero.getBoundingClientRect();
  pointerX=clamp((event.clientX-rect.left)/rect.width-.5,-.5,.5)*12;
  pointerY=clamp((event.clientY-rect.top)/rect.height-.5,-.5,.5)*8;
  schedule();
},{passive:true});
hero?.addEventListener('pointerleave',()=>{pointerX=pointerY=0;schedule()});
motion.addEventListener('change',configure);
matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change',configure);
desktop.addEventListener('change',configure);
finePointer.addEventListener('change',configure);
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){if(frame)cancelAnimationFrame(frame);frame=0;pointerX=pointerY=0;for(const art of arts)clearArt(art)}
  else configure();
});
configure();

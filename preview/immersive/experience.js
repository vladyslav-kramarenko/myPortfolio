// Progressive enhancement. No rendering loop, new dependencies or scroll interception.
const hero = document.querySelector('.hero');
const scene = hero?.querySelector('.scene');
const bridge = document.querySelector('.desk-paper-bridge');
const projects = document.getElementById('featuredProjects');
const motion = matchMedia('(prefers-reduced-motion: no-preference)');
const desktop = matchMedia('(min-width: 981px)');
const finePointer = matchMedia('(pointer: fine) and (hover: hover)');
const clamp = (n, min = 0, max = 1) => Math.min(max, Math.max(min, n));

let frame = 0, pointerX = 0, pointerY = 0;
let heroVisible = true, bridgeVisible = true;
const root = document.documentElement;

function update() {
  frame = 0;
  if (document.hidden || !motion.matches || !desktop.matches || !hero || !scene || !bridge) return;
  const viewport = innerHeight;
  if (heroVisible) {
    const rect = hero.getBoundingClientRect();
    const progress = clamp(-rect.top / Math.max(1,rect.height * .75));
    scene.style.setProperty('--camera-x', `${pointerX * (1-progress)}px`);
    scene.style.setProperty('--camera-y', `${pointerY * (1-progress) - progress*18}px`);
    scene.style.setProperty('--camera-scale', (1 + progress*.055).toFixed(3));
  }
  if (bridgeVisible) {
    const rect = bridge.getBoundingClientRect();
    const progress = clamp((viewport*.94 - rect.top) / (viewport*.48));
    const eased = progress*progress*(3-2*progress);
    const left = 53*(1-eased), right = 83+17*eased;
    bridge.style.setProperty('--paper-left', `${left.toFixed(2)}%`);
    bridge.style.setProperty('--paper-right', `${right.toFixed(2)}%`);
  }
}
function schedule() {
  if (!frame && !document.hidden && motion.matches && desktop.matches && (heroVisible || bridgeVisible)) {
    frame = requestAnimationFrame(update);
  }
}
function resetCamera() {
  if (frame) cancelAnimationFrame(frame);
  frame = 0; pointerX = pointerY = 0;
  ['--camera-x','--camera-y','--camera-scale'].forEach(key => scene?.style.removeProperty(key));
  ['--paper-left','--paper-right'].forEach(key => bridge?.style.removeProperty(key));
}
function configure() {
  root.classList.toggle('desk-motion', motion.matches && desktop.matches);
  resetCamera();
  schedule();
}
if (hero && scene && bridge) {
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.target === hero) heroVisible = entry.isIntersecting;
        if (entry.target === bridge) bridgeVisible = entry.isIntersecting;
      }
      schedule();
    },{rootMargin:'100px 0px'});
    observer.observe(hero); observer.observe(bridge);
  }
  addEventListener('scroll',schedule,{passive:true});
  addEventListener('resize',schedule,{passive:true});
  hero.addEventListener('pointermove',event => {
    if (!finePointer.matches || event.pointerType === 'touch' || !desktop.matches || !motion.matches) return;
    const rect = hero.getBoundingClientRect();
    pointerX = clamp((event.clientX-rect.left)/rect.width-.5,-.5,.5)*12;
    pointerY = clamp((event.clientY-rect.top)/rect.height-.5,-.5,.5)*8;
    schedule();
  },{passive:true});
  hero.addEventListener('pointerleave',()=>{pointerX=pointerY=0;schedule()});
  motion.addEventListener('change',configure);
  desktop.addEventListener('change',configure);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)resetCamera();else schedule()});
  configure();
}

// Featured cards are recreated from featured-projects.json by the existing script.
// Rebind to the actual rendered node but play at most once per page navigation.
if (projects && 'IntersectionObserver' in window) {
  let observed = null, played = false;
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting || played || entry.target !== observed || !motion.matches || document.hidden) continue;
      played=true;
      entry.target.classList.add('immersive-flow-active');
      observer.disconnect();
      mutations.disconnect();
    }
  },{threshold:.35});
  function bind() {
    if (played) return;
    const next = projects.querySelector('.art-data');
    if (next === observed) return;
    if (observed) observer.unobserve(observed);
    observed = next;
    if (observed) observer.observe(observed);
  }
  const mutations = new MutationObserver(bind);
  mutations.observe(projects,{childList:true});
  bind();
  // A reduced-motion change or a tab becoming visible can occur without crossing the threshold.
  function refresh() {
    if (!played && observed && motion.matches && !document.hidden) {
      observer.unobserve(observed);
      observer.observe(observed);
    }
  }
  motion.addEventListener('change',refresh);
  document.addEventListener('visibilitychange',refresh);
}

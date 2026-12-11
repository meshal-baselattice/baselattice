/* A restrained 2D facial prototype on the approved, unchanged neutral bitmap.
   The source has no authored brows/mouth rig: photo patches and soft creases are
   audition controls, not a claim of a finished fur/face rig. The optional head
   wrapper reuses the existing quiet Voice animation; the body stays grounded. */
(() => {
  let nextId=0;
  const clamp=value=>Math.max(0,Math.min(1,value));
  const ease=value=>{const x=clamp(value);return x*x*(3-2*x);};
  const pulse=(time,rise,hold,fall)=>time<0?0:time<rise?ease(time/rise):time<rise+hold?1:1-ease((time-rise-hold)/fall);
  const blinkAt=time=>time<0?0:time<90?ease(time/90):time<120?1:1-ease((time-120)/130);
  const AUTO_BLINK_INTERVAL=3000;

  class MicroFace {
    constructor(art,options={}){
      this.art=art;this.image=art.querySelector('img');this.svg=null;this.frame=0;this.timer=0;this.resolve=null;
      this.auto=options.auto??art.dataset.microAuto==='true';this.strength=.65;this.visible=true;
      this.autoBeat=0;this.nextAutoAt=0;
      this.head=null;this.headAvailable=false;this.headEnabled=options.headMotion??art.dataset.headMotion==='true';
      this.gridHint=null;this.gridFrame=0;
      this.reduced=matchMedia('(prefers-reduced-motion: reduce)');
      this.viewport=matchMedia(`(min-width: ${Number(art.dataset.microMinWidth)||0}px)`);
      this.observer=new IntersectionObserver(entries=>{
        const wasVisible=this.visible;
        this.visible=entries[0].isIntersecting;
        if(!this.visible)this.stop({reason:'offscreen'});
        else if(!wasVisible)this.ensure().then(()=>{this.syncHeadMotion();this.schedule(false);});
      },{threshold:.15});
      this.observer.observe(art);
      this.onVisibility=()=>{if(document.hidden)this.stop({reason:'hidden'});else{this.syncHeadMotion();this.schedule(false);}};
      this.onPreference=()=>{
        this.stop({reason:'preference'});
        if(this.svg)this.svg.hidden=this.reduced.matches||!this.viewport.matches;
        if(!this.reduced.matches)this.ensure().then(()=>{this.syncHeadMotion();this.schedule(false);});
      };
      this.onViewport=()=>{this.stop({reason:'viewport'});this.ensure().then(()=>{this.syncHeadMotion();this.schedule(false);});};
      document.addEventListener('visibilitychange',this.onVisibility);
      this.reduced.addEventListener('change',this.onPreference);
      this.viewport.addEventListener('change',this.onViewport);
      this.ready=this.ensure().then(ok=>{if(ok)this.schedule(true);return ok;});
    }
    async ensure(){
      if(!this.viewport.matches){if(this.svg)this.svg.hidden=true;return false;}
      if(this.svg){this.svg.hidden=this.reduced.matches;this.syncHeadMotion();return true;}
      if(this.building)return this.building;
      this.building=(async()=>{
        try{await this.image.decode();}catch{return false;}
        if(!this.viewport.matches)return false;
        const source=this.image.currentSrc||this.image.src;
        if(source.startsWith('data:image/gif'))return false;
        const id=`rodo-face-${++nextId}`;
        const eyes=[{x:113,y:170.5,rx:21,ry:26,sx:98,sy:224,sw:38,sh:24,top:'#d0c2ab',bottom:'#e7d4c1'},
          {x:245.5,y:171,rx:21.5,ry:26.5,sx:225,sy:224,sw:38,sh:24,top:'#b29d86',bottom:'#cbb8a3'}];
        const eyeDefs=eyes.map((e,i)=>`<linearGradient id="${id}-skin-${i}" x2="0" y2="1"><stop stop-color="${e.top}"/><stop offset="1" stop-color="${e.bottom}"/></linearGradient><clipPath id="${id}-eye-${i}"><ellipse cx="${e.x}" cy="${e.y}" rx="${e.rx}" ry="${e.ry}"/></clipPath><mask id="${id}-eye-feather-${i}"><ellipse cx="${e.x}" cy="${e.y}" rx="${e.rx}" ry="${e.ry}" fill="url(#${id}-feather)"/></mask><clipPath id="${id}-cover-${i}"><rect data-cover="${i}" x="${e.x-e.rx}" y="${e.y-e.ry}" width="${2*e.rx}" height="0"/></clipPath>`).join('');
        const eyeLayers=eyes.map((e,i)=>{
          const sx=2*e.rx/e.sw,sy=2*e.ry/e.sh;
          return `<g clip-path="url(#${id}-eye-${i})" mask="url(#${id}-eye-feather-${i})" filter="url(#${id}-soft)"><g clip-path="url(#${id}-cover-${i})"><ellipse cx="${e.x}" cy="${e.y}" rx="${e.rx}" ry="${e.ry}" fill="url(#${id}-skin-${i})"/><image data-photo="true" x="${e.x-e.rx-e.sx*sx}" y="${e.y-e.ry-e.sy*sy}" width="${373*sx}" height="${520*sy}" opacity=".22"/></g><path data-eye-line="${i}" d="M${e.x-15} ${e.y+2.5} Q${e.x} ${e.y+10} ${e.x+15} ${e.y+2.5}" fill="none" stroke="#3c2b22" stroke-width="2.5" stroke-linecap="round" opacity="0"/></g>`;
        }).join('');
        const wrapper=document.createElement('div');
        wrapper.innerHTML=`<svg xmlns="http://www.w3.org/2000/svg" class="rodo-micro-face" viewBox="0 0 373 520" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">
          <defs>${eyeDefs}<filter id="${id}-soft"><feGaussianBlur stdDeviation=".45"/></filter><filter id="${id}-brow-soft"><feGaussianBlur stdDeviation=".7"/></filter>
          <radialGradient id="${id}-feather"><stop offset="0" stop-color="white"/><stop offset=".8" stop-color="white"/><stop offset="1" stop-color="black"/></radialGradient>
          <mask id="${id}-mouth"><ellipse cx="179" cy="214.5" rx="39" ry="14" fill="url(#${id}-feather)"/></mask>
          <mask id="${id}-cheeks"><ellipse cx="82" cy="228" rx="17" ry="11" fill="url(#${id}-feather)"/><ellipse cx="273" cy="225" rx="10" ry="8" fill="url(#${id}-feather)"/></mask></defs>
          <g data-cheeks="true" mask="url(#${id}-cheeks)" opacity="0"><image data-photo="true" data-cheek-photo="true" width="373" height="520" x="0" y="0"/></g>
          <g data-smile="true" opacity="0"><g mask="url(#${id}-mouth)"><image data-photo="true" width="373" height="1040" x="0" y="-252"/></g><path data-mouth="true" d="M149 209.5 Q179 230.5 209 209.5" fill="none" stroke="#493126" stroke-width="5.2" stroke-linecap="round" filter="url(#${id}-soft)"/></g>
          ${eyeLayers}
          <g data-brows="true" opacity="0" fill="none" stroke="#8c735d" stroke-width="1.8" stroke-linecap="round" filter="url(#${id}-brow-soft)"><path d="M94 107 Q113 102 132 107"/><path d="M226 107 Q245.5 102 265 107"/></g>
        </svg>`;
        const svg=wrapper.firstElementChild;
        svg.querySelectorAll('[data-photo]').forEach(node=>{node.setAttribute('href',source);node.setAttribute('preserveAspectRatio','none');});
        const head=document.createElement('span');head.className='rodo-micro-head';head.setAttribute('aria-hidden','true');
        const headImage=document.createElement('img');headImage.className='rodo-micro-head-image';headImage.src=source;headImage.alt='';headImage.width=373;headImage.height=520;headImage.decoding='async';
        try{await headImage.decode();this.headAvailable=true;}catch{this.headEnabled=false;}
        head.append(headImage,svg);this.art.append(head);
        this.head=head;this.svg=svg;this.image.classList.add('rodo-micro-body');this.art.dataset.headReady='true';this.svg.hidden=this.reduced.matches;
        this.eyes=eyes;this.covers=[...this.svg.querySelectorAll('[data-cover]')];this.lines=[...this.svg.querySelectorAll('[data-eye-line]')];
        this.smile=this.svg.querySelector('[data-smile]');this.mouth=this.svg.querySelector('[data-mouth]');
        this.brows=this.svg.querySelector('[data-brows]');this.cheeks=this.svg.querySelector('[data-cheeks]');this.cheekPhoto=this.svg.querySelector('[data-cheek-photo]');
        this.mountGridHint();
        this.draw({});this.syncHeadMotion();this.emit('ready');return true;
      })();
      const result=await this.building;this.building=null;return result;
    }
    allowed(){return Boolean(this.svg)&&this.viewport.matches&&!this.reduced.matches&&!document.hidden&&this.visible;}
    mountGridHint(){
      if(this.art.dataset.gridHint!=='true'||this.gridHint)return;
      this.gridHint=document.createElement('span');
      this.gridHint.className='rodo-grid-field';this.gridHint.setAttribute('aria-hidden','true');
      this.art.prepend(this.gridHint);
      const canLayout=()=>this.viewport.matches&&this.visible&&!document.hidden;
      this.onGridLayout=()=>{
        if(this.gridFrame||!canLayout())return;
        this.gridFrame=requestAnimationFrame(()=>{this.gridFrame=0;if(canLayout())this.positionGridHint();});
      };
      window.addEventListener('resize',this.onGridLayout,{passive:true});
      window.addEventListener('scroll',this.onGridLayout,{passive:true});
      if(document.fonts){
        document.fonts.ready.then(this.onGridLayout);
        document.fonts.addEventListener('loadingdone',this.onGridLayout);
      }
      this.gridObserver=new ResizeObserver(this.onGridLayout);this.gridObserver.observe(this.art);
      this.positionGridHint();
    }
    positionGridHint(){
      if(!this.gridHint)return;
      const rect=this.art.getBoundingClientRect();if(!rect.width||!rect.height)return;
      const lattice=document.querySelector('.lattice-background');
      if(lattice)lattice.dataset.rodoField='true';
      const size=lattice?parseFloat(getComputedStyle(lattice).getPropertyValue('--lattice-size'))||64:64;
      // A generous head-centered light frames the character and fades beyond the feet.
      // Include the full radius and gentle drift so its fade has no hard edge.
      const pixel=size/2;
      const radius=rect.height*1.05,travel=rect.height/80,rise=rect.height/320;
      const centerX=rect.left+rect.width*.5,centerY=rect.top+rect.height*.27;
      if(rect.bottom<=0||rect.top>=innerHeight){this.art.dataset.gridReady='false';return;}
      const x=Math.max(0,Math.floor((centerX-radius-travel-2)/pixel)*pixel);
      const y=Math.max(0,Math.floor((centerY-radius-rise-2)/pixel)*pixel);
      const width=Math.min(innerWidth,Math.ceil((centerX+radius+travel+2)/pixel)*pixel)-x;
      const height=Math.ceil((centerY+radius+rise+2)/pixel)*pixel-y;
      if(width<=0||height<=0){this.art.dataset.gridReady='false';return;}
      this.gridHint.style.left=`${x-rect.left}px`;this.gridHint.style.top=`${y-rect.top}px`;
      this.gridHint.style.width=`${width}px`;this.gridHint.style.height=`${height}px`;
      this.gridHint.style.setProperty('--rodo-light-travel',`${travel}px`);
      this.gridHint.style.setProperty('--rodo-light-rise',`${rise}px`);
      const pattern=`${pixel}:${width}:${height}`;
      if(this.gridPattern!==pattern){
        this.gridPattern=pattern;
        const id=`rodo-light-${++nextId}`,period=size*2;
        this.gridHint.innerHTML=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" aria-hidden="true" focusable="false">
          <defs>
            <radialGradient id="${id}-fade"><stop offset="0" stop-color="white"/><stop offset=".25" stop-color="white" stop-opacity=".8"/><stop offset=".55" stop-color="white" stop-opacity=".35"/><stop offset=".8" stop-color="white" stop-opacity=".08"/><stop offset="1" stop-color="white" stop-opacity="0"/></radialGradient>
            <pattern id="${id}-grid" data-shadow-pattern="true" patternUnits="userSpaceOnUse" width="${period}" height="${period}">
              <rect class="rodo-grid-light-tile" width="${pixel}" height="${pixel}"/>
              <rect class="rodo-grid-light-tile" x="${size}" y="${pixel}" width="${pixel}" height="${pixel}"/>
              <rect class="rodo-grid-light-tile" x="${pixel}" y="${size}" width="${pixel}" height="${pixel}"/>
              <rect class="rodo-grid-light-tile" x="${size+pixel}" y="${size}" width="${pixel}" height="${pixel}"/>
              <rect class="rodo-grid-light-tile" x="${size}" y="${size+pixel}" width="${pixel}" height="${pixel}"/>
              <path class="rodo-grid-light-line" d="M.5 0V${period}M${size+.5} 0V${period}M0 .5H${period}M0 ${size+.5}H${period}"/>
            </pattern>
            <mask id="${id}-reveal" maskUnits="userSpaceOnUse" maskContentUnits="userSpaceOnUse" x="0" y="0" width="${width}" height="${height}" style="mask-type:alpha">
              <g class="rodo-grid-light-source"><circle data-light-circle="true" fill="url(#${id}-fade)"/></g>
            </mask>
          </defs>
          <g mask="url(#${id}-reveal)"><rect class="rodo-grid-light-wash" width="${width}" height="${height}"/><rect width="${width}" height="${height}" fill="url(#${id}-grid)"/></g>
        </svg>`;
        // A responsive rebuild joins the head's current phase instead of restarting.
        const clock=this.head?.getAnimations().find(animation=>animation.animationName==='rd-gentle-look');
        if(clock)this.gridHint.getAnimations({subtree:true}).forEach(animation=>{
          if(clock.playState==='running'&&clock.startTime!=null)animation.startTime=clock.startTime;
          else if(clock.currentTime!=null)animation.currentTime=clock.currentTime;
        });
      }
      const circle=this.gridHint.querySelector('[data-light-circle]');
      circle.setAttribute('cx',String(centerX-x));circle.setAttribute('cy',String(centerY-y));circle.setAttribute('r',String(radius));
      const grid=this.gridHint.querySelector('[data-shadow-pattern]');
      grid.setAttribute('x',String(-x%(size*2)));grid.setAttribute('y',String(-y%(size*2)));
      this.art.dataset.gridReady='true';
    }
    syncHeadMotion(){
      this.art.dataset.headMotion=String(this.headEnabled&&this.headAvailable);
      this.art.dataset.headPlaying=String(this.headEnabled&&this.headAvailable&&this.allowed());
      if(this.viewport.matches&&this.visible&&!document.hidden)this.onGridLayout?.();
      else if(this.gridFrame){cancelAnimationFrame(this.gridFrame);this.gridFrame=0;}
      if(!this.visible||!this.viewport.matches)this.art.dataset.gridReady='false';
    }
    setHeadMotion(enabled){this.headEnabled=Boolean(enabled)&&this.headAvailable;this.syncHeadMotion();return this.headEnabled;}
    emit(state){this.art.dataset.microState=state;this.art.dispatchEvent(new CustomEvent('rodomicro:state',{detail:{state}}));}
    draw(values){
      if(!this.svg)return;
      const blink=clamp(values.blink||0),smile=clamp(values.smile||0),brow=clamp(values.brow||0),cheek=clamp(values.cheek||0);
      this.covers.forEach((node,i)=>node.setAttribute('height',String(2*this.eyes[i].ry*blink)));
      this.lines.forEach(node=>node.setAttribute('opacity',String(ease((blink-.72)/.28))));
      this.smile.setAttribute('opacity',String(clamp(smile*2)));
      const corner=209.5-2*smile;this.mouth.setAttribute('d',`M149 ${corner} Q179 ${230.5+.35*smile} 209 ${corner}`);
      this.brows.setAttribute('opacity',String(.22*brow));this.brows.setAttribute('transform',`translate(0 ${-1.6*brow})`);
      this.cheeks.setAttribute('opacity',String(cheek));this.cheekPhoto.setAttribute('y',String(-.9*cheek));
    }
    stop({pauseAuto=false,pauseHead=false,reason='rest',resetAutoClock=true}={}){
      clearTimeout(this.timer);this.timer=0;if(this.frame)cancelAnimationFrame(this.frame);this.frame=0;
      if(this.resolve){const resolve=this.resolve;this.resolve=null;resolve(false);}
      if(pauseAuto)this.auto=false;
      if(pauseHead)this.headEnabled=false;
      if(resetAutoClock){this.nextAutoAt=0;this.autoBeat=0;}
      this.draw({});if(this.svg)this.svg.hidden=this.reduced.matches||!this.viewport.matches;this.syncHeadMotion();this.emit(reason);
    }
    async play(kind='blink',{strength=this.strength,fromAuto=false}={}){
      if(!await this.ensure())return false;
      this.stop({resetAutoClock:!fromAuto});if(!this.allowed()){this.emit('reduced-or-paused');return false;}
      const amount=clamp(strength),duration={blink:250,smile:1600,brow:930,cheeks:1200,gentle:2250,'blink-brow':1230}[kind]||250;
      this.svg.hidden=false;this.emit(kind);
      return new Promise(resolve=>{
        this.resolve=resolve;const start=performance.now();
        const tick=now=>{
          if(!this.allowed()){this.stop({reason:'paused'});return;}
          const t=now-start;let v={};
          if(kind==='blink')v={blink:blinkAt(t)};
          else if(kind==='smile'){const p=pulse(t,300,900,400)*amount;v={smile:p,cheek:p*.55};}
          else if(kind==='brow')v={brow:pulse(t,180,500,250)*amount};
          else if(kind==='cheeks')v={cheek:pulse(t,250,600,350)*amount};
          else if(kind==='blink-brow')v={blink:blinkAt(t),brow:pulse(t-300,180,500,250)*amount};
          else{const p=pulse(t-650,300,900,400)*amount;v={blink:blinkAt(t),smile:p,cheek:p*.55};}
          this.draw(v);
          if(t>=duration){this.frame=0;this.draw({});this.resolve=null;this.emit('rest');resolve(true);this.schedule(false);return;}
          this.frame=requestAnimationFrame(tick);
        };
        this.frame=requestAnimationFrame(tick);
      });
    }
    async hold(kind='blink',strength=this.strength){
      if(!await this.ensure())return false;
      this.stop({pauseAuto:true});if(this.reduced.matches){this.emit('reduced-or-paused');return false;}
      this.svg.hidden=false;const v={};
      if(kind==='blink')v.blink=1;else if(kind==='smile'){v.smile=strength;v.cheek=strength*.55;}
      else if(kind==='brow')v.brow=strength;else if(kind==='cheeks')v.cheek=strength;
      this.draw(v);this.emit(`hold-${kind}`);return true;
    }
    setAuto(enabled){this.auto=Boolean(enabled);this.stop();if(this.auto)this.schedule(false);}
    schedule(restart=false){
      clearTimeout(this.timer);this.timer=0;if(!this.auto||!this.allowed()||this.frame)return;
      if(restart){this.autoBeat=0;this.nextAutoAt=0;}
      const now=performance.now();
      if(!this.nextAutoAt||this.nextAutoAt<=now)this.nextAutoAt=now+AUTO_BLINK_INTERVAL;
      this.timer=setTimeout(()=>{
        this.timer=0;if(!this.auto||!this.allowed())return;
        this.autoBeat=this.autoBeat%4+1;
        const kind=this.autoBeat===2?'gentle':this.autoBeat===4?'blink-brow':'blink';
        // Measure from each start, including the longer smile/brow beats.
        // A late timer starts a fresh interval rather than replaying missed blinks.
        this.nextAutoAt=performance.now()+AUTO_BLINK_INTERVAL;
        this.play(kind,{fromAuto:true});
      },Math.max(0,this.nextAutoAt-now));
    }
  }
  const mount=(art,options)=>art.rodoMicroFace||(art.rodoMicroFace=new MicroFace(art,options));
  window.RodoMicro={mount};
  const init=()=>document.querySelectorAll('.rodo-micro-art[data-micro-auto]').forEach(art=>mount(art));
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();

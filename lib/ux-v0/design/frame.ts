// lib/ux-v0/design/frame.ts — an artboard as the page its frame draws, and the same artboard as a picture's source.
//
// THE WALL. Every artboard is drawn in an iframe with sandbox="allow-scripts" and never allow-same-origin: an opaque
// origin with no access to Socria's cookies, storage or page. Its document carries a Content-Security-Policy that
// allows no network calls, no frames and no script but ours (lib/ux-v0/sandbox.ts buildSandboxDoc, by nonce); faces
// come from Google Fonts and pictures are put in as data addresses. Our script only reports what the pointer does
// (by postMessage, which the canvas checks) and shows what the canvas asks; it never reads anything back to us but
// element ids, measured boxes and computed styles.
//
// ONE ROOT. The fragment is placed inside <div class="sx-root">, sized exactly to the artboard, and every :root,
// html and body selector the model wrote is read as .sx-root. The live frame and the exported picture (export.ts)
// use the same rewrite, so what is seen is what is exported.

import { buildSandboxDoc } from '../sandbox';
import { graphicFontStylesheet, graphicFont } from '../fonts';
import type { DesignArtboard } from './doc';
import { facesNamed, type Parse } from './elements';
import { ownFamilies, ownFontCss } from './typefaces';

/** The model's CSS, read against one root element (see the head of this file). */
export function scopeCss(css: string): string {
  return css
    .replace(/:root\b/g, '.sx-root')
    .replace(/(^|[\s,{}>+~(])html\b(?![-\w])/g, '$1.sx-root')
    .replace(/(^|[\s,{}>+~(])body\b(?![-\w])/g, '$1.sx-root');
}

/** The fragment with its <style> blocks scoped and its pictures put in. */
export function scopeFragment(html: string, assets: ReadonlyMap<string, string>): string {
  return html
    .replace(/(<style\b[^>]*>)([\s\S]*?)(<\/style>)/gi, (_m, a: string, css: string, b: string) => `${a}${scopeCss(css)}${b}`)
    .replace(/asset:([A-Za-z0-9_-]{1,40})/g, (m, id: string) => assets.get(id) ?? TRANSPARENT);
}

export const TRANSPARENT = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

const GENERIC_HEAD = /^(serif|sans-serif|monospace|cursive|fantasy|system-ui|ui-[\w-]+|emoji|math|inherit|initial|unset|revert|var\()/i;

/**
 * The faces an artboard asks for first: the head of each font-family list (in rules, attributes and the font
 * shorthand) and of each custom property carrying a face — in the library's spelling when it is a library face.
 * These are the faces the design is really set in (the names after them are fallbacks).
 */
export function faceHeads(a: Pick<DesignArtboard, 'html'>, tokens: string): string[] {
  const out = new Set<string>();
  const head = (list: string) => {
    const first = list.split(',').map((x) => x.trim().replace(/&quot;|&#39;|&apos;/g, '"').replace(/^['"]|['"]$/g, '').replace(/\s*!important$/, '').trim()).find(Boolean) ?? '';
    if (first && !GENERIC_HEAD.test(first)) out.add((graphicFont(first)?.name ?? first).slice(0, 60));
  };
  for (const css of [a.html, tokens]) {
    for (const m of css.matchAll(/font-family\s*:\s*((?:[^;}"]|"[^"]*")+)/gi)) head(m[1]);
    for (const m of css.matchAll(/font-family\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) head(m[1] ?? m[2] ?? '');
    for (const m of css.matchAll(/font\s*:[^;}]*?(?:\d+(?:px|pt|em|rem|%)\S*)\s+([^;}]+)/gi)) head(m[1]);
    for (const m of css.matchAll(/(--[\w-]*(?:font|family|face)[\w-]*)\s*:\s*([^;}]+)/gi)) head(m[2]);
  }
  return [...out];
}

/**
 * What an artboard is really made of: its own HTML, and the shared custom properties it uses (directly, or through
 * another property's value) written out — so a face or a colour that reaches it through var() is read too, and one
 * the shared styles hold but this artboard never uses is not.
 */
export function effectiveCss(a: Pick<DesignArtboard, 'html'>, tokens: string): string {
  const html = a.html.replace(/data:[a-z/+.-]+;base64,[A-Za-z0-9+/=]+/gi, '');
  const defs = new Map<string, string>();
  for (const m of tokens.matchAll(/(--[\w-]+)\s*:\s*([^;}]+)/g)) defs.set(m[1], m[2].trim());
  const used = new Set<string>();
  const want = (text: string) => {
    for (const m of text.matchAll(/var\(\s*(--[\w-]+)/g)) {
      if (used.has(m[1])) continue;
      used.add(m[1]);
      want(defs.get(m[1]) ?? '');
    }
  };
  want(html);
  const shared = [...used].filter((k) => defs.has(k)).map((k) => `${k}:${defs.get(k)}`);
  return shared.length ? `${html}\n:root{${shared.join(';')}}` : html;
}

/**
 * Of those, the ones the library cannot serve (and no imported face provides): they are drawn in a fallback, so the
 * design is not what was written. Said to the look (lib/ux-v0/design/flow.ts) with what was measured.
 */
export function unservedFaces(a: Pick<DesignArtboard, 'html'>, tokens: string, own: readonly string[] = ownFamilies()): string[] {
  const mine = new Set(own.map((x) => x.toLowerCase()));
  // (a face the shared styles hold but this artboard never uses is not drawn on it, and is not said of it)
  return faceHeads({ html: effectiveCss(a, tokens) }, '')
    .filter((f) => !graphicFont(f) && !mine.has(f.toLowerCase()))
    .slice(0, 8);
}

/** The faces an artboard uses that the library can serve, and the stylesheet that serves them. */
export function facesFor(a: Pick<DesignArtboard, 'html'>, tokens: string): { faces: string[]; href: string | null } {
  // the library's own spelling, at most sixteen (a page that names more is asking for trouble, not for type)
  const faces = [...new Set(facesNamed(a.html, tokens).map((n) => graphicFont(n)?.name).filter((n): n is string => !!n))].slice(0, 16);
  return { faces, href: faces.length ? graphicFontStylesheet(faces) : null };
}

export function baseCss(w: number, h: number, background = '#ffffff'): string {
  return [
    `html,body{margin:0;padding:0;width:${w}px;height:${h}px;overflow:hidden;background:${background}}`,
    `.sx-root{position:relative;width:${w}px;height:${h}px;overflow:hidden;isolation:isolate}`,
    '.sx-root *,.sx-root *::before,.sx-root *::after{box-sizing:border-box}',
    '.sx-root img{max-width:none}',
  ].join('\n');
}

export interface FrameOptions {
  parse: Parse;
  nonce: string;
  /** pictures by asset id, as data addresses */
  assets: ReadonlyMap<string, string>;
  /** the canvas may select and edit (false for thumbnails and the presentation) */
  interactive: boolean;
  /** shown to be walked through (the presentation): a click on something that leads somewhere (data-go) is reported */
  walk?: boolean;
}

/** The page an artboard's frame draws. */
export function frameDoc(a: DesignArtboard, tokens: string, o: FrameOptions): string {
  const fonts = facesFor(a, tokens);
  const head = [
    fonts.href ? `<link rel="stylesheet" href="${fonts.href}">` : '',
    ownFontCss() ? `<style data-sx-fonts>${ownFontCss()}</style>` : '',
    `<style>${baseCss(a.width, a.height)}</style>`,
    tokens ? `<style data-sx-tokens>${scopeCss(tokens)}</style>` : '',
    o.interactive ? `<style>${CANVAS_CSS}</style>` : o.walk ? '<style>[data-go]{cursor:pointer}</style>' : '',
  ].join('\n');
  const html = `<!doctype html><html><head>${head}</head><body><div class="sx-root">${scopeFragment(a.html, o.assets)}</div></body></html>`;
  // (a <link> the model wrote was taken out when its answer was saved, elements.ts; this one is ours)
  const built = buildSandboxDoc(html, { parse: o.parse, runScripts: false, nonce: o.nonce, inspector: o.interactive ? INTERACT_SOURCE : o.walk ? WALK_SOURCE : PASSIVE_SOURCE }).doc;
  return built;
}

const CANVAS_CSS = [
  '.sx-hover{position:fixed;pointer-events:none;outline:1px solid #2f6bff;outline-offset:0;z-index:2147483646}',
  '.sx-sel{position:fixed;pointer-events:none;outline:2px solid #2f6bff;outline-offset:0;z-index:2147483647}',
  '[contenteditable="true"]{outline:2px dashed #2f6bff!important;cursor:text!important}',
  // what the person has protected: selectable (to unlock it, or to ask about it), never dragged or retyped
  '.sx-sel.sx-locked{outline:2px solid #b7791f}',
  ".sx-sel.sx-locked::after{content:'Locked';position:absolute;left:-2px;top:-19px;font:600 10px/1 system-ui,sans-serif;letter-spacing:.04em;background:#b7791f;color:#fff;padding:4px 6px;border-radius:3px 3px 0 0;white-space:nowrap}",
].join('\n');

/** In a thumbnail or the presentation: nothing but a report that the faces are in (for the picture to be taken). */
const PASSIVE_SOURCE = String.raw`(function(){
  var post=function(m){try{parent.postMessage(m,'*')}catch(e){}};
  var done=function(){post({sx:'ready',passive:true})};
  if(document.fonts&&document.fonts.ready){document.fonts.ready.then(done)}else{done()}
})();`;

/** How the frame is asked to show a moment of what moves, or to play it again (the canvas and the presentation). */
const TIME_SOURCE = String.raw`
  window.addEventListener('message',function(e){
    if(e.source!==parent) return; var m=e.data; if(!m||typeof m!=='object'||!document.getAnimations) return;
    var all=document.getAnimations();
    if(m.sx==='time'&&typeof m.t==='number'){ for(var i=0;i<all.length;i++){ try{ all[i].pause(); all[i].currentTime=Math.max(0,m.t*1000); }catch(x){} } }
    else if(m.sx==='play'){ for(var j=0;j<all.length;j++){ try{ all[j].currentTime=0; all[j].play(); }catch(x){} } }
  });`;

/**
 * In the presentation: the faces are in; a click on an element that leads to another artboard (data-go, on it or
 * around it) says where to. Nothing else is reported, and nothing can be changed.
 */
const WALK_SOURCE = String.raw`(function(){
  var post=function(m){try{parent.postMessage(m,'*')}catch(e){}};
  var done=function(){post({sx:'ready',passive:true})};
  if(document.fonts&&document.fonts.ready){document.fonts.ready.then(done)}else{done()}
  document.addEventListener('click',function(e){
    var n=e.target; while(n&&n.nodeType===1&&!n.getAttribute('data-go')) n=n.parentNode;
    if(n&&n.getAttribute){ e.preventDefault(); post({sx:'go',to:String(n.getAttribute('data-go')).slice(0,40)}); }
  },true);
  // (once it has been clicked the keyboard is here: the keys that move the presentation are passed back to it)
  document.addEventListener('keydown',function(e){ var k=e.key; if(k==='Escape'||k==='ArrowRight'||k==='ArrowLeft'||k===' '){ e.preventDefault(); post({sx:'key',key:k,shift:false,mod:false}); } },true);
  ${'__TIME__'}
})();`.replace('__TIME__', TIME_SOURCE);

/**
 * The canvas's own script in the frame: hover, select, edit text, drag; and what it measures (text cut off, things
 * outside the artboard). It speaks only by postMessage, in messages the canvas checks (components/ux-v0/design).
 */
export const INTERACT_SOURCE = String.raw`(function(){
  var root=document.querySelector('.sx-root'); if(!root) return;
  var mode='select', selId=null, editing=null, drag=null, locked={}, lockAll=false;
  var hov=document.createElement('div'); hov.className='sx-hover'; hov.style.display='none';
  var sel=document.createElement('div'); sel.className='sx-sel'; sel.style.display='none';
  document.body.appendChild(hov); document.body.appendChild(sel);
  var post=function(m){try{parent.postMessage(m,'*')}catch(e){}};
  var target=function(n){ while(n&&n.nodeType!==1) n=n.parentNode; return n&&n.closest?n.closest('[data-sx]'):null; };
  var byId=function(id){ return id?root.querySelector('[data-sx="'+id+'"]'):null; };
  var isLocked=function(el){ if(lockAll) return true; for(var n=el;n&&n!==root;n=n.parentElement){ var i=n.getAttribute?n.getAttribute('data-sx'):null; if(i&&locked[i]) return true; } return false; };
  var holdsLocked=function(el){ for(var k in locked){ if(locked[k]&&el.querySelector('[data-sx="'+k+'"]')) return true; } return false; };
  var mark=function(el){ sel.className='sx-sel'+(el&&isLocked(el)?' sx-locked':''); };
  var place=function(box,el){ if(!el){box.style.display='none';return} var r=el.getBoundingClientRect(); box.style.display='block'; box.style.left=r.left+'px'; box.style.top=r.top+'px'; box.style.width=r.width+'px'; box.style.height=r.height+'px'; };
  var KEYS=['font-family','font-size','font-weight','font-style','line-height','letter-spacing','text-align','text-transform','color','background-color','background-image','opacity','width','height','padding','margin','border-radius','position','left','top','right','bottom','translate','rotate','mix-blend-mode','display','gap','justify-content','align-items','fill','stroke','z-index'];
  var facts=function(el){
    var cs=getComputedStyle(el), st={}; for(var i=0;i<KEYS.length;i++) st[KEYS[i]]=cs.getPropertyValue(KEYS[i]);
    var r=el.getBoundingClientRect(), rr=root.getBoundingClientRect();
    var p=el.parentElement&&el.parentElement.closest?el.parentElement.closest('[data-sx]'):null;
    var onlyText=true; for(var j=0;j<el.childNodes.length;j++){var c=el.childNodes[j]; if(c.nodeType===1&&!/^(BR|SPAN|EM|STRONG|B|I)$/.test(c.tagName)){onlyText=false;break}}
    return {sx:'select',id:el.getAttribute('data-sx'),tag:el.tagName.toLowerCase(),text:String(el.innerText||el.textContent||'').replace(/\s+/g,' ').trim().slice(0,200),textual:onlyText&&!!(el.textContent||'').trim(),alt:(el.getAttribute('alt')||el.getAttribute('aria-label')||'').replace(/\s+/g,' ').trim().slice(0,80),classes:(el.getAttribute('class')||'').slice(0,120),inline:(el.getAttribute('style')||'').slice(0,600),parent:p?p.getAttribute('data-sx'):null,box:{x:r.left-rr.left,y:r.top-rr.top,w:r.width,h:r.height},style:st};
  };
  var choose=function(el){ selId=el?el.getAttribute('data-sx'):null; mark(el); place(sel,el); post(el?facts(el):{sx:'select',id:null}); };
  document.addEventListener('mousemove',function(e){ if(mode!=='select'||drag||editing) return; place(hov,target(e.target)); },true);
  document.addEventListener('mouseleave',function(){ hov.style.display='none'; });
  document.addEventListener('pointerdown',function(e){
    if(mode!=='select'||editing||e.button!==0) return;
    var el=target(e.target); if(!el) { choose(null); return; }
    e.preventDefault();
    try{ window.focus(); }catch(x){}
    if(el.getAttribute('data-sx')!==selId){ choose(el); }
    if(isLocked(el)||holdsLocked(el)) return;
    drag={id:selId,el:el,x:e.clientX,y:e.clientY,moved:false,base:el.style.translate||''};
  },true);
  document.addEventListener('pointermove',function(e){
    if(!drag) return; var dx=e.clientX-drag.x, dy=e.clientY-drag.y;
    if(!drag.moved&&Math.abs(dx)+Math.abs(dy)<4) return; drag.moved=true;
    var b=(drag.base||'0px 0px').split(/\s+/), bx=parseFloat(b[0])||0, by=parseFloat(b[1]||'0')||0;
    drag.el.style.translate=(bx+dx)+'px '+(by+dy)+'px'; place(sel,drag.el); hov.style.display='none';
  },true);
  document.addEventListener('pointerup',function(e){
    if(!drag) return; var d=drag; drag=null;
    if(d.moved){ post({sx:'move',id:d.id,dx:Math.round(e.clientX-d.x),dy:Math.round(e.clientY-d.y)}); }
  },true);
  document.addEventListener('dblclick',function(e){
    if(mode!=='select') return; var el=target(e.target); if(!el||isLocked(el)) return;
    var f=facts(el); if(!f.textual) return;
    editing=el; el.setAttribute('contenteditable','true'); el.focus();
    try{ var rg=document.createRange(); rg.selectNodeContents(el); var s=getSelection(); s.removeAllRanges(); s.addRange(rg);}catch(x){}
    var finish=function(keep){ if(!editing) return; var t=el.innerText; el.removeAttribute('contenteditable'); editing=null; el.removeEventListener('blur',onBlur); if(keep) post({sx:'text',id:el.getAttribute('data-sx'),text:t.replace(/\n$/,'')}); else post({sx:'redraw'}); };
    var onBlur=function(){ finish(true); };
    el.addEventListener('blur',onBlur);
    el.addEventListener('keydown',function k(ev){ if(ev.key==='Escape'){ev.preventDefault();el.removeEventListener('keydown',k);finish(false);} else if(ev.key==='Enter'&&!ev.shiftKey){ev.preventDefault();el.removeEventListener('keydown',k);finish(true);} });
  },true);
  document.addEventListener('keydown',function(e){
    if(editing) return;
    var k=e.key, mod=e.metaKey||e.ctrlKey;
    if(k==='Delete'||k==='Backspace'||k==='Escape'||(mod&&/^[zZyYdD]$/.test(k))||/^Arrow/.test(k)){ e.preventDefault(); post({sx:'key',key:k,shift:e.shiftKey,mod:mod}); }
  },true);
  window.addEventListener('message',function(e){
    if(e.source!==parent) return; var m=e.data; if(!m||typeof m!=='object') return;
    if(m.sx==='mode') { mode=m.mode==='select'?'select':'none'; if(mode!=='select'){hov.style.display='none';} }
    else if(m.sx==='select') { var el=byId(m.id); selId=el?m.id:null; mark(el); place(sel,el); if(el&&m.report) post(facts(el)); }
    else if(m.sx==='locks') { locked={}; lockAll=!!m.all; var ids=Array.isArray(m.ids)?m.ids:[]; for(var q=0;q<ids.length&&q<200;q++) locked[String(ids[q])]=true; mark(byId(selId)); }
    else if(m.sx==='parent') { var c=byId(selId); var p=c&&c.parentElement?c.parentElement.closest('[data-sx]'):null; if(p) choose(p); }
    else if(m.sx==='hover') { place(hov,byId(m.id)); }
  });
  var measure=function(){
    var issues=[], texts=[], rr=root.getBoundingClientRect(), els=root.querySelectorAll('[data-sx]');
    for(var i=0;i<els.length&&issues.length<20;i++){
      var el=els[i], r=el.getBoundingClientRect(); if(!r.width||!r.height) continue;
      var txt=String(el.innerText||el.textContent||'').replace(/\s+/g,' ').trim(); var own=false; for(var j=0;j<el.childNodes.length;j++){ if(el.childNodes[j].nodeType===3&&el.childNodes[j].textContent.trim()){own=true;break} }
      if(own&&(el.scrollWidth>el.clientWidth+2||el.scrollHeight>el.clientHeight+2)&&getComputedStyle(el).overflow!=='visible') issues.push({id:el.getAttribute('data-sx'),kind:'cut',text:txt.slice(0,60)});
      if(own&&(r.right>rr.right+1||r.bottom>rr.bottom+1||r.left<rr.left-1||r.top<rr.top-1)) issues.push({id:el.getAttribute('data-sx'),kind:'outside',text:txt.slice(0,60)});
      // the words themselves, not their box: a line too long for its box runs on past it, and where that is past the
      // artboard's edge it is cut there (the box sits inside the artboard, so only the words show it)
      else if(own){ var tr=null; try{ var rg=document.createRange(); rg.selectNodeContents(el); tr=rg.getBoundingClientRect(); }catch(x){}
        if(tr&&tr.width&&(tr.right>rr.right+2||tr.left<rr.left-2||tr.bottom>rr.bottom+4||tr.top<rr.top-4)) issues.push({id:el.getAttribute('data-sx'),kind:'past',text:txt.slice(0,60),by:Math.round(Math.max(tr.right-rr.right,rr.left-tr.left,tr.bottom-rr.bottom,rr.top-tr.top))}); }
      // words meant to be read, with where they sit and what they are set in: their contrast is measured on the picture
      if(own&&texts.length<40&&!(el.closest&&el.closest('[aria-hidden="true"]'))){ var cs=getComputedStyle(el); if(cs.visibility!=='hidden'&&parseFloat(cs.opacity)>0.9) texts.push({id:el.getAttribute('data-sx'),x:r.left-rr.left,y:r.top-rr.top,w:r.width,h:r.height,color:cs.color,size:parseFloat(cs.fontSize)||0,weight:parseInt(cs.fontWeight,10)||400,text:txt.slice(0,60)}); }
    }
    // every picture as it is drawn: its own size and the box it is given, and what is done to it (a protected logo is checked on these)
    var imgs=[], ims=root.querySelectorAll('img[data-sx]');
    for(var k=0;k<ims.length&&k<30;k++){ var im=ims[k], ics=getComputedStyle(im), tr=ics.transform, tilt=false;
      if(tr&&tr!=='none'){ var mm=/matrix\(([^)]+)\)/.exec(tr); if(mm){ var pp=mm[1].split(','); tilt=Math.abs(parseFloat(pp[1]))>0.01||Math.abs(parseFloat(pp[2]))>0.01; } else tilt=true; }
      if(ics.rotate&&ics.rotate!=='none'&&parseFloat(ics.rotate)) tilt=true;
      imgs.push({id:im.getAttribute('data-sx'),nw:im.naturalWidth,nh:im.naturalHeight,w:im.offsetWidth,h:im.offsetHeight,fit:ics.objectFit,filter:ics.filter,opacity:parseFloat(ics.opacity),blend:ics.mixBlendMode,tilt:tilt,clip:ics.clipPath,vec:/^data:image\/svg/.test(im.currentSrc||im.src||'')}); }
    // the form of the sheet, counted (lib/ux-v0/design/form.ts reads it): plain rectangles and how much of the sheet
    // they cover, drawn forms, layering, texture and treatments, fine details, type sizes — and which faces really
    // loaded (from the document's own font set), so a face drawn in a fallback is known, not guessed
    var form={blocks:0,blockArea:0,rounded:0,rotated:0,svg:0,paths:0,patterns:0,filters:0,masks:0,gradients:0,blends:0,small:0,layered:0,overlapText:0,sizes:[],faces:[]};
    try{
      var area=Math.max(1,rr.width*rr.height), drawn=[], sizes={}, fams={};
      for(var b=0;b<els.length;b++){ var e=els[b], br=e.getBoundingClientRect(); if(!br.width||!br.height) continue; var ecs=getComputedStyle(e), a2=br.width*br.height;
        if(ecs.visibility==='hidden'||parseFloat(ecs.opacity)===0) continue;
        var rot=(ecs.transform&&ecs.transform!=='none'&&/matrix\(([^,]+),([^,]+)/.test(ecs.transform)&&Math.abs(parseFloat(/matrix\(([^,]+),([^,]+)/.exec(ecs.transform)[2]))>0.01)||(ecs.rotate&&ecs.rotate!=='none'&&parseFloat(ecs.rotate)!==0);
        if(rot) form.rotated++;
        if(ecs.backgroundImage&&/gradient/.test(ecs.backgroundImage)) form.gradients++;
        if(ecs.mixBlendMode&&ecs.mixBlendMode!=='normal') form.blends++;
        if((ecs.filter&&ecs.filter!=='none')||(ecs.backdropFilter&&ecs.backdropFilter!=='none')) form.filters++;
        if((ecs.clipPath&&ecs.clipPath!=='none')||(ecs.maskImage&&ecs.maskImage!=='none')||(ecs.webkitMaskImage&&ecs.webkitMaskImage!=='none')) form.masks++;
        var bg=ecs.backgroundColor, solid=bg&&bg!=='transparent'&&!/rgba\([^)]*,\s*0(\.0+)?\)$/.test(bg), rad=parseFloat(ecs.borderTopLeftRadius)||0;
        var tag=e.tagName.toLowerCase(), isSvg=e instanceof SVGElement;
        if(solid&&!isSvg&&tag!=='img'&&a2>=area*0.02&&a2<area*0.98){ if(rad<=2&&!rot){form.blocks++;form.blockArea+=a2/area;} else if(rad>8) form.rounded++; drawn.push(br); }
        if(isSvg&&/^(path|circle|ellipse|polygon|polyline|line|rect|textpath|use)$/.test(tag)){ form.svg++; if(tag==='path') form.paths++; drawn.push(br); }
        if(tag==='img') drawn.push(br);
        if(a2<area*0.004) form.small++;
      }
      form.patterns=root.querySelectorAll('pattern').length; form.filters+=root.querySelectorAll('filter').length; form.masks+=root.querySelectorAll('mask,clipPath').length;
      for(var t=0;t<texts.length;t++){ var tx=texts[t]; sizes[Math.round(tx.size)]=1;
        for(var d2=0;d2<drawn.length;d2++){ var dr=drawn[d2], ox=Math.min(tx.x+tx.w,dr.right-rr.left)-Math.max(tx.x,dr.left-rr.left), oy=Math.min(tx.y+tx.h,dr.bottom-rr.top)-Math.max(tx.y,dr.top-rr.top); if(ox>4&&oy>4&&(dr.width*dr.height)<area*0.9){form.layered++;break;} }
        for(var u=t+1;u<texts.length;u++){ var o2=texts[u]; if(Math.min(tx.x+tx.w,o2.x+o2.w)-Math.max(tx.x,o2.x)>4&&Math.min(tx.y+tx.h,o2.y+o2.h)-Math.max(tx.y,o2.y)>4) form.overlapText++; }
      }
      form.sizes=Object.keys(sizes).map(Number).sort(function(x,y){return y-x}).slice(0,12);
      form.blockArea=Math.min(1,Math.round(form.blockArea*100)/100);
      var loaded={}; if(document.fonts&&document.fonts.forEach){ document.fonts.forEach(function(ff){ if(ff.status==='loaded') loaded[String(ff.family).replace(/^['"]|['"]$/g,'').toLowerCase()]=1; }); }
      for(var f2=0;f2<els.length&&f2<400;f2++){ var fe=els[f2]; var own2=false; for(var j2=0;j2<fe.childNodes.length;j2++){ if(fe.childNodes[j2].nodeType===3&&fe.childNodes[j2].textContent.trim()){own2=true;break} } if(!own2) continue;
        var fam=String(getComputedStyle(fe).fontFamily||'').split(',')[0].trim().replace(/^['"]|['"]$/g,''); if(fam&&!fams[fam.toLowerCase()]){ fams[fam.toLowerCase()]=1; form.faces.push({name:fam.slice(0,60),loaded:!!loaded[fam.toLowerCase()]}); } }
      form.faces=form.faces.slice(0,8);
    }catch(x){}
    post({sx:'ready',issues:issues,height:root.scrollHeight,texts:texts,imgs:imgs,form:form});
  };
  ${'__TIME__'}
  var measured=false;
  var go=function(){
    var once=function(){ if(measured) return; measured=true; setTimeout(measure,30); };
    var left=0, all=root.querySelectorAll('img');
    for(var q=0;q<all.length;q++){ if(!all[q].complete){ left++; var d=function(){ if(--left<=0) once(); }; all[q].addEventListener('load',d); all[q].addEventListener('error',d); } }
    if(!left) once(); else setTimeout(once,1500);
  };
  if(document.fonts&&document.fonts.ready){document.fonts.ready.then(go)}else{go()}
})();`.replace('__TIME__', TIME_SOURCE);

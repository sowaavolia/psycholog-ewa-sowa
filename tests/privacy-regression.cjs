'use strict';
// Run: node --test tests/privacy-regression.cjs
// Executes actual inline scripts with a small simulated DOM; no external requests.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const html = fs.readFileSync(process.env.TEST_HTML || path.resolve(__dirname,'../index.html'),'utf8');
const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)].filter(m=>!m[1].includes('application/ld+json')).map(m=>m[2]);
const analytics = scripts.find(s=>s.includes('ewa_analytics_consent'));
const config = scripts.find(s=>s.includes('window.EWA_GA4_ID='));
const mapScript = scripts.find(s=>s.includes('iframe[data-src]'));
const key = 'ewa_analytics_consent';
const disable = 'ga-disable-G-Y40R05TBT2';
function element(tag) {
  const handlers = {}, attrs = {};
  return {tag, children:[], handlers, dataset:{}, style:{},
    appendChild(n){this.children.push(n);n.parent=this;return n;},
    setAttribute(k,v){attrs[k]=String(v);},
    getAttribute(k){return attrs[k]??null;},
    hasAttribute(k){return Object.hasOwn(attrs,k)||(k==='src'&&Boolean(this.src));},
    addEventListener(k,f){(handlers[k]??=[]).push(f);},
    emit(k,event={}){for(const f of handlers[k]||[])f(event);},
    remove(){if(this.parent)this.parent.children=this.parent.children.filter(x=>x!==this);},
    focus(){},
    closest(k){return k==='details'?this.details:null;}
  };
}
function setup(initial=null, faults={}){
  const footer=element('footer'), body=element('body'), head=element('head');
  const links=[element('a'),element('a')], frame=element('iframe'), details=element('details');
  let mapLoads=0;let mapSrc;Object.defineProperty(frame,'src',{get(){return mapSrc;},set(v){mapLoads++;mapSrc=v;}});
  frame.details=details;frame.dataset.src='https://maps.google.com/example';details.open=false;
  let stored=initial;
  let reloads=0;
  const localStorage={
    getItem(k){assert.equal(k,key);if(faults.read)throw Error('storage blocked');return stored;},
    setItem(k,v){assert.equal(k,key);if(faults.write)throw Error('storage blocked');stored=v;},
    removeItem(k){assert.equal(k,key);if(faults.remove)throw Error('storage blocked');stored=null;}
  };
  const doc={head,body,createElement:element,
    querySelector(s){assert.equal(s,'.footer .wrap');return footer;},
    querySelectorAll(s){if(s==='iframe[data-src]')return [frame];if(s==='a[href^="tel:"]')return links;throw Error(s);}
  };
  const context=vm.createContext({document:doc,localStorage,location:{reload(){reloads++;}}});
  context.window=context;
  function run(src){vm.runInContext(src,context);}
  function start(){run(config);run(analytics);}
  function dialog(){return body.children.find(n=>n.getAttribute('role')==='dialog');}
  function choose(value){assert.ok(dialog(),'consent dialog is present');dialog().emit('click',{target:{getAttribute:k=>k==='data-choice'?value:null}});}
  function settings(){const b=footer.children.find(n=>n.tag==='button');assert.ok(b);b.emit('click');}
  function events(){return [...(context.dataLayer||[])].filter(a=>a[0]==='event'&&a[1]==='phone_click').length;}
  return {start,run,context,head,body,footer,links,frame,details,dialog,choose,settings,events,stored:()=>stored,reloads:()=>reloads,mapLoads:()=>mapLoads};
}
test('inline scripts parse and map has no initial src',()=>{
  scripts.forEach(s=>new vm.Script(s));
  const tag=html.match(/<iframe\b[^>]*>/i)[0];
  assert.match(tag,/\sdata-src="https:\/\/maps\.google\.com/);
  assert.doesNotMatch(tag,/\ssrc=/);
});
test('map loads only on first open, not initial load or subsequent toggles',()=>{
  const a=setup();a.run(mapScript);
  assert.equal(a.frame.src,undefined);
  a.details.open=true;a.details.emit('toggle');assert.equal(a.frame.src,a.frame.dataset.src);
  a.details.open=false;a.details.emit('toggle');a.details.open=true;a.details.emit('toggle');
  assert.equal(a.frame.src,a.frame.dataset.src);assert.equal(a.mapLoads(),1);
});
test('fresh session does not load GA or send phone events before choosing',()=>{
  const a=setup();a.start();assert.ok(a.dialog());assert.equal(a.head.children.length,0);
  a.links[0].emit('click');assert.equal(a.events(),0);
});
test('accept persists; decline later blocks phone events; reaccept does not duplicate listeners',()=>{
  const a=setup();a.start();a.choose('yes');assert.equal(a.stored(),'yes');assert.equal(a.head.children.length,1);
  a.links[0].emit('click');assert.equal(a.events(),1);
  a.settings();a.choose('no');assert.equal(a.stored(),'no');assert.equal(a.context[disable],true);
  a.links[0].emit('click');assert.equal(a.events(),1);assert.equal(a.reloads(),0);
  a.settings();a.choose('yes');assert.equal(a.head.children.length,1);
  a.links[0].emit('click');assert.equal(a.events(),2);
});
test('saved decline keeps GA off; saved accept initializes once',()=>{
  const no=setup('no');no.start();assert.equal(no.head.children.length,0);assert.equal(no.dialog(),undefined);
  const yes=setup('yes');yes.start();assert.equal(yes.head.children.length,1);assert.equal(yes.dialog(),undefined);
});
test('blocked storage read does not crash or load GA',()=>{
  const a=setup('yes',{read:true});assert.doesNotThrow(()=>a.start());assert.ok(a.dialog());assert.equal(a.head.children.length,0);
});
test('blocked storage write does not crash or load GA',()=>{
  const a=setup(null,{write:true});a.start();assert.doesNotThrow(()=>a.choose('yes'));assert.equal(a.head.children.length,0);assert.ok(a.dialog());
});
test('revocation still disables GA when storage writes fail',()=>{
  const faults={};const a=setup('yes',faults);a.start();faults.write=true;
  a.settings();a.choose('no');assert.equal(a.context[disable],true);assert.equal(a.stored(),null);
  a.links[0].emit('click');assert.equal(a.events(),0);
});
test('all phone targets are unchanged and route link remains available',()=>{
  const tel=[...html.matchAll(/href="tel:([^"]+)"/g)];assert.ok(tel.length>=4);
  assert.ok(tel.every(m=>m[1]==='+48668044161'));assert.match(html,/href="https:\/\/www\.google\.com\/maps\/dir\//);
});

test('if both storage write and removal fail, current tab stays disabled',()=>{
  const faults={};const a=setup('yes',faults);a.start();faults.write=true;faults.remove=true;
  a.settings();a.choose('no');assert.equal(a.context[disable],true);
  assert.equal(a.stored(),'yes'); // stale consent cannot be removed by this browser
  assert.ok(a.dialog());assert.match(a.dialog().children[0].textContent,/wyłączone w tej karcie/);
  a.links[0].emit('click');assert.equal(a.events(),0);
});
test('unknown choice is ignored',()=>{
  const a=setup();a.start();a.choose('unexpected');assert.equal(a.head.children.length,0);assert.equal(a.stored(),null);assert.ok(a.dialog());
});

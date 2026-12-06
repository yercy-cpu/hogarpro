const {test}=require('node:test'),assert=require('node:assert/strict');
const {readFileSync}=require('node:fs'),{stripTypeScriptTypes}=require('node:module'),vm=require('node:vm');
function setup({saved='false',blocked=false,labels=[]}={}){
 const values=new Map([['hogarpro-high-contrast',saved]]),events={},documentEvents={};
 const document={documentElement:{dataset:{theme:'dark'}},body:{},querySelectorAll(){return labels},addEventListener(type,fn){documentEvents[type]=fn}};
 const context=vm.createContext({document,queueMicrotask,localStorage:{getItem(key){if(blocked)throw Error('Blocked');return values.get(key)},setItem(key,value){if(blocked)throw Error('Blocked');values.set(key,value)}},Event:class{constructor(type){this.type=type}},window:{addEventListener(type,fn){events[type]=fn},dispatchEvent(event){events[event.type]?.(event)}},MutationObserver:class{observe(){}}});
 const source=stripTypeScriptTypes(readFileSync('src/lib/accessibility.ts','utf8')).replace(/export /g,'');vm.runInContext(source,context);
 return {document,values,events,documentEvents,run(source){return vm.runInContext(source,context)}};
}
test('high contrast persists after reload, can be disabled and leaves dark theme preference intact',()=>{
 const first=setup({saved:'true'});assert.equal(first.document.documentElement.dataset.contrast,'high');
 first.run('setHighContrast(false)');assert.equal(first.values.get('hogarpro-high-contrast'),'false');
 const reloaded=setup({saved:first.values.get('hogarpro-high-contrast')});assert.equal(reloaded.document.documentElement.dataset.contrast,'normal');
 reloaded.run('setHighContrast(true)');assert.equal(reloaded.document.documentElement.dataset.contrast,'high');assert.equal(reloaded.document.documentElement.dataset.theme,'dark');
});
test('blocked localStorage does not prevent toggling; external storage changes update the page',()=>{
 const blocked=setup({blocked:true});blocked.run('setHighContrast(true)');assert.equal(blocked.document.documentElement.dataset.contrast,'high');blocked.run('setHighContrast(false)');assert.equal(blocked.document.documentElement.dataset.contrast,'normal');
 const s=setup();s.values.set('hogarpro-high-contrast','true');s.events.storage({key:'hogarpro-high-contrast'});assert.equal(s.document.documentElement.dataset.contrast,'high');
 s.values.delete('hogarpro-high-contrast');s.events.storage({key:null});assert.equal(s.document.documentElement.dataset.contrast,'normal');
});
test('server validation errors are linked to the field while preserving existing help text',()=>{
 const attributes={'aria-describedby':'original-help'},control={getAttribute(key){return attributes[key]},setAttribute(key,value){attributes[key]=value},removeAttribute(key){delete attributes[key]}};
 const error={id:''};let current=error;
 const label={querySelector(selector){return selector==='.field-error'?current:control}};
 const s=setup({labels:[label]});assert.equal(attributes['aria-invalid'],'true');assert.match(attributes['aria-describedby'],/^original-help hogarpro-field-error-/);
 current=null;s.run('linkFieldErrors()');assert.equal(attributes['aria-describedby'],'original-help');assert.equal(attributes['aria-invalid'],undefined);
});
test('native validation and Escape provide keyboard recovery without changing field values',async()=>{
 const s=setup(),attributes={},summary={focused:false,focus(){this.focused=true}},account={open:true,querySelector(){return summary}};
 const field={value:'Kept draft',validity:{valid:false},setAttribute(key,value){attributes[key]=value},removeAttribute(key){delete attributes[key]}};
 s.documentEvents.invalid({target:field});assert.equal(attributes['aria-invalid'],'true');
 s.documentEvents.input({target:field});field.validity.valid=true;await Promise.resolve();assert.equal(attributes['aria-invalid'],undefined);assert.equal(field.value,'Kept draft');
 s.documentEvents.keydown({key:'Escape',target:{closest(){return account}}});assert.equal(account.open,false);assert.equal(summary.focused,true);
});
test('high-contrast text and control colors exceed 7:1 against their surfaces',()=>{
 const css=readFileSync('src/styles/tokens.css','utf8');const root=/html\[data-contrast=high\]\s*\{([^}]+)\}/.exec(css)[1];
 const color=name=>new RegExp(`--${name}:\\s*(#[0-9a-f]+)`,'i').exec(root)[1];
 const luminance=hex=>{const chars=hex.slice(1);const full=chars.length===3?chars.split('').map(c=>c+c).join(''):chars;const channels=[0,2,4].map(offset=>parseInt(full.slice(offset,offset+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return channels[0]*.2126+channels[1]*.7152+channels[2]*.0722;};
 const ratio=(a,b)=>{const values=[luminance(a),luminance(b)].sort((a,b)=>b-a);return (values[0]+.05)/(values[1]+.05);};
 for(const name of ['ink','muted','accent','danger','border'])assert.ok(ratio(color(name),color('surface'))>=7,name);
});
test('light and dark theme controls meet WCAG AA 4.5:1 contrast including selected specialties',()=>{
 const css=readFileSync('src/styles/tokens.css','utf8');
 const block=selector=>{
  const escaped=selector.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  return new RegExp(`${escaped}\\s*\\{([\\s\\S]*?)\\n\\}`).exec(css)[1];
 };
 const token=(src,name)=>new RegExp(`--${name}:\\s*(#[0-9a-f]+)`,'i').exec(src)[1];
 const lum=hex=>{const chars=hex.slice(1);const full=chars.length===3?chars.split('').map(c=>c+c).join(''):chars;const ch=[0,2,4].map(o=>parseInt(full.slice(o,o+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return ch[0]*.2126+ch[1]*.7152+ch[2]*.0722;};
 const cr=(a,b)=>{const [hi,lo]=[lum(a),lum(b)].sort((x,y)=>y-x);return (hi+.05)/(lo+.05);};
 const light=block(':root');
 const dark=block('html[data-theme=dark]');
 assert.ok(cr(token(light,'accent'),'#ffffff')>=4.5,'light accent vs white');
 assert.ok(cr(token(light,'accent'),token(light,'bg'))>=4.5,'light accent vs bg');
 assert.ok(cr(token(light,'muted'),token(light,'bg'))>=4.5,'light muted vs bg');
 assert.ok(cr(token(light,'muted'),token(light,'surface'))>=4.5,'light muted vs surface');
 assert.ok(cr(token(light,'color-muted-alt'),token(light,'bg'))>=4.5,'light muted-alt vs bg');
 assert.ok(cr(token(dark,'ink'),token(dark,'color-role-selected'))>=4.5,'dark selected specialty contrast');
});
test('DocumentLayout inline theme bootstrap persists localStorage theme consistently across pages',()=>{
 const astro=readFileSync('src/layouts/DocumentLayout.astro','utf8');
 const inlineScript=/<script is:inline>\s*([\s\S]*?)<\/script>/.exec(astro)[1];
 const runBoot=saved=>{
  const document={documentElement:{dataset:{}}};
  const ctx=vm.createContext({document,localStorage:{getItem:k=>k==='hogarpro-theme'?saved:null},window:{matchMedia:()=>({matches:false})}});
  vm.runInContext(inlineScript,ctx);
  return document.documentElement.dataset.theme;
 };
 assert.equal(runBoot('dark'),'dark');
 assert.equal(runBoot('light'),'light');
 const toggleSource=readFileSync('src/components/ThemeToggle.tsx','utf8');
 assert.ok(toggleSource.includes("addEventListener('pageshow', sync)"));
});

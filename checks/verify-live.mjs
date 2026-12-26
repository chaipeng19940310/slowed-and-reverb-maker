import {chromium,webkit} from 'playwright';
import path from 'node:path';
import {readFile} from 'node:fs/promises';
const {SHIPSITE_BROWSER:engine='chromium',SHIPSITE_URL:url,SHIPSITE_FIXTURES:manifest}=process.env;
const b=await ({chromium,webkit}[engine]).launch(), report={controls:[],downloads:[],realInput:[],overflow:[],consoleErrors:[],failedRequests:[]};
const m=manifest?JSON.parse(await readFile(manifest)):null;
const check=(name,ok,detail='')=>{report.controls.push({name,ok,detail});if(!ok)process.exitCode=1};
async function run(route,phone=false,batch=false){
 const p=await b.newPage({viewport:phone?{width:390,height:844}:{width:1440,height:900},isMobile:phone,hasTouch:phone});
 p.on('console',x=>{if(x.type()==='error'&&!/report.only/i.test(x.text()))report.consoleErrors.push(x.text())});p.on('pageerror',e=>report.consoleErrors.push(e.message));
 const fail=r=>{if(new URL(r.url()).origin===new URL(url).origin)report.failedRequests.push(r.url())};p.on('requestfailed',fail);p.on('response',r=>{if(r.status()>=400)fail(r)});
 if(phone)await p.addInitScript(()=>{delete Navigator.prototype.gpu});
 await p.addInitScript(()=>{window.playing=[];const play=HTMLMediaElement.prototype.play;HTMLMediaElement.prototype.play=function(){window.playing.push(this);return play.call(this)};const proto=(window.AudioContext||window.webkitAudioContext)?.prototype;if(!proto)return;const create=proto.createBufferSource;proto.createBufferSource=function(...params){const source=create.apply(this,params);const start=source.start;source.start=function(...args){window.playing.push(this);this.addEventListener("ended",()=>this.done=true,{once:true});return start.apply(this,args)};return source}});
 await p.goto(new URL(route,url).href,{waitUntil:'networkidle'});
 const overflow=async()=>{if(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth))report.overflow.push(route)};await overflow();
 if(route==='/contact/'){
 await p.fill('[name=email]','qa@example.com');await p.fill('textarea','Preview verification of contact storage, no reply needed.');await p.click('form[data-shipsite-contact] button');await p.getByText(/Message received/).waitFor();check('contact',true,'stored');await p.close();return;
 }
 const real=engine==='chromium'&&batch;
 async function play(id){const button=p.locator(`[data-shipsite-play="${id}"]`);await button.click();await p.waitForTimeout(650);const state=()=>p.evaluate(()=>{const a=window.playing.at(-1);return a?.context?a.context.currentTime:a?.currentTime});const t=await state();await p.waitForTimeout(350);check('play '+id,(await state())>t&&/pause|❚/i.test(await button.innerText()),String(t));if(id==='mix'){const seek=p.locator('.seek-range');await seek.click();await p.waitForTimeout(250);check('seek',Number(await seek.inputValue())>5,await seek.inputValue())}await button.click();await p.waitForTimeout(200);check('pause '+id,!/pause|❚/i.test(await button.innerText())&&await p.evaluate(()=>{const a=window.playing.at(-1);return a?.context?a.context.state!=='running'||a.done:a?.paused}));}
 for(const tool of batch?['mix','batch']:['mix']){
 const group=tool==='batch',id=m?.assignments.find(a=>a.tool===tool)?.fixture,f=m?.fixtures[id],file=f?path.join(process.cwd(),m.dir,f.file):'public/examples/come-up-for-air.mp3';
 const start=Date.now();await p.setInputFiles(`[data-tool-input=${group?'tracks':'audio'}]`,file);
 if(!group)await p.locator('[data-shipsite-play=original]').waitFor({timeout:120000});
 const action=`[data-shipsite-action=render${group?'-batch':''}]`,link=p.locator(group?'[data-wav="1"]':'[data-shipsite-download=wav]').first();await p.click(action);await link.waitFor({timeout:480000});
 const seconds=(Date.now()-start)/1000;
 if(!phone&&!group){const bottom=await p.locator('[data-tool-input=audio],[data-tool-input=speed],[data-tool-input=reverb],'+action+',.seek-range,[data-shipsite-download]').evaluateAll(nodes=>Math.max(...nodes.map(n=>n.closest('[data-batch-section]')?0:n.getBoundingClientRect().bottom)));check('desktop loop',bottom<=900,String(bottom))}
 const download=p.waitForEvent('download');await link.click();const data=await readFile(await (await download).path());const duration=(data.length-44)/data.readUInt32LE(28),truth=f?.truth?.seconds??224,ok=data.toString('ascii',0,4)==='RIFF'&&data.toString('ascii',8,12)==='WAVE'&&Math.abs(duration-truth/.85-2.6)<2;
 report.downloads.push({name:tool,ok,type:'RIFF/WAVE',bytes:data.length});if(!ok)process.exitCode=1;if(real)report.realInput.push({tool,fixtures:[id],finished:true,seconds,ok,detail:`${duration}s WAV from ${truth}s`});
 await overflow();if(!group)await play('original');await play(group?'1':'mix');
 for(const key of ['speed','reverb']){const l=p.locator(`[data-tool-input=${key}]`).nth(group?1:0),v=await l.inputValue();await l.press('ArrowRight');check(key,v!==await l.inputValue(),await l.inputValue());await l.click()}
 if(!group){await p.click('.tool-more summary');for(const preset of await p.locator('[data-shipsite-preset]').all()){await preset.click();check('preset',await preset.getAttribute('aria-pressed')==='true',await preset.innerText())}const pitch=p.locator('[data-tool-input=pitch-follows]'),before=await pitch.isChecked();await pitch.click();check('pitch',before!==await pitch.isChecked());await p.click('[data-shipsite-action=reset]');check('reset',Number(await p.locator('[data-tool-input=speed]').first().inputValue())===.85);await p.click('.tool-more summary')}
 }
 await p.close();
}
try{await run('/',false,true);await run('/slow-and-reverb-generator/');if(engine==='chromium')await run('/',true);await run('/contact/')}catch(e){check('flow',false,String(e).slice(0,650))}finally{await b.close()}
if(report.overflow.length||report.consoleErrors.length||report.failedRequests.length)process.exitCode=1;
console.log('VERIFY_LIVE '+JSON.stringify(report));
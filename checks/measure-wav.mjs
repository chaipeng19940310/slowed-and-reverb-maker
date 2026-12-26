import { chromium } from 'playwright';
import { readFile } from 'node:fs/promises';
const browser=await chromium.launch();
try {
 const page=await browser.newPage();
 await page.goto(process.env.SHIPSITE_URL);
 await page.locator('[data-shipsite-example]').click();
 await page.locator('[data-shipsite-play=original]').waitFor();
 await page.locator('.tool-more summary').click();
 const levels=[];
 for(const preset of await page.locator('[data-shipsite-preset]').all()){
  await preset.click();
  const name=await preset.getAttribute('data-shipsite-preset');
  await page.locator('[data-shipsite-action=render]').click();
  const download=page.waitForEvent('download',{timeout:180000});
  await page.locator('a[download]').first().click({timeout:180000});
  const data=await readFile(await (await download).path());
  let peak=0,energy=0;
  for(let i=44;i<data.length;i+=2){const x=data.readInt16LE(i)/32768;peak=Math.max(peak,Math.abs(x));energy+=x*x}
  levels.push(10*Math.log10(energy*2/(data.length-44)));
  const value=20*Math.log10(peak),ok=value<0&&value>-20&&data.readUInt16LE(34)===16;
  console.log('MEASURE '+JSON.stringify({name:name+' WAV peak',value,ok,unit:'dBFS',detail:'16 bit PCM, -20 to below 0 dBFS'}));
  if(!ok)process.exitCode=1;
 }
 const value=Math.max(...levels)-Math.min(...levels),ok=value<6&&levels.length>1;
 console.log('MEASURE '+JSON.stringify({name:'preset RMS spread',value,ok,unit:'dB',detail:'less than 6 dB'}));
 if(!ok)process.exitCode=1;
}finally{await browser.close()}

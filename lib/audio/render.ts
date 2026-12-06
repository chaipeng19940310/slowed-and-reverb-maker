/** Render dry and wet paths into the same buffer that is auditioned and exported. */
export async function renderMix(input:AudioBuffer,rate:number,wet:number){
 if(!(rate>0&&wet>=0&&wet<=1)) throw new RangeError('Invalid mix settings');
 const sr=input.sampleRate, tail=wet?2.4:0, dryEnd=input.duration/rate;
 const ctx=new OfflineAudioContext(Math.min(2,input.numberOfChannels),Math.ceil((dryEnd+tail)*sr),sr);
 const src=ctx.createBufferSource();src.buffer=input;src.playbackRate.value=rate;
 const dry=ctx.createGain();dry.gain.value=1-wet*.45;src.connect(dry).connect(ctx.destination);
 if(wet){const impulse=ctx.createBuffer(2,Math.ceil(sr*tail),sr);let seed=773;
 for(let c=0;c<2;c++){const a=impulse.getChannelData(c);for(let i=0;i<a.length;i++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;a[i]=(seed/2147483648-1)*Math.pow(1-i/a.length,2.8)}}
 const verb=ctx.createConvolver(),gain=ctx.createGain();verb.buffer=impulse;gain.gain.value=wet;src.connect(verb).connect(gain).connect(ctx.destination)}src.start();const buffer=await ctx.startRendering();let peak=0;for(let c=0;c<buffer.numberOfChannels;c++){const a=buffer.getChannelData(c);for(let i=0;i<a.length;i++)peak=Math.max(peak,Math.abs(a[i]))}if(peak>.98)for(let c=0;c<buffer.numberOfChannels;c++){const a=buffer.getChannelData(c);for(let i=0;i<a.length;i++)a[i]*=.98/peak}return {buffer,dryEnd};
}
export function wav(buffer:AudioBuffer){const ch=buffer.numberOfChannels,sr=buffer.sampleRate,n=buffer.length,b=new ArrayBuffer(44+n*ch*2),v=new DataView(b);function text(at:number,s:string){for(let i=0;i<s.length;i++)v.setUint8(at+i,s.charCodeAt(i))}text(0,'RIFF');v.setUint32(4,b.byteLength-8,true);text(8,'WAVEfmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,ch,true);v.setUint32(24,sr,true);v.setUint32(28,sr*ch*2,true);v.setUint16(32,ch*2,true);v.setUint16(34,16,true);text(36,'data');v.setUint32(40,b.byteLength-44,true);const channels=Array.from({length:ch},(_,c)=>buffer.getChannelData(c));let p=44;for(let i=0;i<n;i++)for(const a of channels){const x=Math.max(-1,Math.min(1,a[i]));v.setInt16(p,Math.round(x*(x<0?32768:32767)),true);p+=2}return new Blob([b],{type:'audio/wav'})}

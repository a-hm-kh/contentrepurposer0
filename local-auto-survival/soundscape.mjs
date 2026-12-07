const SAMPLE_RATE = 22050;
const clamp = (v, lo=-1, hi=1) => Math.max(lo, Math.min(hi, v));
function wav(samples) {
  const data = Buffer.alloc(44 + samples.length * 2);
  data.write("RIFF",0); data.writeUInt32LE(36 + samples.length*2,4);
  data.write("WAVE",8); data.write("fmt ",12); data.writeUInt32LE(16,16);
  data.writeUInt16LE(1,20); data.writeUInt16LE(1,22);
  data.writeUInt32LE(SAMPLE_RATE,24); data.writeUInt32LE(SAMPLE_RATE*2,28);
  data.writeUInt16LE(2,32); data.writeUInt16LE(16,34);
  data.write("data",36); data.writeUInt32LE(samples.length*2,40);
  for(let i=0;i<samples.length;i++) data.writeInt16LE(Math.round(clamp(samples[i])*32767),44+i*2);
  return data;
}
function random(seed) { let x=seed>>>0; return ()=>{x=(1664525*x+1013904223)>>>0;return x/4294967296;} }
function words(text){return String(text||"").toLowerCase().normalize("NFKD")}
export function classifySound(text) {
 const t=words(text),has=(...terms)=>terms.some(x=>t.includes(x));
 const tags=[];
 if(has("wind","breeze","gust","howling","عاصفة","رياح","هواء"))tags.push("wind");
 if(has("rain","drizzle","downpour","storm","thunder","مطر","رعد"))tags.push("rain");
 if(has("fire","flame","campfire","burning","crackle","نار","حريق"))tags.push("fire");
 if(has("water","river","stream","ocean","wave","waterfall","ماء","نهر","بحر","موج"))tags.push("water");
 if(has("footstep","walking","running","steps","boots","خطوات","يمشي","ركض"))tags.push("steps");
 if(has("heartbeat","pulse","breathing","heart","نبض","تنفس"))tags.push("pulse");
 if(has("bird","birds","forest","jungle","insect","cricket","غابة","طيور"))tags.push("nature");
 if(has("metal","steel","chain","door","clang","حديد","معدن"))tags.push("metal");
 if(has("impact","crash","fall","debris","thud","collision","اصطدام","سقوط"))tags.push("impact");
 if(has("vehicle","engine","car","truck","motor","محرك","سيارة"))tags.push("engine");
 return [...new Set(tags)].slice(0,4);
}
export function createEffectWav(durationSeconds, description="", mood="") {
 const duration=Math.max(0.5,Math.min(120,Number(durationSeconds)||4)),count=Math.ceil(duration*SAMPLE_RATE);
 const rnd=random(Math.floor(duration*1000)+String(description).length*7919),samples=new Float32Array(count);
 const tags=classifySound(String(description)+" "+String(mood));
 let low=0,mid=0,phase=0,stepPhase=0;
 for(let i=0;i<count;i++){
  const t=i/SAMPLE_RATE,n=rnd()*2-1;low=low*0.985+n*0.015;mid=mid*0.75+n*0.25;
  let v=0;
  if(tags.includes("wind"))v+=low*0.15*(0.55+0.45*Math.sin(2*Math.PI*0.11*t));
  if(tags.includes("rain")){const drops=rnd()>0.996?((rnd()*2-1)*0.8):0;v+=mid*0.055+drops;}
  if(tags.includes("fire")){const crack=rnd()>0.998?((rnd()*2-1)*0.55):0;v+=mid*0.06+crack;}
  if(tags.includes("water"))v+=(low*0.45+mid*0.2)*(0.45+0.35*Math.sin(2*Math.PI*0.23*t));
  if(tags.includes("steps")){const beat=0.52,local=t%beat,env=Math.exp(-local*17);v+=Math.sin(2*Math.PI*(58+18*Math.exp(-local*9))*local)*env*0.18;}
  if(tags.includes("pulse")){const local=t%0.92,env=Math.exp(-local*13);v+=Math.sin(2*Math.PI*52*local)*env*0.2;}
  if(tags.includes("nature")){phase+=2*Math.PI*(1250+220*Math.sin(t*0.4))/SAMPLE_RATE;v+=Math.sin(phase)*(rnd()>0.995?0.11:0.008);}
  if(tags.includes("metal")){const local=t%2.4,env=Math.exp(-local*4);v+=Math.sin(2*Math.PI*430*local)*env*0.09;}
  if(tags.includes("impact")){const local=t%3.1,env=Math.exp(-local*11);v+=Math.sin(2*Math.PI*(42+local*8)*local)*env*0.28;}
  if(tags.includes("engine"))v+=low*0.13+Math.sin(2*Math.PI*(62+4*Math.sin(t*0.8))*t)*0.035;
  samples[i]=clamp(v*0.75);
 }
 return {buffer:wav(samples),tags};
}
export function createMusicWav(durationSeconds,mood="tense") {
 const duration=Math.max(1,Math.min(3600,Number(durationSeconds)||30)),count=Math.ceil(duration*SAMPLE_RATE),samples=new Float32Array(count);
 const m=words(mood),tense=/tense|fear|danger|panic|dark|threat|خطر|خوف|توتر/.test(m),sad=/sad|loss|grief|melancholy|حزين|فقد/.test(m),hope=/hope|relief|victory|hopeful|أمل|نجاة/.test(m);
 const root=tense?55:sad?65:hope?82:73,scale=tense?[1,1.189,1.414]:sad?[1,1.189,1.498]:[1,1.25,1.498];
 for(let i=0;i<count;i++){const t=i/SAMPLE_RATE,bar=Math.floor(t/8),base=root*(bar%4===2?1.122:1),fade=Math.min(1,t/2,(duration-t)/2),pulse=0.82+0.18*Math.sin(2*Math.PI*0.09*t);let v=0;
  for(let k=0;k<3;k++){const f=base*scale[k],detune=1+(k-1)*0.002;v+=Math.sin(2*Math.PI*f*detune*t+k*0.7)*[0.032,0.021,0.015][k];}
  v+=Math.sin(2*Math.PI*(base*2.005)*t)*0.006;
  samples[i]=clamp(v*fade*pulse);
 }
 return wav(samples);
}
export function soundscapeMetadata(description,mood){const effect=classifySound(String(description)+" "+String(mood));return {effects:effect,music:"original-procedural-ambient",source:"generated-locally-no-external-audio-assets"};}

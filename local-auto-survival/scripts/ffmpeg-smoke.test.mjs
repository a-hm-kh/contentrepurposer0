import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync, statSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { createEffectWav, createMusicWav } from "../soundscape.mjs";

test("FFmpeg can mix generated narration, effects and music into a playable MP4",()=>{
 const dir=mkdtempSync(join(tmpdir(),"auto-survival-ffmpeg-"));
 try{
  const image=join(dir,"frame.ppm"),voice=join(dir,"voice.wav"),fx=join(dir,"effects.wav"),music=join(dir,"music.wav"),output=join(dir,"smoke.mp4");
  writeFileSync(image,Buffer.concat([Buffer.from("P6\n2 2\n255\n"),Buffer.from([210,190,150,170,180,190,130,150,170,90,110,130])]));
  writeFileSync(voice,createMusicWav(2,"neutral"));
  writeFileSync(fx,createEffectWav(2,"wind and rain").buffer);
  writeFileSync(music,createMusicWav(2,"hopeful"));
  const graph="[0:v]scale=160:90:force_original_aspect_ratio=increase,crop=160:90,setsar=1,fps=30,format=yuv420p[v0];[1:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,apad,atrim=duration=2[voice0];[2:a]aresample=48000,volume=0.34,aformat=sample_fmts=fltp:channel_layouts=stereo,apad,atrim=duration=2[fx0];[voice0][fx0]amix=inputs=2:duration=longest:normalize=0,alimiter=limit=0.96[a0];[v0][a0]concat=n=1:v=1:a=1[outv][outa];[outa]aresample=48000,volume=1[baseaudio];[3:a]aresample=48000,volume=0.16[musicbed];[baseaudio][musicbed]amix=inputs=2:duration=first:weights='1 0.22':normalize=0,alimiter=limit=0.96[finala]";
  const result=spawnSync("ffmpeg",["-hide_banner","-loglevel","error","-y","-loop","1","-t","2","-i",image,"-i",voice,"-i",fx,"-i",music,"-filter_complex",graph,"-map","[outv]","-map","[finala]","-c:v","libx264","-preset","ultrafast","-crf","30","-c:a","aac","-shortest",output],{encoding:"utf8"});
  assert.equal(result.status,0,"FFmpeg failed: "+(result.stderr||result.error?.message||"unknown error"));
  assert.ok(statSync(output).size>1000,"MP4 output is unexpectedly small");
  const probe=spawnSync("ffprobe",["-v","error","-show_entries","stream=codec_type","-of","csv=p=0",output],{encoding:"utf8"});
  assert.equal(probe.status,0,"ffprobe failed: "+probe.stderr);
  assert.match(probe.stdout,/video/);assert.match(probe.stdout,/audio/);
 }finally{rmSync(dir,{recursive:true,force:true})}
});

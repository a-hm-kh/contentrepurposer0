import test from "node:test";
import assert from "node:assert/strict";
import { createEffectWav, createMusicWav, classifySound, soundscapeMetadata } from "../soundscape.mjs";

function checkWav(buffer) {
  assert.equal(buffer.toString("ascii",0,4),"RIFF");
  assert.equal(buffer.toString("ascii",8,12),"WAVE");
  assert.equal(buffer.toString("ascii",36,40),"data");
  assert.equal(buffer.readUInt16LE(22),1);
  assert.equal(buffer.readUInt32LE(24),22050);
  assert.equal(buffer.readUInt16LE(34),16);
  assert.equal(buffer.readUInt32LE(40),buffer.length-44);
}

test("classifies common environmental sound cues",()=>{
  const tags=classifySound("Wind gusts, heavy rain and footsteps near a fire");
  assert.deepEqual(tags,["wind","rain","fire","steps"]);
});
test("creates valid non-empty WAV sound effects",()=>{
  const result=createEffectWav(2,"wind and rain","tense");
  checkWav(result.buffer);
  assert.ok(result.buffer.length>22050*2);
  assert.ok(result.tags.includes("wind"));
});
test("unknown still-image audio suggestions produce silence, not fabricated effects",()=>{
  const result=createEffectWav(1,"No audible event can be inferred from this image","neutral");
  checkWav(result.buffer);
  let energy=0;for(let i=44;i<result.buffer.length;i+=2)energy+=Math.abs(result.buffer.readInt16LE(i));
  assert.equal(energy,0);
});
test("creates valid original procedural ambient music",()=>{
  const buffer=createMusicWav(3,"hopeful");
  checkWav(buffer);
  assert.ok(buffer.length>22050*3);
});
test("records that audio assets are generated locally without external files",()=>{
  assert.equal(soundscapeMetadata("rain","tense").source,"generated-locally-no-external-audio-assets");
});

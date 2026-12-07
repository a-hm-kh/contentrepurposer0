import test from "node:test";
import assert from "node:assert/strict";
import { createEffectWav, createMusicWav, classifySound, soundscapeMetadata } from "../soundscape.mjs";
function checkWav(buffer){assert.equal(buffer.toString("ascii",0,4),"RIFF");assert.equal(buffer.toString("ascii",8,12),"WAVE");assert.equal(buffer.toString("ascii",36,40),"data");assert.equal(buffer.readUInt16LE(22),1);assert.equal(buffer.readUInt32LE(24),22050);assert.equal(buffer.readUInt16LE(34),16);assert.equal(buffer.readUInt32LE(40),buffer.length-44);}
test("classifies common environmental sound cues",()=>{assert.deepEqual(classifySound("Wind gusts, heavy rain and footsteps near a fire"),["wind","rain","fire","steps"])});
test("creates valid non-empty WAV sound effects",()=>{const r=createEffectWav(2,"wind and rain","tense");checkWav(r.buffer);assert.ok(r.buffer.length>22050*2);assert.ok(r.tags.includes("wind"))});
test("unknown visual context produces silence, not invented effects",()=>{const r=createEffectWav(1,"No audible event can be inferred from this image","neutral");checkWav(r.buffer);let energy=0;for(let i=44;i<r.buffer.length;i+=2)energy+=Math.abs(r.buffer.readInt16LE(i));assert.equal(energy,0)});
test("creates valid original procedural ambient music",()=>{const b=createMusicWav(3,"hopeful");checkWav(b);assert.ok(b.length>22050*3)});
test("marks generated assets as local and original",()=>{assert.equal(soundscapeMetadata("rain","tense").source,"generated-locally-no-external-audio-assets")});

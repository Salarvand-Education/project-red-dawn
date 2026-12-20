import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { RepeatWrapping, LinearMipmapLinearFilter, LinearFilter, RGBFormat } from 'three';
import { createRegolithMaps } from '../src/world/Regolith.js';

const hashes = {
  map: 'db97717060f96c750fe6509984b1219a472d5bfd5904ce7604ca33faace864b3',
  normalMap: 'd53bc06cb80dcc6a641177f56995f7ec2a58406bbb58c0bb84942a4112519428',
};

test('terrain texture generation still skips non-browser users',()=>{
  assert.equal(typeof document,'undefined');
  assert.deepEqual(createRegolithMaps(),{});
});

test('regolith maps keep all baseline texels and sampler settings',()=>{
  globalThis.document={};
  try {
    const maps=createRegolithMaps();
    for (const [name,sha] of Object.entries(hashes)){
      const tex=maps[name];
      assert.equal(tex.image.width,256);assert.equal(tex.image.height,256);
      assert.equal(tex.format,RGBFormat);assert.equal(tex.internalFormat,'RGB8');
      assert.equal(tex.image.data.length,256*256*3);
      const rgba=new Uint8Array(256*256*4);
      for(let i=0;i<256*256;i++){
        const k=i*3,j=i*4;
        rgba[j]=tex.image.data[k];rgba[j+1]=tex.image.data[k+1];rgba[j+2]=tex.image.data[k+2];rgba[j+3]=255;
      }
      assert.equal(createHash('sha256').update(rgba).digest('hex'),sha,name);
      assert.equal(tex.wrapS,RepeatWrapping);assert.equal(tex.wrapT,RepeatWrapping);
      assert.equal(tex.minFilter,LinearMipmapLinearFilter);assert.equal(tex.magFilter,LinearFilter);
      assert.equal(tex.generateMipmaps,true);assert.equal(tex.anisotropy,2);
      assert.deepEqual(tex.repeat.toArray(),[34,34]);
      tex.dispose();
    }
  }finally{delete globalThis.document;}
});

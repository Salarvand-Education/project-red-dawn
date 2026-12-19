import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,readFileSync,realpathSync,rmSync,symlinkSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {inlineBuild} from './inline-build.mjs';

// Reproduce an immutable historical release, not the current working tree.
// Run after npm ci and clone with history (not a shallow clone).
const patch=JSON.parse(readFileSync(new URL('../release/solo-0c803d2.byte-edits.json',import.meta.url),'utf8'));
const root=execFileSync('git',['rev-parse','--show-toplevel'],{encoding:'utf8'}).trim();
const deps=realpathSync(join(root,'node_modules'));
const tmp=mkdtempSync(join(tmpdir(),'red-dawn-release-'));
const digest=raw=>createHash('sha256').update(raw).digest('hex');
try {
  const archive=execFileSync('git',['archive',patch.sourceCommit],{cwd:root,maxBuffer:8*1024*1024});
  execFileSync('tar',['-xf','-','-C',tmp],{input:archive});
  symlinkSync(deps,join(tmp,'node_modules'),'dir');
  execFileSync(process.execPath,[join(deps,'vite/bin/vite.js'),'build'],{cwd:tmp,stdio:'inherit'});
  const base=inlineBuild(join(tmp,'dist'));
  if(digest(base)!==patch.baseSha256) throw Error(`Historic baseline does not match, got ${digest(base)}`);
  const chunks=[]; let next=0;
  for(const h of patch.edits){
    if(h.offset<next||h.discard<0||h.offset+h.discard>base.length) throw Error('Invalid release edit');
    chunks.push(base.subarray(next,h.offset),Buffer.from(h.insert,'base64'));
    next=h.offset+h.discard;
  }
  const result=Buffer.concat([...chunks,base.subarray(next)]);
  const sha=digest(result);
  if(sha!==patch.targetSha256) throw Error(`Historic output does not match, got ${sha}`);
  mkdirSync(join(root,'dist-release'),{recursive:true});
  const output=resolve(root,'dist-release','solo-0c803d2.html');
  writeFileSync(output,result);
  console.log(`${sha}  ${output}`);
} finally {rmSync(tmp,{recursive:true,force:true});}

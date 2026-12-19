import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';

// This helper expects the one-entrypoint Vite output used by the solo game.
export function inlineBuild(dir) {
  const original=readFileSync(join(dir,'index.html'),'utf8');
  const script=/<script type="module" crossorigin src="\.\/(assets\/[\w.-]+\.js)"><\/script>/g;
  const style=/<link rel="stylesheet" crossorigin href="\.\/(assets\/[\w.-]+\.css)">/g;
  if([...original.matchAll(script)].length!==1||[...original.matchAll(style)].length!==1) throw Error('Unexpected Vite JS/CSS asset count');
  const result=original.replace(script,(_,file)=>`<script type="module">\n${readFileSync(join(dir,file),'utf8')}\n</script>`)
    .replace(style,(_,file)=>`<style>\n${readFileSync(join(dir,file),'utf8')}\n</style>`);
  return Buffer.from(result);
}
if (process.argv[1]?.endsWith('/inline-build.mjs')) {
  writeFileSync(process.argv[3]??'dist/solo-standalone.html',inlineBuild(process.argv[2]??'dist'));
}

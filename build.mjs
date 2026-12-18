import {readFileSync as read,writeFileSync as write} from 'node:fs';
const get=f=>read(new URL(f,import.meta.url),'utf8').trim();
const shell=get('src/shell.html'), sections={'@@STYLE@@':get('src/style.css'),'@@ENGINE@@':get('src/engine.cjs'),'@@UI@@':get('src/ui.js')};
for(const [token,data] of Object.entries(sections)){
 if(shell.split(token).length!==2)throw Error('Missing or repeated '+token);
 if(token!=='@@STYLE@@'&&/<\/script/i.test(data))throw Error('Unexpected closing script tag');
}
const output=shell.replace(/@@(?:STYLE|ENGINE|UI)@@/g,k=>sections[k])+'\n';
if(process.argv.includes('--check')){
 if(read(new URL('Cliffdial.html',import.meta.url),'utf8')!==output)throw Error('Cliffdial.html is stale; run node build.mjs');
 console.log('Standalone build matches.');
}else{
 write(new URL('Cliffdial.html',import.meta.url),output);
 console.log('Built Cliffdial.html ('+Buffer.byteLength(output)+' bytes).');
}

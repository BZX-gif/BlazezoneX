import {readFileSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {gzipSync,brotliCompressSync,constants as zlibConstants} from 'node:zlib';

const MIME={'.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.svg':'image/svg+xml','.jpg':'image/jpeg','.jpeg':'image/jpeg','.png':'image/png','.webp':'image/webp','.avif':'image/avif','.ico':'image/x-icon','.woff2':'font/woff2','.webmanifest':'application/manifest+json; charset=utf-8'};
const WIDTHS=[640,1024,1536];
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));

// Reads public/ once at startup and serves immutable, content-hashed assets.
// Responsive AVIF/WebP variants keep the LCP image small on every viewport.
export function loadAssets(publicUrl=new URL('../public/',import.meta.url)){
 const assets=new Map(),versions=new Map(),media=new Map();
 const files=[];
 const walk=(dir,prefix='')=>{for(const ent of readdirSync(new URL(dir,publicUrl),{withFileTypes:true})){if(ent.isDirectory())walk(dir+ent.name+'/',prefix+ent.name+'/');else files.push(prefix+ent.name);}};
 walk('./');
 for(const file of files.sort()){
  const dot=file.lastIndexOf('.'),ext=file.slice(dot).toLowerCase(),mime=MIME[ext];
  if(!mime)continue;
  const body=readFileSync(new URL(file,publicUrl));
  const v=createHash('sha256').update(body).digest('hex').slice(0,10);
  const packable=mime.startsWith('text/')||mime.includes('javascript')||mime.includes('svg')||mime.includes('manifest');
  assets.set('/'+file,{body,mime,v,etag:`W/"${v}"`,gz:packable?gzipSync(body):null,br:packable?brotliCompressSync(body,{params:{[zlibConstants.BROTLI_PARAM_QUALITY]:6}}):null});
  versions.set(file,v);
  const match=file.match(/^(.*)-(640|1024|1536)\.(avif|webp)$/);
  if(file.includes('/'))continue;
  if(match){
   const [,base,width,format]=match;
   if(!media.has(base))media.set(base,{base,sources:{avif:[],webp:[]},fallback:null});
   media.get(base).sources[format].push({width:Number(width),url:`/${file}?v=${v}`});
  }else if(ext==='.jpg'){
   const base=file.slice(0,-4);
   if(!media.has(base))media.set(base,{base,sources:{avif:[],webp:[]},fallback:null});
   const entry=media.get(base);entry.fallback=`/${file}?v=${v}`;entry.v=v;
  }
 }
 const version=file=>versions.get(file)||'';
 const srcset=list=>list.sort((a,b)=>a.width-b.width).map(x=>`${x.url} ${x.width}w`).join(', ');
 function picture(name,{className='',sizes='(max-width: 1280px) 100vw, 1240px',position='center',priority=false,alt=''}={}){
  const entry=media.get(name);
  if(!entry?.fallback)return '';
  const sources=['avif','webp'].filter(f=>entry.sources[f].length).map(format=>`<source type="image/${format}" srcset="${esc(srcset(entry.sources[format]))}" sizes="${esc(sizes)}">`).join('');
  return `<picture${className?` class="${esc(className)}"`:''} aria-hidden="true">${sources}<img src="${esc(entry.fallback)}"${entry.sources.webp.length?` srcset="${esc(srcset(entry.sources.webp))}" sizes="${esc(sizes)}"`:''} width="1536" height="864" alt="${esc(alt)}" loading="${priority?'eager':'lazy'}" decoding="async"${priority?' fetchpriority="high"':''} style="object-position:${esc(position)}"></picture>`;
 }
 // Versioned decorative background for non-LCP panels (auth aside / callout).
 const decorative=(name,width=1024)=>{
  const hit=media.get(name)?.sources.webp.find(x=>x.width===width);
  return hit?hit.url:`/${name}.jpg?v=${version(name+'.jpg')}`;
 };
 return {assets,versions,version,media,picture,decorative};
}

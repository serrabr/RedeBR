(() => {
'use strict';
const SOURCE='https://raw.githubusercontent.com/serrabr/CatalogoBR/main/encontreaquix/';
const CONFIG={
 filmes:{folder:'FILMES',index:'filmes_index.json',label:'Filmes',kind:'movie'},
 series:{folder:'SERIES',index:'series_index.json',label:'Séries',kind:'series'},
 novelas:{folder:'SERIES',index:'seriesNovela_index.json',label:'Novelas',kind:'series'},
 channels:{playlistUrl:'https://raw.githubusercontent.com/serrabr/CatalogoBR/main/OP2canais.m3u',label:'Canais',kind:'channel'}
};
const PAGE_SIZE=30;
const state={tab:'filmes',loaded:{},loading:{},items:{filmes:[],series:[],novelas:[],channels:[]},filtered:[],page:1,selectedCategory:null,channelCategory:'__all__',selected:null,selectedEpisode:null,activeUrl:null,resumeAt:0,activeProgressKey:null,lastProgressWrite:0,seriesDetailOpen:false,detailScrollY:0,detailLoadToken:0,restoringRoute:false};
const $=s=>document.querySelector(s);
function rememberRoute(route,replace=false){if(state.restoringRoute)return;try{const data={...(history.state||{}),encontreaquix:route};history[replace?'replaceState':'pushState'](data,'',location.href)}catch{}}
const shelf=$('#shelf'),loading=$('#loading'),error=$('#error'),empty=$('#empty');
function setLoading(show){loading.hidden=!show;error.hidden=true;}
const format=n=>Number(n||0).toLocaleString('pt-BR');
const clean=s=>(s||'').replace(/\s+/g,' ').trim();

const FILM_DETAILS_URL='https://raw.githubusercontent.com/serrabr/RedeBR/main/detalhes.txt';
const SERIES_DETAILS_URL='https://raw.githubusercontent.com/serrabr/RedeBR/main/detalhes_series.txt';
let seriesDetailsIndex=null,seriesDetailsPromise=null;
function normalizeSeriesDetailKey(value){
 return clean(String(value||'')).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt-BR')
  .replace(/\[[^\]]*\]/g,' ')
  .replace(/\s+\((?:19|20)\d{2}\)\s*$/,' ')
  .replace(/\s+(?:19|20)\d{2}\s*$/,' ')
  .replace(/[^a-z0-9]+/g,' ').replace(/\s+/g,' ').trim();
}
function parseSeriesDetailsText(raw){
 const index=new Map(),aliases=new Map();let parsed=0;
 for(const line of String(raw||'').replace(/^\uFEFF/,'').split(/\r?\n/)){
  const entryMatch=line.match(/\|\s*Entrada:\s*(.*?)\s*$/i);
  const fields=line.match(/(?:^|\s)Titulo:\s*(.*?)\s*\|\s*Nota TMDB:\s*([\d.,]+)\s*\/\s*10\s*\|\s*Gêneros:\s*(.*?)\s*(?:\|\s*Sinopse:|$)/i);
  if(!entryMatch||!fields)continue;
  const key=normalizeSeriesDetailKey(entryMatch[1]);if(!key)continue;
  const title=clean(fields[1]);
  const yearMatch=title.match(/\(((?:19|20)\d{2})\)\s*$/)||entryMatch[1].match(/\(((?:19|20)\d{2})\)\s*$/)||title.match(/\s((?:19|20)\d{2})\s*$/)||entryMatch[1].match(/\s((?:19|20)\d{2})\s*$/);
  const synopsisMatch=line.match(/\|\s*Sinopse:\s*(.*?)\s*\|\s*Entrada:/i);
  const genres=clean(fields[3]).split(/\s*,\s*/).filter(value=>value&&!/^gênero não informado$/i.test(value));
  const record={year:yearMatch?Number(yearMatch[1]):null,rating:Number(String(fields[2]).replace(',','.'))||0,genres,synopsis:synopsisMatch?clean(synopsisMatch[1]):''};
  if(!index.has(key))index.set(key,[]);
  index.get(key).push(record);
  const alias=normalizeSeriesDetailKey(title);
  if(alias){if(!aliases.has(alias))aliases.set(alias,new Set());aliases.get(alias).add(record)}
  parsed++;
 }
 index.titleIndex=new Map([...aliases].filter(([,records])=>records.size===1).map(([key,records])=>[key,[...records][0]]));
 return {index,parsed};
}
function applySeriesDetails(item,index=seriesDetailsIndex){
 if(!index||!item||item.kind!=='series'||item.catalogType!=='series')return false;
 const matches=index.get(normalizeSeriesDetailKey(item.name));
 if(!matches?.length)return false;
 const record=matches.length===1?matches[0]:matches.find(candidate=>candidate.year&&!item.year)||matches[0];
 if(record.year)item.year=record.year;
 item.rating=record.rating;item.genres=record.genres;item.synopsis=record.synopsis;item.detailsSource='txt';
 return true;
}
function applyNovelDetails(item,index=seriesDetailsIndex){
 if(!index||!item||item.kind!=='series'||item.catalogType!=='novelas')return false;
 const matches=index.get(normalizeSeriesDetailKey(item.name));
 const record=matches?.length?(matches.length===1?matches[0]:matches.find(candidate=>candidate.year&&!item.year)||matches[0]):index.titleIndex?.get(normalizeSeriesDetailKey(item.name));
 if(!record)return false;
 if(record.year)item.year=record.year;
 if(record.rating>0)item.rating=record.rating;
 if(record.synopsis)item.synopsis=record.synopsis;
 item.detailsSource='txt';
 return true;
}
async function loadSeriesDetails(){
 if(seriesDetailsPromise)return seriesDetailsPromise;
 seriesDetailsPromise=(async()=>{
  try{
   const response=await fetch(SERIES_DETAILS_URL+'?v=20261216',{cache:'default'});
   if(!response.ok)throw new Error('HTTP '+response.status);
   const parsed=parseSeriesDetailsText(await response.text());
   seriesDetailsIndex=parsed.index;
   console.info('Detalhes TXT das séries carregados:',parsed.parsed,'registros; chaves:',parsed.index.size);
   return parsed.index;
  }catch(error){
   console.warn('Detalhes TXT das séries indisponíveis; catálogo seguirá normalmente:',error);
   return null;
  }
 })();
 return seriesDetailsPromise;
}

let filmDetailsIndex=null,filmDetailsPromise=null;
function normalizeFilmDetailKey(value){
 return clean(String(value||'')).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt-BR')
  .replace(/\[[^\]]*\]/g,' ')
  .replace(/\s+\((?:19|20)\d{2}\)\s*$/,' ')
  .replace(/\s+(?:19|20)\d{2}\s*$/,' ')
  .replace(/[^a-z0-9]+/g,' ').replace(/\s+/g,' ').trim();
}
function parseFilmDetailsText(raw){
 const index=new Map();let parsed=0;
 for(const line of String(raw||'').replace(/^\uFEFF/,'').split(/\r?\n/)){
  const entryMatch=line.match(/\|\s*Entrada:\s*(.*?)\s*$/i);
  const fields=line.match(/(?:^|\s)Titulo:\s*(.*?)\s*\|\s*Nota TMDB:\s*([\d.,]+)\s*\/\s*10\s*\|\s*Gêneros:\s*(.*?)\s*(?:\|\s*Sinopse:|$)/i);
  if(!entryMatch||!fields)continue;
  const key=normalizeFilmDetailKey(entryMatch[1]);if(!key)continue;
  const title=clean(fields[1]);
  const yearMatch=title.match(/\(((?:19|20)\d{2})\)\s*$/)||entryMatch[1].match(/\(((?:19|20)\d{2})\)\s*$/)||title.match(/\s((?:19|20)\d{2})\s*$/)||entryMatch[1].match(/\s((?:19|20)\d{2})\s*$/);
  const year=yearMatch?Number(yearMatch[1]):null;
  const synopsisMatch=line.match(/\|\s*Sinopse:\s*(.*?)\s*\|\s*Entrada:/i);
  const genres=clean(fields[3]).split(/\s*,\s*/).filter(value=>value&&!/^gênero não informado$/i.test(value));
  const record={year,rating:Number(String(fields[2]).replace(',','.'))||0,genres,synopsis:synopsisMatch?clean(synopsisMatch[1]):''};
  if(!index.has(key))index.set(key,[]);
  index.get(key).push(record);parsed++;
 }
 return {index,parsed};
}
function applyFilmDetails(item,index=filmDetailsIndex){
 if(!index||!item||item.kind!=='movie')return false;
 const matches=index.get(normalizeFilmDetailKey(item.name));
 if(!matches?.length)return false;
 const itemName=String(item.name);
 const itemYear=Number(item.year)||Number((itemName.match(/\(((?:19|20)\d{2})\)\s*$/)||itemName.match(/\s((?:19|20)\d{2})\s*$/)||[])[1])||0;
 let record=null;
 if(itemYear)record=matches.find(candidate=>candidate.year===itemYear)||matches.find(candidate=>!candidate.year)||null;
 else if(new Set(matches.map(candidate=>candidate.year||0)).size===1)record=matches[0];
 if(!record)return false;
 if(record.year)item.year=record.year;
 item.rating=record.rating;
 item.genres=record.genres;
 item.synopsis=record.synopsis;
 item.detailsSource='txt';
 return true;
}
async function loadFilmDetails(){
 if(filmDetailsPromise)return filmDetailsPromise;
 filmDetailsPromise=(async()=>{
  try{
   const response=await fetch(FILM_DETAILS_URL+'?v=20261215',{cache:'default'});
   if(!response.ok)throw new Error('HTTP '+response.status);
   const parsed=parseFilmDetailsText(await response.text());
   filmDetailsIndex=parsed.index;
   console.info('Detalhes TXT dos filmes carregados:',parsed.parsed,'registros; chaves:',parsed.index.size);
   return parsed.index;
  }catch(error){
   console.warn('Detalhes TXT dos filmes indisponíveis; catálogo seguirá normalmente:',error);
   return null;
  }
 })();
 return filmDetailsPromise;
}

const WALLPAPERS=["1495699-popular-4k-movie-wallpapers-3840x2160-pictures.jpg","1495700-gorgerous-4k-movie-wallpapers-3840x2160-for-android.jpg","1495701-beautiful-4k-movie-wallpapers-2700x1519-for-windows.jpg","1495702-top-4k-movie-wallpapers-3123x1757-for-computer.jpg","1495703-free-4k-movie-wallpapers-2880x1800-for-samsung.jpg","1495704-amazing-4k-movie-wallpapers-3840x2160-large-resolution.jpg","1495705-large-4k-movie-wallpapers-2880x1800.jpg","1495706-download-4k-movie-wallpapers-3840x2160-for-android-40.jpg","1495707-free-download-4k-movie-wallpapers-3158x2123-for-windows-10.jpg","1495708-4k-movie-wallpapers-3840x2160-laptop.jpg","1495709-download-free-4k-movie-wallpapers-3840x2160-desktop.jpg","1495711-popular-4k-movie-wallpapers-2560x1600-for-retina.jpg","1495712-4k-movie-wallpapers-3840x2160-for-windows-10.jpg","1495713-4k-movie-wallpapers-3840x2160-for-android-40.jpg","1495714-4k-movie-wallpapers-2880x1800-for-meizu.jpg","1495715-widescreen-4k-movie-wallpapers-3840x2160-htc.jpg","1495716-4k-movie-wallpapers-3840x2160-windows-xp.jpg","1495717-4k-movie-wallpapers-3840x2160-full-hd.jpg","1495718-top-4k-movie-wallpapers-3840x2160.jpg","1495719-4k-movie-wallpapers-3840x2160-computer.jpg","1495720-4k-movie-wallpapers-3840x2160-macbook.jpg","1495721-download-free-4k-movie-wallpapers-3840x2160-for-retina.jpg","1495722-4k-movie-wallpapers-3840x2160-for-4k.jpg","1495723-4k-movie-wallpapers-2880x1800-for-mobile.jpg","1495724-gorgerous-4k-movie-wallpapers-2126x1196-screen.jpg","1495725-download-4k-movie-wallpapers-3840x2160-mac.jpg","1495726-4k-movie-wallpapers-3840x2160-windows-10.jpg","1495727-download-4k-movie-wallpapers-3840x2160-for-meizu.jpg","1495729-cool-4k-movie-wallpapers-3840x2160-windows.jpg","1495730-free-download-4k-movie-wallpapers-3840x2160-for-iphone-7.jpg","1495731-beautiful-4k-movie-wallpapers-3840x2160.jpg","1495732-most-popular-4k-movie-wallpapers-3840x2160-for-computer.jpg","1495733-4k-movie-wallpapers-2880x1800-for-tablet.jpg","1495734-download-free-4k-movie-wallpapers-3840x2160-macbook.jpg","1495735-popular-4k-movie-wallpapers-3840x2160-for-meizu.jpg","1495736-free-download-4k-movie-wallpapers-3840x2160-picture.jpg","1495737-new-4k-movie-wallpapers-3840x2160.jpg","1495738-4k-movie-wallpapers-3840x2160-iphone.jpg","1495739-4k-movie-wallpapers-3562x1913-720p.jpg","1495740-beautiful-4k-movie-wallpapers-3840x2160-images.jpg","1495741-4k-movie-wallpapers-3840x2160-for-windows-10.jpg","1495742-beautiful-4k-movie-wallpapers-1920x1080-photo.jpg","1495743-cool-4k-movie-wallpapers-3840x2160-iphone.jpg","1495744-free-download-4k-movie-wallpapers-3840x2160-for-macbook.jpg","1495745-4k-movie-wallpapers-3840x2160-for-iphone-6.jpg","1495746-4k-movie-wallpapers-2093x1178-for-android-50.jpg","1495747-4k-movie-wallpapers-3840x2160-windows.jpg","1495748-4k-movie-wallpapers-3840x2160-desktop.jpg","1495749-beautiful-4k-movie-wallpapers-3840x2160.jpg","1495750-widescreen-4k-movie-wallpapers-1920x1080-for-iphone-7.jpg","1495751-gorgerous-4k-movie-wallpapers-3840x2160-for-meizu.jpg","1495752-best-4k-movie-wallpapers-3840x2160.jpg","1495753-4k-movie-wallpapers-3840x2160-for-samsung.jpg","1495754-free-download-4k-movie-wallpapers-1920x1080-full-hd.jpg","1495755-vertical-4k-movie-wallpapers-1920x1200.jpg","1495756-gorgerous-4k-movie-wallpapers-3452x2158-windows-10.jpg","1495757-cool-4k-movie-wallpapers-1920x1200-for-phones.jpg","1495759-4k-movie-wallpapers-3840x2160-free-download.jpg","1495760-large-4k-movie-wallpapers-3840x2160-for-computer.jpg","1495761-most-popular-4k-movie-wallpapers-3840x2160-hd-for-mobile.jpg","1495762-free-download-4k-movie-wallpapers-3840x2160.jpg","1495763-widescreen-4k-movie-wallpapers-1920x1080.jpg","1495764-full-size-4k-movie-wallpapers-3840x2160.jpg","1495765-download-free-4k-movie-wallpapers-3840x2160-hd-1080p.jpg","1495766-4k-movie-wallpapers-3840x2160-for-iphone-5s.jpg","966943-best-letter-c-wallpapers-1920x1080-for-ipad-pro.jpg"];
let wallpaperRotationTimer=null,wallpaperRotationStep=null,wallpaperPlaybackActive=false;
function startWallpaperRotationTimer(){
 if(wallpaperPlaybackActive||document.hidden||!wallpaperRotationStep||wallpaperRotationTimer!==null)return;
 wallpaperRotationTimer=window.setInterval(wallpaperRotationStep,14000);
}
function pauseWallpaperRotation(){
 wallpaperPlaybackActive=true;
 if(wallpaperRotationTimer!==null){window.clearInterval(wallpaperRotationTimer);wallpaperRotationTimer=null}
}
function resumeWallpaperRotation(){
 wallpaperPlaybackActive=false;
 startWallpaperRotationTimer();
}
document.addEventListener('visibilitychange',()=>{
 if(document.hidden){
  if(wallpaperRotationTimer!==null){window.clearInterval(wallpaperRotationTimer);wallpaperRotationTimer=null}
 }else startWallpaperRotationTimer();
});
function startWallpaperRotation(){
 const stage=$('#wallpaper-stage');
 const layers=[$('#wallpaper-a'),$('#wallpaper-b')];
 if(!stage||!layers[0]||!layers[1]||!WALLPAPERS.length)return;
 const root='https://raw.githubusercontent.com/serrabr/CatalogoBR/main/wallpapers/';
 const optimizedUrl=name=>'https://wsrv.nl/?url='+encodeURIComponent(root+name)+'&w=1920&q=72&output=webp';
 const reduceMotion=window.matchMedia('(prefers-reduced-motion:reduce)').matches;
 const order=[...WALLPAPERS];
 for(let i=order.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[order[i],order[j]]=[order[j],order[i]]}
 let current=0,active=0,busy=false;
 const showNext=()=>{
  if(busy)return;
  busy=true;
  const next=1-active;
  const image=new Image();
  let fallbackTried=false;
  image.onload=()=>{
   layers[next].style.backgroundImage='url("'+image.src+'")';
   layers[next].classList.add('is-active');
   layers[active].classList.remove('is-active');
   active=next;busy=false;
  };
  image.onerror=()=>{if(!fallbackTried){fallbackTried=true;image.src=root+order[(current-1)%order.length];}else{busy=false}};
  image.src=optimizedUrl(order[current++%order.length]);
 };
 const first=new Image();
 let firstFallbackTried=false;
 first.onload=()=>{
  layers[0].style.backgroundImage='url("'+first.src+'")';
  if(!reduceMotion){wallpaperRotationStep=showNext;startWallpaperRotationTimer();}
 };
 first.onerror=()=>{if(!firstFallbackTried){firstFallbackTried=true;first.src=root+order[(current-1)%order.length];}else if(!reduceMotion){wallpaperRotationStep=showNext;startWallpaperRotationTimer()}};
 first.src=optimizedUrl(order[current++]);
}

startWallpaperRotation();
const attrPatterns=new Map();
function attr(line,name){
 let re=attrPatterns.get(name);
 if(!re){re=new RegExp('(?:^|\\s)'+name+'="([^"]*)"','i');attrPatterns.set(name,re)}
 return (line.match(re)||[])[1]||'';
}
function titleBase(name){return clean(name).replace(/\s+S\d{1,3}E\d{1,4}.*$/i,'').replace(/\s+T\d{1,3}\s*E\d{1,4}.*$/i,'').replace(/\s+\d{1,2}x\d{1,3}.*$/i,'').replace(/\s+-\s+(?:temporada|season)\s+\d+.*$/i,'').trim()}
async function parseM3U(text,kind){
 const lines=text.replace(/^\uFEFF/,'').split(/\r?\n/);const out=[];
 for(let i=0;i<lines.length;i++){
  if(i>0&&i%4000===0)await new Promise(resolve=>setTimeout(resolve,0));
  const line=lines[i];if(!line.startsWith('#EXTINF:'))continue;
  let url='';for(let j=i+1;j<lines.length;j++){if(lines[j].trim()&&!lines[j].startsWith('#')){url=lines[j].trim();i=j;break}}
  if(!url)continue;
  const comma=line.indexOf(',');const display=comma>=0?clean(line.slice(comma+1)):clean(attr(line,'tvg-name'));
  const name=clean(attr(line,'tvg-name')||display);const logo=attr(line,'tvg-logo');const group=attr(line,'group-title');
  const match=(display+' '+name).match(/S(\d{1,3})E(\d{1,4})/i)|| (display+' '+name).match(/(\d{1,2})x(\d{1,3})/i);
  const season=match?Number(match[1]):1,episode=match?Number(match[2]):0;
  out.push({name:kind==='movie'?display:titleBase(name||display),display,logo,group,url,season,episode,kind});
 }
 return out;
}
async function getIndex(key){
 const cfg=CONFIG[key],base=SOURCE+cfg.folder+'/';
 if(key==='series'||key==='novelas'){
  const catalogFile=key==='series'?'series_catalog_index.json':'novelas_catalog_index.json';
  const catalogResponse=await fetch(base+catalogFile+'?v=20261212-episode-shards-1',{cache:'no-cache'});
  if(catalogResponse.ok){
   const catalog=await catalogResponse.json();
   if(![1,2].includes(catalog.version)||!Array.isArray(catalog.items))throw new Error('O índice leve de '+cfg.label+' está inválido.');
   return {base,catalog};
  }
  if(catalogResponse.status!==404)throw new Error('Falha ao abrir '+catalogFile+' (HTTP '+catalogResponse.status+').');
 }
 const response=await fetch(base+cfg.index,{cache:'no-cache'});
 if(!response.ok)throw new Error('Índice '+cfg.index+' não encontrado (HTTP '+response.status+').');
 const index=await response.json();
 if(!Array.isArray(index.partes)||!index.partes.length)throw new Error('O índice não contém a lista de partes.');
 return {base,index};
}
async function loadCatalog(key){
 if(state.loaded[key])return;
 if(key==='channels'){
  if(state.loading[key])return state.loading[key];
  const task=(async()=>{const response=await fetch(CONFIG.channels.playlistUrl,{cache:'default'});if(!response.ok)throw new Error('Falha ao abrir a lista de canais (HTTP '+response.status+').');state.items.channels=await parseM3U(await response.text(),'channel')})();
  state.loading[key]=task;try{await task;state.loaded[key]=true}finally{if(state.loading[key]===task)delete state.loading[key]}return;
 }
 if(state.loading[key])return state.loading[key];
 const task=(async()=>{
  const {base,index,catalog}=await getIndex(key);
  if(catalog){
   state.items[key]=catalog.items.map(item=>({...item,kind:'series',catalogType:key,seasons:[],episodesLoaded:false}));
   if(key==='series'||key==='novelas'){
    await loadSeriesDetails();
    if(seriesDetailsIndex){
     if(key==='series')for(const item of state.items.series)applySeriesDetails(item);
     else for(const item of state.items.novelas)applyNovelDetails(item);
    }
   }
   return;
  }
  const movies=[],grouped=new Map();
  const detailsTask=key==='filmes'?loadFilmDetails():key==='novelas'?loadSeriesDetails():null;
  const readPart=async part=>{
   const res=await fetch(base+part.arquivo,{cache:'default'});
   if(!res.ok)throw new Error('Falha ao abrir '+part.arquivo+' (HTTP '+res.status+').');
   const entries=await parseM3U(await res.text(),CONFIG[key].kind);
   if(key==='filmes')movies.push(...entries.filter(item=>!/(^|[^a-z0-9])4k([^a-z0-9]|$)/i.test(clean(item.group))));
   else addGroupedEpisodes(grouped,entries,key);
  };
  for(let start=0;start<index.partes.length;start+=3){
   await Promise.all(index.partes.slice(start,start+3).map(readPart));
  }
  if(detailsTask)await detailsTask;
  state.items[key]=key==='filmes'?movies:materializeGroupedItems(grouped,key);
  if(key==='filmes'){
   if(filmDetailsIndex)for(const item of state.items.filmes)applyFilmDetails(item);
   refreshYearFilter();
  }else if(key==='novelas'&&seriesDetailsIndex){
   for(const item of state.items.novelas)applyNovelDetails(item);
  }
 })();
 state.loading[key]=task;
 try{await task;state.loaded[key]=true}
 finally{if(state.loading[key]===task)delete state.loading[key]}
}
function addGroupedEpisodes(map,entries,catalogType='series'){
 for(const ep of entries){
  const name=ep.name||ep.display,key=clean(name).toLocaleLowerCase('pt-BR');
  if(!map.has(key))map.set(key,{name,display:name,logo:ep.logo,group:ep.group,kind:'series',catalogType,seasons:new Map(),episodes:0});
  const show=map.get(key);show.episodes++;if(!show.logo&&ep.logo)show.logo=ep.logo;if(!show.group&&ep.group)show.group=ep.group;
  if(!show.seasons.has(ep.season))show.seasons.set(ep.season,[]);
  show.seasons.get(ep.season).push(ep);
 }
}
function materializeGroupedItems(map,catalogType='series'){
 return [...map.values()].map(show=>({
  ...show,catalogType:show.catalogType||catalogType,seasonCount:show.seasons.size,
  seasons:[...show.seasons.entries()].sort((a,b)=>a[0]-b[0]).map(([season,episodes])=>({season,episodes:episodes.sort((a,b)=>a.episode-b.episode)}))
 })).sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'));
}
function groupEpisodes(entries,catalogType='series'){
 const map=new Map();addGroupedEpisodes(map,entries,catalogType);return materializeGroupedItems(map,catalogType);
}
function categoriesFor(key){
 const groups=new Set(state.items[key].map(x=>clean(x.group)||'Sem categoria'));
 const orderByTab={
  filmes:[
   'Cinema','Filmes | Lançamentos','Filmes | Ação','Filmes | Comédia','Filmes | Terror',
   'Filmes | Animação','Filmes | Suspense','Filmes | Ficção','Filmes | Aventura','Filmes | Drama',
   'Filmes | Romance','Filmes | Infantis','Filmes | Família','Filmes | Fantasia','Filmes | Crime',
   'Filmes | Nacionais','Filmes | Oscar 2025','Filmes | Oscar 2024','Filmes | Guerra',
   'Filmes | Religiosos','Filmes | Legendados','Filmes | Doramas Curtos','Filmes | Faroeste','Filmes | Natalino'
  ],
  series:[
   'Séries | Netflix','Séries | Apple TV+','Séries | Max','Séries | Amazon Prime Video','Séries | Disney+',
   'Séries | Globoplay','Séries | Novelas','Séries | Brasil Paralelo','Séries | Doramas','Séries | Paramount+',
   'Séries | Discovery+','Séries | AMC+','Séries | Star+','Séries | Crunchyroll','Séries | Lionsgate+',
   'Séries | SBT','Séries | Pluto TV','Séries | Funimation','Séries | Claro Video','Séries | Turcas',
   'Séries | Mexicanas','Séries | DirecTV','Séries | Portuguesas','Séries | Indianas','Séries | Outras Produtoras'
  ]
 };
 const order=orderByTab[key];
 if(!order)return [...groups].sort((a,b)=>a.localeCompare(b,'pt-BR'));
 const rank=new Map(order.map((name,index)=>[name,index]));
 return [...groups].sort((a,b)=>{
  const ai=rank.has(a)?rank.get(a):order.length;
  const bi=rank.has(b)?rank.get(b):order.length;
  return ai-bi||(a==='Sem categoria'?1:b==='Sem categoria'?-1:a.localeCompare(b,'pt-BR'));
 });
}
function updateFilterVisibility(key){
 const annualView=(key==='filmes'||key==='series')&&!!$('#year').value;
 const hideCategory=key==='novelas'||key==='channels'||annualView;
 $('#category-filter').hidden=hideCategory;
 $('#year-filter').hidden=key!=='filmes'&&key!=='series';
 if(hideCategory)$('#category').value='';
 if(key!=='filmes'&&key!=='series')$('#year').value='';
}
function refreshFilters(){
 const select=$('#category'),old=select.value;select.innerHTML='<option value="">Todas as categorias</option>';
 categoriesFor(state.tab).forEach(g=>{const o=document.createElement('option');o.value=g;o.textContent=g;select.append(o)});
 if([...select.options].some(o=>o.value===old))select.value=old;
 refreshYearFilter();
}
function refreshYearFilter(){
 const select=$('#year');if(!select)return;
 const old=select.value,sourceItems=state.tab==='series'?state.items.series:state.items.filmes,years=[...new Set((sourceItems||[]).map(item=>Number(item.year)).filter(year=>Number.isInteger(year)&&year>=1888&&year<=2100))].sort((a,b)=>b-a);
 select.innerHTML='<option value="">Todos os anos</option>';
 years.forEach(year=>{const option=document.createElement('option');option.value=String(year);option.textContent=String(year);select.append(option)});
 if(years.some(year=>String(year)===old))select.value=old;
}
function posterMarkup(item){
 const poster=document.createElement('div');poster.className='poster';if(item.kind==='channel')poster.classList.add('channel-poster');
 if(item.logo){
  const img=document.createElement('img');img.alt=item.name||'Pôster';img.loading='lazy';img.decoding='async';img.fetchPriority='low';img.src=item.kind==='channel'?'https://wsrv.nl/?url='+encodeURIComponent(item.logo)+'&w=420&q=78&output=webp':item.logo;
  img.onerror=()=>{img.remove();if(!poster.querySelector('.poster-fallback')){const fallback=document.createElement('div');fallback.className='poster-fallback';fallback.textContent=item.name||'ENCONTREAQUIX';poster.prepend(fallback)}};
  poster.append(img);
 }else{
  const fallback=document.createElement('div');fallback.className='poster-fallback';fallback.textContent=item.name||'ENCONTREAQUIX';poster.append(fallback);
 }
 const badge=document.createElement('span');badge.className='poster-badge';badge.textContent=item.kind==='channel'?'AO VIVO':item.kind==='movie'?'FILME':item.catalogType==='novelas'?'NOVELA':'SÉRIE';poster.append(badge);
 const play=document.createElement('span');play.className='poster-play';play.setAttribute('aria-hidden','true');play.textContent='▶';poster.append(play);
 return poster;
}
function renderChannelsView(){
 const channels=state.items.channels||[],term=clean($('#search').value).toLocaleLowerCase('pt-BR'),categories=$('#channels-categories');categories.innerHTML='';
 const counts=new Map();
 for(const item of channels){const group=clean(item.group)||'Sem categoria';counts.set(group,(counts.get(group)||0)+1)}
 const groups=[...counts.keys()].sort((a,b)=>a.localeCompare(b,'pt-BR'));
 const makeCategory=(name,count)=>{const button=document.createElement('button');button.type='button';button.className='channel-category'+(state.channelCategory===name?' active':'');const label=document.createElement('span');label.textContent=name==='__all__'?'Todos os canais':name;const total=document.createElement('small');total.textContent=format(count);button.append(label,total);button.addEventListener('click',()=>{state.channelCategory=name;renderChannelsView()});categories.append(button)};
 makeCategory('__all__',channels.length);groups.forEach(group=>makeCategory(group,counts.get(group)));
 let visible=channels.filter(item=>(state.channelCategory==='__all__'||(clean(item.group)||'Sem categoria')===state.channelCategory)&&(!term||item.name.toLocaleLowerCase('pt-BR').includes(term)||clean(item.group).toLocaleLowerCase('pt-BR').includes(term)));
 visible=sortItems(visible);$('#channels-total').textContent=format(channels.length)+' disponíveis';$('#channels-visible-count').textContent=format(visible.length);$('#result-count').textContent=format(visible.length)+' canais';
 const list=$('#channels-list');list.innerHTML='';
 visible.forEach(item=>{const button=document.createElement('button');button.type='button';button.className='channel-list-item'+(state.selected?.url===item.url?' active':'');const logo=document.createElement('span');logo.className='channel-list-logo';
  if(item.logo){const img=document.createElement('img');img.alt='';img.loading='lazy';img.decoding='async';img.fetchPriority='low';img.onerror=()=>{img.remove();logo.textContent='TV'};img.src='https://wsrv.nl/?url='+encodeURIComponent(item.logo)+'&w=180&q=76&output=webp';logo.append(img)}else logo.textContent='TV';
  const info=document.createElement('span');info.className='channel-list-info';const name=document.createElement('strong');name.textContent=item.name;const group=document.createElement('small');group.textContent=item.group||'Canal ao vivo';info.append(name,group);const live=document.createElement('span');live.className='channel-list-live';live.textContent='AO VIVO';button.append(logo,info,live);button.addEventListener('click',()=>openChannel(item));list.append(button)});
 if(!visible.length){const note=document.createElement('p');note.className='channels-list-empty';note.textContent='Nenhum canal encontrado.';list.append(note)}
 if(state.selected?.kind==='channel')updateChannelCurrent(state.selected);
}
function updateChannelCurrent(item){const logo=$('#channel-current-logo');logo.innerHTML='';if(item?.logo){const img=document.createElement('img');img.src='https://wsrv.nl/?url='+encodeURIComponent(item.logo)+'&w=260&q=82&output=webp';img.alt=item.name;img.onerror=()=>{img.remove();logo.textContent='TV'};logo.append(img)}else logo.textContent='TV';$('#channel-current-name').textContent=item?.name||'Sua TV ao vivo';$('#channel-current-meta').textContent=item?(item.group||'Canal ao vivo')+' · Transmissão ao vivo':'Escolha um canal na lista para começar a assistir.'}
function createCard(item){
 const card=document.createElement('article');card.className='media-card';card.tabIndex=0;card.setAttribute('role','button');card.setAttribute('aria-label','Abrir '+item.name);
 card.append(posterMarkup(item));
 const title=document.createElement('div');title.className='media-title';title.textContent=item.name;card.append(title);
 const sub=document.createElement('div');sub.className='media-sub';
 if(item.kind==='channel')sub.textContent=item.group||'Canal ao vivo';
 else if(item.kind==='movie'||item.kind==='series'){
  sub.classList.add('media-meta');
  if(item.year){const year=document.createElement('span');year.className='media-meta-year';year.textContent=item.year;sub.append(year)}
  if(Number(item.rating)>0){const rating=document.createElement('span');rating.className='media-meta-rating';rating.textContent='★ '+Number(item.rating).toLocaleString('pt-BR',{minimumFractionDigits:1,maximumFractionDigits:1});sub.append(rating)}
  const genres=Array.isArray(item.genres)&&item.genres.length?item.genres.join(', '):(item.group||'');
  const category=document.createElement('span');category.className='media-meta-category';category.textContent=(item.kind==='movie'?'Filmes':'Séries')+(genres?' - '+genres:'');sub.append(category);
  if(!item.year&&!genres&&!(Number(item.rating)>0))sub.textContent=item.kind==='movie'?'Filme':(item.episodes+' episódios · '+(item.seasonCount||item.seasons?.length||0)+' temporadas');
 }else sub.textContent=item.group||'';
 card.append(sub);
 const activate=()=>item.kind==='channel'?openChannel(item):openDetails(item);
 card.addEventListener('click',activate);card.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();activate()}});
 return card;
}
const CONTINUE_STORAGE_KEY='encontreaquix_continue_v1';
function readContinue(){
 try{
  const value=JSON.parse(localStorage.getItem(CONTINUE_STORAGE_KEY)||'[]');
  if(!Array.isArray(value))return [];
  return value.map(entry=>{
   if(!entry||entry.kind!=='series'||entry.catalogType)return entry;
   const catalogType=/novela/i.test(entry.group||'')?'novelas':'series';
   const key=[catalogType,clean(entry.name).toLocaleLowerCase('pt-BR'),entry.season||0,entry.episode||0].join('::');
   return {...entry,catalogType,key};
  });
 }catch{return []}
}
function writeContinue(entries){
 try{localStorage.setItem(CONTINUE_STORAGE_KEY,JSON.stringify(entries.slice(0,30)))}catch{}
}
function progressKey(item,ep){
 return [item.catalogType||item.kind,clean(item.name).toLocaleLowerCase('pt-BR'),ep?.season||0,ep?.episode||0].join('::');
}
function saveProgress(force=false){
 const video=$('#video'),item=state.selected,ep=state.selectedEpisode;
 if(item?.kind==='channel')return;
 if(!item||!ep?.url||!state.activeProgressKey||!Number.isFinite(video.duration)||video.duration<=0||video.currentTime<2)return;
 const now=Date.now();if(!force&&now-state.lastProgressWrite<5000)return;
 state.lastProgressWrite=now;
 const remaining=video.duration-video.currentTime;
 if(video.ended||remaining<=60||video.currentTime/video.duration>=.96){removeProgress(state.activeProgressKey,false);return}
 const entry={key:state.activeProgressKey,name:item.name,kind:item.kind,catalogType:item.catalogType||item.kind,group:item.group||'',logo:item.logo||'',url:ep.url,display:ep.display||item.name,season:ep.season||0,episode:ep.episode||0,currentTime:video.currentTime,duration:video.duration,updatedAt:now};
 const entries=readContinue().filter(x=>x.key!==entry.key);entries.unshift(entry);writeContinue(entries);
}
function removeProgress(key,refresh=true){
 writeContinue(readContinue().filter(x=>x.key!==key));
 if(refresh)renderContinue();
}
function renderContinue(){
 const section=$('#continue-section'),grid=$('#continue-grid');if(!section||!grid)return;
 const entries=readContinue().filter(x=>x&&x.url&&x.name&&x.duration>0&&x.currentTime>0);
 grid.innerHTML='';
 if(!entries.length){section.hidden=true;return}
 section.hidden=false;
 entries.slice(0,8).forEach(entry=>{
  const card=document.createElement('article');card.className='continue-card';card.tabIndex=0;card.setAttribute('role','button');card.setAttribute('aria-label','Continuar '+entry.name);
  const poster=document.createElement('div');poster.className='continue-poster';
  if(entry.logo){const img=document.createElement('img');img.alt='';img.loading='lazy';img.decoding='async';img.fetchPriority='low';img.src=entry.logo;poster.append(img)}
  else{const fallback=document.createElement('div');fallback.className='poster-fallback';fallback.textContent=entry.name;poster.append(fallback)}
  const play=document.createElement('span');play.className='continue-play';play.textContent='▶';poster.append(play);
  const remove=document.createElement('button');remove.type='button';remove.className='continue-remove';remove.textContent='×';remove.title='Remover de Continuar assistindo';remove.setAttribute('aria-label','Remover '+entry.name+' de Continuar assistindo');
  remove.addEventListener('click',event=>{event.stopPropagation();removeProgress(entry.key)});
  const info=document.createElement('div');info.className='continue-info';
  const title=document.createElement('div');title.className='continue-title';title.textContent=entry.name;
  const detail=document.createElement('div');detail.className='continue-detail';detail.textContent=entry.kind==='movie'?'Filme':(entry.catalogType==='novelas'?'Novela':'Série')+' · T'+String(entry.season||1).padStart(2,'0')+' · '+(entry.display||('Episódio '+entry.episode));
  const track=document.createElement('div');track.className='continue-progress';const fill=document.createElement('i');fill.style.width=Math.max(2,Math.min(100,entry.currentTime/entry.duration*100))+'%';track.append(fill);
  const time=document.createElement('div');time.className='continue-time';const left=Math.max(0,Math.ceil((entry.duration-entry.currentTime)/60));time.textContent=left+' min restantes';
  info.append(title,detail,track,time);card.append(poster,remove,info);
  const resume=()=>{
   const ep={name:entry.name,display:entry.display,logo:entry.logo,group:entry.group,url:entry.url,season:entry.season,episode:entry.episode,kind:entry.kind};
   const item=entry.kind==='movie'?{name:entry.name,display:entry.display,logo:entry.logo,group:entry.group,kind:'movie',url:entry.url}:{name:entry.name,logo:entry.logo,group:entry.group,kind:'series',catalogType:entry.catalogType||'series',episodes:1,seasonCount:1,episodesLoaded:true,seasons:[{season:entry.season||1,episodes:[ep]}]};
   state.selected=item;state.selectedEpisode=ep;state.resumeAt=entry.currentTime;state.activeProgressKey=entry.key;playCurrent();
  };
  card.addEventListener('click',resume);card.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();resume()}});
  grid.append(card);
 });
}
const titleCollator=new Intl.Collator('pt-BR');
function sortItems(items){
 return [...items].sort((a,b)=>{
  if(state.tab==='series'){
   const ratingA=Number(a.rating)||0,ratingB=Number(b.rating)||0;
   if(ratingA!==ratingB)return ratingB-ratingA;
  }
  const yearA=Number(a.year)||0,yearB=Number(b.year)||0;
  if(yearA!==yearB)return yearB-yearA;
  return titleCollator.compare(a.name||'',b.name||'');
 });
}
function renderShelves(){
 if(state.tab==='channels'){renderChannelsView();return}
 rememberRoute({view:'catalog',tab:state.tab,search:clean($('#search').value),year:(state.tab==='filmes'||state.tab==='series')?$('#year').value:''},true);
 const rows=$('#category-rows');rows.innerHTML='';
 const term=clean($('#search').value).toLocaleLowerCase('pt-BR');
 const selectedYear=(state.tab==='filmes'||state.tab==='series')?$('#year').value:'';
 const yearFiltered=state.items[state.tab].filter(item=>!selectedYear||String(item.year||'')===selectedYear);
 if(selectedYear){state.selectedCategory='__all__';render();return}
 let groups=[];
 if(term){
  const matches=sortItems(yearFiltered.filter(x=>x.name.toLocaleLowerCase('pt-BR').includes(term)||clean(x.group).toLocaleLowerCase('pt-BR').includes(term)||(x.year&&String(x.year).includes(term))));
  if(matches.length)groups.push({name:'Resultados da busca',items:matches,search:true});
 }else{
  // Uma única ordenação mantém a ordem dos itens em todas as prateleiras.
  const ordered=sortItems(yearFiltered);
  const categoryNames=categoriesFor(state.tab);
  const grouped=new Map(categoryNames.map(name=>[name,[]]));
  for(const item of ordered){
   const name=clean(item.group)||'Sem categoria';
   const bucket=grouped.get(name);
   if(bucket)bucket.push(item);
  }
  groups=categoryNames.map(name=>({name,items:grouped.get(name)})).filter(group=>group.items.length);
  if(ordered.length)groups.push({name:state.tab==='filmes'?'Todos os filmes':state.tab==='channels'?'Todos os canais':state.tab==='novelas'?'Todas as novelas':'Todas as séries',items:ordered,all:true});
 }
 for(const group of groups){
  const section=document.createElement('section');section.className='category-row';
  const header=document.createElement('div');header.className='category-row-heading';
  const title=document.createElement('h3');title.textContent=group.name;
  const view=document.createElement('button');view.type='button';view.className='view-category';view.textContent='Ver todos ('+format(group.items.length)+') →';
  view.addEventListener('click',()=>openCategory(group.search?'__search__':group.all?'__all__':group.name));
  header.append(title,view);
  const preview=document.createElement('div');preview.className='category-preview-grid';
  const mobilePreviewLimit=window.matchMedia('(max-width: 720px)').matches?6:8;
  group.items.slice(0,mobilePreviewLimit).forEach(item=>preview.append(createCard(item)));
  section.append(header,preview);rows.append(section);
 }
 $('#result-count').textContent=format(yearFiltered.length)+' títulos';
 if(!groups.length){const note=document.createElement('p');note.className='empty-state';note.textContent='Nenhum título encontrado nesta busca.';rows.append(note)}
 $('#empty').hidden=true;
 $('#shelves-view').hidden=false;$('#category-view').hidden=true;
 $('#pagination').hidden=true;
}
function openCategory(name){
 state.selectedCategory=name;state.page=1;
 rememberRoute({view:'category',tab:state.tab,category:name,page:1,search:clean($('#search').value),year:state.tab==='filmes'?$('#year').value:''});
 $('#shelves-view').hidden=true;$('#category-view').hidden=false;
 $('#category').value=(name==='__all__'||name==='__search__')?'':name;
 render();
}
function showShelves(){
 if(history.state?.encontreaquix?.view==='category'){history.back();return}
 state.selectedCategory=null;state.page=1;
 rememberRoute({view:'catalog',tab:state.tab,search:clean($('#search').value)},true);
 $('#category').value='';
 $('#category-view').hidden=true;$('#shelves-view').hidden=false;
 renderShelves();
}
function applyFilters(){
 if(state.tab==='channels'){renderChannelsView();return}
 if(state.tab==='novelas'){
  state.selectedCategory=null;
  render();
  return;
 }
 if(state.tab==='filmes'||state.tab==='series'||state.tab==='channels'){
  if($('#category').value&&!state.selectedCategory)state.selectedCategory=$('#category').value;
  if(state.selectedCategory!==null)render();else renderShelves();
  return;
 }
}
function render(){
 if(state.tab==='channels'){renderChannelsView();return}
 const query=clean($('#search').value).toLocaleLowerCase('pt-BR');
 const category=state.selectedCategory;
 rememberRoute({view:'category',tab:state.tab,category,page:state.page,search:clean($('#search').value),year:(state.tab==='filmes'||state.tab==='series')?$('#year').value:''},true);
 let items=state.items[state.tab].filter(x=>{
  const categoryMatch=category===null||category==='__all__'||category==='__search__'||(clean(x.group)||'Sem categoria')===category;
  const queryMatch=!query||x.name.toLocaleLowerCase('pt-BR').includes(query)||clean(x.group).toLocaleLowerCase('pt-BR').includes(query)||(x.year&&String(x.year).includes(query));
  const yearMatch=(state.tab!=='filmes'&&state.tab!=='series')||!$('#year').value||String(x.year||'')===$('#year').value;
  return categoryMatch&&queryMatch&&yearMatch;
 });
 items=sortItems(items);
 state.filtered=items;
 const pages=Math.max(1,Math.ceil(items.length/PAGE_SIZE));state.page=Math.min(Math.max(1,state.page),pages);
 const start=(state.page-1)*PAGE_SIZE;
 shelf.innerHTML='';items.slice(start,start+PAGE_SIZE).forEach(item=>shelf.append(createCard(item)));
 const defaultTitle=state.tab==='filmes'?'Todos os filmes':state.tab==='channels'?'Todos os canais':state.tab==='novelas'?'Todas as novelas':'Todas as séries';
 const title=(state.tab==='filmes'||state.tab==='series')&&$('#year').value?(state.tab==='filmes'?'Filmes de ':'Séries de ')+$('#year').value:category==='__search__'?'Resultados da busca':category==='__all__'?defaultTitle:(category||defaultTitle);
 $('#category-title').textContent=title;
 $('#category-status').textContent=format(items.length)+(state.tab==='filmes'?' filmes':state.tab==='novelas'?' novelas':state.tab==='channels'?' canais ao vivo':' séries')+' · '+PAGE_SIZE+' por página';
 $('#category-count').textContent=format(items.length)+' títulos';
 $('#page-label').textContent='Página '+state.page+' de '+pages;
 $('#prev').disabled=state.page<=1;$('#next').disabled=state.page>=pages;
 $('#result-count').textContent=format(items.length)+' títulos';
 empty.hidden=items.length>0;
 $('#shelves-view').hidden=true;$('#category-view').hidden=false;
 $('#pagination').hidden=items.length<=PAGE_SIZE;
}
let detailFocusReturn=null,playerReturnFocus=null,playerHistoryRoute=null;
function showDetailDialog(){
 detailFocusReturn=document.activeElement;
 const dialog=$('#detail-modal');dialog.classList.add('open');dialog.setAttribute('aria-hidden','false');
 dialog.querySelector('.modal-close')?.focus({preventScroll:true});
}
function restoreFocus(element){
 if(element&&element.isConnected){try{element.focus({preventScroll:true})}catch{element.focus()}}
}
function trapDialogFocus(event,dialog){
 if(event.key!=='Tab')return;
 const elements=[...dialog.querySelectorAll('button:not([disabled]),a[href],input:not([disabled]),select:not([disabled]),video[controls],[tabindex]:not([tabindex="-1"])')]
  .filter(element=>!element.closest('[hidden]')&&element.getAttribute('aria-hidden')!=='true');
 if(!elements.length){event.preventDefault();return}
 const first=elements[0],last=elements[elements.length-1];
 if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus()}
 else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus()}
}
function openChannel(item){channelTried=new Set();channelHasPlayed=false;state.selected=item;state.selectedEpisode=item;state.seriesDetailOpen=false;state.resumeAt=0;state.activeProgressKey=null;renderChannelsView();playCurrent()}
function updateFilmDetailDialog(item){
 const meta=[];
 if(item.year)meta.push(String(item.year));
 if(Number(item.rating)>0)meta.push('★ '+Number(item.rating).toFixed(1).replace('.',',')+'/10');
 if(Array.isArray(item.genres)&&item.genres.length)meta.push(item.genres.join(' · '));
 $('#detail-meta').textContent=meta.join('  •  ')||item.group||'';
 $('#detail-description').textContent=clean(item.synopsis)||'Sinopse não disponível para este filme.';
}
function openDetails(item,fromHistory=false){
 if(item.kind==='channel'){openChannel(item);return}
 if(item.kind==='series'){
  openSeriesDetails(item,fromHistory);return;
 }
 if(!fromHistory){const returnRoute=history.state?.encontreaquix||{view:'catalog',tab:state.tab,search:clean($('#search').value)};rememberRoute({view:'detail-modal',tab:state.tab,name:item.name,returnRoute},false);}
 state.selected=item;state.selectedEpisode=item;$('#detail-title').textContent=item.name;$('#detail-type').textContent='FILME';
 $('#detail-image').src=item.logo||'';$('#detail-image').style.visibility=item.logo?'visible':'hidden';
 updateFilmDetailDialog(item);
 $('#season-picker').hidden=true;$('#play-button').textContent='▶ Reproduzir filme';$('#play-button').disabled=false;
 showDetailDialog();
 if(!item.detailsSource){
  loadFilmDetails().then(()=>{if(state.selected===item)updateFilmDetailDialog(item)});
 }
}
function parseSelectedEpisodes(raw,item){
 const lines=raw.replace(/^\uFEFF/,'').split(/\r?\n/),out=[],target=clean(item.name).toLocaleLowerCase('pt-BR');
 for(let i=0;i<lines.length;i++){
  const line=lines[i];if(!line.startsWith('#EXTINF:'))continue;
  const comma=line.indexOf(','),display=clean(comma>=0?line.slice(comma+1):attr(line,'tvg-name'));
  const tvgName=clean(attr(line,'tvg-name')||display),name=titleBase(tvgName);
  let urlLine=i+1;while(urlLine<lines.length&&(!lines[urlLine].trim()||lines[urlLine].startsWith('#')))urlLine++;
  if(urlLine>=lines.length)continue;
  const url=lines[urlLine].trim();i=urlLine;
  if(name.toLocaleLowerCase('pt-BR')!==target)continue;
  const match=(display+' '+tvgName).match(/S(\d{1,3})E(\d{1,4})/i)||(display+' '+tvgName).match(/(\d{1,2})x(\d{1,3})/i);
  out.push({name,display,logo:attr(line,'tvg-logo'),group:attr(line,'group-title'),url,season:match?Number(match[1]):1,episode:match?Number(match[2]):0,kind:'series'});
 }
 return out;
}
const seriesPartCache=new Map();
async function loadSeriesPart(base,file){
 const cacheKey=base+file;
 if(seriesPartCache.has(cacheKey)){
  const cached=seriesPartCache.get(cacheKey);
  seriesPartCache.delete(cacheKey);seriesPartCache.set(cacheKey,cached);
  return await cached;
 }
 const task=(async()=>{
  const response=await fetch(base+file,{cache:'default'});
  if(!response.ok)throw new Error('Falha ao abrir os episódios (HTTP '+response.status+').');
  return parseM3U(await response.text(),'series');
 })();
 seriesPartCache.set(cacheKey,task);
 try{
  const entries=await task;
  seriesPartCache.set(cacheKey,entries);
  while(seriesPartCache.size>2)seriesPartCache.delete(seriesPartCache.keys().next().value);
  return entries;
 }catch(error){
  seriesPartCache.delete(cacheKey);
  throw error;
 }
}
const episodeShardCache=new Map();
async function loadEpisodeShard(base,file){
 const cacheKey=base+file;
 if(episodeShardCache.has(cacheKey)){
  const cached=episodeShardCache.get(cacheKey);
  episodeShardCache.delete(cacheKey);episodeShardCache.set(cacheKey,cached);
  return await cached;
 }
 const task=(async()=>{
  const response=await fetch(base+file,{cache:'default'});
  if(!response.ok)throw new Error('Falha ao abrir o índice de episódios (HTTP '+response.status+').');
  const data=await response.json();
  if(data.version!==1||!data.items||typeof data.items!=='object')throw new Error('O índice de episódios está inválido.');
  return data.items;
 })();
 episodeShardCache.set(cacheKey,task);
 try{
  const items=await task;
  episodeShardCache.set(cacheKey,items);
  while(episodeShardCache.size>2)episodeShardCache.delete(episodeShardCache.keys().next().value);
  return items;
 }catch(error){
  episodeShardCache.delete(cacheKey);
  throw error;
 }
}
async function ensureEpisodes(item){
 if(item.episodesLoaded===true||(Array.isArray(item.seasons)&&item.seasons.length&&Array.isArray(item.seasons[0].episodes))){item.episodesLoaded=true;return item}
 if(item._episodesPromise)return item._episodesPromise;
 const key=item.catalogType||'series',base=SOURCE+CONFIG[key].folder+'/';
 const task=(async()=>{
  const seasons=new Map(),target=clean(item.name).toLocaleLowerCase('pt-BR');
  let selectedEpisodes=[];
  if(item.shard){
   try{
    const shard=await loadEpisodeShard(base,item.shard);
    const records=shard[item.id];
    if(Array.isArray(records))selectedEpisodes=records.map(record=>({
     name:item.name,display:record.display||'',logo:item.logo||'',group:item.group||'',
     url:record.url,season:Number(record.season)||1,episode:Number(record.episode)||0,kind:'series'
    }));
   }catch(error){console.warn('Índice compacto indisponível; usando lista M3U.',error)}
  }
  if(!selectedEpisodes.length){
   if(!Array.isArray(item.parts)||!item.parts.length)throw new Error('Não foi possível localizar os arquivos desta série no catálogo.');
   const parts=await Promise.all(item.parts.map(file=>loadSeriesPart(base,file)));
   for(const entries of parts){
    for(const ep of entries){
     if(clean(ep.name).toLocaleLowerCase('pt-BR')===target)selectedEpisodes.push(ep);
    }
   }
  }
  for(const ep of selectedEpisodes){
   if(!ep.url)continue;
   if(!seasons.has(ep.season))seasons.set(ep.season,[]);
   seasons.get(ep.season).push(ep);
  }
  if(!seasons.size)throw new Error('Não encontrei os episódios desta série nos arquivos do catálogo.');
  item.seasons=[...seasons.entries()].sort((a,b)=>a[0]-b[0]).map(([season,episodes])=>({season,episodes:episodes.sort((a,b)=>a.episode-b.episode)}));
  item.seasonCount=item.seasons.length;item.episodesLoaded=true;
  return item;
 })();
 item._episodesPromise=task;
 try{return await task}finally{delete item._episodesPromise}
}
function openNovelDetails(item,fromHistory=false){
 if(!fromHistory){const returnRoute=history.state?.encontreaquix||{view:'catalog',tab:state.tab,search:clean($('#search').value)};rememberRoute({view:'detail-modal',tab:state.tab,name:item.name,returnRoute},false);}
 const token=++state.detailLoadToken;
 state.selected=item;state.selectedEpisode=null;
 $('#detail-title').textContent=item.name;$('#detail-type').textContent='NOVELA';
 $('#detail-image').src=item.logo||'';$('#detail-image').style.visibility=item.logo?'visible':'hidden';
 $('#detail-meta').textContent=item.episodes+' episódios · '+(item.seasonCount||item.seasonNumbers?.length||0)+' temporadas';
 $('#detail-description').textContent='Carregando a lista de episódios da novela...';
 const picker=$('#season-picker');picker.hidden=false;$('#play-button').textContent='▶ Reproduzir episódio';$('#play-button').disabled=true;
 const select=$('#season-select');select.innerHTML='<option>Carregando temporadas...</option>';
 showDetailDialog();
 ensureEpisodes(item).then(()=>{
  if(token!==state.detailLoadToken||state.selected!==item)return;
  select.innerHTML='';
  item.seasons.forEach(season=>{const option=document.createElement('option');option.value=season.season;option.textContent='Temporada '+String(season.season).padStart(2,'0');select.append(option)});
  select.onchange=()=>renderEpisodes(item,Number(select.value));
  $('#detail-description').textContent='Escolha a temporada e o episódio que deseja assistir.';
  renderEpisodes(item,item.seasons[0]?.season);
 }).catch(error=>{
  if(token!==state.detailLoadToken||state.selected!==item)return;
  select.innerHTML='<option>Não foi possível carregar</option>';
  $('#detail-description').textContent=error.message;
 });
}
async function openSeriesDetails(item,fromHistory=false){
 if(!fromHistory)rememberRoute({view:'series-detail',tab:state.tab,name:item.name},false);
 const token=++state.detailLoadToken;
 state.selected=item;state.selectedEpisode=null;state.seriesDetailOpen=true;state.detailScrollY=window.scrollY;
 $('#catalog').hidden=true;$('#series-detail-view').hidden=false;
 const image=$('#series-detail-image');image.src=item.logo||'';image.style.display=item.logo?'block':'none';image.alt=item.name||'';
 const isNovel=item.catalogType==='novelas';
 $('#series-back').textContent=isNovel?'← Todas as novelas':'← Todas as séries';
 $('#series-detail-eyebrow').textContent=isNovel?'ENCONTREAQUIX • NOVELAS':'ENCONTREAQUIX • SÉRIES';
 $('#series-detail-description').textContent=isNovel?'Escolha uma temporada e selecione o capítulo para assistir.':'Escolha uma temporada e selecione o episódio para assistir.';
 $('#series-detail-title').textContent=item.name;
 const detailMeta=[];
 if(item.year)detailMeta.push(String(item.year));
 if(Number(item.rating)>0)detailMeta.push('★ '+Number(item.rating).toFixed(1).replace('.',',')+'/10');
 if(!isNovel&&Array.isArray(item.genres)&&item.genres.length)detailMeta.push(item.genres.join(' · '));
 detailMeta.push(item.episodes+' episódios · '+(item.seasonCount||item.seasonNumbers?.length||0)+' temporadas');
 $('#series-detail-meta').textContent=detailMeta.join('  •  ')+' · '+(isNovel?'Novela':(item.group||'Série'));
 if(clean(item.synopsis))$('#series-detail-description').textContent=item.synopsis;
 const seasons=$('#series-season-list');seasons.innerHTML='<span class="series-loading">Carregando temporadas...</span>';
 $('#series-episodes-heading').textContent='Preparando episódios';$('#series-episode-count').textContent='';
 $('#series-episode-list').innerHTML='<p class="series-loading">Buscando apenas os arquivos necessários para '+(isNovel?'esta novela...':'esta série...')+'</p>';
 window.scrollTo({top:0,behavior:'auto'});
 try{
  await ensureEpisodes(item);
  if(token!==state.detailLoadToken||!state.seriesDetailOpen||state.selected!==item)return;
  seasons.innerHTML='';
  item.seasons.forEach((season,index)=>{
   const button=document.createElement('button');button.type='button';button.className='series-season-button';button.textContent='Temporada '+String(season.season).padStart(2,'0');
   button.addEventListener('click',()=>renderSeriesEpisodes(item,season.season));seasons.append(button);
   if(index===0)button.classList.add('active');
  });
  renderSeriesEpisodes(item,item.seasons[0]?.season);
 }catch(error){
  if(token!==state.detailLoadToken||!state.seriesDetailOpen||state.selected!==item)return;
  seasons.innerHTML='';$('#series-episodes-heading').textContent='Falha ao carregar';$('#series-episode-list').textContent=error.message;
 }
}
function renderSeriesEpisodes(show,season){
 const data=show.seasons.find(s=>s.season===season),list=$('#series-episode-list');list.innerHTML='';state.selectedEpisode=null;
 $('#series-episodes-heading').textContent='Temporada '+String(season||1).padStart(2,'0');
 $('#series-episode-count').textContent=format(data?.episodes?.length||0)+' episódios';
 $('#series-season-list').querySelectorAll('.series-season-button').forEach(button=>button.classList.toggle('active',button.textContent==='Temporada '+String(season).padStart(2,'0')));
 (data?.episodes||[]).forEach(ep=>{
  const button=document.createElement('button');button.type='button';button.className='series-episode';
  const info=document.createElement('span');info.className='series-episode-info';
  const title=document.createElement('strong');title.textContent=ep.display||('Episódio '+ep.episode);
  const source=document.createElement('small');source.textContent='1 opção de reprodução';info.append(title,source);
  const number=document.createElement('span');number.className='series-episode-number';number.textContent='E'+String(ep.episode).padStart(2,'0');
  button.append(info,number);
  button.addEventListener('click',()=>{saveProgress(true);state.resumeAt=0;state.activeProgressKey=null;state.selectedEpisode=ep;list.querySelectorAll('.series-episode').forEach(x=>x.classList.remove('active'));button.classList.add('active');playCurrent()});
  list.append(button);
 });
 state.selectedEpisode=data?.episodes?.[0]||null;list.firstElementChild?.classList.add('active');
}
function closeSeriesDetails(fromHistory=false){
 if(!state.seriesDetailOpen)return;
 if(!fromHistory&&history.state?.encontreaquix?.view==='series-detail'){history.back();return}
 state.detailLoadToken++;
 $('#series-detail-view').hidden=true;$('#catalog').hidden=false;state.seriesDetailOpen=false;
 window.scrollTo({top:state.detailScrollY||0,behavior:'auto'});
}
function renderEpisodes(show,season){
 const data=show.seasons.find(s=>s.season===season);const list=$('#episode-list');list.innerHTML='';state.selectedEpisode=null;
 (data?.episodes||[]).forEach(ep=>{const b=document.createElement('button');b.className='episode';const label=document.createElement('span');label.textContent=ep.display||('Episódio '+ep.episode);const small=document.createElement('small');small.textContent='E'+String(ep.episode).padStart(2,'0');b.append(label,small);b.addEventListener('click',()=>{state.selectedEpisode=ep;list.querySelectorAll('.episode').forEach(x=>x.classList.remove('active'));b.classList.add('active');$('#play-button').disabled=false});list.append(b)});
 $('#play-button').disabled=!(data?.episodes?.length);if(data?.episodes?.length){state.selectedEpisode=data.episodes[0];list.firstElementChild?.classList.add('active')}
}
function playerStatus(message,type='info'){
 const box=$('#player-status');if(!box)return;
 if(type!=='error'){box.hidden=true;box.textContent='';box.className='player-status';return}
 box.textContent=message;box.className='player-status is-error';box.hidden=false;
}
function updateEpisodeNavigation(ep){
 const nav=$('#episode-navigation'),isChannel=state.selected?.kind==='channel';
 const isSeries=state.seriesDetailOpen&&state.selected?.kind==='series'&&Array.isArray(state.selected.seasons);
 nav.hidden=!(isChannel||isSeries);if(nav.hidden)return;
 const prev=$('#episode-prev'),next=$('#episode-next');
 if(isChannel){
  const channels=state.items.channels||[],index=channels.findIndex(item=>item.url===state.selected?.url);
  prev.textContent='‹ Canal anterior';next.textContent='Próximo canal ›';
  prev.setAttribute('aria-label','Canal anterior');next.setAttribute('aria-label','Próximo canal');
  prev.disabled=index<=0;next.disabled=index<0||index>=channels.length-1;
  $('#episode-position').textContent=index>=0?(index+1)+' / '+channels.length:'';
  return;
 }
 prev.textContent='‹ Anterior';next.textContent='Próximo ›';
 prev.setAttribute('aria-label','Episódio anterior');next.setAttribute('aria-label','Próximo episódio');
 const episodes=state.selected.seasons.flatMap(season=>season.episodes||[]);
 const index=episodes.findIndex(item=>item===ep);
 prev.disabled=index<=0;next.disabled=index<0||index>=episodes.length-1;
 $('#episode-position').textContent=index>=0?(index+1)+' / '+episodes.length:'';
}
function changeChannel(direction){
 const channels=state.items.channels||[],index=channels.findIndex(item=>item.url===state.selected?.url);
 const next=channels[index+direction];if(!next)return;
 channelTried=new Set();channelHasPlayed=false;clearChannelStartTimer();destroyChannelHls();state.selected=next;state.selectedEpisode=next;state.resumeAt=0;state.activeProgressKey=null;
 playCurrent();
}
function changeSeriesEpisode(direction){
 const show=state.selected;if(show?.kind!=='series')return;
 const episodes=show.seasons.flatMap(season=>(season.episodes||[]).map(ep=>({season:season.season,ep})));
 const current=episodes.findIndex(item=>item.ep===state.selectedEpisode),next=episodes[current+direction];
 if(!next)return;
 saveProgress(true);state.resumeAt=0;state.activeProgressKey=null;
 const currentSeason=Number($('#series-episodes-heading').textContent.match(/\d+/)?.[0]);
 if(currentSeason!==next.season)renderSeriesEpisodes(show,next.season);
 state.selectedEpisode=next.ep;
 $('#series-episode-list').querySelectorAll('.series-episode').forEach(button=>button.classList.toggle('active',button.querySelector('.series-episode-number')?.textContent==='E'+String(next.ep.episode).padStart(2,'0')));
 playCurrent();
}
function mediaErrorMessage(video){
 const code=video.error?.code;
 if(code===1)return 'A reprodução foi interrompida.';
 if(code===2)return 'Falha de rede ao buscar o vídeo. O servidor pode estar indisponível ou bloquear a conexão HTTPS desta página.';
 if(code===3)return 'O navegador recebeu o vídeo, mas não conseguiu decodificar o arquivo.';
 if(code===4)return 'O navegador não conseguiu abrir este endereço/formato. Tente abrir o vídeo externamente.';
 return 'Não foi possível iniciar a reprodução neste navegador. Tente abrir externamente.';
}
const PLAYER_PROXY='https://encontreaquix-player.serrabrkalli.workers.dev';
let channelHls=null,hlsLibraryPromise=null,channelPlaybackToken=0,channelStartTimer=null,channelTried=new Set(),channelHasPlayed=false,channelRecoveryAttempted=false;
function clearChannelStartTimer(){if(channelStartTimer){clearTimeout(channelStartTimer);channelStartTimer=null}}
function destroyChannelHls(){if(channelHls){try{channelHls.destroy()}catch{}channelHls=null}}
function autoAdvanceChannel(reason,token){
 if(token!==channelPlaybackToken||state.selected?.kind!=='channel')return;
 clearChannelStartTimer();
 const failed=state.selected,channels=state.items.channels||[];
 const diagnostic={time:new Date().toISOString(),channel:failed?.name||'',reason:reason||'A transmissão não iniciou.',video:{
  readyState:$('#video')?.readyState,networkState:$('#video')?.networkState,currentTime:$('#video')?.currentTime,
  error:$('#video')?.error?.message||null
 },hls:channelHls?{url:channelHls.url,levels:channelHls.levels?.length,currentLevel:channelHls.currentLevel,buffered:channelHls.media?.buffered?.length||0}:null};
 window.__encontreaquixHlsDiagnostic=diagnostic;
 console.warn('[ENCONTREAQUIX] Canal não iniciou; procurando próximo canal:',diagnostic);
 if(failed?.url)channelTried.add(failed.url);
 const startIndex=channels.findIndex(item=>item.url===failed?.url);
 let next=null;
 for(let step=1;step<=channels.length;step++){
  const candidate=channels[(Math.max(0,startIndex)+step)%channels.length];
  if(candidate?.url&&!channelTried.has(candidate.url)){next=candidate;break}
 }
 if(!next){
  playerStatus('Nenhum dos canais restantes conseguiu iniciar. Última falha: '+(reason||'transmissão indisponível')+'. Selecione outro canal manualmente.','error');
  return;
 }
 destroyChannelHls();
 channelHasPlayed=false;channelRecoveryAttempted=false;
 state.selected=next;state.selectedEpisode=next;state.resumeAt=0;state.activeProgressKey=null;
 updateChannelCurrent(next);
 playCurrent();
}
function scheduleChannelStartCheck(token){
 clearChannelStartTimer();
 channelStartTimer=setTimeout(()=>{
  if(token===channelPlaybackToken&&state.selected?.kind==='channel'&&!channelHasPlayed){
   autoAdvanceChannel('Nenhum canal iniciou a reprodução.',token);
  }
 },16000);
}
function inspectHlsSegmentFormat(payload){
 if(!payload)return null;
 const bytes=payload instanceof Uint8Array?payload:new Uint8Array(payload);
 if(bytes.length>=8){
  const box=String.fromCharCode(bytes[4],bytes[5],bytes[6],bytes[7]);
  if(['ftyp','styp','moof','moov','sidx'].includes(box))return 'fMP4';
 }
 if(bytes.length>=377&&bytes[0]===0x47&&bytes[188]===0x47&&bytes[376]===0x47)return 'MPEG-TS';
 if(bytes.length>=1&&bytes[0]===0x47)return 'MPEG-TS';
 return null;
}
function hevcCodecSupported(codec){
 const MediaSourceClass=window.MediaSource||window.WebKitMediaSource;
 if(!MediaSourceClass?.isTypeSupported||!codec)return false;
 try{return MediaSourceClass.isTypeSupported('video/mp4; codecs="'+codec+'"')}catch{return false}
}
function stopUnsupportedHevc(codec,token,instance){
 if(token!==channelPlaybackToken||state.selected?.kind!=='channel'||channelHls!==instance)return false;
 if(!/^(?:hvc1|hev1)/i.test(codec||'')||hevcCodecSupported(codec))return false;
 channelHasPlayed=true;clearChannelStartTimer();
 try{instance.stopLoad()}catch{}
 try{instance.detachMedia()}catch{}
 destroyChannelHls();videoPauseForCodec();
 playerStatus('Este canal transmite vídeo em H.265/HEVC ('+codec+'), mas seu navegador não oferece decodificação desse formato. O áudio pode funcionar mesmo sem imagem. Para assistir, abra este canal em um player compatível, como VLC, ou use um navegador/dispositivo com suporte a HEVC. Os demais canais não são afetados.','error');
 return true;
}
function videoPauseForCodec(){const video=$('#video');video.pause();video.removeAttribute('src');video.load()}
function loadHlsLibrary(){
 if(window.Hls)return Promise.resolve(window.Hls);
 if(!hlsLibraryPromise)hlsLibraryPromise=new Promise((resolve,reject)=>{
  const script=document.createElement('script');
  script.src='https://cdn.jsdelivr.net/npm/hls.js@1.6.13/dist/hls.min.js';
  script.async=true;
  script.onload=()=>window.Hls?resolve(window.Hls):reject(new Error('A biblioteca HLS não ficou disponível.'));
  script.onerror=()=>reject(new Error('Não foi possível carregar o suporte HLS.'));
  document.head.append(script);
 });
 return hlsLibraryPromise;
}
async function startMediaPlayback(video,url,isChannel){
 const token=++channelPlaybackToken;
 clearChannelStartTimer();destroyChannelHls();
 channelRecoveryAttempted=false;
 video.pause();video.removeAttribute('src');video.load();
 const isHls=/\.m3u8(?:$|[?#])/i.test(url);
 const isCurrent=()=>token===channelPlaybackToken&&(!isChannel||state.selected?.kind==='channel'&&state.selectedEpisode?.url===url);
 if(isChannel){channelHasPlayed=false;scheduleChannelStartCheck(token)}
 const startNative=()=>{
  video.src=proxiedMediaUrl(url);
  const attempt=video.play();
  if(attempt?.then)attempt.then(()=>{if(isChannel&&isCurrent())scheduleChannelStartCheck(token)}).catch(error=>{
   if(!isCurrent())return;
   if(error?.name==='NotAllowedError'){clearChannelStartTimer();playerStatus('O navegador bloqueou a reprodução automática. Toque em reproduzir para continuar.','error');return}
   if(isChannel)autoAdvanceChannel('O navegador recusou esta transmissão.',token);
   else playerStatus('Não foi possível iniciar a reprodução.','error');
  });
 };
 if(isChannel&&isHls){
  try{
   const Hls=await loadHlsLibrary();
   if(!isCurrent())return;
   if(Hls.isSupported()){
    const instance=new Hls({enableWorker:false,lowLatencyMode:false,backBufferLength:60,maxBufferLength:30,liveSyncDurationCount:3});
    channelHls=instance;instance.attachMedia(video);
    instance.on(Hls.Events.MEDIA_ATTACHED,()=>{if(isCurrent()&&channelHls===instance)instance.loadSource(url)});
    instance.on(Hls.Events.MANIFEST_PARSED,()=>{
     if(!isCurrent()||channelHls!==instance)return;
     if(/dragon\s*ball\s*super/i.test(state.selected?.name||'')){
      const level=instance.levels?.[0],diagnostic=$('#player-status');
      const codecs=[level?.videoCodec,level?.audioCodec].filter(Boolean).join(' + ');
      if(diagnostic){diagnostic.textContent='Manifesto recebido. Codec informado: '+(codecs||'não identificado')+'. Aguardando segmento de vídeo…';diagnostic.hidden=false;}
     }
     const hevcLevel=instance.levels?.find(level=>/^(?:hvc1|hev1)/i.test(level.videoCodec||''));
     if(hevcLevel&&stopUnsupportedHevc(hevcLevel.videoCodec,token,instance))return;
     const attempt=video.play();
     if(attempt?.then)attempt.then(()=>{if(isCurrent())scheduleChannelStartCheck(token)}).catch(error=>{
      if(!isCurrent())return;
      if(error?.name==='NotAllowedError'){clearChannelStartTimer();playerStatus('O navegador bloqueou a reprodução automática. Toque em reproduzir para continuar.','error');}
      else autoAdvanceChannel('Não foi possível iniciar o fluxo HLS.',token);
     });
    });
    instance.on(Hls.Events.FRAG_LOADED,(_event,data)=>{
     if(!isCurrent()||channelHls!==instance||!(/dragon\s*ball\s*super/i.test(state.selected?.name||'')))return;
     const format=inspectHlsSegmentFormat(data?.payload);
     const bytes=data?.payload?.byteLength??data?.payload?.length??0;
     const kind=data?.frag?.type||'segmento';
     const label=format==='fMP4'?'fMP4':format==='MPEG-TS'?'MPEG-TS':'formato não identificado';
     const diagnostic=$('#player-status');
     if(diagnostic){diagnostic.textContent='Segmento recebido ('+kind+'): '+label+(bytes?' · '+Math.round(bytes/1024)+' KB':' · sem tamanho informado')+'.';diagnostic.hidden=false;}
    });
    instance.on(Hls.Events.FRAG_PARSING_INIT_SEGMENT,(_event,data)=>{
     const videoCodec=data?.tracks?.video?.codec||data?.tracks?.video?.metadata?.codec;
     const audioCodec=data?.tracks?.audio?.codec||data?.tracks?.audio?.metadata?.codec;
     if(/dragon\s*ball\s*super/i.test(state.selected?.name||'')){
      const diagnostic=$('#player-status'),tracks=[videoCodec,audioCodec].filter(Boolean).join(' + ');
      if(diagnostic&&tracks){diagnostic.textContent='Codecs detectados no segmento: '+tracks+'.';diagnostic.hidden=false;}
     }
     if(videoCodec)stopUnsupportedHevc(videoCodec,token,instance);
    });
    instance.on(Hls.Events.ERROR,(_event,data)=>{
     if(!isCurrent()||channelHls!==instance)return;
     const mediaError=data.error||data.err||data.event?.error||null;
     const mediaSource=video.srcObject||null;
     const detail={
      type:data.type,details:data.details||'',fatal:!!data.fatal,
      reason:data.reason||'',exception:mediaError?.message||mediaError?.name||'',
      exceptionName:mediaError?.name||'',parent:data.parent||'',
      mimeType:data.mimeType||'',response:data.response?{code:data.response.code,text:data.response.text}:null,
      url:data.url||data.context?.url||'',frag:data.frag?{sn:data.frag.sn,type:data.frag.type,level:data.frag.level,url:data.frag.url||''}:null,
      video:{errorCode:video.error?.code||0,errorMessage:video.error?.message||'',readyState:video.readyState,networkState:video.networkState,currentTime:video.currentTime},
      codecs:(instance.levels||[]).map(level=>({video:level.videoCodec||'',audio:level.audioCodec||''})).slice(0,4)
     };
     window.__encontreaquixHlsLastError=detail;
     console.error('[ENCONTREAQUIX] HLS.js error:',detail,data);
     if(!data.fatal)return;
     const appendFailure=/bufferAppendError|bufferAppendingError/i.test(data.details||'');
     if(data.type===Hls.ErrorTypes.MEDIA_ERROR&&appendFailure&&!channelRecoveryAttempted&&typeof instance.recoverMediaError==='function'){
      channelRecoveryAttempted=true;
      playerStatus('O navegador recusou um segmento HLS ('+(data.details||'erro de buffer')+'). Reconstruindo o buffer uma vez para tentar recuperar a transmissão…');
      try{instance.recoverMediaError();return}catch(recoveryError){detail.recoveryError=recoveryError?.message||String(recoveryError);window.__encontreaquixHlsLastError=detail;console.warn('[ENCONTREAQUIX] Falha na recuperação do buffer:',recoveryError);}
     }
     const message=data.type===Hls.ErrorTypes.NETWORK_ERROR?'Falha de rede HLS':
      data.type===Hls.ErrorTypes.MEDIA_ERROR?'Falha de mídia/decodificação HLS':'Falha fatal HLS';
     const cause=detail.exception||detail.reason||data.details||data.type;
     autoAdvanceChannel(message+': '+cause,token);
    });
    return;
   }
  }catch(error){
   if(!isCurrent())return;
   if(video.canPlayType('application/vnd.apple.mpegurl')){startNative();return}
   autoAdvanceChannel(error.message,token);return;
  }
  if(video.canPlayType('application/vnd.apple.mpegurl')){startNative();return}
  autoAdvanceChannel('Este navegador não oferece suporte a HLS.',token);return;
 }
 if(isChannel){
  startNative();
 }else{
  video.src=proxiedMediaUrl(url);
  const attempt=video.play();
  if(attempt&&typeof attempt.catch==='function')attempt.catch(async err=>{
   const reason=err?.name==='NotAllowedError'?'O navegador bloqueou o início automático. Use os controles do vídeo.':
    err?.name==='NotSupportedError'?'O navegador recusou o formato ou endereço. Verificando a resposta do servidor...':
    'Não foi possível iniciar a reprodução. Verifique a conexão.';
   playerStatus(reason,'error');
   if(err?.name==='NotSupportedError'){
    try{
     const diagnostic=await fetch(proxiedMediaUrl(url),{method:'GET',headers:{Range:'bytes=0-1'},cache:'no-store'});
     const type=diagnostic.headers.get('X-Proxy-Upstream-Type')||diagnostic.headers.get('Content-Type')||'não informado';
     const finalHost=diagnostic.headers.get('X-Proxy-Final-Host')||'não informado';
     await diagnostic.body?.cancel();
     playerStatus('Diagnóstico do servidor: HTTP '+diagnostic.status+' · tipo '+type+' · destino '+finalHost+'.','error');
    }catch{playerStatus('O navegador não conseguiu consultar o Worker para diagnóstico.','error')}
   }
  });
 }
}

function proxiedMediaUrl(original){
 try{
  const source=new URL(original);
  if(source.protocol!=='http:'||source.hostname!=='feliznatalxp.live')return original;
  const isVod=/^\/(?:movie|series)\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+\.(?:mp4|mkv)$/i.test(source.pathname);
  const isChannel=/^\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+\/[0-9]+\.ts$/i.test(source.pathname);
  if(!isVod&&!isChannel)return original;
  return PLAYER_PROXY+source.pathname+source.search;
 }catch{return original}
}
function playCurrent(){
 const ep=state.selectedEpisode;if(!ep?.url)return;
 pauseWallpaperRotation();
 const isChannel=state.selected?.kind==='channel',playerPanel=$('.player-panel');
 if(!isChannel&&state.tab!=='channels'){channelPlaybackToken++;clearChannelStartTimer();destroyChannelHls()}
 if(isChannel){$('#channels-player-host').append(playerPanel);playerPanel.hidden=false;$('#channels-player-empty').hidden=true;$('#player-modal').classList.remove('open');$('#player-modal').setAttribute('aria-hidden','true');updateChannelCurrent(state.selected);renderChannelsView()}else{$('#player-modal').append(playerPanel);playerPanel.hidden=false}
 const video=$('#video'),nextKey=progressKey(state.selected,ep);
 clearPlayerStallTimer();
 if(state.activeProgressKey&&state.activeProgressKey!==nextKey)saveProgress(true);
 if(state.activeProgressKey!==nextKey)state.resumeAt=0;
 state.activeProgressKey=nextKey;state.lastProgressWrite=0;state.activeUrl=ep.url;
 $('#player-title').textContent=(state.selected?.name||'ENCONTREAQUIX')+(ep.episode?' · '+(ep.display||('Episódio '+ep.episode)):'');
 updateEpisodeNavigation(ep);playerStatus('');
 if(isChannel&&/dragon\s*ball\s*super/i.test(state.selected?.name||'')){
  const diagnostic=$('#player-status');
  if(diagnostic){diagnostic.textContent='Analisando transmissão: aguardando informações do vídeo…';diagnostic.className='player-status';diagnostic.hidden=false;}
 }
 if(!state.seriesDetailOpen){const route=history.state?.encontreaquix;if(route?.view==='detail-modal')rememberRoute(route.returnRoute||{view:'catalog',tab:state.tab},true);$('#detail-modal').classList.remove('open');$('#detail-modal').setAttribute('aria-hidden','true')}
 if(!isChannel){playerReturnFocus=state.seriesDetailOpen?document.activeElement:detailFocusReturn;playerHistoryRoute=history.state?.encontreaquix||{view:'catalog',tab:state.tab,search:clean($('#search').value)};$('#player-modal').classList.add('open');$('#player-modal').setAttribute('aria-hidden','false');$('#player-modal').querySelector('[data-player-close]')?.focus({preventScroll:true});}
 startMediaPlayback(video,ep.url,isChannel);
}
function closeDetails(fromHistory=false){
 if(!fromHistory&&history.state?.encontreaquix?.view==='detail-modal'){history.back();return}
 state.detailLoadToken++;
 const dialog=$('#detail-modal');dialog.classList.remove('open');dialog.setAttribute('aria-hidden','true');restoreFocus(detailFocusReturn);detailFocusReturn=null
}
function closePlayer(){resumeWallpaperRotation();const v=$('#video'),isChannel=state.selected?.kind==='channel';channelPlaybackToken++;clearChannelStartTimer();saveProgress(true);destroyChannelHls();v.pause();clearPlayerStallTimer();v.removeAttribute('src');v.load();state.activeProgressKey=null;state.resumeAt=0;playerStatus('');renderContinue();if(isChannel){$('.player-panel').hidden=true;$('#player-modal').append($('.player-panel'));$('#channels-player-empty').hidden=false;}else{$('#player-modal').classList.remove('open');$('#player-modal').setAttribute('aria-hidden','true');restoreFocus(playerReturnFocus);}playerReturnFocus=null;playerHistoryRoute=null}
async function switchTab(key,fromHistory=false){
 if(!CONFIG[key])return;
 if(state.tab==='channels'&&key!=='channels'&&state.selected?.kind==='channel'&&!$('#channels-player-empty').hidden)closePlayer();
 if(!fromHistory)rememberRoute({view:'catalog',tab:key,search:''},true);
 state.tab=key;state.selectedCategory=null;
 document.querySelectorAll('.tab').forEach(t=>{const active=t.dataset.tab===key;t.classList.toggle('active',active);t.setAttribute('aria-pressed',String(active))});
 updateFilterVisibility(key);
 $('#search').value='';$('#category').value='';$('#year').value='';
 setLoading(true);shelf.innerHTML='';$('#category-rows').innerHTML='';$('#category').value='';
 $('#channels-view').hidden=key!=='channels';
 $('#shelves-view').hidden=key==='novelas'||key==='channels';$('#category-view').hidden=key==='novelas'||key==='channels';
 $('#continue-section').hidden=key==='channels';
 if(key!=='channels')renderContinue();
 if(state.loaded[key]){
  loading.hidden=true;refreshFilters();applyFilters();return;
 }
 try{
  await loadCatalog(key);
  if(state.tab===key){loading.hidden=true;refreshFilters();applyFilters()}
 }catch(e){
  if(state.tab===key){loading.hidden=true;error.hidden=false;$('#error-message').textContent=e.message;$('#result-count').textContent='Falha ao carregar'}
 }
}
document.querySelectorAll('.tab').forEach(b=>b.addEventListener('click',()=>switchTab(b.dataset.tab)));
document.querySelectorAll('[data-go]').forEach(b=>b.addEventListener('click',()=>{$('#catalog').scrollIntoView({behavior:'smooth'});switchTab(b.dataset.go)}));
let searchDebounceTimer=null;
$('#search').addEventListener('input',()=>{state.selectedCategory=state.tab==='channels'?'__all__':null;$('#category').value='';state.page=1;if(searchDebounceTimer!==null)window.clearTimeout(searchDebounceTimer);searchDebounceTimer=window.setTimeout(()=>{searchDebounceTimer=null;applyFilters()},140)});$('#category').addEventListener('change',()=>{if(state.tab==='filmes'||state.tab==='series'||state.tab==='channels'){state.selectedCategory=$('#category').value||(state.tab==='channels'?'__all__':null);state.page=1;applyFilters()}else applyFilters()});
$('#year').addEventListener('change',()=>{state.page=1;state.selectedCategory=$('#year').value?'__all__':null;updateFilterVisibility(state.tab);if(state.selectedCategory!==null)render();else renderShelves()});
$('#category-back').addEventListener('click',showShelves);
$('#prev').addEventListener('click',()=>{state.page--;render();$('#catalog').scrollIntoView({behavior:'smooth',block:'start'})});
$('#next').addEventListener('click',()=>{state.page++;render();$('#catalog').scrollIntoView({behavior:'smooth',block:'start'})});
$('#retry').addEventListener('click',()=>{state.loaded[state.tab]=false;switchTab(state.tab)});
$('#play-button').addEventListener('click',playCurrent);$('#episode-prev').addEventListener('click',()=>state.selected?.kind==='channel'?changeChannel(-1):changeSeriesEpisode(-1));$('#episode-next').addEventListener('click',()=>state.selected?.kind==='channel'?changeChannel(1):changeSeriesEpisode(1));$('#series-back').addEventListener('click',closeSeriesDetails);document.querySelectorAll('[data-close]').forEach(b=>b.addEventListener('click',closeDetails));document.querySelectorAll('[data-player-close]').forEach(b=>b.addEventListener('click',closePlayer));
const video=$('#video');
let playerStallTimer=null;
function clearPlayerStallTimer(){
 if(playerStallTimer!==null){window.clearTimeout(playerStallTimer);playerStallTimer=null}
}
video.addEventListener('loadedmetadata',()=>{if(state.resumeAt>0){try{video.currentTime=Math.min(state.resumeAt,Math.max(0,video.duration-2))}catch{}state.resumeAt=0}});
video.addEventListener('timeupdate',()=>saveProgress(false));
video.addEventListener('ended',()=>{clearPlayerStallTimer();if(state.activeProgressKey)removeProgress(state.activeProgressKey);state.activeProgressKey=null;state.resumeAt=0});
window.addEventListener('pagehide',()=>saveProgress(true));
video.addEventListener('playing',()=>{clearPlayerStallTimer();playerStatus('')});
video.addEventListener('canplay',()=>{clearPlayerStallTimer();playerStatus('')});
video.addEventListener('stalled',()=>{
 clearPlayerStallTimer();
 playerStallTimer=window.setTimeout(()=>{
  if(!video.paused&&video.readyState<HTMLMediaElement.HAVE_FUTURE_DATA)playerStatus('A transferência continua sem avançar. Verifique a conexão ou abra o endereço original.','error');
 },9000);
});
video.addEventListener('playing',()=>{if(state.selected?.kind==='channel'){channelHasPlayed=true;clearChannelStartTimer()}});
video.addEventListener('error',()=>{clearPlayerStallTimer();if(state.selected?.kind==='channel')autoAdvanceChannel(mediaErrorMessage(video),channelPlaybackToken);else playerStatus(mediaErrorMessage(video),'error')});

window.addEventListener('popstate',async()=>{
 if($('#player-modal').classList.contains('open')){
  const route=playerHistoryRoute||history.state?.encontreaquix||{view:'catalog',tab:state.tab};
  closePlayer();
  try{history.pushState({...history.state,encontreaquix:route},'',location.href)}catch{}
  return;
 }
 state.restoringRoute=true;
 const route=history.state?.encontreaquix||{view:'catalog',tab:'filmes'};
 try{
  if(route.view==='series-detail'){
   const tab=CONFIG[route.tab]?route.tab:'series';
   await switchTab(tab,true);
   const item=state.items[tab].find(entry=>entry.name===route.name);
   if(item)await openSeriesDetails(item,true);
   else closeSeriesDetails(true);
  }else if(route.view==='detail-modal'){
   closeSeriesDetails(true);
   const tab=CONFIG[route.tab]?route.tab:'filmes';
   await switchTab(tab,true);
   const item=state.items[tab].find(entry=>entry.name===route.name);
   if(item)openDetails(item,true);
   else closeDetails(true);
  }else{
   closeSeriesDetails(true);closeDetails(true);
   const tab=CONFIG[route.tab]?route.tab:'filmes';
   await switchTab(tab,true);
   $('#search').value=route.search||'';
   $('#year').value=(tab==='filmes'||tab==='series')?(route.year||''):'';
   updateFilterVisibility(tab);
   state.page=route.page||1;
   if(route.view==='category'){
    state.selectedCategory=route.category??null;
    render();
   }else{
    state.selectedCategory=null;
    if(tab==='novelas')applyFilters();else renderShelves();
   }
  }
 }finally{state.restoringRoute=false}
});
$('#detail-modal').addEventListener('keydown',e=>{if(e.key==='Escape'){closeDetails();return}trapDialogFocus(e,$('#detail-modal'))});$('#player-modal').addEventListener('keydown',e=>{if(e.key==='Escape'){closePlayer();return}trapDialogFocus(e,$('#player-modal'))});
document.addEventListener('keydown',e=>{if(e.key==='/'&&!/input|textarea/i.test(document.activeElement.tagName)){e.preventDefault();$('#search').focus()}});
async function init(){
 try{await switchTab('filmes')}
 catch(e){loading.hidden=true;error.hidden=false;$('#error-message').textContent=e.message}
}
init().then(()=>rememberRoute({view:'catalog',tab:state.tab,search:''},true));
})();
(() => {
'use strict';
const SOURCE='https://raw.githubusercontent.com/serrabr/CatalogoBR/main/nixplay.lat/';
const CONFIG={
 filmes:{folder:'FILMES',index:'filmes_index.json',label:'Filmes',kind:'movie'},
 series:{folder:'SERIES',index:'series_index.json',label:'Séries',kind:'series'},
 novelas:{folder:'SERIES',index:'series_index.json',label:'Novelas',kind:'series'}
};
const PAGE_SIZE=30;
const state={tab:'filmes',loaded:{},loading:{},items:{filmes:[],series:[],novelas:[]},filtered:[],page:1,selectedCategory:null,selectedYear:'',selected:null,selectedEpisode:null,activeUrl:null,resumeAt:0,activeProgressKey:null,lastProgressWrite:0,seriesDetailOpen:false,detailScrollY:0,detailLoadToken:0,restoringRoute:false};
const filmCatalogIndex={source:null,sorted:[],byCategory:new Map(),byYear:new Map(),years:[],searchText:new WeakMap(),searchCache:new Map(),shelves:[],shelfNodes:[],shelfPreviewLimit:null};
const filmCardItems=new WeakMap();
const $=s=>document.querySelector(s);
function rememberRoute(route,replace=false){if(state.restoringRoute)return;try{const data={...(history.state||{}),dbonline:route};history[replace?'replaceState':'pushState'](data,'',location.href)}catch{}}
const shelf=$('#shelf'),loading=$('#loading'),error=$('#error'),empty=$('#empty');
function handleFilmCardActivation(event){
 const card=event.target.closest?.('.media-card');
 if(!card)return;
 const item=filmCardItems.get(card);
 if(item)openDetails(item);
}
shelf.addEventListener('click',handleFilmCardActivation);
$('#category-rows').addEventListener('click',handleFilmCardActivation);
function handleFilmCardKeydown(event){
 if(event.key!=='Enter'&&event.key!==' ')return;
 const card=event.target.closest?.('.media-card');
 if(!card)return;
 const item=filmCardItems.get(card);
 if(!item)return;
 event.preventDefault();openDetails(item);
}
shelf.addEventListener('keydown',handleFilmCardKeydown);
$('#category-rows').addEventListener('keydown',handleFilmCardKeydown);
function setLoading(show){loading.hidden=!show;error.hidden=true;}
const format=n=>Number(n||0).toLocaleString('pt-BR');
const clean=s=>(s||'').replace(/\s+/g,' ').trim();
function normalizeSeriesGenre(value){
 const genre=clean(value).replace(/\/A\s*$/i,'');
 const key=genre.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt-BR').replace(/[^a-z0-9]+/g,' ').trim();
 const labels={
  'action adventure':'Ação e Aventura',
  'sci fi fantasy':'Ficção Científica e Fantasia',
  kids:'Infantil',
  soap:'Novela',
  'war politics':'Guerra e Política',
  talk:'Talk Shows',
  news:'Notícias'
 };
 return labels[key]||genre;
}
function seriesGenresFor(item){
 return item?.genres?.length?item.genres:['Sem gênero'];
}
function isNovelItem(item){return item?.genres?.some(genre=>normalizeSeriesGenre(genre)==='Novela')===true;}
function separateSeriesAndNovelas(items){
 if(seriesDetailsIndex)items.forEach(item=>applySeriesDetails(item));
 state.items.novelas=items.filter(isNovelItem).map(item=>({...item,catalogType:'novelas'}));
 state.items.series=items.filter(item=>!isNovelItem(item));
 state.loaded.novelas=true;
}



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
 const index=new Map(),aliases=new Map();let parsed=0,skipped=0;
 for(const line of String(raw||'').replace(/^\uFEFF/,'').split(/\r?\n/)){
  const fields=line.match(/^\s*\d+\.\s*Titulo:\s*(.*?)\s*\|\s*Nota TMDB:\s*([\d.,]+)\s*\/\s*10\s*\|\s*Gêneros:\s*(.*?)\s*\|\s*(?:Sinopse:\s*(.*?)\s*\|\s*)?Entrada:\s*(.*?)\s*$/i);
  if(!fields){if(/^\s*\d+\.\s*Titulo:/i.test(line))skipped++;continue;}
  const title=clean(fields[1]),key=normalizeSeriesDetailKey(fields[5]);
  if(!key){skipped++;continue;}
  const yearMatch=title.match(/\(((?:19|20)\d{2})\)\s*$/);
  const genres=clean(fields[3]).split(/\s*,\s*/).map(normalizeSeriesGenre).filter(value=>value&&!/^gênero não informado$/i.test(value));
  const rating=Number(String(fields[2]).replace(',','.'))||0;
  const record={year:yearMatch?Number(yearMatch[1]):null,rating,genres,synopsis:clean(fields[4]||'')};
  const previous=index.get(key);
  const quality=item=>(item.year?1:0)+(item.rating>0?1:0)+(item.genres.length?1:0)+(item.synopsis?2:0);
  if(!previous||quality(record)>quality(previous))index.set(key,record);
  const titleKey=normalizeSeriesDetailKey(title);
  if(titleKey){if(!aliases.has(titleKey))aliases.set(titleKey,new Set());aliases.get(titleKey).add(record)}
  parsed++;
 }
 index.titleIndex=new Map([...aliases].filter(([,records])=>records.size===1).map(([key,records])=>[key,[...records][0]]));
 return {index,parsed,skipped};
}
function applySeriesDetails(item,index=seriesDetailsIndex){
 if(!index||!item||item.kind!=='series'||item.catalogType!=='series')return false;
 const key=normalizeSeriesDetailKey(item.name);
 const record=index.get(key)||index.titleIndex?.get(key);
 if(!record)return false;
 if(record.year)item.year=record.year;
 item.rating=record.rating;
 item.genres=record.genres;
 item.synopsis=record.synopsis;
 item.detailsSource='txt';
 return true;
}
function applyNovelDetails(item,index=seriesDetailsIndex){
 if(!index||!item||item.kind!=='series'||item.catalogType!=='novelas')return false;
 const key=normalizeSeriesDetailKey(item.name),record=index.get(key)||index.titleIndex?.get(key);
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
   const response=await fetch(SERIES_DETAILS_URL+'?v=20261216-series-1',{cache:'default'});
   if(!response.ok)throw new Error('HTTP '+response.status);
   const parsed=parseSeriesDetailsText(await response.text());
   seriesDetailsIndex=parsed.index;
   console.info('Detalhes TXT de séries carregados:',parsed.parsed,'registros; chaves:',parsed.index.size,'aliases:',parsed.index.titleIndex.size,'linhas incompletas ignoradas:',parsed.skipped);
   return parsed.index;
  }catch(error){
   console.warn('Detalhes TXT de séries indisponíveis; catálogo seguirá normalmente:',error);
   return null;
  }
 })();
 return seriesDetailsPromise;
}

const FILM_DETAILS_URL='https://raw.githubusercontent.com/serrabr/RedeBR/main/detalhes.txt';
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
   console.info('Detalhes TXT compartilhados carregados:',parsed.parsed,'registros; chaves:',parsed.index.size);
   return parsed.index;
  }catch(error){
   console.warn('Detalhes TXT indisponíveis; catálogo seguirá normalmente:',error);
   return null;
  }
 })();
 return filmDetailsPromise;
}

const WALLPAPERS=["1495699-popular-4k-movie-wallpapers-3840x2160-pictures.jpg","1495700-gorgerous-4k-movie-wallpapers-3840x2160-for-android.jpg","1495701-beautiful-4k-movie-wallpapers-2700x1519-for-windows.jpg","1495702-top-4k-movie-wallpapers-3123x1757-for-computer.jpg","1495703-free-4k-movie-wallpapers-2880x1800-for-samsung.jpg","1495704-amazing-4k-movie-wallpapers-3840x2160-large-resolution.jpg","1495705-large-4k-movie-wallpapers-2880x1800.jpg","1495706-download-4k-movie-wallpapers-3840x2160-for-android-40.jpg","1495707-free-download-4k-movie-wallpapers-3158x2123-for-windows-10.jpg","1495708-4k-movie-wallpapers-3840x2160-laptop.jpg","1495709-download-free-4k-movie-wallpapers-3840x2160-desktop.jpg","1495711-popular-4k-movie-wallpapers-2560x1600-for-retina.jpg","1495712-4k-movie-wallpapers-3840x2160-for-windows-10.jpg","1495713-4k-movie-wallpapers-3840x2160-for-android-40.jpg","1495714-4k-movie-wallpapers-2880x1800-for-meizu.jpg","1495715-widescreen-4k-movie-wallpapers-3840x2160-htc.jpg","1495716-4k-movie-wallpapers-3840x2160-windows-xp.jpg","1495717-4k-movie-wallpapers-3840x2160-full-hd.jpg","1495718-top-4k-movie-wallpapers-3840x2160.jpg","1495719-4k-movie-wallpapers-3840x2160-computer.jpg","1495720-4k-movie-wallpapers-3840x2160-macbook.jpg","1495721-download-free-4k-movie-wallpapers-3840x2160-for-retina.jpg","1495722-4k-movie-wallpapers-3840x2160-for-4k.jpg","1495723-4k-movie-wallpapers-2880x1800-for-mobile.jpg","1495724-gorgerous-4k-movie-wallpapers-2126x1196-screen.jpg","1495725-download-4k-movie-wallpapers-3840x2160-mac.jpg","1495726-4k-movie-wallpapers-3840x2160-windows-10.jpg","1495727-download-4k-movie-wallpapers-3840x2160-for-meizu.jpg","1495729-cool-4k-movie-wallpapers-3840x2160-windows.jpg","1495730-free-download-4k-movie-wallpapers-3840x2160-for-iphone-7.jpg","1495731-beautiful-4k-movie-wallpapers-3840x2160.jpg","1495732-most-popular-4k-movie-wallpapers-3840x2160-for-computer.jpg","1495733-4k-movie-wallpapers-2880x1800-for-tablet.jpg","1495734-download-free-4k-movie-wallpapers-3840x2160-macbook.jpg","1495735-popular-4k-movie-wallpapers-3840x2160-for-meizu.jpg","1495736-free-download-4k-movie-wallpapers-3840x2160-picture.jpg","1495737-new-4k-movie-wallpapers-3840x2160.jpg","1495738-4k-movie-wallpapers-3840x2160-iphone.jpg","1495739-4k-movie-wallpapers-3562x1913-720p.jpg","1495740-beautiful-4k-movie-wallpapers-3840x2160-images.jpg","1495741-4k-movie-wallpapers-3840x2160-for-windows-10.jpg","1495742-beautiful-4k-movie-wallpapers-1920x1080-photo.jpg","1495743-cool-4k-movie-wallpapers-3840x2160-iphone.jpg","1495744-free-download-4k-movie-wallpapers-3840x2160-for-macbook.jpg","1495745-4k-movie-wallpapers-3840x2160-for-iphone-6.jpg","1495746-4k-movie-wallpapers-2093x1178-for-android-50.jpg","1495747-4k-movie-wallpapers-3840x2160-windows.jpg","1495748-4k-movie-wallpapers-3840x2160-desktop.jpg","1495749-beautiful-4k-movie-wallpapers-3840x2160.jpg","1495750-widescreen-4k-movie-wallpapers-1920x1080-for-iphone-7.jpg","1495751-gorgerous-4k-movie-wallpapers-3840x2160-for-meizu.jpg","1495752-best-4k-movie-wallpapers-3840x2160.jpg","1495753-4k-movie-wallpapers-3840x2160-for-samsung.jpg","1495754-free-download-4k-movie-wallpapers-1920x1080-full-hd.jpg","1495755-vertical-4k-movie-wallpapers-1920x1200.jpg","1495756-gorgerous-4k-movie-wallpapers-3452x2158-windows-10.jpg","1495757-cool-4k-movie-wallpapers-1920x1200-for-phones.jpg","1495759-4k-movie-wallpapers-3840x2160-free-download.jpg","1495760-large-4k-movie-wallpapers-3840x2160-for-computer.jpg","1495761-most-popular-4k-movie-wallpapers-3840x2160-hd-for-mobile.jpg","1495762-free-download-4k-movie-wallpapers-3840x2160.jpg","1495763-widescreen-4k-movie-wallpapers-1920x1080.jpg","1495764-full-size-4k-movie-wallpapers-3840x2160.jpg","1495765-download-free-4k-movie-wallpapers-3840x2160-hd-1080p.jpg","1495766-4k-movie-wallpapers-3840x2160-for-iphone-5s.jpg","966943-best-letter-c-wallpapers-1920x1080-for-ipad-pro.jpg"];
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
  if(!reduceMotion)window.setInterval(showNext,14000);
 };
 first.onerror=()=>{if(!firstFallbackTried){firstFallbackTried=true;first.src=root+order[(current-1)%order.length];}else if(!reduceMotion)window.setInterval(showNext,14000)};
 first.src=optimizedUrl(order[current++]);
}

startWallpaperRotation();
const attrPatterns=new Map();
function attr(line,name){
 let re=attrPatterns.get(name);
 if(!re){re=new RegExp('(?:^|\\s)'+name+'="([^"]*)"','i');attrPatterns.set(name,re)}
 return (line.match(re)||[])[1]||'';
}
function titleBase(name){return clean(name).replace(/\s*[-–—:]?\s*S\d{1,3}\s*E\d{1,4}.*$/i,'').replace(/\s*[-–—:]?\s*T\d{1,3}\s*E\d{1,4}.*$/i,'').replace(/\s*[-–—:]?\s*\d{1,2}x\d{1,3}.*$/i,'').replace(/\s*[-–—:]?\s*-\s*(?:temporada|season)\s+\d+.*$/i,'').trim()}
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
  const catalogResponse=await fetch(base+catalogFile+'?v=20261211-lazy-1',{cache:'no-cache'});
  if(catalogResponse.ok){
   const catalog=await catalogResponse.json();
   if(catalog.version!==1||!Array.isArray(catalog.items))throw new Error('O índice leve de '+cfg.label+' está inválido.');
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
 if(state.loading[key])return state.loading[key];
 if(key==='novelas'){
  await loadCatalog('series');
  state.loaded.novelas=true;
  if(state.tab==='novelas'){loading.hidden=true;refreshFilters();applyFilters()}
  return;
 }
 const task=(async()=>{
  const {base,index,catalog}=await getIndex(key);
  if(catalog){
   if(key==='series'||key==='novelas')await loadSeriesDetails();
   const catalogItems=catalog.items.map(item=>({...item,kind:'series',catalogType:'series',seasons:[],episodesLoaded:false}));
   if(key==='series')separateSeriesAndNovelas(catalogItems);
   else state.items[key]=catalogItems;
   if(state.tab===key){loading.hidden=true;refreshFilters();applyFilters()}
   return;
  }
  const movies=[],grouped=new Map();
  const detailsTask=key==='filmes'?loadFilmDetails():(key==='series'||key==='novelas')?loadSeriesDetails():null;
  const publish=()=>{
   if(key==='filmes'){
    state.items.filmes=movies.slice();
    rebuildFilmCatalogIndex(state.items.filmes);
   }else if(key==='series')separateSeriesAndNovelas(materializeGroupedItems(grouped,'series'));
   else state.items[key]=materializeGroupedItems(grouped,key);
   if(state.tab===key){loading.hidden=true;refreshFilters();applyFilters()}
  };
  const readPart=async part=>{
   const res=await fetch(base+part.arquivo,{cache:'default'});
   if(!res.ok)throw new Error('Falha ao abrir '+part.arquivo+' (HTTP '+res.status+').');
   const entries=await parseM3U(await res.text(),CONFIG[key].kind);
   if(key==='filmes'){
    const accepted=entries.filter(item=>!/(^|[^a-z0-9])4k([^a-z0-9]|$)/i.test(clean(item.group)));
    if(filmDetailsIndex)accepted.forEach(item=>applyFilmDetails(item));
    movies.push(...accepted);
   }else addGroupedEpisodes(grouped,entries,key);
  };
  await readPart(index.partes[0]);
  if(detailsTask){
   await detailsTask;
   if(key==='filmes'&&filmDetailsIndex)movies.forEach(item=>applyFilmDetails(item));
  }
  publish();
  for(let start=1;start<index.partes.length;start+=3){
   await Promise.all(index.partes.slice(start,start+3).map(readPart));
   publish();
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
 const groups=key==='series'
  ?new Set(state.items.series.flatMap(seriesGenresFor))
  :key==='filmes'&&filmCatalogIndex.source===state.items.filmes
   ?new Set(filmCatalogIndex.byCategory.keys())
   :new Set(state.items[key].map(x=>clean(x.group)||'Sem categoria'));
 const orderByTab={
  filmes:[
   'Cinema','Filmes | Lançamentos','Filmes | Ação','Filmes | Comédia','Filmes | Terror',
   'Filmes | Animação','Filmes | Suspense','Filmes | Ficção','Filmes | Aventura','Filmes | Drama',
   'Filmes | Romance','Filmes | Infantis','Filmes | Família','Filmes | Fantasia','Filmes | Crime',
   'Filmes | Nacionais','Filmes | Oscar 2025','Filmes | Oscar 2024','Filmes | Guerra',
   'Filmes | Religiosos','Filmes | Legendados','Filmes | Doramas Curtos','Filmes | Faroeste','Filmes | Natalino'
  ],
  series:[
   'Ação e Aventura','Animação','Comédia','Crime','Documentário','Drama','Família',
   'Ficção Científica e Fantasia','Faroeste','Guerra e Política','História','Infantil',
   'Mistério','Novela','Notícias','Reality','Romance','Talk Shows','Sem gênero'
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
 const annualView=(key==='filmes'||key==='series')&&!!state.selectedYear;
 const hideCategory=key==='novelas'||annualView;
 $('#category-filter').hidden=hideCategory;
 $('#year-filter').hidden=key!=='filmes'&&key!=='series';
 if(hideCategory)$('#category').value='';
}
function refreshFilters(){
 const select=$('#category'),old=select.value;select.innerHTML='<option value="">Todas as categorias</option>';
 categoriesFor(state.tab).forEach(g=>{const o=document.createElement('option');o.value=g;o.textContent=g;select.append(o)});
 if([...select.options].some(o=>o.value===old))select.value=old;
 const yearSelect=$('#year');
 if(yearSelect){
  const selected=state.selectedYear;
  const sourceItems=state.tab==='series'?state.items.series:state.items.filmes;
  const years=state.tab==='filmes'&&filmCatalogIndex.source===state.items.filmes?filmCatalogIndex.years:[...new Set(sourceItems.map(item=>Number(item.year)).filter(year=>Number.isInteger(year)&&year>=1900&&year<=2100))].sort((a,b)=>b-a);
  yearSelect.innerHTML='<option value="">Todos os anos</option>';
  years.forEach(year=>{const option=document.createElement('option');option.value=String(year);option.textContent=String(year);yearSelect.append(option)});
  yearSelect.value=years.includes(Number(selected))?selected:'';
  if(!yearSelect.value)state.selectedYear='';
 }
 updateFilterVisibility(state.tab);
}
function posterMarkup(item){
 const poster=document.createElement('div');poster.className='poster';
 if(item.logo){
  const img=document.createElement('img');img.src=item.logo;img.alt=item.name||'Pôster';img.loading='lazy';img.decoding='async';img.fetchPriority='low';
  img.onerror=()=>{img.remove();if(!poster.querySelector('.poster-fallback')){const fallback=document.createElement('div');fallback.className='poster-fallback';fallback.textContent=item.name||'NIXPLAY';poster.prepend(fallback)}};
  poster.append(img);
 }else{
  const fallback=document.createElement('div');fallback.className='poster-fallback';fallback.textContent=item.name||'NIXPLAY';poster.append(fallback);
 }
 const badge=document.createElement('span');badge.className='poster-badge';badge.textContent=item.kind==='movie'?'FILME':item.catalogType==='novelas'?'NOVELA':'SÉRIE';poster.append(badge);
 const play=document.createElement('span');play.className='poster-play';play.setAttribute('aria-hidden','true');play.textContent='▶';poster.append(play);
 return poster;
}
function createCard(item){
 const card=document.createElement('article');card.className='media-card';card.tabIndex=0;card.setAttribute('role','button');card.setAttribute('aria-label','Abrir '+item.name);
 card.append(posterMarkup(item));
 const title=document.createElement('div');title.className='media-title';title.textContent=item.name;card.append(title);
 const sub=document.createElement('div');sub.className='media-sub';sub.textContent=item.kind==='movie'?(item.group||'Filme'):(item.episodes+' episódios · '+(item.seasonCount||item.seasons?.length||0)+' temporadas');card.append(sub);
 if((item.kind==='movie'||(item.kind==='series'&&(item.catalogType==='series'||item.catalogType==='novelas')))&&(item.year||item.rating>0||(item.catalogType==='series'&&item.genres?.length))){
  const meta=document.createElement('div');meta.className='media-details-meta';
  const parts=[];if(item.year)parts.push(String(item.year));if(item.rating>0)parts.push('★ '+item.rating.toFixed(1));if(item.catalogType!=='novelas'&&item.genres?.length)parts.push(item.genres.join(' · '));
  meta.textContent=parts.join('  •  ');card.append(meta);
 }
 if(item.kind==='movie')filmCardItems.set(card,item);
 else{
  card.addEventListener('click',()=>openDetails(item));
  card.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();openDetails(item)}});
 }
 return card;
}
const CONTINUE_STORAGE_KEY='nixplay_continue_v1';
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
  if(entry.logo){const img=document.createElement('img');img.src=entry.logo;img.alt='';img.loading='lazy';img.decoding='async';poster.append(img)}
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
function sortItems(items){
 if(state.tab==='filmes'&&items===state.items.filmes&&filmCatalogIndex.source===items)return filmCatalogIndex.sorted;
 return [...items].sort((a,b)=>{
  if(state.tab==='series'){
   const ar=Number(a.rating)||0,br=Number(b.rating)||0;
   if(ar!==br)return br-ar;
   const ay=Number(a.year)||0,by=Number(b.year)||0;
   if(ay!==by)return by-ay;
  }else if(state.tab==='filmes'){
   const ay=Number(a.year)||0,by=Number(b.year)||0;
   if(ay!==by)return by-ay;
  }
  return a.name.localeCompare(b.name,'pt-BR');
 });
}
function normalizeFilmSearch(value){
 return clean(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt-BR');
}
function rebuildFilmCatalogIndex(items){
 const sorted=[...items].sort((a,b)=>{
  const ay=Number(a.year)||0,by=Number(b.year)||0;
  if(ay!==by)return by-ay;
  return a.name.localeCompare(b.name,'pt-BR');
 });
 const byCategory=new Map(),byYear=new Map(),searchText=new WeakMap();
 for(const item of sorted){
  const category=clean(item.group)||'Sem categoria';
  if(!byCategory.has(category))byCategory.set(category,[]);
  byCategory.get(category).push(item);
  const year=Number(item.year)||0;
  if(year){if(!byYear.has(year))byYear.set(year,[]);byYear.get(year).push(item)}
  searchText.set(item,normalizeFilmSearch([item.name,item.group,item.year,(item.genres||[]).join(' '),item.synopsis].join(' ')));
 }
 filmCatalogIndex.source=items;
 filmCatalogIndex.sorted=sorted;
 filmCatalogIndex.byCategory=byCategory;
 filmCatalogIndex.byYear=byYear;
 filmCatalogIndex.years=[...byYear.keys()].filter(year=>year>=1900&&year<=2100);
 filmCatalogIndex.searchText=searchText;
 filmCatalogIndex.searchCache.clear();
 filmCatalogIndex.shelfNodes=[];
 filmCatalogIndex.shelfPreviewLimit=null;
 filmCatalogIndex.shelves=categoriesFor('filmes')
  .map(name=>({name,items:byCategory.get(name)||[]}))
  .filter(group=>group.items.length);
 if(sorted.length)filmCatalogIndex.shelves.push({name:'Todos os filmes',items:sorted,all:true});
}
function getFilmFilteredItems(query,year,category){
 const normalized=normalizeFilmSearch(query);
 const categoryKey=category&&category!=='__all__'&&category!=='__search__'&&category!=='__year__'?category:'*';
 const yearKey=year?String(year):'*';
 const key=[normalized,yearKey,categoryKey].join('|');
 if(!normalized&&!year&&categoryKey==='*')return filmCatalogIndex.sorted;
 const cached=filmCatalogIndex.searchCache.get(key);
 if(cached){filmCatalogIndex.searchCache.delete(key);filmCatalogIndex.searchCache.set(key,cached);return cached}
 let base=year?filmCatalogIndex.byYear.get(Number(year))||[]:
  categoryKey!=='*'?filmCatalogIndex.byCategory.get(categoryKey)||[]:filmCatalogIndex.sorted;
 const result=normalized?base.filter(item=>filmCatalogIndex.searchText.get(item).includes(normalized)):base;
 filmCatalogIndex.searchCache.set(key,result);
 if(filmCatalogIndex.searchCache.size>60)filmCatalogIndex.searchCache.delete(filmCatalogIndex.searchCache.keys().next().value);
 return result;
}
function renderShelves(){
 if((state.tab==='filmes'||state.tab==='series')&&state.selectedYear){state.selectedCategory='__year__';render();return}
 renderContinue();
 rememberRoute({view:'catalog',tab:state.tab,search:clean($('#search').value),year:(state.tab==='filmes'||state.tab==='series')?state.selectedYear:''},true);
 const rows=$('#category-rows');
 const rowsFragment=document.createDocumentFragment();
 const term=clean($('#search').value).toLocaleLowerCase('pt-BR');
 const previewLimit=window.matchMedia('(max-width: 720px)').matches?6:8;
 const cacheableFilmShelves=state.tab==='filmes'&&filmCatalogIndex.source===state.items.filmes&&!normalizeFilmSearch(term);
 if(cacheableFilmShelves&&filmCatalogIndex.shelfNodes.length&&filmCatalogIndex.shelfPreviewLimit===previewLimit){
  rows.replaceChildren(...filmCatalogIndex.shelfNodes);
  $('#result-count').textContent=format(state.items[state.tab].length)+' títulos';
  $('#empty').hidden=true;$('#shelves-view').hidden=false;$('#category-view').hidden=true;$('#pagination').hidden=true;
  return;
 }
 let groups=[];
 if(state.tab==='filmes'&&filmCatalogIndex.source===state.items.filmes){
  const normalizedTerm=normalizeFilmSearch(term);
  if(normalizedTerm){
   const matches=getFilmFilteredItems(normalizedTerm,'',null);
   if(matches.length)groups.push({name:'Resultados da busca',items:matches,search:true});
  }else{
   groups=filmCatalogIndex.shelves;
  }
 }else if(term){
  const matches=sortItems(state.items[state.tab].filter(x=>x.name.toLocaleLowerCase('pt-BR').includes(term)||clean(x.group).toLocaleLowerCase('pt-BR').includes(term)||(state.tab==='series'&&seriesGenresFor(x).some(genre=>genre.toLocaleLowerCase('pt-BR').includes(term)))||(x.year&&String(x.year).includes(term))));
  if(matches.length)groups.push({name:'Resultados da busca',items:matches,search:true});
 }else{
  groups=categoriesFor(state.tab).map(name=>({name,items:sortItems(state.items[state.tab].filter(x=>state.tab==='series'?seriesGenresFor(x).includes(name):(clean(x.group)||'Sem categoria')===name))})).filter(g=>g.items.length);
  const all=sortItems(state.items[state.tab]);
  if(all.length)groups.push({name:state.tab==='filmes'?'Todos os filmes':'Todas as séries',items:all,all:true});
 }
 for(const group of groups){
  const section=document.createElement('section');section.className='category-row';
  const header=document.createElement('div');header.className='category-row-heading';
  const title=document.createElement('h3');title.textContent=group.name;
  const view=document.createElement('button');view.type='button';view.className='view-category';view.textContent='Ver todos ('+format(group.items.length)+') →';
  view.addEventListener('click',()=>openCategory(group.search?'__search__':group.all?'__all__':group.name));
  header.append(title,view);
  const preview=document.createElement('div');preview.className='category-preview-grid';
  const cardsFragment=document.createDocumentFragment();
  group.items.slice(0,previewLimit).forEach(item=>cardsFragment.append(createCard(item)));
  preview.append(cardsFragment);
  section.append(header,preview);rowsFragment.append(section);
 }
 $('#result-count').textContent=format(state.items[state.tab].length)+' títulos';
 if(!groups.length){const note=document.createElement('p');note.className='empty-state';note.textContent='Nenhum título encontrado nesta busca.';rowsFragment.append(note)}
 rows.replaceChildren(rowsFragment);
 if(cacheableFilmShelves){filmCatalogIndex.shelfNodes=[...rows.childNodes];filmCatalogIndex.shelfPreviewLimit=previewLimit}
 $('#empty').hidden=true;
 $('#shelves-view').hidden=false;$('#category-view').hidden=true;
 $('#pagination').hidden=true;
}
function openCategory(name){
 state.selectedCategory=name;state.page=1;
 rememberRoute({view:'category',tab:state.tab,category:name,page:1,search:clean($('#search').value)});
 $('#shelves-view').hidden=true;$('#category-view').hidden=false;
 $('#category').value=(name==='__all__'||name==='__search__')?'':name;
 render();
}
function showShelves(){
 if(history.state?.dbonline?.view==='category'){history.back();return}
 state.selectedCategory=null;state.page=1;
 rememberRoute({view:'catalog',tab:state.tab,search:clean($('#search').value)},true);
 $('#category').value='';
 $('#category-view').hidden=true;$('#shelves-view').hidden=false;
 renderShelves();
}
function applyFilters(){
 if((state.tab==='filmes'||state.tab==='series')&&state.selectedYear){state.selectedCategory='__year__';updateFilterVisibility(state.tab);render();return}
 if(state.tab==='filmes'){if(state.selectedCategory!==null)render();else renderShelves();return}
 if(state.tab==='novelas'){
  state.selectedCategory=null;
  render();
  return;
 }
 if(state.tab==='filmes'||state.tab==='series'){
  if($('#category').value&&!state.selectedCategory)state.selectedCategory=$('#category').value;
  if(state.selectedCategory!==null)render();else renderShelves();
  return;
 }
}
function render(){
 renderContinue();
 const query=clean($('#search').value).toLocaleLowerCase('pt-BR');
 const annualView=(state.tab==='filmes'||state.tab==='series')&&!!state.selectedYear;
 const category=annualView?null:state.selectedCategory;
 if(annualView)state.selectedCategory='__year__';
 rememberRoute({view:'category',tab:state.tab,category:annualView?'__year__':category,year:state.selectedYear,page:state.page,search:clean($('#search').value)},true);
 const filmView=state.tab==='filmes'&&filmCatalogIndex.source===state.items.filmes;
 let items;
 if(filmView){
  const selectedCategory=annualView?null:category;
  items=getFilmFilteredItems(query,annualView?state.selectedYear:'',selectedCategory);
 }else{
  items=state.items[state.tab].filter(x=>{
   const categoryMatch=category===null||category==='__all__'||category==='__search__'||(state.tab==='series'?seriesGenresFor(x).includes(category):(clean(x.group)||'Sem categoria')===category);
   const queryMatch=!query||x.name.toLocaleLowerCase('pt-BR').includes(query)||clean(x.group).toLocaleLowerCase('pt-BR').includes(query)||(state.tab==='series'&&seriesGenresFor(x).some(genre=>genre.toLocaleLowerCase('pt-BR').includes(query)))||(x.year&&String(x.year).includes(query));
   const yearMatch=!annualView||String(x.year||'')===state.selectedYear;
   return categoryMatch&&queryMatch&&yearMatch;
  });
  if(!annualView&&$('#category').value&&category!=='__all__'&&category!=='__search__')items=items.filter(x=>state.tab==='series'?seriesGenresFor(x).includes($('#category').value):(clean(x.group)||'Sem categoria')===$('#category').value);
  items=sortItems(items);
 }
 state.filtered=items;
 const pages=Math.max(1,Math.ceil(items.length/PAGE_SIZE));state.page=Math.min(Math.max(1,state.page),pages);
 const start=(state.page-1)*PAGE_SIZE;
 const cardsFragment=document.createDocumentFragment();
 items.slice(start,start+PAGE_SIZE).forEach(item=>cardsFragment.append(createCard(item)));
 shelf.replaceChildren(cardsFragment);
 const defaultTitle=state.tab==='filmes'?'Todos os filmes':state.tab==='novelas'?'Novelas':'Todas as séries';
 const title=annualView?(state.tab==='filmes'?'Filmes de ':'Séries de ')+state.selectedYear:category==='__search__'?'Resultados da busca':category==='__all__'?defaultTitle:(category||defaultTitle);
 $('#category-title').textContent=title;
 $('#category-status').textContent=format(items.length)+(state.tab==='filmes'?' filmes':state.tab==='novelas'?' novelas':' séries')+' · '+PAGE_SIZE+' por página';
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
function openDetails(item,fromHistory=false){
 if(item.kind==='series'){
  openSeriesDetails(item,fromHistory);return;
 }
 if(!fromHistory){const returnRoute=history.state?.dbonline||{view:'catalog',tab:state.tab,search:clean($('#search').value)};rememberRoute({view:'detail-modal',tab:state.tab,name:item.name,returnRoute},false);}
 state.selected=item;state.selectedEpisode=item;$('#detail-title').textContent=item.name;$('#detail-type').textContent='FILME';
 $('#detail-image').src=item.logo||'';$('#detail-image').style.visibility=item.logo?'visible':'hidden';
 const detailMeta=[item.group||'Filme'];if(item.year)detailMeta.push(String(item.year));if(item.rating>0)detailMeta.push('★ '+item.rating.toFixed(1)+'/10');if(item.genres?.length)detailMeta.push(item.genres.join(' · '));
 $('#detail-meta').textContent=detailMeta.join('  •  ');$('#detail-description').textContent=item.synopsis||'Sinopse não disponível. Selecione reproduzir para iniciar o filme.';
 $('#season-picker').hidden=true;$('#play-button').textContent='▶ Reproduzir filme';$('#play-button').disabled=false;
 showDetailDialog();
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
async function ensureEpisodes(item){
 if(item.episodesLoaded===true||(Array.isArray(item.seasons)&&item.seasons.length&&Array.isArray(item.seasons[0].episodes))){item.episodesLoaded=true;return item}
 if(item._episodesPromise)return item._episodesPromise;
 if(!Array.isArray(item.parts)||!item.parts.length)throw new Error('Não foi possível localizar os arquivos desta série no catálogo.');
 const key=item.catalogType||'series',base=SOURCE+CONFIG[key].folder+'/';
 const task=(async()=>{
  const seasons=new Map();
  for(const file of item.parts){
   const response=await fetch(base+file,{cache:'default'});
   if(!response.ok)throw new Error('Falha ao abrir os episódios (HTTP '+response.status+').');
   const episodes=parseSelectedEpisodes(await response.text(),item);
   for(const ep of episodes){if(!seasons.has(ep.season))seasons.set(ep.season,[]);seasons.get(ep.season).push(ep)}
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
 if(!fromHistory){const returnRoute=history.state?.dbonline||{view:'catalog',tab:state.tab,search:clean($('#search').value)};rememberRoute({view:'detail-modal',tab:state.tab,name:item.name,returnRoute},false);}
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
 $('#series-detail-eyebrow').textContent=isNovel?'NIXPLAY • NOVELAS':'NIXPLAY • SÉRIES';
 $('#series-detail-description').textContent=isNovel?'Escolha uma temporada e selecione o capítulo para assistir.':'Escolha uma temporada e selecione o episódio para assistir.';
 $('#series-detail-title').textContent=item.name;
 const detailMeta=[item.episodes+' episódios', (item.seasonCount||item.seasonNumbers?.length||0)+' temporadas'];
 if(item.year)detailMeta.push(String(item.year));
 if(item.rating>0)detailMeta.push('★ '+item.rating.toFixed(1)+'/10');
 if(!isNovel&&item.genres?.length)detailMeta.push(item.genres.join(' · '));
 detailMeta.push(isNovel?'Novela':(item.group||'Série'));
 $('#series-detail-meta').textContent=detailMeta.join('  •  ');
 $('#series-detail-description').textContent=item.synopsis||(isNovel?'Escolha uma temporada e selecione o capítulo para assistir.':'Escolha uma temporada e selecione o episódio para assistir.');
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
 if(!fromHistory&&history.state?.dbonline?.view==='series-detail'){history.back();return}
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
 const nav=$('#episode-navigation'),show=state.seriesDetailOpen&&state.selected?.kind==='series'&&Array.isArray(state.selected.seasons);
 nav.hidden=!show;if(!show)return;
 const episodes=state.selected.seasons.flatMap(season=>season.episodes||[]);
 const index=episodes.findIndex(item=>item===ep);
 $('#episode-prev').disabled=index<=0;$('#episode-next').disabled=index<0||index>=episodes.length-1;
 $('#episode-position').textContent=index>=0?(index+1)+' / '+episodes.length:'';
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
const PLAYER_PROXY='https://dbonline-player.serrabrkalli.workers.dev';
function proxiedMediaUrl(original){
 try{
  const source=new URL(original);
  if(source.protocol!=='http:'||source.hostname!=='dbonline.tech-cdn.top')return original;
  if(!/^\/(?:movie|series)\//.test(source.pathname))return original;
  return PLAYER_PROXY+source.pathname+source.search;
 }catch{return original}
}
function playCurrent(){
 const ep=state.selectedEpisode;if(!ep?.url)return;
 const video=$('#video'),nextKey=progressKey(state.selected,ep);
 clearPlayerStallTimer();
 if(state.activeProgressKey&&state.activeProgressKey!==nextKey)saveProgress(true);
 if(state.activeProgressKey!==nextKey)state.resumeAt=0;
 state.activeProgressKey=nextKey;state.lastProgressWrite=0;state.activeUrl=ep.url;
 $('#player-title').textContent=(state.selected?.name||'NIXPLAY')+(ep.episode?' · '+(ep.display||('Episódio '+ep.episode)):'');
 const external=$('#external-play');external.href=ep.url;external.hidden=false;
 updateEpisodeNavigation(ep);playerStatus('');
 video.pause();video.removeAttribute('src');video.load();video.src=proxiedMediaUrl(ep.url);
 if(!state.seriesDetailOpen){const route=history.state?.dbonline;if(route?.view==='detail-modal')rememberRoute(route.returnRoute||{view:'catalog',tab:state.tab},true);$('#detail-modal').classList.remove('open');$('#detail-modal').setAttribute('aria-hidden','true')}
 playerReturnFocus=state.seriesDetailOpen?document.activeElement:detailFocusReturn;
 playerHistoryRoute=history.state?.dbonline||{view:'catalog',tab:state.tab,search:clean($('#search').value)};
 $('#player-modal').classList.add('open');$('#player-modal').setAttribute('aria-hidden','false');
 $('#player-modal').querySelector('[data-player-close]')?.focus({preventScroll:true});
 const attempt=video.play();
 if(attempt&&typeof attempt.catch==='function')attempt.catch(err=>{
  const reason=err?.name==='NotAllowedError'?'O navegador bloqueou o início automático. Use os controles do vídeo ou abra externamente.':
   err?.name==='NotSupportedError'?'Este navegador não aceitou o formato ou endereço do vídeo. Tente abrir externamente.':
   'Não foi possível iniciar a reprodução. Verifique a conexão ou abra o endereço original.';
  playerStatus(reason,'error');
 });
}
function closeDetails(fromHistory=false){
 if(!fromHistory&&history.state?.dbonline?.view==='detail-modal'){history.back();return}
 state.detailLoadToken++;
 const dialog=$('#detail-modal');dialog.classList.remove('open');dialog.setAttribute('aria-hidden','true');restoreFocus(detailFocusReturn);detailFocusReturn=null
}
function closePlayer(){const v=$('#video');saveProgress(true);v.pause();clearPlayerStallTimer();v.removeAttribute('src');v.load();state.activeProgressKey=null;state.resumeAt=0;playerStatus('');renderContinue();$('#player-modal').classList.remove('open');$('#player-modal').setAttribute('aria-hidden','true');restoreFocus(playerReturnFocus);playerReturnFocus=null;playerHistoryRoute=null}
async function switchTab(key,fromHistory=false){
 if(!CONFIG[key])return;
 if(!fromHistory)rememberRoute({view:'catalog',tab:key,search:''},true);
 state.tab=key;state.selectedCategory=null;state.selectedYear='';
 document.querySelectorAll('.tab').forEach(t=>{const active=t.dataset.tab===key;t.classList.toggle('active',active);t.setAttribute('aria-pressed',String(active))});
 updateFilterVisibility(key);
 $('#search').value='';$('#category').value='';$('#year').value='';
 setLoading(true);shelf.innerHTML='';$('#category-rows').innerHTML='';$('#category').value='';
 $('#shelves-view').hidden=key==='novelas';$('#category-view').hidden=key!=='filmes'&&key!=='series';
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
let searchDebounceTimer=0,searchComposing=false;
function updateSearchResults(){
 if(searchDebounceTimer){clearTimeout(searchDebounceTimer);searchDebounceTimer=0}
 state.selectedCategory=null;$('#category').value='';state.page=1;applyFilters();
}
function scheduleSearchResults(){
 if(searchComposing)return;
 if(searchDebounceTimer)clearTimeout(searchDebounceTimer);
 searchDebounceTimer=setTimeout(()=>{searchDebounceTimer=0;state.selectedCategory=null;$('#category').value='';state.page=1;applyFilters()},140);
}
$('#search').addEventListener('compositionstart',()=>{searchComposing=true;if(searchDebounceTimer){clearTimeout(searchDebounceTimer);searchDebounceTimer=0}});
$('#search').addEventListener('compositionend',()=>{searchComposing=false;scheduleSearchResults()});
$('#search').addEventListener('input',scheduleSearchResults);
$('#search').addEventListener('keydown',event=>{if(event.key==='Enter'&&!searchComposing)updateSearchResults()});
$('#search').addEventListener('blur',()=>{if(searchDebounceTimer)updateSearchResults()});
$('#category').addEventListener('change',()=>{if(searchDebounceTimer){clearTimeout(searchDebounceTimer);searchDebounceTimer=0}if(state.tab==='filmes'||state.tab==='series'){state.selectedCategory=$('#category').value||null;state.page=1;applyFilters()}else applyFilters()});
$('#year').addEventListener('change',()=>{state.selectedYear=$('#year').value||'';state.selectedCategory=state.selectedYear?'__year__':null;$('#category').value='';state.page=1;updateFilterVisibility(state.tab);if(state.selectedYear)render();else renderShelves()});
$('#category-back').addEventListener('click',showShelves);
$('#prev').addEventListener('click',()=>{state.page--;render();$('#catalog').scrollIntoView({behavior:'smooth',block:'start'})});
$('#next').addEventListener('click',()=>{state.page++;render();$('#catalog').scrollIntoView({behavior:'smooth',block:'start'})});
$('#retry').addEventListener('click',()=>{state.loaded[state.tab]=false;switchTab(state.tab)});
$('#play-button').addEventListener('click',playCurrent);$('#episode-prev').addEventListener('click',()=>changeSeriesEpisode(-1));$('#episode-next').addEventListener('click',()=>changeSeriesEpisode(1));$('#series-back').addEventListener('click',closeSeriesDetails);document.querySelectorAll('[data-close]').forEach(b=>b.addEventListener('click',closeDetails));document.querySelectorAll('[data-player-close]').forEach(b=>b.addEventListener('click',closePlayer));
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
video.addEventListener('error',()=>{clearPlayerStallTimer();playerStatus(mediaErrorMessage(video),'error')});

window.addEventListener('popstate',async()=>{
 if($('#player-modal').classList.contains('open')){
  const route=playerHistoryRoute||history.state?.dbonline||{view:'catalog',tab:state.tab};
  closePlayer();
  try{history.pushState({...history.state,dbonline:route},'',location.href)}catch{}
  return;
 }
 state.restoringRoute=true;
 const route=history.state?.dbonline||{view:'catalog',tab:'filmes'};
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
   state.selectedYear=(tab==='filmes'||tab==='series')?(route.year||''):'';
   $('#year').value=state.selectedYear;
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
$('#external-play').addEventListener('click',()=>{if(state.activeUrl)$('#external-play').href=state.activeUrl});
$('#detail-modal').addEventListener('keydown',e=>{if(e.key==='Escape'){closeDetails();return}trapDialogFocus(e,$('#detail-modal'))});$('#player-modal').addEventListener('keydown',e=>{if(e.key==='Escape'){closePlayer();return}trapDialogFocus(e,$('#player-modal'))});
document.addEventListener('keydown',e=>{if(e.key==='/'&&!/input|textarea/i.test(document.activeElement.tagName)){e.preventDefault();$('#search').focus()}});
async function init(){
 try{await switchTab('filmes')}
 catch(e){loading.hidden=true;error.hidden=false;$('#error-message').textContent=e.message}
}
init().then(()=>rememberRoute({view:'catalog',tab:state.tab,search:''},true));
})();
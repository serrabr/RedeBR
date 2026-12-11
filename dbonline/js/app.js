(() => {
'use strict';
const SOURCE='https://raw.githubusercontent.com/serrabr/CatalogoBR/main/dbonline/';
const CONFIG={
 filmes:{folder:'FILMES',index:'filmes_index.json',label:'Filmes',kind:'movie'},
 series:{folder:'SERIES',index:'series_index.json',label:'Séries',kind:'series'},
 novelas:{folder:'SERIES',index:'seriesNovela_index.json',label:'Novelas',kind:'series'}
};
const PAGE_SIZE=30;
const state={tab:'filmes',loaded:{},items:{filmes:[],series:[],novelas:[]},filtered:[],page:1,selectedCategory:null,selected:null,selectedEpisode:null,activeUrl:null};
const $=s=>document.querySelector(s);
const shelf=$('#shelf'),loading=$('#loading'),error=$('#error'),empty=$('#empty');
function setLoading(show){loading.hidden=!show;error.hidden=true;}
const format=n=>Number(n||0).toLocaleString('pt-BR');
const clean=s=>(s||'').replace(/\s+/g,' ').trim();

const STREAMING_LOGOS=["a_e.png","action.png","agromais.png","amc.png","animal_planet.png","anime_onegai.png","apple_tv.png","arte1.png","axn.png","babytv.png","bandnews_tv.png","bandsports.png","bbc_news.png","belas_artes_a_la_carte.png","bis.png","bloomberg.png","canal_brasil.png","canal_rural.png","cartoon_network.png","cartoonito.png","cazetv.png","cinemax.png","claro_tv.png","cnn_brasil.png","cnn_international.png","combate.png","crunchyroll.png","cult.png","curta.png","dazn.png","discovery_channel.png","discovery_home_health.png","discovery_kids.png","discovery_science.png","discovery_theater.png","discovery_turbo.png","discovery_world.png","disney.png","disney_channel.png","disney_junior.png","dw.png","e_entertainment.png","encerrados_na_tv_paga_no_brasil.png","espn.png","espn_2.png","espn_3.png","espn_4.png","espn_5.png","espn_6.png","f1_tv.png","fashiontv.png","fast.png","film_arts.png","food_network.png","france_24.png","fun.png","fx.png","globonews.png","globoplay.png","gloob.png","gnt.png","hbo.png","hbo2.png","hbo_family.png","hbo_plus.png","hbo_pop.png","hbo_signature.png","hbo_xtreme.png","hgtv.png","history.png","history_2.png","hulu_internacional.png","id.png","integrado_ao_disney_no_brasil.png","jovem_pan_news.png","kick.png","kocowa.png","lg_channels_gratuito.png","lifetime.png","looke.png","max.png","megapix.png","mercado_play.png","modo_viagem.png","mtv.png","mtv_00s.png","mtv_live.png","mubi.png","multishow.png","music_box_brazil.png","national_geographic.png","nba_league_pass.png","netflix.png","nfl_game_pass.png","nick_jr.png","nickelodeon.png","nosso_futebol.png","nsports.png","off.png","oldflix.png","paramount.png","paramount_network.png","peacock.png","pipoca.png","plex.png","pluto_tv_gratuito.png","premiere.png","premium.png","prime_video.png","rai_italia.png","record_news.png","runtime.png","sabor_arte.png","samsung_tv_plus_gratuito.png","sic_noticias.png","sky.png","sony_channel.png","sony_movies.png","space.png","sportv.png","sportv_2.png","sportv_3.png","star_channel.png","studio_universal.png","tcm.png","telecine.png","terra_viva.png","tiktok_live.png","tlc.png","tnt.png","tnt_novelas.png","tnt_series.png","touch.png","trovo.png","tv5monde.png","tv_ra_tim_bum.png","twitch.png","ufc_fight_pass.png","universal_tv.png","usa_network.png","viki.png","viva.png","vivo_play.png","vix.png","warner_channel.png","woohoo.png","youtube_gaming.png","youtube_live.png","zapping.png","zoomoo_kids.png"];
function startLogoRain(){
 const layer=$('#logo-rain');if(!layer)return;
 const mobile=window.matchMedia('(max-width:720px)').matches;
 const amount=mobile?8:16;
 const shuffled=[...STREAMING_LOGOS].sort(()=>Math.random()-.5).slice(0,amount);
 const fragment=document.createDocumentFragment();
 shuffled.forEach((name,index)=>{
  const img=document.createElement('img');img.src='https://raw.githubusercontent.com/serrabr/CatalogoBR/main/logos_streaming/'+name;img.alt='';img.decoding='async';img.draggable=false;
  const size=(mobile?25:32)+Math.random()*(mobile?22:38);
  img.style.setProperty('--rain-x',(Math.random()*96)+'vw');
  img.style.setProperty('--rain-size',size.toFixed(0)+'px');
  img.style.setProperty('--rain-opacity',(0.13+Math.random()*.13).toFixed(2));
  img.style.setProperty('--rain-duration',(17+Math.random()*25).toFixed(1)+'s');
  img.style.setProperty('--rain-delay',(-Math.random()*42).toFixed(1)+'s');
  img.style.setProperty('--rain-rotate',(Math.random()*70-35).toFixed(0)+'deg');
  img.style.setProperty('--rain-drift',(Math.random()*100-50).toFixed(0)+'px');
  if(window.matchMedia('(prefers-reduced-motion:reduce)').matches)img.style.setProperty('--rain-y',(Math.random()*90)+'vh');
  fragment.append(img);
 });
 layer.replaceChildren(fragment);
}
startLogoRain();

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
 const response=await fetch(base+cfg.index,{cache:'no-cache'});if(!response.ok)throw new Error('Índice '+cfg.index+' não encontrado (HTTP '+response.status+').');
 const index=await response.json();if(!Array.isArray(index.partes)||!index.partes.length)throw new Error('O índice não contém a lista de partes.');
 return {base,index};
}
async function loadCatalog(key){
 if(state.loaded[key])return;
 const {base,index}=await getIndex(key);
 const all=[];
 const publish=()=>{
  state.items[key]=key==='filmes'?all.slice():groupEpisodes(all);
  if(state.tab===key){
   loading.hidden=true;
   refreshFilters();
   applyFilters();
  }
 };
 const readPart=async part=>{
  const res=await fetch(base+part.arquivo,{cache:'default'});
  if(!res.ok)throw new Error('Falha ao abrir '+part.arquivo+' (HTTP '+res.status+').');
  const raw=await res.text();
  let entries=await parseM3U(raw,CONFIG[key].kind);
  if(key==='filmes')entries=entries.filter(item=>!/(^|[^a-z0-9])4k([^a-z0-9]|$)/i.test(clean(item.group)));
  all.push(...entries);
 };
 // Mostra os primeiros títulos assim que a primeira parte fica pronta.
 await readPart(index.partes[0]);
 publish();
 // As demais partes são baixadas em pequenos grupos para reduzir o tempo total
 // sem abrir dezenas de conexões simultâneas.
 for(let start=1;start<index.partes.length;start+=3){
  const batch=index.partes.slice(start,start+3);
  const downloaded=await Promise.all(batch.map(async part=>{
   const res=await fetch(base+part.arquivo,{cache:'default'});
   if(!res.ok)throw new Error('Falha ao abrir '+part.arquivo+' (HTTP '+res.status+').');
   return {part,raw:await res.text()};
  }));
  for(const item of downloaded){
   let entries=await parseM3U(item.raw,CONFIG[key].kind);
   if(key==='filmes')entries=entries.filter(entry=>!/(^|[^a-z0-9])4k([^a-z0-9]|$)/i.test(clean(entry.group)));
   all.push(...entries);
  }
  publish();
 }
 state.loaded[key]=true;
}
function groupEpisodes(entries){
 const map=new Map();
 for(const ep of entries){
  const key=clean(ep.name||ep.display).toLocaleLowerCase('pt-BR');
  if(!map.has(key))map.set(key,{name:ep.name||ep.display,display:ep.name||ep.display,logo:ep.logo,group:ep.group,kind:'series',seasons:new Map(),episodes:0});
  const show=map.get(key);show.episodes++;if(!show.logo&&ep.logo)show.logo=ep.logo;
  if(!show.seasons.has(ep.season))show.seasons.set(ep.season,[]);
  show.seasons.get(ep.season).push(ep);
 }
 return [...map.values()].map(show=>({...show,seasons:[...show.seasons.entries()].sort((a,b)=>a[0]-b[0]).map(([season,episodes])=>({season,episodes:episodes.sort((a,b)=>a.episode-b.episode)}))})).sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'));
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
 const hide=key==='novelas';
 $('#category-filter').hidden=hide;
 $('#sort-filter').hidden=hide;
 if(hide){$('#category').value='';$('#sort').value='az'}
}
function refreshFilters(){
 const select=$('#category'),old=select.value;select.innerHTML='<option value="">Todas as categorias</option>';
 categoriesFor(state.tab).forEach(g=>{const o=document.createElement('option');o.value=g;o.textContent=g;select.append(o)});
 if([...select.options].some(o=>o.value===old))select.value=old;
}
function posterMarkup(item){
 const poster=document.createElement('div');poster.className='poster';
 if(item.logo){
  const img=document.createElement('img');img.src=item.logo;img.alt=item.name||'Pôster';img.loading='lazy';img.decoding='async';
  img.onerror=()=>{img.remove();if(!poster.querySelector('.poster-fallback')){const fallback=document.createElement('div');fallback.className='poster-fallback';fallback.textContent=item.name||'DBONLINE';poster.prepend(fallback)}};
  poster.append(img);
 }else{
  const fallback=document.createElement('div');fallback.className='poster-fallback';fallback.textContent=item.name||'DBONLINE';poster.append(fallback);
 }
 const badge=document.createElement('span');badge.className='poster-badge';badge.textContent=item.kind==='movie'?'FILME':'SÉRIE';poster.append(badge);
 const play=document.createElement('span');play.className='poster-play';play.setAttribute('aria-hidden','true');play.textContent='▶';poster.append(play);
 return poster;
}
function createCard(item){
 const card=document.createElement('article');card.className='media-card';card.tabIndex=0;card.setAttribute('role','button');card.setAttribute('aria-label','Abrir '+item.name);
 card.append(posterMarkup(item));
 const title=document.createElement('div');title.className='media-title';title.textContent=item.name;card.append(title);
 const sub=document.createElement('div');sub.className='media-sub';sub.textContent=item.kind==='movie'?(item.group||'Filme'):(item.episodes+' episódios · '+item.seasons.length+' temporadas');card.append(sub);
 card.addEventListener('click',()=>openDetails(item));
 card.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();openDetails(item)}});
 return card;
}
function sortItems(items){
 const sort=$('#sort').value;
 return [...items].sort((a,b)=>sort==='za'?b.name.localeCompare(a.name,'pt-BR'):a.name.localeCompare(b.name,'pt-BR'));
}
function renderShelves(){
 const rows=$('#category-rows');rows.innerHTML='';
 const term=clean($('#search').value).toLocaleLowerCase('pt-BR');
 let groups=[];
 if(term){
  const matches=sortItems(state.items[state.tab].filter(x=>x.name.toLocaleLowerCase('pt-BR').includes(term)||clean(x.group).toLocaleLowerCase('pt-BR').includes(term)));
  if(matches.length)groups.push({name:'Resultados da busca',items:matches,search:true});
 }else{
  groups=categoriesFor(state.tab).map(name=>({name,items:sortItems(state.items[state.tab].filter(x=>(clean(x.group)||'Sem categoria')===name))})).filter(g=>g.items.length);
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
  const mobilePreviewLimit=window.matchMedia('(max-width: 720px)').matches&&(state.tab==='filmes'||state.tab==='series')?6:8;
  group.items.slice(0,mobilePreviewLimit).forEach(item=>preview.append(createCard(item)));
  section.append(header,preview);rows.append(section);
 }
 $('#result-count').textContent=format(state.items[state.tab].length)+' títulos';
 if(!groups.length){const note=document.createElement('p');note.className='empty-state';note.textContent='Nenhum título encontrado nesta busca.';rows.append(note)}
 $('#empty').hidden=true;
 $('#shelves-view').hidden=false;$('#category-view').hidden=true;
 $('#pagination').hidden=true;
}
function openCategory(name){
 state.selectedCategory=name;state.page=1;
 $('#shelves-view').hidden=true;$('#category-view').hidden=false;
 $('#category').value=(name==='__all__'||name==='__search__')?'':name;
 render();
}
function showShelves(){
 state.selectedCategory=null;state.page=1;
 $('#category').value='';
 $('#category-view').hidden=true;$('#shelves-view').hidden=false;
 renderShelves();
}
function applyFilters(){
 if(state.tab==='filmes'||state.tab==='series'){
  if($('#category').value&&!state.selectedCategory)state.selectedCategory=$('#category').value;
  if(state.selectedCategory!==null)render();else renderShelves();
  return;
 }
 const query=clean($('#search').value).toLocaleLowerCase('pt-BR'),category=$('#category').value,sort=$('#sort').value;
 let list=state.items[state.tab].filter(x=>(!category||x.group===category)&&(!query||x.name.toLocaleLowerCase('pt-BR').includes(query)||clean(x.group).toLocaleLowerCase('pt-BR').includes(query)));
 list.sort((a,b)=>sort==='za'?b.name.localeCompare(a.name,'pt-BR'):a.name.localeCompare(b.name,'pt-BR'));
 state.filtered=list;state.page=1;render();
}
function render(){
 const query=clean($('#search').value).toLocaleLowerCase('pt-BR');
 const category=state.selectedCategory;
 let items=state.items[state.tab].filter(x=>{
  const categoryMatch=category===null||category==='__all__'||category==='__search__'||(clean(x.group)||'Sem categoria')===category;
  const queryMatch=!query||x.name.toLocaleLowerCase('pt-BR').includes(query)||clean(x.group).toLocaleLowerCase('pt-BR').includes(query);
  return categoryMatch&&queryMatch;
 });
 if($('#category').value&&category!=='__all__'&&category!=='__search__')items=items.filter(x=>(clean(x.group)||'Sem categoria')===$('#category').value);
 items=sortItems(items);
 state.filtered=items;
 const pages=Math.max(1,Math.ceil(items.length/PAGE_SIZE));state.page=Math.min(Math.max(1,state.page),pages);
 const start=(state.page-1)*PAGE_SIZE;
 shelf.innerHTML='';items.slice(start,start+PAGE_SIZE).forEach(item=>shelf.append(createCard(item)));
 const title=category==='__search__'?'Resultados da busca':category==='__all__'?(state.tab==='filmes'?'Todos os filmes':'Todas as séries'):(category||'Todos os títulos');
 $('#category-title').textContent=title;
 $('#category-status').textContent=format(items.length)+(state.tab==='filmes'?' filmes':' séries')+' · '+PAGE_SIZE+' por página';
 $('#category-count').textContent=format(items.length)+' títulos';
 $('#page-label').textContent='Página '+state.page+' de '+pages;
 $('#prev').disabled=state.page<=1;$('#next').disabled=state.page>=pages;
 $('#result-count').textContent=format(items.length)+' títulos';
 empty.hidden=items.length>0;
 $('#shelves-view').hidden=true;$('#category-view').hidden=false;
 $('#pagination').hidden=items.length<=PAGE_SIZE;
}
function openDetails(item){
 state.selected=item;state.selectedEpisode=null;$('#detail-title').textContent=item.name;$('#detail-type').textContent=state.tab==='filmes'?'FILME':state.tab==='series'?'SÉRIE':'NOVELA';
 $('#detail-image').src=item.logo||'';$('#detail-image').style.visibility=item.logo?'visible':'hidden';
 $('#detail-meta').textContent=item.kind==='movie'?item.group:(item.episodes+' episódios · '+item.seasons.length+' temporadas');
 $('#detail-description').textContent=item.kind==='movie'?'Selecione reproduzir para iniciar o filme.':'Escolha a temporada e o episódio que deseja assistir.';
 const picker=$('#season-picker');picker.hidden=item.kind==='movie';$('#play-button').textContent=item.kind==='movie'?'▶ Reproduzir filme':'▶ Reproduzir episódio';
 if(item.kind==='movie'){state.selectedEpisode=item;$('#play-button').disabled=false}else{
  const select=$('#season-select');select.innerHTML='';item.seasons.forEach(s=>{const o=document.createElement('option');o.value=s.season;o.textContent='Temporada '+String(s.season).padStart(2,'0');select.append(o)});
  select.onchange=()=>renderEpisodes(item,Number(select.value));renderEpisodes(item,item.seasons[0]?.season);
 }
 $('#detail-modal').classList.add('open');$('#detail-modal').setAttribute('aria-hidden','false');
}
function renderEpisodes(show,season){
 const data=show.seasons.find(s=>s.season===season);const list=$('#episode-list');list.innerHTML='';state.selectedEpisode=null;
 (data?.episodes||[]).forEach(ep=>{const b=document.createElement('button');b.className='episode';const label=document.createElement('span');label.textContent=ep.display||('Episódio '+ep.episode);const small=document.createElement('small');small.textContent='E'+String(ep.episode).padStart(2,'0');b.append(label,small);b.addEventListener('click',()=>{state.selectedEpisode=ep;list.querySelectorAll('.episode').forEach(x=>x.classList.remove('active'));b.classList.add('active');$('#play-button').disabled=false});list.append(b)});
 $('#play-button').disabled=!(data?.episodes?.length);if(data?.episodes?.length){state.selectedEpisode=data.episodes[0];list.firstElementChild?.classList.add('active')}
}
function playerStatus(message,type='info'){
 const box=$('#player-status');if(!box)return;
 box.textContent=message;box.className='player-status'+(type==='error'?' is-error':type==='success'?' is-success':'');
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
 const video=$('#video');
 state.activeUrl=ep.url;
 $('#player-title').textContent=(state.selected?.name||'DBONLINE')+(ep.episode?' · '+ep.display:'');
 const external=$('#external-play');
 external.href=ep.url;
 external.hidden=false;
 playerStatus('Conectando ao servidor de vídeo… Se não iniciar, use “Abrir externamente”.');
 video.pause();video.removeAttribute('src');video.load();
 video.src=proxiedMediaUrl(ep.url);
 $('#detail-modal').classList.remove('open');$('#detail-modal').setAttribute('aria-hidden','true');
 $('#player-modal').classList.add('open');$('#player-modal').setAttribute('aria-hidden','false');
 const attempt=video.play();
 if(attempt&&typeof attempt.catch==='function')attempt.catch(err=>{
  const reason=err?.name==='NotAllowedError'?'O navegador bloqueou o início automático. Pressione Reproduzir no próprio vídeo ou abra externamente.':
   err?.name==='NotSupportedError'?'Este navegador não aceitou o formato/endereço do vídeo. Use “Abrir externamente”.':
   'O navegador não conseguiu iniciar o vídeo. Use “Abrir externamente”.';
  playerStatus(reason,'error');
 });
}
function closeDetails(){ $('#detail-modal').classList.remove('open');$('#detail-modal').setAttribute('aria-hidden','true') }
function closePlayer(){const v=$('#video');v.pause();v.removeAttribute('src');v.load();$('#player-modal').classList.remove('open');$('#player-modal').setAttribute('aria-hidden','true')}
async function switchTab(key){
 if(!CONFIG[key])return;
 state.tab=key;state.selectedCategory=null;
 document.querySelectorAll('.tab').forEach(t=>t.classList.toggle('active',t.dataset.tab===key));
 updateFilterVisibility(key);
 $('#search').value='';$('#category').value='';
 setLoading(true);shelf.innerHTML='';$('#category-rows').innerHTML='';$('#category').value='';
 $('#shelves-view').hidden=key==='novelas';$('#category-view').hidden=key!=='novelas';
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
$('#search').addEventListener('input',()=>{if(state.selectedCategory==='__search__')state.selectedCategory=null;applyFilters()});$('#category').addEventListener('change',()=>{if(state.tab==='filmes'||state.tab==='series'){state.selectedCategory=$('#category').value||null;state.page=1;applyFilters()}else applyFilters()});$('#sort').addEventListener('change',applyFilters);
$('#category-back').addEventListener('click',showShelves);
$('#prev').addEventListener('click',()=>{state.page--;render();$('#catalog').scrollIntoView({behavior:'smooth',block:'start'})});
$('#next').addEventListener('click',()=>{state.page++;render();$('#catalog').scrollIntoView({behavior:'smooth',block:'start'})});
$('#retry').addEventListener('click',()=>{state.loaded[state.tab]=false;switchTab(state.tab)});
$('#play-button').addEventListener('click',playCurrent);document.querySelectorAll('[data-close]').forEach(b=>b.addEventListener('click',closeDetails));document.querySelectorAll('[data-player-close]').forEach(b=>b.addEventListener('click',closePlayer));
const video=$('#video');
video.addEventListener('playing',()=>playerStatus('Reprodução iniciada.','success'));
video.addEventListener('loadedmetadata',()=>playerStatus('Vídeo carregado. Preparando reprodução…'));
video.addEventListener('waiting',()=>playerStatus('Aguardando dados do servidor…'));
video.addEventListener('stalled',()=>playerStatus('A transferência foi interrompida. Se continuar, abra externamente.','error'));
video.addEventListener('error',()=>playerStatus(mediaErrorMessage(video),'error'));
video.addEventListener('abort',()=>{if(state.activeUrl)playerStatus('Carregamento interrompido.','error')});
$('#external-play').addEventListener('click',()=>{if(state.activeUrl)$('#external-play').href=state.activeUrl});
$('#detail-modal').addEventListener('keydown',e=>{if(e.key==='Escape')closeDetails()});$('#player-modal').addEventListener('keydown',e=>{if(e.key==='Escape')closePlayer()});
document.addEventListener('keydown',e=>{if(e.key==='/'&&!/input|textarea/i.test(document.activeElement.tagName)){e.preventDefault();$('#search').focus()}});
async function init(){
 try{await switchTab('filmes')}
 catch(e){loading.hidden=true;error.hidden=false;$('#error-message').textContent=e.message}
}
init();
})();
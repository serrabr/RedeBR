(() => {
'use strict';
const SOURCE='https://raw.githubusercontent.com/serrabr/CatalogoBR/main/dbonline/';
const CONFIG={
 filmes:{folder:'FILMES',index:'filmes_index.json',label:'Filmes',kind:'movie'},
 series:{folder:'SERIES',index:'series_index.json',label:'Séries',kind:'series'},
 novelas:{folder:'SERIES',index:'seriesNovela_index.json',label:'Novelas',kind:'series'}
};
const PAGE_SIZE=30;
const state={tab:'filmes',loaded:{},items:{filmes:[],series:[],novelas:[]},filtered:[],page:1,selected:null,selectedEpisode:null,activeUrl:null};
const $=s=>document.querySelector(s);
const shelf=$('#shelf'),loading=$('#loading'),error=$('#error'),empty=$('#empty');
const format=n=>Number(n||0).toLocaleString('pt-BR');
const clean=s=>(s||'').replace(/\s+/g,' ').trim();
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
  const entries=await parseM3U(raw,CONFIG[key].kind);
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
   const entries=await parseM3U(item.raw,CONFIG[key].kind);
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
function setLoading(show){loading.hidden=!show;error.hidden=true;}
function categoriesFor(key){const groups=new Set(state.items[key].map(x=>clean(x.group)).filter(Boolean));return [...groups].sort((a,b)=>a.localeCompare(b,'pt-BR'))}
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
function applyFilters(){
 const query=clean($('#search').value).toLocaleLowerCase('pt-BR'),category=$('#category').value,sort=$('#sort').value;
 let list=state.items[state.tab].filter(x=>(!category||x.group===category)&&(!query||x.name.toLocaleLowerCase('pt-BR').includes(query)||clean(x.group).toLocaleLowerCase('pt-BR').includes(query)));
 list.sort((a,b)=>sort==='za'?b.name.localeCompare(a.name,'pt-BR'):a.name.localeCompare(b.name,'pt-BR'));
 state.filtered=list;state.page=1;render();
}
function posterMarkup(item){
 const wrap=document.createElement('div');wrap.className='poster';
 const img=document.createElement('img');img.loading='lazy';img.alt='';img.src=item.logo||'';img.onerror=()=>{img.remove();const f=document.createElement('div');f.className='poster-fallback';f.textContent=item.name.slice(0,54);wrap.append(f)};
 if(!item.logo){const f=document.createElement('div');f.className='poster-fallback';f.textContent=item.name.slice(0,54);wrap.append(f)}else wrap.append(img);
 const badge=document.createElement('span');badge.className='poster-badge';badge.textContent=item.kind==='movie'?'FILME':(state.tab==='novelas'?'NOVELA':'SÉRIE');wrap.append(badge);
 const play=document.createElement('span');play.className='poster-play';play.textContent='▶';wrap.append(play);return wrap;
}
function render(){
 shelf.innerHTML='';const start=(state.page-1)*PAGE_SIZE,items=state.filtered.slice(start,start+PAGE_SIZE);
 items.forEach((item,index)=>{
  const card=document.createElement('article');card.className='media-card';card.style.animationDelay=(index%PAGE_SIZE*12)+'ms';card.tabIndex=0;card.setAttribute('role','button');card.setAttribute('aria-label','Abrir '+item.name);
  card.append(posterMarkup(item));const title=document.createElement('div');title.className='media-title';title.textContent=item.name;card.append(title);
  const sub=document.createElement('div');sub.className='media-sub';sub.textContent=item.kind==='movie'?item.group:(item.episodes+' episódios · '+item.seasons.length+' temporadas');card.append(sub);
  card.addEventListener('click',()=>openDetails(item));card.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();openDetails(item)}});
  shelf.append(card);
 });
 const pages=Math.max(1,Math.ceil(state.filtered.length/PAGE_SIZE));$('#page-label').textContent='Página '+state.page+' de '+pages;$('#prev').disabled=state.page<=1;$('#next').disabled=state.page>=pages;
 $('#result-count').textContent=format(state.filtered.length)+' títulos';empty.hidden=state.filtered.length>0;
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
 state.tab=key;
 document.querySelectorAll('.tab').forEach(t=>t.classList.toggle('active',t.dataset.tab===key));
 updateFilterVisibility(key);
 $('#search').value='';$('#category').value='';
 setLoading(true);shelf.innerHTML='';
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
$('#search').addEventListener('input',applyFilters);$('#category').addEventListener('change',applyFilters);$('#sort').addEventListener('change',applyFilters);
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
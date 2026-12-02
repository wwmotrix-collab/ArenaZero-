import { firebaseConfig } from './firebase-config.js';
import { playerProgress } from './player-progression.js';
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js';
import { getAuth, onAuthStateChanged, RecaptchaVerifier, signInWithPhoneNumber, signOut } from 'https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/10.12.5/firebase-functions.js';
import { getFirestore, collection, doc, addDoc, getDoc, getDocs, setDoc, updateDoc, query, where, orderBy, limit, serverTimestamp } from 'https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js';

const $ = (id) => document.getElementById(id);
const cleanPhone = (v = '') => String(v).replace(/\D/g, '').slice(-11);
const makeToken = () => Math.random().toString(36).slice(2, 8).toUpperCase() + Date.now().toString(36).slice(-4).toUpperCase();
const hasFirebase = firebaseConfig?.projectId && !String(firebaseConfig.projectId).includes('COLE_');
const app = hasFirebase ? initializeApp(firebaseConfig) : null;
const db = hasFirebase ? getFirestore(app) : null;
const auth = hasFirebase ? getAuth(app) : null;
let arenaRecaptcha = null;
let arenaConfirmation = null;
let registerRecaptcha = null;
let registerConfirmation = null;
let pendingArenaRegistration = null;
let playerRecaptcha = null;
let playerConfirmation = null;
let pendingPlayerJoin = null;
let state = { arena: null, arenas: [], matches: [], players: [] };
let currentMatchId = null;
let currentMatch = null;
let lastJoinedPlayer = null;
let teamChoice = 'auto';
let resultMatchId = null;

function toast(msg){const b=$('toast'); if(!b) return; b.textContent=msg; b.classList.remove('hidden'); clearTimeout(toast.timer); toast.timer=setTimeout(()=>b.classList.add('hidden'),3000)}
function requireDb(){ if(!hasFirebase){showConfigAlert(); toast('Configure o Firebase para usar o modo real.'); return false;} return true; }
function showConfigAlert(){const el=$('config-alert'); if(el){el.textContent='Firebase ainda não configurado. Preencha js/firebase-config.js para ativar o modo real.'; el.classList.remove('hidden')}}
function refPath(name){return collection(db,name)}
function docData(snap){return snap.exists()?{id:snap.id,...snap.data()}:null}
function nowIso(){return new Date().toISOString()}
function datePart(date){const[y,m,d]=String(date||'').split('-');return y&&m&&d?`${d}/${m}`:'--'}
function formatDate(date,time){if(!date&&!time)return'Data a confirmar';const[y,m,d]=String(date||'').split('-');const br=y&&m&&d?`${d}/${m}/${y}`:date;return`${br||'Data'}${time?` às ${time}`:''}`}
function normalizeName(n=''){return n.trim().replace(/\s+/g,' ')}
function initials(name=''){return(normalizeName(name).split(/\s+/).map(p=>p[0]).join('').slice(0,2)||'P').toUpperCase()}
function sportEmoji(name=''){const n=String(name).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();if(n.includes('basquete')||n.includes('basket'))return'🏀';if(n.includes('padel')||n.includes('tenis')||n.includes('tennis')||n.includes('beach tenis')||n.includes('beachtennis')||n.includes('beach tennis'))return'🎾';if(n.includes('futevolei')||n.includes('futvolei')||n.includes('futebol')||n.includes('society')||n.includes('futsal')||n.includes('fut '))return'⚽';if(n.includes('volei')||n.includes('volley')||n==='beach')return'🏐';return'⚔️'}
function requiredPlayers(s){const base=Number(s?.playersPerTeam||0)*Number(s?.teams||0);return Math.max(base+Math.ceil(base*(Number(s?.reservePercent||0)/100)),base,0)}
function startersRequired(s){return Number(s?.playersPerTeam||0)*Number(s?.teams||0)}
function arenaSports(arena=state.arena){return arena?.sports||[]}
function arenaCourts(arena=state.arena){return arena?.courts||[]}
function findSport(match=currentMatch){return arenaSports(match?.arena).find(s=>s.id===match?.sportId)||match?.sport||null}
function findCourt(match=currentMatch){return arenaCourts(match?.arena).find(c=>c.id===match?.courtId)||match?.court||null}
function inviteUrl(match){const url=new URL(location.href);url.search='';url.hash=`partida=${match.token}`;return url.toString()}
function mapUrl(arena,court){return`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${arena?.name||'Arena'} ${court?.name||''}`.trim())}`}
function shareText(match){const sport=findSport(match),court=findCourt(match),arena=match.arena||state.arena;return`⚔️ Convocação Arena Zerø\n\n━━━━━━━━━━━━━━━━━━━━\n\n🎮 ${sport?.name||'Partida'}\n🏟️ ${arena?.name||'Arena'}\n📍 ${court?.name||'Quadra'}\n📅 ${formatDate(match.date,match.time)}\n👥 ${(match.players||[]).length}/${match.required||0} confirmados\n\nEntre e confirme presença:\n\n👉 ${inviteUrl(match)}\n\n📍 Acesse o mapa:\n${mapUrl(arena,court)}\n\nArena Zerø — O lobby começa aqui`}
function whatsAppLink(text,phone=''){const target=cleanPhone(phone)?`55${cleanPhone(phone)}`:'';return`https://wa.me/${target}?text=${encodeURIComponent(text)}`}
function sessionArenaId(){return sessionStorage.getItem('arenaZeroArenaId')}
function setSessionArena(id){id?sessionStorage.setItem('arenaZeroArenaId',id):sessionStorage.removeItem('arenaZeroArenaId')}
function setTabs(active){document.querySelectorAll('.tab-btn').forEach(btn=>btn.classList.toggle('active',btn.dataset.tab===active));$('tab-arena')?.classList.toggle('hidden',active!=='arena');$('tab-player')?.classList.toggle('hidden',active!=='player')}

async function showScreen(name){document.querySelectorAll('.screen').forEach(s=>s.classList.add('hidden'));$(`screen-${name}`)?.classList.remove('hidden');if(name==='arena-dashboard')await renderDashboard();if(name==='settings')renderSettings();if(name==='create-match')renderCreateMatch();if(name==='ranking')await renderRanking();if(name==='invite'){gotoInviteStep('lobby');await renderInvite()}window.scrollTo({top:0,behavior:'smooth'})}
async function fetchArena(id){if(!id||!requireDb())return null;return docData(await getDoc(doc(db,'arenas',id)))}
async function loadArenaSession(){const id=sessionArenaId(); if(id) state.arena=await fetchArena(id); return state.arena}
async function registerArena(){
 if(!requireDb())return;
 const name=normalizeName($('reg-arena-name')?.value||'');
 const phone=cleanPhone($('reg-arena-phone')?.value||'');
 if(!name||phone.length<10)return toast('Informe o nome da arena e WhatsApp com DDD.');
 try{
  auth.languageCode='pt-BR';
  if(!registerRecaptcha)registerRecaptcha=new RecaptchaVerifier(auth,'register-arena-recaptcha',{size:'normal'});
  registerConfirmation=await signInWithPhoneNumber(auth,'+55'+phone,registerRecaptcha);
  pendingArenaRegistration={name,phone};
  $('register-arena-otp-area')?.classList.remove('hidden');
  toast('Código enviado. Confirme o SMS para criar a arena.');
 }catch(error){
  registerRecaptcha?.clear();registerRecaptcha=null;
  toast(error?.message||'Não foi possível enviar o SMS.');
 }
}
async function confirmArenaRegistration(){
 if(!registerConfirmation||!pendingArenaRegistration)return toast('Solicite primeiro o código por SMS.');
 const code=String($('register-arena-otp')?.value||'').replace(/\D/g,'');
 if(code.length!==6)return toast('Informe o código de 6 dígitos.');
 try{
  await registerConfirmation.confirm(code);
  const register= httpsCallable(getFunctions(app,'southamerica-east1'),'registerArena');
  await register(pendingArenaRegistration);
  const getOwnedArena=httpsCallable(getFunctions(app,'southamerica-east1'),'getOwnedArena');
  state.arena=(await getOwnedArena({})).data;
  setSessionArena(state.arena.id);
  pendingArenaRegistration=null;registerConfirmation=null;
  toast('Arena criada com acesso verificado.');
  showScreen('settings');
 }catch(error){
  await signOut(auth).catch(()=>{});
  toast(error?.message||'Não foi possível criar a arena.');
 }
}
async function loginArena(){
 if(!requireDb())return;
 const phone=cleanPhone($('arena-phone').value);
 if(phone.length<10)return toast('Informe o WhatsApp com DDD.');
 try{
  auth.languageCode='pt-BR';
  if(!arenaRecaptcha)arenaRecaptcha=new RecaptchaVerifier(auth,'arena-recaptcha',{size:'normal'});
  arenaConfirmation=await signInWithPhoneNumber(auth,'+55'+phone,arenaRecaptcha);
  $('arena-otp-area')?.classList.remove('hidden');
  toast('Código enviado por SMS. Digite os 6 números recebidos.');
 }catch(error){
  arenaRecaptcha?.clear();arenaRecaptcha=null;
  toast(error?.message||'Não foi possível enviar o SMS.');
 }
}
async function confirmArenaCode(){
 if(!arenaConfirmation)return toast('Solicite primeiro o código por SMS.');
 const code=String($('arena-otp')?.value||'').replace(/\D/g,'');
 if(code.length!==6)return toast('Informe o código de 6 dígitos.');
 try{
  const credential=await arenaConfirmation.confirm(code);
  const functions=getFunctions(app,'southamerica-east1');
  const claimArenaOwnership=httpsCallable(functions,'claimArenaOwnership');
  const getOwnedArena=httpsCallable(functions,'getOwnedArena');
  const legacyPassword=$('arena-password')?.value||'';
  try{await claimArenaOwnership({legacyPassword});}
  catch(error){
   if(!String(error?.code||'').includes('already-exists'))throw error;
  }
  const response=await getOwnedArena({});
  state.arena=response.data;
  if(!state.arena?.id)throw new Error('A conta autenticada ainda não possui uma arena vinculada.');
  setSessionArena(state.arena.id);
  arenaConfirmation=null;
  toast('Acesso seguro confirmado.');
  showScreen('arena-dashboard');
 }catch(error){
  await signOut(auth).catch(()=>{});
  toast(error?.message||'Não foi possível confirmar o acesso à arena.');
 }
}
function logout(){
 state.arena=null;setSessionArena(null);arenaConfirmation=null;
 if(auth)signOut(auth).catch(()=>{});
 showScreen('login');
}
async function saveArenaPatch(patch){if(!state.arena)return;state.arena={...state.arena,...patch,updatedAt:nowIso()};await updateDoc(doc(db,'arenas',state.arena.id),{...patch,updatedAt:nowIso()})}
function escapeHtml(value=''){return String(value).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]))}
function arenaSpaces(arena=state.arena){return Array.isArray(arena?.spaces)?arena.spaces:[]}
function arenaProducts(arena=state.arena){return Array.isArray(arena?.products)?arena.products:[]}
function renderSettings(){
 const arena=state.arena;if(!arena)return showScreen('login');
 $('courts-list').innerHTML=arenaCourts().length?'':'<div class="chip"><p>Nenhuma quadra cadastrada.</p></div>';
 arenaCourts().forEach(c=>$('courts-list').insertAdjacentHTML('beforeend',`<div class="chip"><h4>${escapeHtml(c.name)}</h4></div>`));
 $('sports-list').innerHTML=arenaSports().length?'':'<div class="chip"><p>Nenhum esporte cadastrado.</p></div>';
 arenaSports().forEach(s=>$('sports-list').insertAdjacentHTML('beforeend',`<div class="chip"><h4>${escapeHtml(s.name)}</h4><p>${s.playersPerTeam} por time · ${s.teams} times · ${requiredPlayers(s)} vagas · ${s.duration} min</p></div>`));
 const spaces=$('spaces-list');if(spaces){spaces.innerHTML=arenaSpaces().length?'':'<div class="chip"><p>Nenhum espaço adicional cadastrado.</p></div>';arenaSpaces().forEach(s=>spaces.insertAdjacentHTML('beforeend',`<div class="chip"><h4>${escapeHtml(s.name)}</h4><p>${escapeHtml(s.type||'Espaço')} · ${s.capacity?escapeHtml(s.capacity)+' pessoas':'capacidade não informada'} · ${s.active===false?'Inativo':'Ativo'}</p></div>`))}
 const products=$('products-list');if(products){products.innerHTML=arenaProducts().length?'':'<div class="chip"><p>Nenhum produto ou serviço cadastrado.</p></div>';arenaProducts().forEach(p=>products.insertAdjacentHTML('beforeend',`<div class="chip"><h4>${escapeHtml(p.name)}</h4><p>${escapeHtml(p.category||'Produto')} · R$ ${(Number(p.priceCents||0)/100).toFixed(2).replace('.',',')} · ${p.active===false?'Indisponível':'Disponível'}</p></div>`))}
}
async function addSpace(){
 if(!requireDb()||!state.arena)return;
 const name=normalizeName($('space-name')?.value||''),type=$('space-type')?.value||'outro',capacity=Math.max(0,Number($('space-capacity')?.value||0));
 if(!name)return toast('Informe o nome do espaço.');
 const space={id:makeToken(),name,type,capacity:capacity||null,active:true,createdAt:nowIso(),updatedAt:nowIso()};
 await saveArenaPatch({spaces:[...arenaSpaces(),space]});
 $('space-name').value='';$('space-capacity').value='';renderSettings();toast('Espaço cadastrado.');
}
async function addProduct(){
 if(!requireDb()||!state.arena)return;
 const name=normalizeName($('product-name')?.value||''),category=$('product-category')?.value||'outro',price=Number($('product-price')?.value||0);
 if(!name||!Number.isFinite(price)||price<0)return toast('Informe nome e preço válido.');
 const product={id:makeToken(),name,category,priceCents:Math.round(price*100),currency:'BRL',active:true,createdAt:nowIso(),updatedAt:nowIso()};
 await saveArenaPatch({products:[...arenaProducts(),product]});
 $('product-name').value='';$('product-price').value='';renderSettings();toast('Produto/serviço cadastrado.');
}
async function addCourt(){if(!requireDb())return;const name=normalizeName($('court-name').value);if(!state.arena||!name)return toast('Informe o nome da quadra.');await saveArenaPatch({courts:[...arenaCourts(),{id:makeToken(),name}]});$('court-name').value='';renderSettings();toast('Quadra adicionada.')}
async function addSport(){if(!requireDb())return;const name=normalizeName($('sport-name').value);const sport={id:makeToken(),name,playersPerTeam:Number($('sport-ppt').value||0),teams:Number($('sport-teams').value||0),reservePercent:Number($('sport-reserve').value||0),duration:Number($('sport-duration').value||0)};if(!name||sport.playersPerTeam<1||sport.teams<1)return toast('Preencha esporte, players/time e times.');await saveArenaPatch({sports:[...arenaSports(),sport]});$('sport-name').value='';renderSettings();toast('Esporte adicionado.')}
function showCreateMatch(){if(!state.arena)return showScreen('login');if(!arenaCourts().length||!arenaSports().length)return toast('Cadastre pelo menos uma quadra e um esporte antes.');showScreen('create-match')}
function renderCreateMatch(){if(!state.arena)return showScreen('login');$('match-court').innerHTML=arenaCourts().map(c=>`<option value="${c.id}">${c.name}</option>`).join('');$('match-sport').innerHTML='<option value="">Selecione</option>'+arenaSports().map(s=>`<option value="${s.id}">${s.name}</option>`).join('');previewCapacity()}
function previewCapacity(){const sport=arenaSports().find(s=>s.id===$('match-sport')?.value);$('capacity-preview').textContent=sport?`${requiredPlayers(sport)} vagas totais: ${sport.playersPerTeam} jogadores/time, ${sport.teams} times e ${sport.reservePercent}% de reservas.`:'Selecione esporte para calcular vagas.'}
async function getOrCreatePlayer(name,phone){const normalizedPhone=cleanPhone(phone),playerName=normalizeName(name);const snap=await getDocs(query(refPath('players'),where('phone','==',normalizedPhone),limit(1)));if(!snap.empty){const p={id:snap.docs[0].id,...snap.docs[0].data()};if(playerName&&p.name!==playerName)await updateDoc(doc(db,'players',p.id),{name:playerName,updatedAt:nowIso()});return {...p,name:playerName||p.name}}const base={name:playerName,phone:normalizedPhone,xp:0,mmr:1000,matches:0,wins:0,draws:0,losses:0,bestPlayerCount:0,statsBySport:{},createdAt:nowIso(),updatedAt:nowIso()};const ref=await addDoc(refPath('players'),base);return{id:ref.id,...base}}
function assignTeam(match,sport,choice='auto'){const req=startersRequired(sport),ppt=Number(sport?.playersPerTeam||Math.ceil(req/2)||1),players=match.players||[];const c1=players.filter(p=>p.team==='team1').length,c2=players.filter(p=>p.team==='team2').length;if(choice==='team1'&&c1<ppt)return'team1';if(choice==='team2'&&c2<ppt)return'team2';if(choice==='auto'){if(c1<=c2&&c1<ppt)return'team1';if(c2<ppt)return'team2'}return'reserve'}
async function createMatch(){if(!requireDb())return;const sport=arenaSports().find(s=>s.id===$('match-sport').value),court=arenaCourts().find(c=>c.id===$('match-court').value);if(!state.arena||!sport||!court)return toast('Selecione quadra e esporte.');if(!$('match-date').value||!$('match-time').value)return toast('Selecione data e horário.');const captainName=normalizeName($('match-captain-name').value),captainPhone=cleanPhone($('match-captain-phone').value);if(!captainName||captainPhone.length<10)return toast('Informe nome e WhatsApp do capitão.');const player=await getOrCreatePlayer(captainName,captainPhone);const match={token:makeToken(),arenaId:state.arena.id,arena:{id:state.arena.id,name:state.arena.name,phone:state.arena.phone,courts:arenaCourts(),sports:arenaSports()},sportId:sport.id,sport,courtId:court.id,court,date:$('match-date').value,time:$('match-time').value,captainName,captainPhone,required:requiredPlayers(sport),status:'aberta',players:[{id:makeToken(),playerId:player.id,name:player.name,phone:player.phone,role:'capitao',team:'team1',xp:player.xp||0,mmr:player.mmr||1000,joinedAt:nowIso(),xpEarned:0,mmrDelta:0}],createdAt:nowIso(),updatedAt:nowIso()};const ref=await addDoc(refPath('matches'),match);toast('Reserva criada. Abrindo WhatsApp do capitão.');window.open(whatsAppLink(shareText({id:ref.id,...match}),captainPhone),'_blank');showScreen('arena-dashboard')}
async function hydrateMatch(snapOrData){const match=snapOrData.id?{...snapOrData}:{id:snapOrData.ref.id,...snapOrData.data()};if(!match.arena&&match.arenaId)match.arena=await fetchArena(match.arenaId);return match}
async function loadArenaMatches(){if(!state.arena||!requireDb())return[];const snap=await getDocs(query(refPath('matches'),where('arenaId','==',state.arena.id),orderBy('createdAt','desc')));state.matches=await Promise.all(snap.docs.map(d=>hydrateMatch({id:d.id,...d.data()})));return state.matches}
async function renderDashboard(){if(!state.arena)await loadArenaSession();if(!state.arena)return showScreen('login');$('arena-name-display').textContent=state.arena.name||'Arena';$('arena-phone-display').textContent=state.arena.phone?`WhatsApp: ${state.arena.phone}`:'';const matches=await loadArenaMatches();$('metric-open').textContent=matches.filter(m=>m.status!=='finalizada').length;$('metric-courts').textContent=arenaCourts().length;$('metric-sports').textContent=arenaSports().length;const list=$('matches-list');list.innerHTML='';if(!matches.length){list.innerHTML='<div class="chip"><h4>Nenhuma reserva ainda</h4><p>Crie uma partida para gerar o convite do capitão.</p></div>';return}matches.forEach(m=>{const sport=findSport(m),court=findCourt(m);const card=document.createElement('div');card.className='match-card';card.innerHTML=`<h4>${escapeHtml(sport?.name||'Partida')} · ${escapeHtml(formatDate(m.date,m.time))}</h4><p>${escapeHtml(court?.name||'Quadra')} · ${(m.players||[]).length}/${m.required} confirmados · Status: ${escapeHtml(m.status||'aberta')}</p><div class="actions dashboard-actions"><button data-open="${m.token}">Abrir lobby</button><button data-share="${m.id}">WhatsApp</button><button data-result="${m.id}">Resultado</button></div>`;list.appendChild(card)});list.querySelectorAll('[data-open]').forEach(b=>b.onclick=()=>openMatchFromToken(b.dataset.open));list.querySelectorAll('[data-share]').forEach(b=>b.onclick=()=>{const m=state.matches.find(x=>x.id===b.dataset.share);window.open(whatsAppLink(shareText(m),m.captainPhone),'_blank')});list.querySelectorAll('[data-result]').forEach(b=>b.onclick=()=>openResult(b.dataset.result))}
async function findMatch(token=''){if(!requireDb())return null;const clean=String(token||'').trim().replace(/^.*partida=/,'').replace(/^.*token=/,'').replace(/^#/,'');let snap=await getDocs(query(refPath('matches'),where('token','==',clean),limit(1)));if(snap.empty){const docSnap=await getDoc(doc(db,'matches',clean));if(docSnap.exists())return hydrateMatch({id:docSnap.id,...docSnap.data()});return null}return hydrateMatch({id:snap.docs[0].id,...snap.docs[0].data()})}
async function openMatchFromToken(tokenInput){const match=await findMatch(tokenInput||$('player-token').value);if(!match)return toast('Convocação não encontrada. Confira o token/link.');currentMatchId=match.id;currentMatch=match;showScreen('invite')}
async function currentInvite(){if(currentMatchId){currentMatch=await hydrateMatch({id:currentMatchId,...(await getDoc(doc(db,'matches',currentMatchId))).data()})}return currentMatch}
function selectTeam(team){teamChoice=team;['auto','team1','team2'].forEach(t=>$(`choice-${t}`)?.classList.toggle('active',t===team))}
function gotoInviteStep(step){['lobby','entry','done'].forEach(n=>{$(`invite-step-${n}`)?.classList.toggle('hidden',n!==step);$(`invite-nav-${n}`)?.classList.toggle('on',n===step)});if(step==='lobby')renderInvite();if(step==='entry')renderEntry();if(step==='done')renderConfirmed();window.scrollTo({top:0,behavior:'smooth'})}
async function renderInvite(){const match=await currentInvite();if(!match)return showScreen('login');const sport=findSport(match),court=findCourt(match),arena=match.arena;const req=startersRequired(sport)||match.required,total=match.required,confirmed=(match.players||[]).length,pct=total?Math.min(Math.round(confirmed/total*100),100):0,ready=confirmed>=req,emoji=sportEmoji(sport?.name);$('invite-chip').textContent=`${sport?.name||'Partida'} · Convocação`;$('invite-emoji').textContent=emoji;$('invite-sport').textContent=sport?.name||'Partida';$('invite-arena').textContent=`${arena?.name||'Arena'} · ${court?.name||'Quadra'}`;$('invite-date').textContent=`${formatDate(match.date,match.time)} · ${sport?.duration||'--'} MIN`;$('hud-date').textContent=datePart(match.date);$('hud-time').textContent=match.time||'--';$('hud-court').textContent=(court?.name||'Quadra').replace(/^Quadra\s*/i,'')||'A';$('hud-duration').textContent=`${sport?.duration||'--'} min`;$('invite-map-label').textContent=`${arena?.name||'Arena'} · Ver no mapa`;$('counter-focal').classList.toggle('green-mode',ready);$('cf-dot').className=ready?'green':'amber';$('invite-status').textContent=ready?(confirmed>=total?'Lobby completo':'Partida formada'):(confirmed?'Partida em formação':'Aguardando jogadores');$('invite-count').textContent=confirmed;$('invite-required').textContent=req;$('invite-lacking').textContent=ready?`${confirmed}/${total} no lobby`:`${Math.max(req-confirmed,0)} vagas para formar a partida`;$('prog-label').textContent=ready?(confirmed>=total?'Lobby completo':'Partida formada · reservas abertas'):`Faltam ${Math.max(req-confirmed,0)} jogador${Math.max(req-confirmed,0)===1?'':'es'}`;$('prog-pct').textContent=`${pct}%`;$('invite-progress').style.width=`${pct}%`;$('prog-goal').style.left=`${total?Math.round(req/total*100):0}%`;$('btn-open-entry').className=`btn-cta ${confirmed>=total?'locked-cta':'active-cta'}`;$('btn-open-entry').innerHTML=confirmed>=total?'🔒 Lobby completo':'⚡ Entrar na partida';renderSlots(match,sport,total,req,Math.max(total-req,0),'mini-slots','team1-slots','team2-slots','reserve-slots','team1-count','team2-count')}
function renderSlots(match,sport,total,req,reserveTotal,miniId,t1Id,t2Id,reserveId,t1CountId,t2CountId){const ppt=Number(sport?.playersPerTeam||Math.ceil(req/2)||1),players=match.players||[],t1=players.filter(p=>p.team==='team1'),t2=players.filter(p=>p.team==='team2'),res=players.filter(p=>p.team==='reserve');const mini=$(miniId);if(mini){let h='';for(let i=0;i<ppt;i++)h+=`<i class="ms ${i<t1.length?'t1':'open'}"></i>`;for(let i=0;i<ppt;i++)h+=`<i class="ms ${i<t2.length?'t2':'open'}"></i>`;for(let i=0;i<reserveTotal;i++)h+=`<i class="ms ${i<res.length?'rs':'open'}"></i>`;mini.innerHTML=h}const slot=(p,team,idx)=>p?`<div class="slot-card sc-${team}"><div class="avatar">${initials(p.name)}</div><div><b>${escapeHtml(p.name||'Player')}${p.role==='capitao'?' ⭐':''}</b><span>${p.role==='capitao'?'CAPITÃO · ':''}${playerProgress(p.xp||0).title} · XP ${p.xp||0} · MMR ${Math.round(p.mmr||1000)}</span></div><em>#${idx+1}</em></div>`:`<div class="slot-card empty"><i>+</i><span>Aguardando</span><em>#${idx+1}</em></div>`;if($(t1Id)){let h='';for(let i=0;i<ppt;i++)h+=slot(t1[i],'t1',i);$(t1Id).innerHTML=h}if($(t2Id)){let h='';for(let i=0;i<ppt;i++)h+=slot(t2[i],'t2',i);$(t2Id).innerHTML=h}if($(t1CountId))$(t1CountId).textContent=`${t1.length}/${ppt}`;if($(t2CountId))$(t2CountId).textContent=`${t2.length}/${ppt}`;if($(reserveId)){let h='';if(!reserveTotal)h='<div class="reserve-empty">Sem reservas neste esporte</div>';else for(let i=0;i<reserveTotal;i++)h+=res[i]?`<div class="res-row filled"><b>${i+1}</b><span>${res[i].name}</span><em>Reserva</em></div>`:`<div class="res-row"><b>${i+1}</b><span>Vaga disponível</span></div>`;$(reserveId).innerHTML=h}}
async function renderEntry(){const match=await currentInvite();if(!match)return;const sport=findSport(match),arena=match.arena,emoji=sportEmoji(sport?.name);$('entry-eye').textContent=`${sport?.name||'Partida'} · ${arena?.name||'Arena'}`;$('entry-emoji').textContent=emoji;$('entry-sport').textContent=sport?.name||'Partida';$('entry-meta').textContent=`${formatDate(match.date,match.time)} · ${arena?.name||'Arena'}`;selectTeam(teamChoice);checkJoinForm()}
function checkJoinForm(){const ok=($('join-name')?.value.trim().length||0)>=2&&cleanPhone($('join-phone')?.value||'').length>=10;if($('btn-confirm-join'))$('btn-confirm-join').disabled=!ok}
async function joinMatch(){
 const match=await currentInvite();
 if(!match)return toast('Abra uma convocação primeiro.');
 const name=normalizeName($('join-name')?.value||''),phone=cleanPhone($('join-phone')?.value||'');
 if(!name||phone.length<10)return toast('Informe seu nome e WhatsApp.');
 if((match.players||[]).length>=match.required)return toast('O lobby já está completo.');
 try{
  auth.languageCode='pt-BR';
  if(!playerRecaptcha)playerRecaptcha=new RecaptchaVerifier(auth,'player-recaptcha',{size:'normal'});
  playerConfirmation=await signInWithPhoneNumber(auth,'+55'+phone,playerRecaptcha);
  pendingPlayerJoin={name,matchId:match.id,phone};
  $('player-otp-area')?.classList.remove('hidden');
  toast('Código enviado por SMS. Confirme para validar sua presença.');
 }catch(error){
  playerRecaptcha?.clear();playerRecaptcha=null;
  toast(error?.message||'Não foi possível enviar o SMS.');
 }
}
async function confirmJoinMatch(){
 if(!playerConfirmation||!pendingPlayerJoin)return toast('Solicite primeiro o código por SMS.');
 const code=String($('player-otp')?.value||'').replace(/\D/g,'');
 if(code.length!==6)return toast('Informe o código de 6 dígitos.');
 try{
  await playerConfirmation.confirm(code);
  const join=httpsCallable(getFunctions(app,'southamerica-east1'),'joinMatchAsPlayer');
  const response=await join({matchId:pendingPlayerJoin.matchId,displayName:pendingPlayerJoin.name,preferredTeam:teamChoice});
  lastJoinedPlayer=response.data.entry;
  sessionStorage.setItem(`arenaZeroPlayerTeam:${currentMatch.token}`,response.data.team);
  sessionStorage.setItem(`arenaZeroPlayerId:${currentMatch.token}`,response.data.playerId);
  const identity=httpsCallable(getFunctions(app,'southamerica-east1'),'claimPlayerIdentity');
  await identity({playerId:response.data.playerId,displayName:pendingPlayerJoin.name,publicOptIn:false,category:'unspecified'}).catch(()=>{});
  playerConfirmation=null;pendingPlayerJoin=null;
  currentMatch=await currentInvite();
  $('join-name').value='';$('join-phone').value='';
  $('player-otp-area')?.classList.add('hidden');
  checkJoinForm();
  toast('Presença confirmada. XP e histórico vinculados ao seu perfil.');
  gotoInviteStep('done');
 }catch(error){
  const code=error?.code||'';
  if(code.includes('already-exists'))toast('Este telefone já está confirmado nesta partida.');
  else if(code.includes('resource-exhausted'))toast('O lobby já está completo.');
  else toast(error?.message||'Não foi possível confirmar presença.');
 }
}
async function renderConfirmed(){const match=await currentInvite();if(!match)return;const sport=findSport(match),arena=match.arena,p=lastJoinedPlayer||match.players?.[match.players.length-1],team=p?.team==='team1'?'TIME 1':p?.team==='team2'?'TIME 2':'RESERVA',isReserve=p?.team==='reserve';$('confirmed-tag').textContent=team;$('confirmed-title').textContent=isReserve?'Em espera':'Vaga garantida';$('confirmed-sub').textContent=isReserve?'Você entrou como reserva e sobe se alguém sair.':`Você entrou para o ${team}.`;$('confirmed-event-name').textContent=`${sportEmoji(sport?.name)} ${sport?.name||'Partida'}`;$('confirmed-event-meta').textContent=`${formatDate(match.date,match.time)} · ${arena?.name||'Arena'}`;const pct=Math.min(Math.round((match.players.length/Math.max(match.required,1))*100),100);$('done-progress').style.width=`${pct}%`;$('done-prog-label').textContent=`${match.players.length}/${match.required} confirmados`;$('done-prog-pct').textContent=`${pct}%`;renderSlots(match,sport,match.required,startersRequired(sport),Math.max(match.required-startersRequired(sport),0),'done-mini-slots')}
function openMap(){const m=currentMatch;if(!m)return;window.open(mapUrl(m.arena,findCourt(m)),'_blank')}
async function shareCurrentMatch(){const m=await currentInvite();if(!m)return toast('Abra uma convocação primeiro.');const text=shareText(m);if(navigator.share){try{await navigator.share({text});return}catch(_){}}window.open(whatsAppLink(text),'_blank')}
function showRanking(){showScreen('ranking')}
async function renderRanking(){if(!requireDb())return;if(!state.arena)await loadArenaSession();const sel=$('ranking-sport');if(sel&&sel.options.length<=1)arenaSports().forEach(s=>sel.insertAdjacentHTML('beforeend',`<option value="${s.id}">${s.name}</option>`));const snap=await getDocs(query(refPath('players'),orderBy('xp','desc'),limit(50)));const filter=sel?.value||'all';let players=snap.docs.map(d=>({id:d.id,...d.data()}));if(filter!=='all')players=players.filter(p=>p.statsBySport?.[filter]?.matches);$('ranking-list').innerHTML=players.length?'':'<div class="chip"><p>Ninguém pontuou ainda.</p></div>';players.forEach((p,i)=>{const st=filter==='all'?p:p.statsBySport?.[filter]||p;const xp=Number(st.xp||p.xp||0),level=playerProgress(xp);$('ranking-list').insertAdjacentHTML('beforeend',`<div class="rank-card"><strong>#${i+1}</strong><div><b>${escapeHtml(p.name||'Player')}</b><span>${level.title} · Nível ${level.level} · XP ${xp} · MMR ${Math.round(st.mmr||p.mmr||1000)} · ${st.matches||p.matches||0} partidas · ${st.wins||p.wins||0}V/${st.draws||p.draws||0}E/${st.losses||p.losses||0}D</span><div class="player-xp-track"><i style="width:${level.progressPercent}%"></i></div><small class="player-xp-next">${level.xpToNext?`${level.xpToNext} XP para ${level.nextTitle}`:'Nível máximo alcançado'}</small></div></div>`)})}
async function openResult(id){resultMatchId=id;const snap=await getDoc(doc(db,'matches',id));if(!snap.exists())return toast('Partida não encontrada.');currentMatch=await hydrateMatch({id:snap.id,...snap.data()});const sport=findSport(currentMatch),court=findCourt(currentMatch);$('result-match-info').textContent=`${sport?.name||'Partida'} · ${court?.name||'Quadra'} · ${formatDate(currentMatch.date,currentMatch.time)} · ${(currentMatch.players||[]).length}/${currentMatch.required}`;$('result-best-player').innerHTML='<option value="">Sem destaque</option>'+(currentMatch.players||[]).filter(p=>p.team==='team1'||p.team==='team2').map(p=>`<option value="${escapeHtml(p.playerId)}">${escapeHtml(p.name)} · ${escapeHtml(p.team)}</option>`).join('');$('result-preview').innerHTML='';showScreen('result')}
async function antiAbuseFactor(match){const sportId=match.sportId,date=match.date,ids=(match.players||[]).map(p=>p.playerId);const snap=await getDocs(query(refPath('matches'),where('sportId','==',sportId),where('date','==',date),where('status','==','finalizada')));let repeats=0;snap.docs.forEach(d=>{const other=d.data();const oids=(other.players||[]).map(p=>p.playerId);const overlap=ids.filter(id=>oids.includes(id)).length/Math.max(ids.length,1);if(overlap>=0.7)repeats++});if(repeats>=2)return .2;if(repeats>=1)return .5;return 1}
function expected(a,b){return 1/(1+Math.pow(10,(b-a)/400))}
async function saveResult(){
 if(!requireDb()||!resultMatchId)return;
 const button=document.querySelector('#screen-result button[onclick*="saveResult"]');
 if(button){button.disabled=true;button.textContent='Processando resultado…'}
 try{
  const team1Score=Number($('result-team1').value||0),team2Score=Number($('result-team2').value||0);
  if(!Number.isSafeInteger(team1Score)||!Number.isSafeInteger(team2Score)||team1Score<0||team2Score<0||team1Score>99||team2Score>99){
   toast('Informe placares inteiros entre 0 e 99.');return;
  }
  const functions=getFunctions(app,'southamerica-east1');
  const submitMatchResult=httpsCallable(functions,'submitMatchResult');
  const response=await submitMatchResult({
   matchId:resultMatchId,
   team1Score,
   team2Score,
   bestPlayerId:$('result-best-player').value||null
  });
  const data=response.data||{};
  $('result-preview').innerHTML=`<div class="chip"><h4>Resultado registrado no servidor</h4><p>Time 1 ${data.team1Score} x ${data.team2Score} Time 2 · ${data.playersUpdated||0} jogadores atualizados · XP e MMR processados uma única vez.</p></div>`;
  toast('Resultado validado. XP e MMR atualizados.');
  await renderDashboard();
 }catch(error){
  const code=error?.code||'';
  if(code.includes('already-exists'))toast('Esta partida já teve o resultado processado.');
  else if(code.includes('permission-denied'))toast('Somente a arena autenticada responsável pode registrar o resultado.');
  else toast(error?.message||'Não foi possível processar o resultado.');
 }finally{
  if(button){button.disabled=false;button.textContent='Salvar resultado, XP e MMR'}
 }
}
async function initDeepLink(){if(!requireDb())return false;const hash=decodeURIComponent(location.hash||''),params=new URLSearchParams(location.search),token=params.get('partida')||params.get('token')||(hash.includes('partida=')?hash.split('partida=')[1]:'');if(token){const m=await findMatch(token);if(m){currentMatchId=m.id;currentMatch=m;showScreen('invite');return true}}return false}
async function init(){if(!hasFirebase){showConfigAlert();showScreen('login');return}document.querySelectorAll('.tab-btn').forEach(btn=>btn.addEventListener('click',()=>setTabs(btn.dataset.tab)));const restoredUser=await new Promise(resolve=>{let unsubscribe=()=>{};unsubscribe=onAuthStateChanged(auth,user=>{unsubscribe();resolve(user)},()=>resolve(null))});if(restoredUser){try{const getOwnedArena=httpsCallable(getFunctions(app,'southamerica-east1'),'getOwnedArena');state.arena=(await getOwnedArena({})).data}catch{state.arena=null}}if(!(await initDeepLink()))showScreen(state.arena?'arena-dashboard':'login')}
window.ArenaApp={showScreen,registerArena,confirmArenaRegistration,loginArena,confirmArenaCode,logout,addCourt,addSport,addSpace,addProduct,showCreateMatch,previewCapacity,createMatch,openMatchFromToken,joinMatch,confirmJoinMatch,shareCurrentMatch,gotoInviteStep,checkJoinForm,openMap,selectTeam,showRanking,renderRanking,saveResult};
init();
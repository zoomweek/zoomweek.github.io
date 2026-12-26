import { initAcademic } from './academic.js?v=20261226-6';
import { setupRoles, isAdmin, canTeach, emailKey, claimFaculty } from './roles.js?v=20261226-6';
import { sharedPath, mergeLegacy, lifecycle, makeLink } from './shared-board.js?v=20261226-6';
import { canManage, relationLabel, validID } from './faculty.js?v=20261226-6';
const firebaseConfig = {
  apiKey: "AIzaSyAVrDgtkpYNmJ5zAN6VdYtOetcaLQkLr34",
  authDomain: "taskly-d8533.firebaseapp.com",
  databaseURL: "https://taskly-d8533-default-rtdb.firebaseio.com",
  projectId: "taskly-d8533",
  storageBucket: "taskly-d8533.firebasestorage.app",
  messagingSenderId: "1084022505552",
  appId: "1:1084022505552:web:48d3e3d7c6562ffe4dd155"
};
const $=id=>document.getElementById(id), board=window.zoomBoard;
const gate=$('authGate'), login=$('googleLogin'), message=$('authMessage');
const status=$('syncStatus'), retry=$('syncRetry'), resolve=$('syncResolve');
let readOnly=false, sharedMode=false, sharedProfile=null;
let auth, sdk, current, epoch=0, unsubscribe=null, deferred=undefined, base=null, pending=null, writing=false, ready=false, conflict=false, connected=false;
function say(text,state=''){status.textContent=text;status.dataset.state=state}
function lock(on){gate.hidden=!on;for(const el of [document.querySelector('header'),$('syncBar'),$('shell'),$('exportMenu')])el.inert=on}
function showGate(text,canLogin=false,canExit=false){lock(true);message.textContent=text;login.disabled=!canLogin;login.hidden=canExit;$('gateLogout').hidden=!canExit}
function record(v){if(v===null)return null;if(!v||!Number.isInteger(v.rev)||v.rev<1||typeof v.payload!=='string')throw Error('Registro inválido');let parsed=JSON.parse(v.payload);if(!board.validate(parsed))throw Error('Quadro inválido');return {rev:v.rev,payload:v.payload,parsed}}
function same(a,b){return (a?.rev||0)===(b?.rev||0)&&(a?.payload||null)===(b?.payload||null)}
function applyRemote(r,animate=true){base=r;deferred=undefined;board.replace(r?JSON.parse(r.payload):sharedProfile?mergeLegacy(null,sharedProfile,board.initial):board.initial(),animate)}
function refreshStatus(){retry.hidden=true;resolve.hidden=true;if(conflict){resolve.hidden=false;say('Conflito de edição · alterações locais ainda não enviadas','error');return}if(!ready)return;if(readOnly){say('Histórico compartilhado · somente leitura','ok');return}if(pending||writing){say(connected?'Sincronizando…':'Sem conexão · alterações pendentes','warn');return}say(connected?'Sincronizado com sua conta':'Sem conexão',''+(connected?'ok':'warn'))}
function receive(r){
  if(!ready){applyRemote(r,false);ready=true;lock(false);refreshStatus();return}
  if(same(r,base))return;
  if(writing){deferred=r;return}
  if(conflict||pending){deferred=r;conflict=true;refreshStatus();return}
  if(board.busy()){deferred=r;say('Atualização recebida · será aplicada ao fechar a edição','warn');return}
  applyRemote(r);refreshStatus()
}
function applyDeferred(){if(!ready||writing||pending||conflict||board.busy()||deferred===undefined)return;applyRemote(deferred);refreshStatus()}
async function flush(){
  if(readOnly||!ready||writing||conflict||!pending||!connected||!current)return;
  const token=epoch, target=current, payload=pending, expected=base;writing=true;refreshStatus();
  try {
    // A server-side transaction checks the last version we actually saw.
    const result=await sdk.runTransaction(target,raw=>{
      const observed=raw?{rev:raw.rev,payload:raw.payload}:null;
      if(!same(observed,expected))return;
      return {rev:(expected?.rev||0)+1,payload};
    },{applyLocally:false});
    if(epoch!==token)return;
    if(!result.committed){deferred=record(result.snapshot.val());conflict=true;refreshStatus();return}
    base=record(result.snapshot.val());if(pending===payload)pending=null;
    if(deferred!==undefined&&same(deferred,base))deferred=undefined;
  }catch(e){if(epoch!==token)return;console.error('ZoomWeek sync:',e);say('Falha ao sincronizar · dados ainda não enviados','error');retry.hidden=false;return}
  finally{if(epoch===token)writing=false}
  if(epoch!==token)return;
  if(conflict){refreshStatus();return}
  if(deferred!==undefined){if(pending){conflict=true;refreshStatus();return}applyDeferred()}
  refreshStatus();if(pending)void flush()
}
window.zoomSync={save(value){
  if(!ready||readOnly)return;if(sharedProfile&&base?.parsed?.legacyTasks){value.legacyTasks=[...new Set([...(value.legacyTasks||[]),...base.parsed.legacyTasks])]}pending=JSON.stringify(value);if(deferred!==undefined&&!same(deferred,base)&&!writing)conflict=true;refreshStatus();if(!conflict)void flush()
},applyDeferred};
retry.onclick=()=>{retry.hidden=true;void flush()};
resolve.onclick=()=>{
  if(!confirm('Baixar um backup das alterações locais e carregar a versão atual do Firebase?'))return;
  board.export();pending=null;conflict=false;applyRemote(deferred===undefined?base:deferred,false);refreshStatus()
};
async function logout(){if(pending||writing||conflict){if(!confirm('Há alterações ainda não sincronizadas. Baixar um backup e sair?'))return;board.export()}await sdk.signOut(auth)}
$('signOutBtn').onclick=()=>logout().catch(e=>say(e.message,'error'));$('gateLogout').onclick=()=>logout().catch(e=>message.textContent=e.message);
window.addEventListener('beforeunload',e=>{if(pending||writing||conflict){e.preventDefault();e.returnValue=''}});
try{
  const root='https://www.gstatic.com/firebasejs/13.4.0/';
  const [appMod,authMod,dbMod]=await Promise.all([import(root+'firebase-app.js'),import(root+'firebase-auth.js'),import(root+'firebase-database.js')]);
  sdk={...authMod,...dbMod};
  const app=appMod.initializeApp(firebaseConfig),database=dbMod.getDatabase(app);
  auth=authMod.getAuth(app);
  const academic=initAcademic({sdk,database,auth});
  let activeUser=null;
  const roles=setupRoles({sdk,database,auth},role=>{academic.attach(activeUser,role,sharedMode&&sharedProfile?.email!==activeUser?.email);if(sharedMode&&sharedProfile?.email!==activeUser?.email)$('adminView').hidden=true});
  login.onclick=async()=>{login.disabled=true;message.textContent='Abrindo login Google…';try{const provider=new authMod.GoogleAuthProvider();provider.setCustomParameters({prompt:'select_account'});await authMod.signInWithPopup(auth,provider)}catch(e){message.textContent=e.code==='auth/unauthorized-domain'?'Domínio não autorizado. Adicione zoomweek.github.io ao Firebase Authentication.':'Não foi possível entrar. Tente novamente.';login.disabled=false}};
  dbMod.onValue(dbMod.ref(database,'.info/connected'),snap=>{connected=snap.val()===true;refreshStatus();if(connected&&pending&&!writing&&!conflict)void flush()});
  authMod.onAuthStateChanged(auth,async user=>{
    epoch++;unsubscribe?.();unsubscribe=null;ready=false;current=null;writing=false;conflict=false;base=null;pending=null;deferred=undefined;readOnly=false;sharedProfile=null;sharedMode=false;activeUser=user;
    delete document.body.dataset.sharedReadonly;for(const id of ['board','sidebar','themeBtn','importBtn','renameBoard','newList'])$(id).inert=false;$('workspaceNotice').hidden=true;board.close();board.replace(board.initial(),false);
    if(!user){roles.attach(null);showGate('Entre com sua conta Google para acessar seu quadro.',true);return}
    showGate('Carregando seu quadro…',false,true);
    const token=epoch, params=new URLSearchParams(location.search);let owner=params.get('mentor'),id=params.get('student');
    const explicitBoard=params.get('workspace')==='orientation';
    let chosen=null,studentLinks=[];
    // Verify faculty invitation before loading an explicitly shared professor workspace.
    const invited=await claimFaculty(sdk,database,user);
    let manual=false;try{manual=(await dbMod.get(dbMod.ref(database,'roles/'+user.uid))).val()==='professor'}catch{}
    const teacher=isAdmin(user)||invited||manual;
    if(epoch!==token)return;
    if(user.emailVerified){
      const candidates=new Map();if(validID(owner)&&validID(id))candidates.set(owner+'/'+id,[owner,id]);
      try{const idx=(await dbMod.get(dbMod.ref(database,'studentIndex/'+emailKey(user.email)))).val();for(const [o,items] of Object.entries(idx?.links||{}))for(const i of Object.keys(items||{}))if(validID(o)&&validID(i))candidates.set(o+'/'+i,[o,i])}catch{}
      const found=await Promise.all([...candidates.values()].map(async ([o,i])=>{try{const p=(await dbMod.get(dbMod.ref(database,'mentorships/'+o+'/'+i))).val();return p?.name&&p.email===user.email?{owner:o,id:i,p}:null}catch{return null}}));
      studentLinks=found.filter(Boolean);
      // Explicit student link always wins, even when it is historical. Teachers default to their own board.
      chosen=studentLinks.find(x=>x.owner===owner&&x.id===id)||(!explicitBoard&&!teacher&&!params.has('mentor')?(studentLinks.find(x=>lifecycle(x.p)==='active')||studentLinks[0]):null);
      if(chosen){owner=chosen.owner;id=chosen.id}
    }
    if(epoch!==token)return;
    let path='users/'+user.uid+'/board';
    if((explicitBoard||chosen)&&/^[A-Za-z0-9_-]{1,128}$/.test(owner||'')&&/^[A-Za-z0-9_-]{1,128}$/.test(id||'')){
     try{
      const p=(await dbMod.get(dbMod.ref(database,'mentorships/'+owner+'/'+id))).val();
      if(!p?.name)throw Error('Orientação indisponível');
      if(epoch!==token)return;
      sharedMode=true;sharedProfile=p;path=sharedPath(owner,id);const manager=teacher&&canManage(user,owner,p);readOnly=!manager&&lifecycle(p)!=='active';
      const notice=$('workspaceNotice');notice.hidden=false;notice.textContent='Quadro compartilhado · '+p.name+(readOnly?' · Histórico somente para consulta':' · Visível ao estudante e aos professores deste vínculo')+' · ';
      const back=document.createElement('a');back.href=makeLink(owner,id);back.textContent='Voltar à orientação';const personal=document.createElement('a');personal.href=location.pathname;personal.textContent='Meu quadro pessoal';if(manager)notice.append(back,document.createTextNode(' · '),personal);else {
       notice.append(document.createTextNode('As atividades são visíveis aos professores deste vínculo.'));
       if(studentLinks.length>1){
         const picker=document.createElement('select');picker.setAttribute('aria-label','Alternar vínculo acadêmico');picker.style.width='auto';
         for(const x of studentLinks){const option=document.createElement('option');option.value=makeLink(x.owner,x.id,true);option.textContent=relationLabel({...x.p,lifecycle:lifecycle(x.p)});option.selected=x.owner===owner&&x.id===id;picker.append(option)}
         picker.onchange=()=>{if((pending||writing||conflict)&&!confirm('Há alterações pendentes. Trocar de vínculo mesmo assim?')){picker.value=makeLink(owner,id,true);return}location.href=picker.value};notice.append(document.createTextNode(' · '),picker);
       }
      }
      if(readOnly){document.body.dataset.sharedReadonly='true';for(const id of ['board','sidebar','themeBtn','importBtn','renameBoard','newList'])$(id).inert=true;}
      // One canonical board; import historical tasks once, preserving IDs, without overwriting concurrent edits.
      if(!readOnly)await dbMod.runTransaction(dbMod.ref(database,path),raw=>{
       const old=record(raw),merged=mergeLegacy(old?.parsed,p,board.initial);
       if(old&&JSON.stringify(merged)===old.payload)return;
       return {rev:(old?.rev||0)+1,payload:JSON.stringify(merged)};
      },{applyLocally:false});
     }catch(e){
      if(epoch!==token)return;console.warn('Quadro de orientação:',e);
      if(chosen||explicitBoard){roles.attach(user);showGate('Não foi possível carregar seu Kanban de orientação. Recarregue a página ou confira a conta utilizada.',false,true);return}
      sharedMode=false;sharedProfile=null;readOnly=false;delete document.body.dataset.sharedReadonly;path='users/'+user.uid+'/board';
      const notice=$('workspaceNotice');notice.hidden=false;notice.textContent='Não foi possível abrir o quadro compartilhado com '+user.email+'. Você está no seu quadro pessoal.';
     }
    }
    if(epoch!==token)return;
    roles.attach(user);$('agendaView').hidden=sharedMode&&sharedProfile?.email!==user.email;
    current=dbMod.ref(database,path);
    unsubscribe=dbMod.onValue(current,snap=>{if(epoch!==token)return;try{receive(record(snap.val()))}catch(e){showGate('O quadro salvo está em formato incompatível. Nenhum dado foi modificado.',false,true)}},e=>{if(epoch!==token)return;showGate('Acesso ao banco negado. Confira as regras do Realtime Database.',false,true);console.error(e)});
  });
}catch(e){showGate('Não foi possível conectar ao Firebase. Confira sua conexão e recarregue a página.');console.error(e)}

import { initAcademic } from './academic.js?v=20261226-3';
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
let auth, sdk, current, epoch=0, unsubscribe=null, deferred=undefined, base=null, pending=null, writing=false, ready=false, conflict=false, connected=false;
function say(text,state=''){status.textContent=text;status.dataset.state=state}
function lock(on){gate.hidden=!on;for(const el of [document.querySelector('header'),$('syncBar'),$('shell'),$('exportMenu')])el.inert=on}
function showGate(text,canLogin=false,canExit=false){lock(true);message.textContent=text;login.disabled=!canLogin;login.hidden=canExit;$('gateLogout').hidden=!canExit}
function record(v){if(v===null)return null;if(!v||!Number.isInteger(v.rev)||v.rev<1||typeof v.payload!=='string')throw Error('Registro inválido');let parsed=JSON.parse(v.payload);if(!board.validate(parsed))throw Error('Quadro inválido');return {rev:v.rev,payload:v.payload,parsed}}
function same(a,b){return (a?.rev||0)===(b?.rev||0)&&(a?.payload||null)===(b?.payload||null)}
function applyRemote(r,animate=true){base=r;deferred=undefined;board.replace(r?JSON.parse(r.payload):board.initial(),animate)}
function refreshStatus(){retry.hidden=true;resolve.hidden=true;if(conflict){resolve.hidden=false;say('Conflito de edição · alterações locais ainda não enviadas','error');return}if(!ready)return;if(pending||writing){say(connected?'Sincronizando…':'Sem conexão · alterações pendentes','warn');return}say(connected?'Sincronizado com sua conta':'Sem conexão',''+(connected?'ok':'warn'))}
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
  if(!ready||writing||conflict||!pending||!connected||!current)return;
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
  if(!ready)return;pending=JSON.stringify(value);if(deferred!==undefined&&!same(deferred,base)&&!writing)conflict=true;refreshStatus();if(!conflict)void flush()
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
  login.onclick=async()=>{login.disabled=true;message.textContent='Abrindo login Google…';try{await authMod.signInWithPopup(auth,new authMod.GoogleAuthProvider())}catch(e){message.textContent=e.code==='auth/unauthorized-domain'?'Domínio não autorizado. Adicione zoomweek.github.io ao Firebase Authentication.':'Não foi possível entrar. Tente novamente.';login.disabled=false}};
  dbMod.onValue(dbMod.ref(database,'.info/connected'),snap=>{connected=snap.val()===true;refreshStatus();if(connected&&pending&&!writing&&!conflict)void flush()});
  authMod.onAuthStateChanged(auth,user=>{
    academic.attach(user);
    epoch++;unsubscribe?.();unsubscribe=null;current=null;ready=false;writing=false;conflict=false;base=null;pending=null;deferred=undefined;board.close();board.replace(board.initial(),false);
    if(!user){showGate('Entre com sua conta Google para acessar seu quadro.',true);return}
    showGate('Carregando seu quadro…',false,true);
    const token=epoch;current=dbMod.ref(database,'users/'+user.uid+'/board');
    unsubscribe=dbMod.onValue(current,snap=>{if(epoch!==token)return;try{receive(record(snap.val()))}catch(e){showGate('O quadro salvo está em formato incompatível. Nenhum dado foi modificado.',false,true)}},e=>{if(epoch!==token)return;showGate('Acesso ao banco negado. Confira as regras do Realtime Database.',false,true);console.error(e)});
  });
}catch(e){showGate('Não foi possível conectar ao Firebase. Confira sua conexão e recarregue a página.');console.error(e)}

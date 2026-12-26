export const ADMIN='silvioquincozes@unipampa.edu.br';
export const isAdmin=u=>u?.emailVerified===true&&u.email===ADMIN;
export const emailKey=email=>encodeURIComponent(String(email||'').trim().toLowerCase()).replace(/\./g,',');
export const roleOf=(u,role)=>isAdmin(u)?'admin':role==='professor'?'professor':'user';
// Claim an invitation only after Google verifies the exact invited address.
export async function claimFaculty(sdk,database,u){
 if(!u?.emailVerified)return false;
 const key=emailKey(u.email);
 try{
   const v=(await sdk.get(sdk.ref(database,'facultyInvites/'+key))).val();
   if(v?.active!==true||v.email!==u.email)return false;
   await sdk.set(sdk.ref(database,'facultyClaims/'+u.uid),{key});
   return true;
 }catch{return false}
}
export const canTeach=r=>r==='admin'||r==='professor';
export function setupRoles({sdk,database,auth},onRole){
 const $=id=>document.getElementById(id),ref=p=>sdk.ref(database,p);
 let user=null,role='user',unsub=null,usersOff=null,rolesOff=null,invitesOff=null,inviteOff=null,users={},roles={},invites={},version=0;
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 function render(){
  if(!isAdmin(user))return;
  const page=$('academicPage');
  if(document.body.dataset.module!=='admin')return;
  const rows=Object.entries(users).sort((a,b)=>(b[1].lastAccess||0)-(a[1].lastAccess||0));
  page.innerHTML='<div class="academic-page"><div class="ac-top"><h1>Administração de usuários</h1><button class="secondary" id="inviteFaculty">+ Convidar professor</button></div><div class="ac-panel"><p>Os papéis determinam quem pode gerenciar orientações. Usuários sem orientação têm quadro pessoal; alunos vinculados usam o quadro compartilhado com o orientador.</p><p class="muted small">Último acesso registrado no ZoomWeek; contas antigas aparecem após entrar nesta versão.</p></div><div class="ac-panel"><h3>Convites de professores</h3>'+Object.entries(invites).map(([key,v])=>'<div class="row"><span>'+esc(v.email)+'</span><span class="ac-tag">'+(v.active?'Autorizado':'Revogado')+'</span><button class="secondary" data-invite-key="'+esc(key)+'">'+(v.active?'Revogar':'Reativar')+'</button></div>').join('')+'</div>'+rows.map(([id,p])=>'<article class="ac-panel"><div class="ac-top"><div><b>'+esc(p.name||p.email)+'</b><p class="muted">'+esc(p.email)+'</p><small>Último acesso: '+(p.lastAccess?new Date(p.lastAccess).toLocaleString('pt-BR'):'Não registrado')+'</small></div>'+(p.email===ADMIN?'<span class="ac-tag">Administrador</span>':'<label>Papel <select data-role-uid="'+esc(id)+'"><option value="user" '+(roles[id]!=='professor'&&!invites[emailKey(p.email)]?.active?'selected':'')+'>Usuário / aluno</option><option value="professor" '+(roles[id]==='professor'||invites[emailKey(p.email)]?.active?'selected':'')+'>Professor</option></select></label>')+'</div></article>').join('')+'</div>';
  $('inviteFaculty').onclick=()=>window.zoomAcademic?.inviteFaculty();
  page.querySelectorAll('[data-invite-key]').forEach(el=>el.onclick=async()=>{const key=el.dataset.inviteKey,v=invites[key];if(v.active&&!confirm('Revogar o convite de '+v.email+'? O papel concedido manualmente, se existir, permanece.'))return;try{await sdk.update(ref('facultyInvites/'+key),{active:!v.active})}catch(err){alert(err.message)}});
  page.querySelectorAll('[data-role-uid]').forEach(el=>el.onchange=async()=>{const id=el.dataset.roleUid,v=el.value;el.disabled=true;try{await sdk.set(ref('roles/'+id),v);const k=emailKey(users[id]?.email);if(v==='user'&&invites[k]?.active)await sdk.update(ref('facultyInvites/'+k),{active:false})}catch(err){alert('Não foi possível alterar o papel. '+err.message);render()}finally{el.disabled=false}});
 }
 function stopAdmin(){usersOff?.();rolesOff?.();invitesOff?.();inviteOff?.();usersOff=rolesOff=invitesOff=inviteOff=null;users={};roles={};invites={}}
 function attach(u){
  const seq=++version;unsub?.();stopAdmin();user=u;role='user';$('adminView').hidden=true;
  if(!u){onRole('user');return}
  const admin=isAdmin(u);$('adminView').hidden=!admin;
  if(u.emailVerified) sdk.set(ref('accounts/'+u.uid),{email:u.email,name:u.displayName||'',lastAccess:sdk.serverTimestamp()}).catch(console.warn);
  let manual=null,invited=false;const apply=()=>{if(seq!==version)return;const next=roleOf(u,manual==='professor'||invited?'professor':null);if(next!==role||admin){role=next;onRole(role)}};
  if(admin){apply();usersOff=sdk.onValue(ref('accounts'),s=>{users=s.val()||{};render()});rolesOff=sdk.onValue(ref('roles'),s=>{roles=s.val()||{};render()});invitesOff=sdk.onValue(ref('facultyInvites'),s=>{invites=s.val()||{};render()},()=>{})}
  else {onRole('user');unsub=sdk.onValue(ref('roles/'+u.uid),s=>{manual=s.val();apply()},()=>{manual=null;apply()});
    if(u.emailVerified)inviteOff=sdk.onValue(ref('facultyInvites/'+emailKey(u.email)),async s=>{
      const v=s.val();invited=false;
      if(v?.email===u.email&&v.active===true)invited=await claimFaculty(sdk,database,u);
      if(seq===version)apply();
    },()=>{invited=false;apply()});
  }
 }
 $('adminView').onclick=()=>{if(isAdmin(user)){window.zoomAcademic?.showAdmin();render()}};
 return {attach,getRole:()=>role};
}

export const ADMIN='silvioquincozes@unipampa.edu.br';
export const isAdmin=u=>u?.emailVerified===true&&u.email===ADMIN;
export const emailKey=email=>encodeURIComponent(String(email||'').trim().toLowerCase()).replace(/\./g,',');
export const roleOf=(u,role)=>isAdmin(u)?'admin':role==='professor'?'professor':'user';
export const canTeach=r=>r==='admin'||r==='professor';
export function setupRoles({sdk,database,auth},onRole){
 const $=id=>document.getElementById(id),ref=p=>sdk.ref(database,p);
 let user=null,role='user',unsub=null,usersOff=null,rolesOff=null,users={},roles={},version=0;
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 function render(){
  if(!isAdmin(user))return;
  const page=$('academicPage');
  if(document.body.dataset.module!=='admin')return;
  const rows=Object.entries(users).sort((a,b)=>(b[1].lastAccess||0)-(a[1].lastAccess||0));
  page.innerHTML='<div class="academic-page"><div class="ac-top"><h1>Administração de usuários</h1></div><div class="ac-panel"><p>Os papéis determinam quem pode gerenciar orientações. Usuários sem orientação têm quadro pessoal; alunos vinculados usam o quadro compartilhado com o orientador.</p><p class="muted small">Último acesso registrado no ZoomWeek; contas antigas aparecem após entrar nesta versão.</p></div>'+rows.map(([id,p])=>'<article class="ac-panel"><div class="ac-top"><div><b>'+esc(p.name||p.email)+'</b><p class="muted">'+esc(p.email)+'</p><small>Último acesso: '+(p.lastAccess?new Date(p.lastAccess).toLocaleString('pt-BR'):'Não registrado')+'</small></div>'+(p.email===ADMIN?'<span class="ac-tag">Administrador</span>':'<label>Papel <select data-role-uid="'+esc(id)+'"><option value="user" '+(roles[id]!=='professor'?'selected':'')+'>Usuário / aluno</option><option value="professor" '+(roles[id]==='professor'?'selected':'')+'>Professor</option></select></label>')+'</div></article>').join('')+'</div>';
  page.querySelectorAll('[data-role-uid]').forEach(el=>el.onchange=async()=>{const id=el.dataset.roleUid,v=el.value;el.disabled=true;try{await sdk.set(ref('roles/'+id),v)}catch(err){alert('Não foi possível alterar o papel. '+err.message);render()}finally{el.disabled=false}});
 }
 function stopAdmin(){usersOff?.();rolesOff?.();usersOff=rolesOff=null;users={};roles={}}
 function attach(u){
  const seq=++version;unsub?.();stopAdmin();user=u;role='user';$('adminView').hidden=true;
  if(!u){onRole('user');return}
  const admin=isAdmin(u);$('adminView').hidden=!admin;
  if(u.emailVerified) sdk.set(ref('accounts/'+u.uid),{email:u.email,name:u.displayName||'',lastAccess:sdk.serverTimestamp()}).catch(console.warn);
  const apply=v=>{if(seq!==version)return;const next=roleOf(u,v);if(next!==role||admin){role=next;onRole(role)}};
  if(admin){apply('admin');usersOff=sdk.onValue(ref('accounts'),s=>{users=s.val()||{};render()});rolesOff=sdk.onValue(ref('roles'),s=>{roles=s.val()||{};render()})}
  else {onRole('user');unsub=sdk.onValue(ref('roles/'+u.uid),s=>apply(s.val()),()=>apply(null))}
 }
 $('adminView').onclick=()=>{if(isAdmin(user)){window.zoomAcademic?.showAdmin();render()}};
 return {attach,getRole:()=>role};
}

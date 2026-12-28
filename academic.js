import { emailKey, canTeach } from './roles.js?v=20261226-4';
import { makeLink, taskList, mergeLegacy, sharedPath } from './shared-board.js?v=20261226-4';
/* ZoomWeek – Gmail, People and Calendar share the same account-scoped Google access token. */
const $=id=>document.getElementById(id);
const e=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid=()=>crypto.randomUUID().replace(/-/g,'');
const date=()=>{let d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
const format=v=>v?(String(v).length===10?new Date(v+'T12:00:00'):new Date(v)).toLocaleDateString('pt-BR'):'A definir';
const time=v=>v?new Date(v).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'}):'';
const safeURL=v=>{try{const u=new URL(v);return ['http:','https:'].includes(u.protocol)?u.href:''}catch{return ''}};
const list=o=>Object.entries(o||{}).map(([id,x])=>({...x,id}));
const order=(a,b)=>String(b.date||b.created||'').localeCompare(String(a.date||a.created||''));
const statuses={planned:'A fazer',progress:'Em andamento',done:'Concluído'};
const lifecycleLabels={active:'Em andamento',suspended:'Suspensa',completed:'Concluída',withdrawn:'Desistência',cancelled:'Cancelada',archived:'Arquivada'};
const lifecycle=p=>Object.hasOwn(lifecycleLabels,p?.lifecycle)?p.lifecycle:p?.archived?'archived':'active';
const editableStudent=p=>lifecycle(p)==='active';
const lifecycleBadge=p=>'<span class="ac-tag ac-life-'+lifecycle(p)+'">'+lifecycleLabels[lifecycle(p)]+'</span>';
const modes=['IC','TCC','Mestrado','Doutorado'];
const durationDays=p=>{const delta=(Date.parse(p.completion?.date)-Date.parse(p.start))/86400000;return Number.isFinite(delta)&&delta>=0?Math.round(delta):null};
const averageDays=ps=>{let ds=ps.map(durationDays).filter(v=>v!==null);return ds.length?Math.round(ds.reduce((a,b)=>a+b,0)/ds.length):null};
const defaultKinds=['Marco','Anteprojeto','TCC 1','TCC 2','Qualificação','Defesa','Artigo submetido','Artigo publicado','Software','Dataset','Reunião','Outro'];
let dataError='',ctx=null,user=null,unsubs=[],shared={},priv={},selected=null,tab='timeline',mode='board',student=false,owner='',sid='',filter='all',search='',range='today',calId='primary',calendarData=[],calendars=[],loading=false,calError='',session=0,loadSeq=0;
let root, dialog, role='user', ownLinks=[], sharedWorkspace=false;
const q=new URLSearchParams(location.search), qpOwner=q.get('mentor'), qpStudent=q.get('student');
const validID=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
const inviteUrl=id=>makeLink(user.uid,id);
const base=id=>'mentorships/'+owner+'/'+id;
const privateBase=id=>'users/'+user.uid+'/mentoring/'+id;
const errorText=err=>err?.message||String(err);
const errBox=err=>'<div class="ac-alert">'+e(errorText(err))+'</div>';
const toast=msg=>{const t=$('toast');t.textContent=msg;t.hidden=false;setTimeout(()=>t.hidden=true,5000)};
const btn=(action,label,extra='')=>'<button type="button" class="secondary" data-ac="'+action+'" '+extra+'>'+label+'</button>';
const val=(f,k)=>String(f.get(k)||'').trim();
const set=(path,value)=>ctx.sdk.set(ctx.sdk.ref(ctx.database,path),value);
const patch=(path,value)=>ctx.sdk.update(path?ctx.sdk.ref(ctx.database,path):ctx.sdk.ref(ctx.database),value);
const remove=path=>ctx.sdk.remove(ctx.sdk.ref(ctx.database,path));
const watch=(path,cb)=>unsubs.push(ctx.sdk.onValue(ctx.sdk.ref(ctx.database,path),s=>cb(s.val()||{}),err=>{dataError='Não foi possível acessar os dados de orientação. Confira as regras do Firebase e o e-mail autorizado.';render();console.error(err)}));
const field=(label,name,value='',type='text',required=false)=>'<div class="field"><label for="ac-'+name+'">'+e(label)+'</label><input id="ac-'+name+'" name="'+name+'" type="'+type+'" value="'+e(value)+'" '+(required?'required':'')+'></div>';
const area=(label,name,value='')=>'<div class="field"><label for="ac-'+name+'">'+e(label)+'</label><textarea id="ac-'+name+'" name="'+name+'">'+e(value)+'</textarea></div>';
const select=(label,name,opts,value)=>'<div class="field"><label for="ac-'+name+'">'+e(label)+'</label><select id="ac-'+name+'" name="'+name+'">'+opts.map(([id,l])=>'<option value="'+e(id)+'" '+(id===value?'selected':'')+'>'+e(l)+'</option>').join('')+'</select></div>';
const actions=(heading,body)=>'<div class="ac-top"><div><h1>'+heading+'</h1></div><div class="ac-menu">'+body+'</div></div>';
function form(title,html,submit,submitLabel='Salvar'){
 dialog.innerHTML='<form><div class="ac-top"><h2>'+e(title)+'</h2><button type="button" class="icon" aria-label="Fechar" data-close>×</button></div>'+html+'<div class="muted" id="ac-form-error" role="alert"></div><div class="row"><button type="button" class="secondary" data-close>Cancelar</button><button class="primary" type="submit">'+e(submitLabel)+'</button></div></form>';
 dialog.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>dialog.close());
 dialog.querySelector('form').onsubmit=async ev=>{ev.preventDefault();let f=new FormData(ev.target),b=ev.target.querySelector('[type=submit]');b.disabled=true;try{let result=await submit(f);if(result!==false)dialog.close()}catch(err){$('ac-form-error').textContent=errorText(err)}finally{b.disabled=false}};
 if(!dialog.open)dialog.showModal();
}
function show(m){
 if(!user)return;
 if(m==='academic'&&!canTeach(role))return;
 mode=m;
 if(m==='board'){delete document.body.dataset.module;root.hidden=true;return}
 document.body.dataset.module=m;root.hidden=false;
 document.querySelectorAll('.view-switch button').forEach(b=>b.setAttribute('aria-pressed',String(b.id===(m==='agenda'?'agendaView':m==='student'?'myOrientationView':m==='admin'?'adminView':'academicView'))));
 render();
 if(m==='agenda'&&validCalendarToken())void loadCalendar();
}
function render(){if(mode==='board'||mode==='admin'||!root)return;if(mode==='agenda')return renderAgenda();if(dataError){root.innerHTML=errBox(dataError);return}if(student)return renderDetail(shared[sid],sid);if(selected&&shared[selected])return renderDetail(shared[selected],selected);selected=null;renderOverview()}
function progress(p){let m=list(p.milestones);return m.length?Math.round(m.filter(x=>x.done).length*100/m.length):0}
function overdue(p){return lifecycle(p)==='active'&&p.end&&p.end<date()}
function nextMeeting(p){return list(p.events).filter(x=>x.kind==='Reunião'&&x.date>=date()).sort((a,b)=>a.date.localeCompare(b.date))[0]}
function daysSince(v){return v?Math.floor((Date.now()-new Date(v).getTime())/86400000):Infinity}
function renderOverview(){
 let all=list(shared),active=all.filter(p=>lifecycle(p)==='active'),due=active.filter(overdue),soon=active.filter(p=>p.end&&!overdue(p)&&daysSince(p.end)>=-30),stale=active.filter(p=>daysSince(p.lastAdvanceDate||p.start)>30);
 let shown=all.filter(p=>(filter==='all'?lifecycle(p)==='active':filter==='everyone'?true:filter==='stale'?lifecycle(p)==='active'&&stale.includes(p):Object.hasOwn(lifecycleLabels,filter)?lifecycle(p)===filter:lifecycle(p)==='active'&&p.level===filter)&&[p.name,p.topic,p.email].join(' ').toLowerCase().includes(search.toLowerCase()));
 root.innerHTML='<div class="academic-page">'+actions('Orientações',btn('new','+ Orientando')+btn('kinds','Tipos de evento')+btn('overview','Produção e marcos')+btn('career','Trajetória'))+'<div class="ac-grid">'+[['Em andamento',active.length],['Até 30 dias',soon.length],['Prazo excedido',due.length],['Sem avanço há 30 dias',stale.length],['Concluídas',all.filter(p=>lifecycle(p)==='completed').length]].map(([s,n])=>'<div class="ac-panel"><div class="muted">'+s+'</div><h1>'+n+'</h1></div>').join('')+'</div><div class="row"><input id="ac-search" placeholder="Buscar orientando…" style="max-width:320px" value="'+e(search)+'"><select class="ac-filter" id="ac-filter">'+[['all','Todas as ativas'],['everyone','Todas as orientações'],...modes.map(v=>[v,v+' · ativas']),['stale','Sem avanço recente'],...Object.entries(lifecycleLabels).filter(([k])=>k!=='active')].map(([v,t])=>'<option '+(filter===v?'selected':'')+' value="'+v+'">'+t+'</option>').join('')+'</select></div><div class="ac-grid">'+shown.map(p=>{let pr=progress(p),next=nextMeeting(p);return '<article class="ac-panel ac-card"><div class="row"><button class="ac-open" data-ac="open" data-id="'+e(p.id)+'">'+e(p.name)+'</button><span class="ac-tag">'+e(p.level)+'</span>'+lifecycleBadge(p)+'</div><p>'+e((lifecycle(p)==='completed'?p.completion?.title:null)||p.topic||'Tema a definir')+'</p><div class="ac-progress"><span style="width:'+pr+'%"></span></div><small class="muted">'+pr+'% dos marcos</small><div>Início: '+format(p.start)+'</div><div class="'+(overdue(p)?'ac-overdue':'')+'">Previsão: '+format(p.end)+'</div>'+ (lifecycle(p)==='completed'?'<div>Conclusão: '+format(p.completion?.date)+'</div>':lifecycle(p)==='active'?'<div class="muted small">Próxima reunião: '+(next?format(next.date):'A definir')+'</div>':'')+btn('open','Abrir orientação','data-id="'+e(p.id)+'"')+'</article>'}).join('')+'</div>'+(shown.length?'':'<div class="ac-empty">Nenhuma orientação encontrada.</div>')+'</div>';
 $('ac-search').oninput=x=>{search=x.target.value;let pos=x.target.selectionStart;renderOverview();$('ac-search').focus();$('ac-search').setSelectionRange(pos,pos)};$('ac-filter').onchange=x=>{filter=x.target.value;render()};
}
function renderDetail(p,id){
 if(!p){root.innerHTML='<div class="ac-empty">Orientação indisponível. Verifique se entrou com o e-mail institucional convidado.</div>';return}
 let readOnly=student&&!editableStudent(p),pr=priv[id]||{},tasks=taskList(p),ms=list(p.milestones),next=nextMeeting(p),latest=p.lastAdvance||'Nenhum avanço consolidado registrado.';
 const tabs=student?[['kanban','Meu Kanban'],['timeline','Linha do tempo'],['studentNotes','Minhas anotações'],['links','Links'],['literature','Trabalhos relacionados']]:[['timeline','Linha do tempo'],['notes','Anotações privadas'],['kanban','Kanban do aluno'],['studentNotes','Anotações do aluno'],['research','Plano de ação'],['links','Links'],['literature','Trabalhos relacionados']];
 if(!tabs.some(t=>t[0]===tab))tab=tabs[0][0];
 let nav=tabs.map(([v,l])=>'<button class="'+(tab===v?'active':'')+'" data-ac="tab" data-id="'+v+'">'+l+'</button>').join('');
 let menu=student?'':btn('back','← Orientações')+btn('edit','Editar')+btn('lifecycle',lifecycle(p)==='active'?'Alterar situação / concluir':'Alterar situação')+(lifecycle(p)==='active'?btn('meeting','Agendar reunião'):'')+btn('invite','Enviar acesso por e-mail')+btn('copy','Copiar link')+btn('report','Relatório');
 let top=actions(e(p.name),menu)+lifecycleBadge(p)+(readOnly?'<div class="ac-alert">Histórico da orientação · acesso somente para consulta.</div>':'')+'<div class="muted">'+e(p.level)+' · Início '+format(p.start)+' · <span class="'+(overdue(p)?'ac-overdue':'')+'">Previsão '+format(p.end)+'</span></div>';
 let section='<div class="ac-grid"><article class="ac-panel"><h3>Escopo da pesquisa</h3>'+(!readOnly?btn('scope-edit','Editar escopo'):'')+'<p><b>Tema</b> · '+e(p.topic||'A definir')+'</p><p><b>Contribuições</b> · '+scopeDisplay(p.contributions)+'</p><p><b>Subprodutos</b> · '+scopeDisplay(p.products)+'</p><div class="ac-progress"><span style="width:'+progress(p)+'%"></span></div>'+ms.map(m=>'<div class="ac-check"><input type="checkbox" '+(m.done?'checked':'')+' '+(student?'disabled':'data-milestone="'+e(m.id)+'"')+'><span>'+e(m.title)+'</span>'+(!student?btn('milestone-edit','Editar','data-id="'+e(m.id)+'"'):'')+'</div>').join('')+(!student?btn('milestone','+ Marco'):'')+'</article><article class="ac-panel"><h3>Último avanço consolidado</h3><div class="muted small">'+format(p.lastAdvanceDate)+'</div><p>'+e(latest)+'</p>'+(!student?btn('advance','Registrar avanço'):'')+'</article><article class="ac-panel"><h3>Foco atual</h3><p>'+e(p.currentFocus||'A definir')+'</p><p><b>Próxima entrega:</b> '+e(p.nextDelivery||'A definir')+'</p><p><b>Prazo:</b> '+format(p.deliveryDate)+'</p><p><b>Próxima reunião:</b> '+(next?format(next.date)+' '+time(next.start):'A definir')+'</p>'+(!student?btn('focus','Editar foco'):'')+'</article></div>';
 let completion=p.completion,summary=completion?.date?'<article class="ac-panel"><h3>'+(lifecycle(p)==='completed'?'Conclusão da orientação':'Conclusão anterior (histórico)')+'</h3><p><b>Data efetiva:</b> '+format(completion.date)+'</p><p><b>Título final:</b> '+e(completion.title)+'</p><p><b>Publicações e produtos:</b> '+e(completion.outputs||'Não informado')+'</p>'+(safeURL(completion.repository)?'<p><a class="ac-link" target="_blank" rel="noopener noreferrer" href="'+e(safeURL(completion.repository))+'">Repositório institucional</a></p>':'')+'<p><b>Considerações finais:</b> '+e(completion.notes||'Não informado')+'</p>'+(!student?btn('completion-edit','Editar conclusão'):'')+'</article>':'';
 let body='';
 if(tab==='timeline')body='<div class="ac-top"><h2>Eventos e marcos</h2>'+(!student?btn('event','+ Evento'):'')+'</div><div class="ac-timeline">'+list(p.events).sort(order).map(v=>'<article class="ac-entry"><div class="row"><b>'+e(v.title)+'</b><span class="ac-tag">'+e(v.kind)+'</span></div><small class="muted">'+format(v.date)+' '+(v.start?time(v.start):'')+' · '+e(v.status||'Registrado')+'</small><p>'+e(v.description)+'</p>'+(safeURL(v.meet)?'<a class="ac-link" target="_blank" rel="noopener" href="'+e(v.meet)+'">Google Meet</a> ':'')+(safeURL(v.htmlLink)?'<a class="ac-link" target="_blank" rel="noopener" href="'+e(v.htmlLink)+'">Google Agenda</a>':'')+(!student?'<div class="row">'+(v.kind==='Reunião'&&v.status!=='Concluído'?btn('finish','Finalizar reunião','data-id="'+e(v.id)+'"'):'')+btn('event-edit','Editar registro','data-id="'+e(v.id)+'"')+btn('del-event','Excluir registro','data-id="'+e(v.id)+'"')+'</div>':'')+'</article>').join('')+'</div>';
 if(tab==='notes'||tab==='studentNotes'){let notes=list(tab==='notes'?pr.notes:p.studentNotes).sort(order);body='<div class="ac-top"><h2>'+ (tab==='notes'?'Anotações do orientador':'Anotações do estudante')+'</h2>'+((tab==='notes'&&!student)||(tab==='studentNotes'&&student&&!readOnly)?btn('note','+ Anotação'):'')+'</div>'+notes.map(v=>'<article class="ac-entry"><div class="row"><b>'+e(v.title)+'</b><small>'+format(v.date)+'</small></div><p>'+e(v.text)+'</p>'+((tab==='notes'&&!student)||(tab==='studentNotes'&&student&&!readOnly)?'<div class="row">'+btn('note-edit','Editar','data-id="'+e(v.id)+'"')+btn('del-note','Excluir','data-id="'+e(v.id)+'"')+'</div>':'')+'</article>').join('')}
 if(tab==='kanban')body='<div class="ac-panel"><h2>Quadro compartilhado</h2><p>O mesmo Kanban do ZoomWeek, com listas, prioridades, prazos, etiquetas, subtarefas, visão semanal e Keep. Este é o único Kanban do aluno; todas as atividades estão visíveis ao orientador.</p><p>'+tasks.length+' atividade(s) · '+tasks.filter(t=>t.status==='done').length+' concluída(s)</p><a class="primary ac-board-link" href="'+e(makeLink(owner,id,true))+'" target="_blank" rel="noopener">Abrir Kanban da orientação</a></div>';
 if(tab==='research')body='<div class="ac-grid">'+[['Questões de pesquisa','questions'],['Problemas em investigação','problems']].map(([title,k])=>'<article class="ac-panel"><div class="ac-top"><h3>'+title+'</h3>'+btn('research-add','+ Adicionar','data-id="'+k+'"')+'</div>'+list(pr[k]).map(v=>'<div class="ac-entry"><b>'+e(v.title)+'</b><p>'+e(v.text)+'</p><small>'+format(v.date)+' · '+e(v.status)+'</small><div class="row">'+btn('research-edit','Editar','data-id="'+k+':'+e(v.id)+'"')+btn('research-delete','Excluir','data-id="'+k+':'+e(v.id)+'"')+'</div></div>').join('')+'</article>').join('')+'</div>';
 if(tab==='literature')body=literatureView(p,readOnly);
 if(tab==='links')body='<div class="ac-top"><h2>Links importantes</h2>'+(!student?btn('link','+ Link'):'')+'</div><div class="ac-grid">'+list(p.links).map(v=>'<article class="ac-panel"><h3>'+e(v.title)+'</h3><p class="muted">'+e(v.category)+'</p>'+(safeURL(v.url)?'<a class="ac-link" href="'+e(safeURL(v.url))+'" target="_blank" rel="noopener noreferrer">Abrir link</a>':'')+(!student?'<div class="row">'+btn('link-edit','Editar','data-id="'+e(v.id)+'"')+btn('del-link','Excluir','data-id="'+e(v.id)+'"')+'</div>':'')+'</article>').join('')+'</div>';
 root.innerHTML='<div class="academic-page">'+top+summary+section+'<div class="ac-tabs">'+nav+'</div><div class="ac-list">'+body+'</div></div>';
}
function contactNameField(p){return '<div class="field ac-contact-name-field"><div class="ac-contact-name-heading"><label for="ac-name" id="ac-name-label">Nome</label><button type="button" id="ac-contacts" class="ac-contact-toggle" aria-expanded="false" aria-controls="ac-contact-results"><span class="ac-contact-google" aria-hidden="true">G</span><span>Contatos Google</span><span class="ac-contact-chevron" aria-hidden="true"></span></button></div><input id="ac-name" name="name" type="text" value="'+e(p.name)+'" placeholder="Nome completo" required><section id="ac-contact-results" class="ac-contact-picker" aria-label="Contatos do Google" hidden></section></div>'}
function bindBatchFields(){
 const single=$('ac-single-profile'),panel=$('ac-batch-profile'),submit=dialog.querySelector('button[type=submit]');
 const drafts=new Map();let visible=[];
 function remember(){
  for(const c of visible){const d=drafts.get(c.email);if(!d)continue;for(const k of ['level','start','end']){const input=$('ac-batch-'+d.key+'-'+k);if(input)d[k]=input.value}}
 }
 function update(contacts){
  remember();visible=contacts.length>1?[...contacts]:[];
  const active=visible.length>1;
  single.hidden=active;single.disabled=active;panel.hidden=!active;panel.disabled=!active;
  submit.textContent=active?'Cadastrar '+visible.length+' alunos':'Salvar';
  if(!active){panel.replaceChildren();return}
  for(const c of visible)if(!drafts.has(c.email))drafts.set(c.email,{key:uid(),level:'',start:$('ac-start').value||date(),end:$('ac-end').value||''});
  panel.innerHTML='<div class="ac-batch-header"><div><h3>Configuração individual</h3><p class="muted">'+visible.length+' orientandos selecionados</p></div><button type="button" class="secondary ac-batch-copy" data-batch-copy>Copiar dados do primeiro para os demais</button></div><div class="ac-batch-students">'+visible.map(c=>{
    const d=drafts.get(c.email),prefix='batch-'+d.key,levelID='ac-'+prefix+'-level';
    const modality='<div class="field"><label for="'+levelID+'">Modalidade</label><select id="'+levelID+'" name="'+prefix+'-level" required><option value="">Selecionar</option>'+modes.map(m=>'<option value="'+e(m)+'" '+(d.level===m?'selected':'')+'>'+e(m)+'</option>').join('')+'</select></div>';
    return '<article class="ac-batch-student"><div class="ac-batch-identity"><b>'+e(c.name)+'</b><span>'+e(c.email)+'</span></div><div class="ac-batch-grid">'+modality+field('Início',prefix+'-start',d.start,'date',true)+field('Previsão de conclusão',prefix+'-end',d.end,'date',true)+'</div></article>'
  }).join('')+'</div><p class="muted ac-batch-note">O tema e o escopo de pesquisa podem ser preenchidos depois no perfil de cada orientando.</p>';
  panel.querySelector('[data-batch-copy]').onclick=()=>{
    remember();const source=drafts.get(visible[0].email);
    if(!modes.includes(source.level)||!source.start||!source.end||source.end<source.start){toast('Preencha modalidade e datas válidas do primeiro orientando antes de copiar.');return}
    for(const c of visible.slice(1)){const d=drafts.get(c.email);for(const k of ['level','start','end']){$('ac-batch-'+d.key+'-'+k).value=source[k];d[k]=source[k]}}
  };
 }
 function read(f,contact){
  const d=drafts.get(contact.email);if(!d)throw Error('A configuração de '+contact.name+' não está disponível. Revise a seleção.');
  const prefix='batch-'+d.key;
  return {level:val(f,prefix+'-level'),start:val(f,prefix+'-start'),end:val(f,prefix+'-end')};
 }
 return {update,read};
}
async function saveBatchProfiles(contacts,configuration,f){
 if(!canTeach(role)||!user||owner!==user.uid)throw Error('Acesso inválido.');
 const account=user.uid,registered=new Set(Object.values(shared).map(p=>String(p.email||'').trim().toLowerCase()));
 const updates={},links={},stamp=new Date().toISOString();
 for(const c of contacts){
  const email=String(c.email||'').trim().toLowerCase(),name=String(c.name||'').trim();
  if(!name||!/^\S+@\S+\.\S+$/.test(email))throw Error('Contato inválido: '+(name||email||'sem identificação')+'.');
  if(registered.has(email))throw Error(name+' já está cadastrado. Revise os contatos selecionados antes de salvar.');
  const config=configuration.read(f,c);
  if(!modes.includes(config.level))throw Error('Selecione a modalidade de '+name+'.');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(config.start)||!/^\d{4}-\d{2}-\d{2}$/.test(config.end)||config.end<config.start)throw Error('Informe datas válidas para '+name+'. A conclusão não pode ser anterior ao início.');
  const x=uid(),k='studentIndex/'+emailKey(email);
  updates['mentorships/'+account+'/'+x]={name,email,...config,topic:'',contributions:'',products:'',updated:stamp};
  updates[k+'/email']=email;
  links[k+'/links/'+account+'/'+x]=true;
  registered.add(email);
 }
 // A root update must use ref(database), not ref(database, ''). Save every profile
 // and email index atomically first. Link rules inspect existing profiles/indexes,
 // so the links must be submitted only after that write succeeds.
 await patch('',updates);
 try{
  if(user?.uid!==account||owner!==account)throw Error('A sessão de orientação mudou.');
  await patch('',links);
 }catch(err){
  console.warn('ZoomWeek: cadastros em lote salvos, sincronização dos vínculos pendente.',err);
  toast(contacts.length+' cadastros salvos. Não foi possível sincronizar todos os vínculos. Reabra Orientações para tentar novamente.');
  if(user?.uid===account&&owner===account){selected=null;render()}
  return;
 }
 toast(contacts.length+' orientandos cadastrados.');
 if(user?.uid===account&&owner===account){selected=null;render()}
}
function profile(id){
 const p=shared[id]||{};let configuration;
 const basics=field('E-mail institucional (conta Google)','email',p.email,'email',true)+select('Modalidade','level',modes.map(x=>[x,x]),p.level||'Mestrado')+field('Início','start',p.start||date(),'date',true)+field('Previsão de conclusão','end',p.end,'date',true)+area('Tema','topic',p.topic)+scopeFields(p,false);
 form(id?'Editar orientando':'Novo orientando',(!id?contactNameField(p):field('Nome','name',p.name,'text',true))+'<fieldset id="ac-single-profile" class="ac-profile-fields">'+basics+'</fieldset>'+(!id?'<fieldset id="ac-batch-profile" class="ac-batch-profile" hidden disabled></fieldset>':''),async f=>{
  const batch=!id?($('ac-contact-results')?.selectedContacts?.()||[]):[];
  if(batch.length>1){await saveBatchProfiles(batch,configuration,f);return}
  let x=id||uid(),contact=batch.length===1?batch[0]:null,name=contact?.name||val(f,'name'),email=(contact?.email||val(f,'email')).toLowerCase();
  if(!id&&Object.values(shared).some(p=>String(p.email||'').toLowerCase()===email))throw Error('Este orientando já está cadastrado.');
  if(val(f,'end')<val(f,'start'))throw Error('A previsão deve ser posterior ao início.');
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw Error('Informe um e-mail válido.');
  await patch(base(x),{name,email,level:val(f,'level'),start:val(f,'start'),end:val(f,'end'),topic:val(f,'topic'),contributions:scopeValue(f,'contributions'),products:scopeValue(f,'products'),updated:new Date().toISOString()});
  await publishLink(x,email);if(p.email&&p.email!==email)await remove('studentIndex/'+emailKey(p.email)+'/links/'+owner+'/'+x).catch(console.warn);selected=x;tab='timeline';render()
 });
 bindScope();if(!id){configuration=bindBatchFields();bindContacts(configuration.update)}
}

function completionForm(p,id,existing=false){
 const c=p.completion||{};
 form(existing?'Editar conclusão':'Concluir orientação',field('Data efetiva de conclusão','date',c.date||date(),'date',true)+field('Título final','title',c.title||p.topic,'text',true)+area('Publicações e produtos resultantes (compartilhado)','outputs',c.outputs||p.products)+field('Link do repositório institucional','repository',c.repository,'url')+area('Considerações finais (compartilhadas com o aluno)','notes',c.notes)+'<p class="ac-alert">O aluno conservará acesso ao histórico, mas não poderá editar tarefas ou anotações após a conclusão.</p>',async f=>{
   let d=val(f,'date'),title=val(f,'title'),repo=val(f,'repository');if(!d||d<p.start||d>date())throw Error('Informe uma data real entre o início da orientação e hoje.');if(!title)throw Error('Informe o título final.');if(repo&&!safeURL(repo))throw Error('Informe uma URL HTTP ou HTTPS.');
   let eventId=existing?c.eventId||uid():uid();let updates={completion:{date:d,title,outputs:val(f,'outputs'),repository:repo,notes:val(f,'notes'),eventId},updated:new Date().toISOString()};
   if(!existing){updates.lifecycle='completed';updates.archived=false;}
   updates['events/'+eventId]={title:'Orientação concluída',kind:'Situação da orientação',date:d,status:'Concluído',description:title};
   await patch(base(id),updates);
 },existing?'Salvar':'Concluir orientação');
}
function editLifecycle(){
 const id=selected,p=shared[id];if(!p||student)return;
 form('Situação da orientação',select('Situação','lifecycle',Object.entries(lifecycleLabels),lifecycle(p))+area('Motivo / registro compartilhado','reason')+'<p class="ac-alert">Situações não ativas preservam os registros e deixam o painel do aluno somente para leitura. Você pode reativar a orientação quando necessário.</p>',async f=>{
   let value=val(f,'lifecycle');if(!Object.hasOwn(lifecycleLabels,value))throw Error('Situação inválida.');if(value===lifecycle(p))return;
   if(value==='completed'){completionForm(p,id);return false;}
   let updates={lifecycle:value,archived:value==='archived',updated:new Date().toISOString()};
   updates['events/'+uid()]={title:'Situação alterada: '+lifecycleLabels[value],kind:'Situação da orientação',date:date(),status:'Registrado',description:val(f,'reason')};await patch(base(id),updates);
 });
}
function career(){
 const all=list(shared),completed=all.filter(p=>lifecycle(p)==='completed'),avg=averageDays(completed),published=list(shared).flatMap(p=>list(p.events)).filter(v=>v.kind==='Artigo publicado').length;
 form('Trajetória como orientador','<div class="ac-grid">'+[['Concluídas',completed.length],['Tempo médio (dias)',avg??'—'],['Artigos publicados (registros)',published],['Concluídas com produção informada',completed.filter(p=>p.completion?.outputs?.trim()).length]].map(([label,n])=>'<div class="ac-panel"><div class="muted">'+label+'</div><h2>'+n+'</h2></div>').join('')+'</div><h3>Por modalidade</h3><div class="ac-grid">'+modes.map(m=>{let items=all.filter(p=>p.level===m),done=items.filter(p=>lifecycle(p)==='completed');return '<section class="ac-panel"><h3>'+m+'</h3><p>'+done.length+' concluídas · '+items.length+' registradas</p><p>Tempo médio: '+(averageDays(done)??'—')+' dias</p></section>'}).join('')+'</div><h3>Orientações concluídas</h3>'+completed.sort((a,b)=>String(b.completion?.date||'').localeCompare(String(a.completion?.date||''))).map(p=>'<p>'+e(p.name)+' · '+e(p.level)+' · '+format(p.completion?.date)+' · '+e(p.completion?.title||p.topic)+'</p>').join(''),async()=>{},'Fechar');
}
function editMilestone(id){let p=shared[selected],m=p.milestones?.[id]||{};form('Marco',field('Título','title',m.title,'text',true)+field('Prazo','date',m.date,'date')+'<label><input style="width:auto" type="checkbox" name="done" '+(m.done?'checked':'')+'> Concluído</label>'+(id?'<button type="button" class="secondary danger" id="ac-remove-milestone">Remover marco</button>':''),async f=>{await set(base(selected)+'/milestones/'+(id||uid()),{title:val(f,'title'),date:val(f,'date'),done:f.has('done')})});if(id)$('ac-remove-milestone').onclick=async()=>{if(confirm('Remover este marco?')){await remove(base(selected)+'/milestones/'+id);dialog.close()}}}
function editEvent(id){let p=shared[selected],v=p.events?.[id]||{},kinds=[...new Set([...defaultKinds,...(priv.settings?.kinds||[]),...(v.kind?[v.kind]:[])])]; form('Evento da orientação',field('Título','title',v.title,'text',true)+field('Data','date',v.date||date(),'date',true)+select('Tipo','kind',kinds.map(k=>[k,k]),v.kind||'Marco')+select('Situação','status',['Planejado','Concluído','Registrado'].map(k=>[k,k]),v.status||'Registrado')+area('Descrição','description',v.description)+(v.calendarId?'<div class="ac-alert">Este registro está vinculado à Agenda. Editar ou excluir aqui não altera o evento no Google.</div>':''),async f=>patch(base(selected)+'/events/'+(id||uid()),{title:val(f,'title'),date:val(f,'date'),kind:val(f,'kind'),status:val(f,'status'),description:val(f,'description')}))}
function editNote(id){let p=shared[selected],path=student?base(selected)+'/studentNotes':privateBase(selected)+'/notes',v=(student?p.studentNotes:priv[selected]?.notes)?.[id]||{};form('Anotação',field('Título','title',v.title,'text',true)+field('Data','date',v.date||date(),'date',true)+area('Registro','text',v.text),async f=>set(path+'/'+(id||uid()),{title:val(f,'title'),date:val(f,'date'),text:val(f,'text'),createdBy:user.uid}))}
function editTask(id){let p=shared[selected],v=p.tasks?.[id]||{};form('Tarefa compartilhada',field('Título','title',v.title,'text',true)+area('Descrição','description',v.description)+field('Prazo','due',v.due,'date')+select('Status','status',Object.entries(statuses),v.status||'planned'),async f=>set(base(selected)+'/tasks/'+(id||uid()),{title:val(f,'title'),description:val(f,'description'),due:val(f,'due'),status:val(f,'status'),createdBy:v.createdBy||user.uid,updated:new Date().toISOString()}))}
function editResearch(raw){let [k,id]=raw.split(':'),v=priv[selected]?.[k]?.[id]||{};form(k==='questions'?'Questão de pesquisa':'Problema',field('Título','title',v.title,'text',true)+area('Descrição','text',v.text)+field('Data ou prazo','date',v.date||date(),'date')+select('Situação','status',['Aberto','Em investigação','Resolvido'].map(x=>[x,x]),v.status||'Aberto'),async f=>set(privateBase(selected)+'/'+k+'/'+(id||uid()),{title:val(f,'title'),text:val(f,'text'),date:val(f,'date'),status:val(f,'status')}))}
function editLink(id){let v=shared[selected].links?.[id]||{};form('Link importante',field('Nome','title',v.title,'text',true)+field('Categoria','category',v.category||'Drive')+field('URL','url',v.url,'url',true),async f=>{let url=safeURL(val(f,'url'));if(!url)throw Error('Utilize uma URL HTTPS ou HTTP.');await set(base(selected)+'/links/'+(id||uid()),{title:val(f,'title'),category:val(f,'category'),url})})}
function exportReport(){let p=shared[selected],privateData=priv[selected]||{},body=['# '+p.name,'Modalidade: '+p.level,'Situação: '+lifecycleLabels[lifecycle(p)],'Conclusão: '+(p.completion?.date||'')+' · '+(p.completion?.title||''),'Produção final: '+(p.completion?.outputs||''),'Repositório: '+(p.completion?.repository||''),'Considerações finais: '+(p.completion?.notes||''),'Início: '+p.start+' | Previsão: '+p.end,'## Tema',p.topic,'## Contribuições',p.contributions,'## Subprodutos',p.products,'## Último avanço',p.lastAdvance,'## Foco atual',p.currentFocus,'## Entregas',p.nextDelivery+' · '+p.deliveryDate,'## Marcos',...list(p.milestones).map(m=>'- ['+(m.done?'x':' ')+'] '+m.title+' · '+m.date),'## Eventos',...list(p.events).sort(order).map(m=>'- '+m.date+' · '+m.kind+' · '+m.title+'\n'+(m.description||'')),'## Tarefas',...taskList(p).map(m=>'- '+m.title+' · '+statuses[m.status]+' · '+m.due),'## Anotações privadas',...list(privateData.notes).map(m=>'- '+m.date+' · '+m.title+'\n'+m.text),'## Anotações do estudante',...list(p.studentNotes).map(m=>'- '+m.date+' · '+m.title+'\n'+m.text),'## Links',...list(p.links).map(m=>'- '+m.title+': '+m.url)].join('\n\n');let u=URL.createObjectURL(new Blob([body],{type:'text/markdown'})),a=document.createElement('a');a.href=u;a.download='orientacao-'+p.name.replace(/[^\p{L}\p{N}-]+/gu,'-')+'.md';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000)}
function overview(){let events=list(shared).flatMap(p=>list(p.events).map(v=>({...v,student:p.name}))),prod=events.filter(v=>/artigo|software|dataset/i.test(v.kind)),milestones=list(shared).flatMap(p=>list(p.milestones).map(v=>({...v,student:p.name})));form('Produção científica e calendário de marcos','<h3>Produção</h3>'+prod.sort(order).map(v=>'<p>'+e(v.student)+' · '+e(v.kind)+' · '+e(v.title)+' · '+format(v.date)+'</p>').join('')+'<h3>Marcos</h3>'+milestones.sort((a,b)=>String(a.date).localeCompare(String(b.date))).map(v=>'<p class="'+(v.date&&v.date<date()&&!v.done?'ac-overdue':'')+'">'+e(v.student)+' · '+e(v.title)+' · '+format(v.date)+(v.done?' ✓':'')+'</p>').join('')+'<h3>Agenda de orientação</h3>'+events.sort(order).map(v=>'<p>'+format(v.date)+' · '+e(v.student)+' · '+e(v.title)+'</p>').join(''),async()=>{},'Fechar')}
function validCalendarToken(){return ctx.googleAccess.has(user)}
async function api(url,options={},kind='calendar'){
 return ctx.googleAccess.api(user,url,options)
}
const googleCal='https://www.googleapis.com/calendar/v3/';
function ranges(){let a=new Date();a.setHours(0,0,0,0);let b=new Date(a);if(range==='month'){b.setDate(1);b.setMonth(b.getMonth()+1)}else b.setDate(b.getDate()+(range==='week'?7-((a.getDay()+6)%7):1));return [a,b]}
async function paged(url,params,kind='calendar'){let result=[],next;do{let p=new URLSearchParams(params);if(next)p.set('pageToken',next);let d=await api(url+'?'+p,{},kind);result.push(...(d.items||[]));next=d.nextPageToken}while(next);return result}
async function loadCalendar(){if(!user)return;let seq=++loadSeq,epoch=session;loading=true;calError='';render();try{let [a,b]=ranges();let aList=await paged(googleCal+'users/me/calendarList',{maxResults:250});if(epoch!==session||seq!==loadSeq)return;calendars=aList;let ids=calId==='all'?calendars.filter(c=>c.selected||c.primary).map(c=>c.id):[calId];let values=await Promise.all(ids.map(async id=>(await paged(googleCal+'calendars/'+encodeURIComponent(id)+'/events',{timeMin:a.toISOString(),timeMax:b.toISOString(),singleEvents:'true',orderBy:'startTime',maxResults:'2500'})).map(x=>({...x,sourceCalendar:id}))));if(epoch===session&&seq===loadSeq)calendarData=values.flat().sort((a,b)=>String(a.start?.dateTime||a.start?.date).localeCompare(String(b.start?.dateTime||b.start?.date)))}catch(err){if(epoch===session&&seq===loadSeq)calError=errorText(err)}finally{if(epoch===session&&seq===loadSeq){loading=false;render()}}}
function renderAgenda(){const connected=validCalendarToken();let [a,b]=ranges(),groups={},today=date(),limit=b.toLocaleDateString('sv-SE'),now=Date.now();for(let x of calendarData){let raw=x.start?.dateTime||x.start?.date;if(!raw)continue;let k=raw.length===10?raw:new Date(raw).toLocaleDateString('sv-SE');if(k>=limit)continue;if(k<today){let end=x.end?.date||x.end?.dateTime;if(!end||(x.end?.date?end<=today:Date.parse(end)<=a.getTime()))continue;k=today}if(range==='today'&&!x.start?.date&&Date.parse(x.end?.dateTime||raw)<=now)continue;(groups[k]??=[]).push(x)}
 root.innerHTML='<div class="academic-page">'+actions('Agenda',btn('calendar-connect',connected?'Atualizar':'Autorizar integrações Google')+btn('calendar-new','+ Evento'))+'<div class="row">'+[['today','Hoje'],['week','Semana'],['month','Mês']].map(([v,l])=>'<button class="'+(range===v?'primary':'secondary')+'" data-ac="range" data-id="'+v+'">'+l+'</button>').join('')+'<select id="ac-calendar-filter" class="ac-filter"><option value="primary">Agenda principal</option><option value="all" '+(calId==='all'?'selected':'')+'>Agendas selecionadas</option>'+calendars.filter(c=>!c.primary).map(c=>'<option value="'+e(c.id)+'" '+(calId===c.id?'selected':'')+'>'+e(c.summary)+'</option>').join('')+'</select></div><p class="muted">'+format(a.toISOString())+' – '+format(new Date(b-1).toISOString())+'</p>'+(loading?'<div class="ac-empty">Carregando agenda…</div>':calError?errBox(calError):!connected?'<div class="ac-empty">Autorize Agenda, Gmail e Contatos em conjunto para usar as integrações do ZoomWeek.</div>':!Object.keys(groups).length?'<div class="ac-empty">Nenhum compromisso neste período.</div>':Object.entries(groups).sort(([a],[b])=>a.localeCompare(b)).map(([day,events])=>'<article class="ac-panel"><h3>'+format(day)+'</h3>'+events.map(x=>'<div class="ac-cal-event"><small>'+ (x.start.date?'Dia todo':time(x.start.dateTime)+'–'+time(x.end?.dateTime))+'</small><div><b>'+e(x.summary||'(Sem título)')+'</b><p class="muted small">'+e(x.location||'')+'</p>'+(safeURL(x.htmlLink)?'<a class="ac-link small" href="'+e(safeURL(x.htmlLink))+'" target="_blank" rel="noopener noreferrer">Abrir no Google</a>':'')+'</div>'+btn('calendar-to-task','Criar tarefa','data-id="'+e(x.sourceCalendar+'|'+x.id)+'"')+'</div>').join('')+'</article>').join(''))+'</div>';
 $('ac-calendar-filter').value=calId;$('ac-calendar-filter').onchange=ev=>{calId=ev.target.value;if(validCalendarToken())void loadCalendar()}
}
function calendarForm({p,task}={}){
 let isMeeting=!!p,day=task?.due||date(),key=uid(),targetId=selected;
 let suggested=isMeeting?[p.currentFocus,p.nextDelivery,...taskList(p).filter(x=>x.status!=='done').map(x=>x.title)].filter(Boolean).map(x=>'- '+x).join('\n'):task?.description||'';
 form(isMeeting?'Agendar orientação':'Criar evento no Google Agenda',field('Título','title',isMeeting?'Orientação · '+p.name:task?.title||'','text',true)+field('Data','date',day,'date',true)+field('Horário local','time','14:00','time',true)+field('Duração (minutos)','duration','30','number',true)+area('Pauta / descrição','description',suggested)+select('Modalidade','modality',[['meet','Google Meet'],['presencial','Presencial'],['none','Sem videoconferência']],isMeeting?'meet':'none')+field('Local','location','')+field('Participantes adicionais (separados por vírgula)','attendees','')+(isMeeting?'<div class="ac-alert">Convite para '+e(p.email)+' com pauta e link de acesso à orientação. As anotações privadas não são enviadas.</div>':''),async f=>{
   let start=new Date(val(f,'date')+'T'+val(f,'time')),duration=Number(val(f,'duration'));if(!Number.isFinite(start.getTime())||!Number.isFinite(duration)||duration<5||duration>1440)throw Error('Informe uma duração entre 5 minutos e 24 horas.');let end=new Date(start.getTime()+duration*60000);
   let attendees=[...(isMeeting?[p.email]:[]),...val(f,'attendees').split(',').map(s=>s.trim()).filter(Boolean)];if(attendees.some(x=>!/^\S+@\S+\.\S+$/.test(x)))throw Error('Há e-mails inválidos.');
   let conflicts=await paged(googleCal+'calendars/primary/events',{timeMin:start.toISOString(),timeMax:end.toISOString(),singleEvents:'true',maxResults:'250'});if(conflicts.some(x=>x.id!==key&&x.transparency!=='transparent'&&x.status!=='cancelled')&&!confirm('Há compromisso(s) neste horário na agenda principal. Criar mesmo assim?'))return false;
   let description=val(f,'description')+(isMeeting?'\n\nPainel da orientação: '+inviteUrl(targetId):'');let payload={id:key,summary:val(f,'title'),description,start:{dateTime:start.toISOString()},end:{dateTime:end.toISOString()},location:val(f,'location'),attendees:[...new Set(attendees)].map(email=>({email}))};
   if(val(f,'modality')==='meet')payload.conferenceData={createRequest:{requestId:key,conferenceSolutionKey:{type:'hangoutsMeet'}}};
   let event;try{event=await api(googleCal+'calendars/primary/events?sendUpdates=all&conferenceDataVersion=1',{method:'POST',body:JSON.stringify(payload)})}catch(err){if(/already exists|identifier already exists|409/i.test(errorText(err)))event=await api(googleCal+'calendars/primary/events/'+key);else throw err}
   if(isMeeting){try{await set(base(targetId)+'/events/'+key,{title:payload.summary,kind:'Reunião',date:val(f,'date'),start:start.toISOString(),end:end.toISOString(),description:val(f,'description'),status:'Planejado',calendarId:event.id,htmlLink:event.htmlLink||'',meet:event.hangoutLink||''})}catch(err){throw Error('Evento já criado no Google, mas não registrado no ZoomWeek. Tente salvar novamente: '+errorText(err))}}
   toast('Evento criado no Google Agenda. Convites solicitados ao Google.');if(mode==='agenda')void loadCalendar();
 },'Criar e enviar convites')
}
function encode64(s){const bytes=new TextEncoder().encode(s);let a='';for(const b of bytes)a+=String.fromCharCode(b);return btoa(a)}
function inviteEmail(){let p=shared[selected],url=inviteUrl(selected);form('Enviar acesso ao aluno',field('Destinatário','to',p.email,'email',true)+area('Mensagem','body','Olá, '+p.name+'!\n\nAcesse seu painel de orientação no ZoomWeek usando a conta Google vinculada ao seu e-mail institucional:\n'+url+'\n\nNo painel você poderá acompanhar as tarefas, registrar anotações e consultar os links da pesquisa.'),async f=>{let to=val(f,'to');if(to.toLowerCase()!==p.email.toLowerCase())throw Error('O destinatário deve ser o e-mail autorizado na orientação.');let body=val(f,'body');if(!body.includes(url))body+='\n\n'+url;let mime='To: '+to+'\r\nSubject: =?UTF-8?B?'+encode64('Acesso à orientação · ZoomWeek')+'?=\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n'+encode64(body);await api('https://gmail.googleapis.com/gmail/v1/users/me/messages/send',{method:'POST',body:JSON.stringify({raw:encode64(mime).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')})},'mail');toast('E-mail enviado ao orientando.')},'Enviar por Gmail')}
async function publishLink(id,email){
 if(!canTeach(role)||!user||!email)return;
 const k='studentIndex/'+emailKey(email);
 await set(k+'/email',email);
 await set(k+'/links/'+user.uid+'/'+id,true);
}
function clearViews(){
 unsubs.forEach(f=>f());unsubs=[];dataError='';shared={};priv={};selected=null;student=false;owner=user?.uid;sid=null;
}
function attach(account,nextRole='user',workspace=false){
 session++;loadSeq++;contactsCache=null;clearViews();user=account;owner=account?.uid;role=nextRole;sharedWorkspace=workspace;ownLinks=[];calendarData=[];calendars=[];calError='';loading=false;range='today';calId='primary';tab='timeline';mode='board';
 root.hidden=true;delete document.body.dataset.module;
 $('academicView').hidden=!canTeach(role)||workspace;$('myOrientationView').hidden=true;
 if(!user||workspace)return;
 const currentSession=session;
 if(canTeach(role))activateTeacher(false);
 if(user.emailVerified){
  const candidates=new Map();
  const add=(o,i)=>{if(validID(o)&&validID(i))candidates.set(o+'/'+i,{owner:o,id:i})};
  add(qpOwner,qpStudent);
  const discover=async()=>{
   try{const snap=await ctx.sdk.get(ctx.sdk.ref(ctx.database,'studentIndex/'+emailKey(user.email)));for(const [o,items] of Object.entries(snap.val()?.links||{}))for(const i of Object.keys(items||{}))add(o,i)}catch{}
   const links=await Promise.all([...candidates.values()].map(async v=>{try{const snap=await ctx.sdk.get(ctx.sdk.ref(ctx.database,'mentorships/'+v.owner+'/'+v.id));const p=snap.val();return p?.name&&p.email===account.email?{...v,name:p.name}:null}catch{return null}}));
   if(currentSession!==session)return;
   ownLinks=links.filter(Boolean);$('myOrientationView').hidden=!ownLinks.length;
   if(qpOwner&&qpStudent){const linked=ownLinks.find(x=>x.owner===qpOwner&&x.id===qpStudent);if(linked){/* The shared Kanban opens by default; the orientation tab shows details. */}else if(account.uid!==qpOwner)toast('Este convite não corresponde à conta '+account.email+'. Você pode usar seu quadro pessoal ou sair e trocar de conta.')}
  };void discover();
 }
}
function activateTeacher(open=true){
 if(!canTeach(role)||sharedWorkspace)return;
 clearViews();owner=user.uid;tab='timeline';
 watch('mentorships/'+owner,data=>{shared=data;if(qpOwner===owner&&qpStudent&&data[qpStudent]&&mode==='board'){selected=qpStudent;show('academic')}render();for(const [id,p] of Object.entries(data))if(p.email)void publishLink(id,p.email).catch(console.warn)});
 watch('users/'+owner+'/mentoring',data=>{priv=data;render()});
 if(open)show('academic');
}
function activateStudent(link){
 if(!link||sharedWorkspace)return;
 clearViews();student=true;owner=link.owner;sid=link.id;selected=sid;tab='kanban';show('student');
 watch(base(sid),p=>{shared={[sid]:p.name?p:null};render()});
}
function chooseOrientation(){
 if(ownLinks.length===1){activateStudent(ownLinks[0]);return}
 if(!ownLinks.length)return;
 form('Minhas orientações',select('Orientação','link',ownLinks.map((x,i)=>[String(i),x.name]),'0'),async f=>activateStudent(ownLinks[Number(val(f,'link'))]));
}
export function initAcademic(context){
 ctx=context;root=$('academicPage');dialog=document.createElement('dialog');dialog.className='ac-dialog';document.body.append(dialog);
 $('academicView').addEventListener('click',()=>activateTeacher());$('myOrientationView').addEventListener('click',chooseOrientation);$('agendaView').addEventListener('click',()=>show('agenda'));
 for(let id of ['kanbanView','weekView','keepView','allView','lateView','doneView'])$(id).addEventListener('click',()=>show('board'),{capture:true});
 root.addEventListener('change',async x=>{try{let t=x.target;if(t.dataset.milestone&&!student)await patch(base(selected)+'/milestones/'+t.dataset.milestone,{done:t.checked});if(t.dataset.taskStatus&&(!student||editableStudent(shared[selected])))await patch(base(selected)+'/tasks/'+t.dataset.taskStatus,{status:t.value,updated:new Date().toISOString()})}catch(err){toast(errorText(err));render()}});
 root.addEventListener('click',async ev=>{let b=ev.target.closest('[data-ac]');if(!b)return;let action=b.dataset.ac,id=b.dataset.id,p=shared[selected];if(!student&&mode!=='agenda'&&!canTeach(role))return;if(student&&mode!=='agenda'&&(!['tab','task','task-edit','del-task','note','note-edit','del-note','scope-edit','lit-criterion','lit-criterion-edit','lit-criterion-delete','lit-ref','lit-ref-edit','lit-ref-delete','lit-synthesis','lit-md','lit-tex'].includes(action)||(!['tab','lit-md','lit-tex'].includes(action)&&!editableStudent(p))))return;try{switch(action){
 case'scope-edit':editScope(p);break;case'lit-criterion':case'lit-criterion-edit':editCriterion(p,id);break;case'lit-criterion-delete':if(confirm('Excluir critério?'))await remove(base(selected)+'/literature/criteria/'+id);break;case'lit-ref':case'lit-ref-edit':editReference(p,id);break;case'lit-ref-delete':if(confirm('Excluir referência?'))await remove(base(selected)+'/literature/references/'+id);break;case'lit-synthesis':form('Síntese e diferencial',area('Diferencial em relação à literatura','synthesis',p.literature?.synthesis),async f=>set(base(selected)+'/literature/synthesis',val(f,'synthesis')));break;case'lit-md':case'lit-tex':exportLiterature(p,action==='lit-tex');break;
 case'new':profile();break;case'edit':profile(selected);break;case'open':selected=id;tab='timeline';render();break;case'back':selected=null;render();break;case'tab':tab=id;render();break;
 case'kinds':form('Tipos de evento',area('Tipos personalizados (um por linha)','types',(priv.settings?.kinds||[]).join('\n')),async f=>set('users/'+user.uid+'/mentoring/settings/kinds',val(f,'types').split('\n').map(x=>x.trim()).filter(Boolean)));break;
 case'overview':overview();break;case'career':career();break;case'lifecycle':editLifecycle();break;case'completion-edit':completionForm(p,selected,true);break;case'milestone':editMilestone();break;case'milestone-edit':editMilestone(id);break;
 case'advance':form('Avanço consolidado',area('Avanço','advance',p.lastAdvance)+field('Data','date',date(),'date',true),async f=>patch(base(selected),{lastAdvance:val(f,'advance'),lastAdvanceDate:val(f,'date')}));break;
 case'focus':form('Foco atual',area('Atividade atual','focus',p.currentFocus)+area('Próxima entrega','delivery',p.nextDelivery)+field('Prazo da entrega','date',p.deliveryDate,'date'),async f=>patch(base(selected),{currentFocus:val(f,'focus'),nextDelivery:val(f,'delivery'),deliveryDate:val(f,'date')}));break;
 case'finish':{let v=p.events[id];form('Finalizar reunião',area('Registro privado da reunião','notes')+area('Avanço consolidado (compartilhado)','advance',p.lastAdvance)+area('Foco atual (compartilhado)','focus',p.currentFocus)+area('Próxima entrega (compartilhada)','delivery',p.nextDelivery)+field('Prazo','due',p.deliveryDate,'date')+'<label><input type="checkbox" name="makeTask" style="width:auto" checked> Criar tarefa compartilhada para a próxima entrega</label>',async f=>{let updates={},path=base(selected),privatePath=privateBase(selected);updates[path+'/events/'+id+'/status']='Concluído';updates[path+'/lastAdvance']=val(f,'advance');if(val(f,'advance')!==p.lastAdvance)updates[path+'/lastAdvanceDate']=date();updates[path+'/currentFocus']=val(f,'focus');updates[path+'/nextDelivery']=val(f,'delivery');updates[path+'/deliveryDate']=val(f,'due');if(val(f,'notes'))updates[privatePath+'/notes/'+uid()]={title:'Reunião · '+v.title,date:date(),text:val(f,'notes'),createdBy:user.uid};if(f.has('makeTask')&&val(f,'delivery'))updates[path+'/tasks/'+uid()]={title:val(f,'delivery'),description:'Entrega acordada na reunião de orientação',due:val(f,'due'),status:'planned',createdBy:user.uid,updated:new Date().toISOString()};await ctx.sdk.update(ctx.sdk.ref(ctx.database),updates);if(f.has('makeTask')&&val(f,'delivery')){const target=selected;const snap=await ctx.sdk.get(ctx.sdk.ref(ctx.database,base(target)));const profile=snap.val();await ctx.sdk.runTransaction(ctx.sdk.ref(ctx.database,sharedPath(owner,target)),raw=>{const old=raw?JSON.parse(raw.payload):null;const merged=mergeLegacy(old,profile,window.zoomBoard.initial);if(raw&&JSON.stringify(merged)===raw.payload)return;return {rev:(raw?.rev||0)+1,payload:JSON.stringify(merged)}},{applyLocally:false})}});break}
 case'event':editEvent();break;case'event-edit':editEvent(id);break;case'del-event':if(confirm('Excluir o registro? O evento do Google Agenda não é alterado.'))await remove(base(selected)+'/events/'+id);break;
 case'note':editNote();break;case'note-edit':editNote(id);break;case'del-note':if(confirm('Excluir anotação?'))await remove((student?base(selected)+'/studentNotes':privateBase(selected)+'/notes')+'/'+id);break;
 case'task':editTask();break;case'task-edit':editTask(id);break;case'del-task':if(confirm('Excluir tarefa compartilhada?'))await remove(base(selected)+'/tasks/'+id);break;
 case'research-add':case'research-edit':editResearch(id);break;case'research-delete':if(confirm('Excluir registro?'))await remove(privateBase(selected)+'/'+id.replace(':','/'));break;
 case'link':editLink();break;case'link-edit':editLink(id);break;case'del-link':if(confirm('Remover link?'))await remove(base(selected)+'/links/'+id);break;
 case'meeting':calendarForm({p});break;case'invite':inviteEmail();break;case'copy':try{await navigator.clipboard.writeText(inviteUrl(selected));toast('Link copiado.')}catch{form('Link do painel',field('Copie o link','url',inviteUrl(selected),'url'),async()=>{},'Fechar')}break;case'report':exportReport();break;
 case'task-calendar':calendarForm({task:p.tasks[id]});break;case'calendar-new':calendarForm();break;case'calendar-connect':await loadCalendar();break;case'range':range=id;if(validCalendarToken())await loadCalendar();else render();break;
 case'calendar-to-task':{let x=calendarData.find(v=>v.sourceCalendar+'|'+v.id===id);if(x){let due=x.start.date||(new Date(x.start.dateTime).toLocaleDateString('sv-SE'));if(window.zoomBoard.addCalendarTask({title:x.summary||'Compromisso',description:x.description||'',url:safeURL(x.htmlLink),due,calendarEventId:id}))toast('Tarefa criada no Kanban pessoal.');else toast('Este compromisso já tem uma tarefa.')}break}
 }}catch(err){toast(errorText(err))}});
 window.zoomAcademic={taskToCalendar:task=>calendarForm({task}),showAdmin:()=>show('admin')};return {attach}
}

function scopeItems(v){return String(v||'').split('\n').map(x=>x.trim()).filter(Boolean)}
function scopeDisplay(v){let a=scopeItems(v);return a.length?a.map(e).join('<br>'):'A definir'}
function scopeFields(p,topic=true){return (topic?area('Tema','topic',p.topic):'')+['contributions','products'].map((k,i)=>'<div class="ac-scope-list"><b>'+['Contribuições','Subprodutos'][i]+'</b><div data-scope-list="'+k+'">'+scopeItems(p[k]).map(v=>scopeRow(k,v)).join('')+'</div><button type="button" class="secondary" data-scope-add="'+k+'">+ Adicionar item</button></div>').join('')}
function scopeRow(k,v=''){return '<div class="ac-scope-row"><input name="'+k+'" value="'+e(v)+'" maxlength="2000" aria-label="Item"><button type="button" class="secondary" data-scope-remove>Remover</button></div>'}
function bindScope(){dialog.querySelectorAll('[data-scope-add]').forEach(b=>b.onclick=()=>{let k=b.dataset.scopeAdd;dialog.querySelector('[data-scope-list="'+k+'"]').insertAdjacentHTML('beforeend',scopeRow(k));bindScope()});dialog.querySelectorAll('[data-scope-remove]').forEach(b=>b.onclick=()=>b.parentElement.remove())}
function scopeValue(f,k){return f.getAll(k).map(v=>String(v).replace(/[\r\n]+/g,' ').trim()).filter(Boolean).join('\n')}
function editScope(p){let path=base(selected);form('Editar escopo da pesquisa',scopeFields(p),async f=>patch(path,{topic:val(f,'topic'),contributions:scopeValue(f,'contributions'),products:scopeValue(f,'products')}));bindScope()}
function litData(p){return {criteria:list(p.literature?.criteria),refs:list(p.literature?.references),synthesis:p.literature?.synthesis||''}}
function literatureView(p,ro){let {criteria,refs,synthesis}=litData(p);let attr=id=>'data-id="'+e(id)+'"';return '<article class="ac-panel"><div class="ac-top"><h2>Trabalhos relacionados</h2><div class="ac-menu">'+(!ro?btn('lit-ref','+ Referência')+btn('lit-criterion','+ Critério'):'')+btn('lit-md','Exportar MD')+btn('lit-tex','Exportar .tex')+'</div></div><div class="ac-lit-scroll"><table class="ac-lit-table"><thead><tr><th>Referência</th>'+criteria.map(c=>'<th>'+e(c.name)+(!ro?'<div>'+btn('lit-criterion-edit','Editar',attr(c.id))+btn('lit-criterion-delete','Excluir',attr(c.id))+'</div>':'')+'</th>').join('')+'<th>Detalhes</th></tr></thead><tbody>'+refs.map(r=>'<tr><td>'+(safeURL(r.url)?'<a href="'+e(safeURL(r.url))+'" target="_blank" rel="noopener noreferrer">'+e(r.name)+'</a>':e(r.name))+'</td>'+criteria.map(c=>'<td>'+e(r.values?.[c.id]||'—')+'</td>').join('')+'<td><details><summary>Ver detalhes</summary><b>Proposta</b><p>'+e(r.proposal)+'</p><b>Pontos fortes</b><p>'+e(r.strengths)+'</p><b>Limitações</b><p>'+e(r.limitations)+'</p></details>'+(!ro?btn('lit-ref-edit','Editar',attr(r.id))+btn('lit-ref-delete','Excluir',attr(r.id)):'')+'</td></tr>').join('')+'</tbody></table></div>'+(!refs.length?'<p class="muted">Nenhuma referência cadastrada.</p>':'')+'</article><article class="ac-panel"><h3>Síntese e diferencial da pesquisa</h3><p class="ac-preserve">'+e(synthesis||'A definir')+'</p>'+(!ro?btn('lit-synthesis','Editar síntese'):'')+'</article>'}
function editCriterion(p,id){let path=base(selected)+'/literature/criteria/'+(id||uid());form(id?'Editar critério':'Novo critério',field('Nome do critério','name',p.literature?.criteria?.[id]?.name,'text',true),async f=>set(path,{name:val(f,'name')}))}
function editReference(p,id){let r=p.literature?.references?.[id]||{},criteria=litData(p).criteria,path=base(selected)+'/literature/references/'+(id||uid());form(id?'Editar referência':'Nova referência',field('Referência bibliográfica','name',r.name,'text',true)+field('URL ou DOI (https://doi.org/...)','url',r.url,'url',true)+criteria.map(c=>area(c.name,'criterion-'+c.id,r.values?.[c.id])).join('')+area('O que o artigo propõe?','proposal',r.proposal)+area('Quais são os pontos fortes (novidades aproveitáveis)?','strengths',r.strengths)+area('Quais são as limitações (o que falta)?','limitations',r.limitations),async f=>{let url=safeURL(val(f,'url'));if(!url)throw Error('Informe uma URL HTTP ou HTTPS.');await patch(path,{name:val(f,'name'),url,proposal:val(f,'proposal'),strengths:val(f,'strengths'),limitations:val(f,'limitations'),...Object.fromEntries(criteria.map(c=>['values/'+c.id,val(f,'criterion-'+c.id)]))})})}
function exportLiterature(p,tex){let {criteria,refs,synthesis}=litData(p),md=v=>String(v||'').replace(/\|/g,'\\|').replace(/\r?\n/g,' '),t=v=>String(v||'').replace(/[\\{}$&#_%~^]/g,c=>({'\\':'\\textbackslash{}','~':'\\textasciitilde{}','^':'\\textasciicircum{}'}[c]||'\\'+c)),head=['Referência',...criteria.map(c=>c.name)],rows=refs.map(r=>[r.name,...criteria.map(c=>r.values?.[c.id]||'')]);let body;if(tex){body='\\documentclass{article}\n\\usepackage[utf8]{inputenc}\n\\usepackage{hyperref,tabularx}\n\\begin{document}\n\\section{Trabalhos relacionados}\n\\begin{tabularx}{\\textwidth}{'+ 'X'.repeat(head.length)+'}\n'+[head,...rows].map(row=>row.map(t).join(' & ')+' \\\\').join('\n')+'\n\\end{tabularx}\n'+refs.map(r=>'\\subsection{'+t(r.name)+'}\n\\url{'+String(safeURL(r.url)).replace(/[{}\\]/g,encodeURIComponent)+'}\n'+['proposal','strengths','limitations'].map((k,i)=>'\\paragraph{'+['Proposta','Pontos fortes','Limitações'][i]+'} '+t(r[k])).join('\n')).join('\n')+'\n\\section{Síntese e diferencial}\n'+t(synthesis)+'\n\\end{document}\n'}else{body='# Trabalhos relacionados\n\n| '+head.map(md).join(' | ')+' |\n| '+head.map(()=> '---').join(' | ')+' |\n'+rows.map((row,i)=>'| ['+md(row[0])+']('+safeURL(refs[i].url)+') | '+row.slice(1).map(md).join(' | ')+(row.length>1?' |':'')).join('\n')+'\n\n'+refs.map(r=>'## '+r.name+'\n\n'+['proposal','strengths','limitations'].map((k,i)=>'**'+['Proposta','Pontos fortes','Limitações'][i]+':** '+(r[k]||'')).join('\n\n')).join('\n\n')+'\n\n## Síntese e diferencial\n'+synthesis}let url=URL.createObjectURL(new Blob([body],{type:'text/plain;charset=utf-8'})),a=document.createElement('a');a.href=url;a.download='trabalhos-relacionados.'+(tex?'tex':'md');a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
let contactsCache=null;
function bindContacts(onSelection=()=>{}){
 const toggle=$('ac-contacts'),target=$('ac-contact-results'),name=$('ac-name'),email=$('ac-email'),nameLabel=$('ac-name-label');
 if(!toggle||!target||!name||!email)return;
 const emailField=email.closest('.field'),epoch=session,account=user.uid,mentor=owner;
 const alive=()=>epoch===session&&user?.uid===account&&owner===mentor&&target.isConnected&&dialog.open;
 const existing=()=>new Set(Object.values(shared).map(p=>String(p.email||'').trim().toLowerCase()));
 const normalize=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
 const chosen=new Map();
 let enabled=false,loading=false,filter='all',query='',manualEmail=email.value;
 target.innerHTML='<div class="ac-contact-toolbar"><div class="ac-contact-filters" role="group" aria-label="Filtrar contatos"><button type="button" data-filter="all" aria-pressed="true">Todos</button><button type="button" data-filter="available" aria-pressed="false">Disponíveis</button><button type="button" data-filter="selected" aria-pressed="false">Selecionados</button></div><button type="button" class="ac-contact-refresh" data-refresh title="Atualizar contatos" aria-label="Atualizar contatos"><span aria-hidden="true">↻</span> Atualizar</button></div><div class="ac-contact-meta"><span data-total></span><span data-count role="status"></span></div><div data-error class="ac-contact-error" role="alert" hidden></div><div data-list class="ac-contact-list" role="group" aria-label="Resultados encontrados"></div><div class="ac-contact-footer"><button type="button" class="ac-contact-clear" data-clear hidden>Limpar seleção</button><span data-batch-note class="ac-contact-note" hidden>Configure cada orientação individualmente.</span><button type="button" class="ac-contact-done" data-done>Concluir</button></div>';
 const list=target.querySelector('[data-list]'),count=target.querySelector('[data-count]'),total=target.querySelector('[data-total]'),refresh=target.querySelector('[data-refresh]'),error=target.querySelector('[data-error]'),clear=target.querySelector('[data-clear]'),note=target.querySelector('[data-batch-note]'),done=target.querySelector('[data-done]');
 function drawCount(){
  const n=chosen.size;
  count.textContent=n===1?'1 selecionado':n+' selecionados';
  clear.hidden=n===0;note.hidden=n<2;done.textContent=n>1?'Configurar '+n+' alunos':'Concluir';
  toggle.classList.toggle('has-selection',n>0);
  toggle.querySelector('span:nth-child(2)').textContent=n?'Contatos Google · '+n:'Contatos Google';
  for(const b of target.querySelectorAll('[data-filter]'))b.setAttribute('aria-pressed',String(b.dataset.filter===filter));
 }
 function fieldsAfterSelection(previous){
  const n=chosen.size,single=n===1?[...chosen.values()][0]:null;
  if(previous===0&&n>0)manualEmail=email.value;
  name.required=n===0;email.required=n===0;
  emailField.hidden=n>1;
  email.readOnly=enabled&&n===1;
  if(single)email.value=single.email;
  else if(n>1)email.value='';
  else if(previous>0)email.value=manualEmail;
  drawCount();onSelection([...chosen.values()]);
 }
 function drawList(){
  if(!alive())return;
  const registered=existing(),term=normalize(query);
  const previous=chosen.size;for(const id of chosen.keys())if(registered.has(id))chosen.delete(id);
  if(chosen.size!==previous)fieldsAfterSelection(previous);
  const source=filter==='selected'?[...chosen.values()]:(contactsCache||[]);
  const visible=source.filter(c=>(filter!=='available'||!registered.has(c.email))&&(!term||normalize(c.name+' '+c.email).includes(term)));
  total.textContent=contactsCache?visible.length+(visible.length===1?' contato':' contatos'):'';
  drawCount();list.replaceChildren();list.setAttribute('aria-busy',String(loading));
  if(!visible.length){
   const empty=document.createElement('div');empty.className='ac-contact-empty';
   empty.textContent=loading&&!contactsCache?'Carregando contatos…':filter==='selected'&&!chosen.size?'Nenhum contato selecionado.':error.hidden?'Nenhum contato encontrado.':'Não foi possível carregar a lista.';
   list.append(empty);return;
  }
  const fragment=document.createDocumentFragment();
  for(const c of visible){
   const row=document.createElement('label');row.className='ac-contact-row';
   const check=document.createElement('input');check.type='checkbox';check.checked=chosen.has(c.email);check.disabled=registered.has(c.email);
   row.classList.toggle('is-registered',check.disabled);row.classList.toggle('is-selected',check.checked);
   check.setAttribute('aria-label','Selecionar '+c.name);
   const info=document.createElement('span');info.className='ac-contact-info';
   const title=document.createElement('span');title.className='ac-contact-name';title.textContent=c.name;
   const address=document.createElement('span');address.className='ac-contact-address';address.textContent=c.email;
   info.append(title,address);row.append(check,info);
   if(check.disabled){const tag=document.createElement('span');tag.className='ac-contact-registered';tag.textContent='Cadastrado';row.append(tag)}
   check.onchange=()=>{const previous=chosen.size;if(check.checked)chosen.set(c.email,c);else chosen.delete(c.email);row.classList.toggle('is-selected',check.checked);fieldsAfterSelection(previous);if(filter==='selected')drawList()};
   fragment.append(row);
  }
  list.append(fragment);
 }
 function setEnabled(on){
  if(enabled===on)return;
  enabled=on;target.hidden=!on;toggle.setAttribute('aria-expanded',String(on));
  if(on){
   if(!chosen.size)query=name.value;
   nameLabel.textContent='Nome ou e-mail';name.placeholder='Buscar nome ou e-mail nos contatos';name.autocomplete='off';name.readOnly=false;name.value=query;
   name.required=chosen.size===0;email.required=chosen.size===0;email.readOnly=chosen.size===1;
   emailField.hidden=chosen.size>1;
   drawList();name.focus();if(!contactsCache&&!loading)void load();
  }else{
   query=name.value;name.placeholder='Nome completo';name.autocomplete='name';
   const n=chosen.size;nameLabel.textContent=n>1?'Orientandos':'Nome';
   if(n===1){const c=[...chosen.values()][0];name.value=c.name;email.value=c.email}
   else if(n>1)name.value=n+' contatos selecionados';
   name.readOnly=n>1;name.required=n===0;email.required=n===0;email.readOnly=false;emailField.hidden=n>1;
  }
  drawCount();
 }
 async function load(refreshNow=false){
  if(!alive()||loading)return;
  if(!refreshNow&&contactsCache){drawList();return}
  loading=true;refresh.disabled=true;refresh.innerHTML='<span aria-hidden="true">↻</span> Atualizando…';error.hidden=true;drawList();
  try{
   const found=new Map();let next;
   do{
    const params=new URLSearchParams({personFields:'names,emailAddresses',pageSize:'1000'});if(next)params.set('pageToken',next);
    const data=await api('https://people.googleapis.com/v1/people/me/connections?'+params,{},'contacts');if(!alive())return;
    for(const person of data.connections||[])for(const address of person.emailAddresses||[]){const key=String(address.value||'').trim().toLowerCase();if(key)found.set(key,{name:person.names?.[0]?.displayName||key,email:key})}
    next=data.nextPageToken;
   }while(next);
   if(!alive())return;contactsCache=[...found.values()].sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'));
  }catch(err){if(alive()){error.textContent=errorText(err);error.hidden=false}}
  finally{loading=false;if(alive()){refresh.disabled=false;refresh.innerHTML='<span aria-hidden="true">↻</span> Atualizar';drawList()}}
 }
 function manualEdit(){
  if(enabled)return;
  if(chosen.size===1){chosen.clear();name.required=true;email.required=true;drawCount();onSelection([])}
 }
 name.addEventListener('input',()=>{if(!enabled){manualEdit();return}query=name.value;drawList()});
 email.addEventListener('input',manualEdit);
 toggle.onclick=()=>setEnabled(!enabled);
 refresh.onclick=()=>load(true);
 done.onclick=()=>{setEnabled(false);if(chosen.size>1){const first=$('ac-batch-profile')?.querySelector('select');if(first){first.focus();return}}toggle.focus()};
 clear.onclick=()=>{const previous=chosen.size;chosen.clear();fieldsAfterSelection(previous);drawList();name.focus()};
 for(const b of target.querySelectorAll('[data-filter]'))b.onclick=()=>{filter=b.dataset.filter;if(filter==='selected'){query='';name.value=''}drawList();list.scrollTop=0};
 // A closed single selection is now an editable manual entry. An open selection or batch
 // uses the selected contacts rather than mistaking the search query for a person's name.
 target.selectedContacts=()=>enabled||chosen.size>1?[...chosen.values()]:[];
 drawCount();
}

// Keep the upcoming agenda current without additional API calls.
setInterval(()=>{if(mode==='agenda'&&user&&root&&!root.hidden&&!loading&&!dialog?.open)renderAgenda()},60000);

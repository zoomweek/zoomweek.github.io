export const lifecycle=p=>p.lifecycle||(p.archived?'archived':'active');
export const sharedPath=(owner,id)=>'mentorships/'+owner+'/'+id+'/board';
export const makeLink=(owner,id,board=false)=>{const u=new URL(location.pathname,location.origin);u.searchParams.set('mentor',owner);u.searchParams.set('student',id);if(board)u.searchParams.set('workspace','orientation');return u.href};
export function mergeLegacy(value,p,initial){
 const b=value?JSON.parse(JSON.stringify(value)):initial();
 if(!value)b.title='Orientação · '+p.name;
 const done=new Set(Array.isArray(b.legacyTasks)?b.legacyTasks:[]);
 for(const [id,t] of Object.entries(p.tasks||{})){
   if(done.has(id))continue;
   if(!b.lists.some(l=>l.cards.some(c=>c.id===id))){
     let status=['planned','progress','done'].includes(t.status)?t.status:'planned';
     let target=b.lists.find(l=>status==='done'?/finaliz|conclu/i.test(l.name):status==='progress'?/execu|andamento/i.test(l.name):/entrada|planej/i.test(l.name))||b.lists[0];
     if(!target){target={id:'orientation-inbox',name:'Caixa de entrada',cards:[]};b.lists.push(target)}
     target.cards.push({id,title:String(t.title||'Tarefa'),description:String(t.description||''),due:/^\d{4}-\d{2}-\d{2}$/.test(t.due||'')?t.due:'',status,priority:2,labels:[],cover:'',url:'',parentId:null,createdAt:t.updated||'',updatedAt:t.updated||''});
   }
   done.add(id);
 }
 b.legacyTasks=[...done];return b;
}
export function taskList(p){
 let b;try{b=JSON.parse(p.board?.payload||'null')}catch{}
 if(!b||!Array.isArray(b.lists))return Object.values(p.tasks||{});
 const imported=new Set(b.legacyTasks||[]);
 return [...b.lists.flatMap(l=>l.cards||[]),...Object.entries(p.tasks||{}).filter(([id])=>!imported.has(id)).map(([id,t])=>({...t,id}))];
}

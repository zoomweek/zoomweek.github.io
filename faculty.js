// Academic relationships are keyed by owner UID + an independent relationship ID.
export const MODES=['IC','TCC','Mestrado','Doutorado','Extensão'];
export const validID=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
export const normalizeEmail=x=>String(x||'').trim().toLowerCase();
export const validEmail=x=>/^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/.test(x)&&x.length<=320;
export const relationKey=(uid,owner,id)=>owner===uid?id:owner+'~'+id;
export function relationship(uid,key){
 const parts=String(key||'').split('~');
 return parts.length===2?{owner:parts[0],id:parts[1]}:{owner:uid,id:parts[0]};
}
export const isPartner=(u,p)=>u?.emailVerified===true&&u.email===p?.partnerEmail;
export const canManage=(u,owner,p)=>u?.uid===owner||isPartner(u,p);
export function facultyDescription(p){
 const co=p.advisorRole==='coadvisor',own=p.ownerName||'Professor responsável pelo cadastro',other=p.partnerName||p.partnerEmail;
 return (co?'Coorientador: ':'Orientador: ')+own+(other?' · '+(co?'Orientador: ':'Coorientador: ')+other:'');
}
export const relationLabel=p=>[p.name,p.level,p.start,p.lifecycle==='completed'?'Concluída':p.lifecycle==='archived'?'Arquivada':p.lifecycle==='withdrawn'?'Desistência':p.lifecycle==='suspended'?'Suspensa':p.lifecycle==='cancelled'?'Cancelada':'Em andamento'].filter(Boolean).join(' · ');

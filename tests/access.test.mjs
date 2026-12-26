import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const rules=JSON.parse(readFileSync(new URL('../database.rules.json',import.meta.url))).rules;
const helpers=await import('data:text/javascript;base64,'+readFileSync(new URL('../faculty.js',import.meta.url)).toString('base64'));
const owner='owner1',student='record1',partner='partner1',other='other1';
const ownEmail='silvioquincozes@unipampa.edu.br',partnerEmail='partner@example.edu',studentEmail='student@example.edu',otherEmail='other@example.edu';
const authFor=(uid,email,verified=true)=>({uid,token:{email,email_verified:verified}});
const own=authFor(owner,ownEmail),co=authFor(partner,partnerEmail),unrelated=authFor(other,otherEmail),learner=authFor('student1',studentEmail),anonymous=null;
const record={name:'Aluno',email:studentEmail,level:'Mestrado',start:'2026-01-01',end:'2027-01-01',advisorRole:'advisor',ownerName:'Principal',partnerEmail,partnerName:'Parceiro',topic:'Pesquisa'};
const database={roles:{[other]:'professor'},facultyClaims:{[partner]:{key:'partner'}},facultyInvites:{partner:{email:partnerEmail,active:true,created:'2026-01-01'}},mentorships:{[owner]:{[student]:record,otherRecord:{...record,partnerEmail:'other@example.edu'}}},facultyLinks:{partner:{email:partnerEmail}}};
class Snap {
 constructor(v){this.v=v??null}
 child(path){return new Snap(String(path).split('/').filter(Boolean).reduce((v,k)=>v?.[k],this.v))}
 val(){return this.v}
 exists(){return this.v!==null}
 isString(){return typeof this.v==='string'}
 isNumber(){return typeof this.v==='number'}
 isBoolean(){return typeof this.v==='boolean'}
 hasChildren(keys){return keys.every(k=>this.child(k).exists())}
}
function decision(expr,auth,data=record,newData=data,db=database,extra={}){
 const vars={auth,root:new Snap(db),data:new Snap(data),newData:new Snap(newData),$owner:owner,$student:student,$uid:partner,$key:'partner',...extra};
 return new Function(...Object.keys(vars),'return Boolean('+expr+')')(...Object.values(vars))
}
const scope=rules.mentorships.$owner,rel=scope.$student;
test('Owner list is restricted: partner, unrelated professor, student and anonymous denied',()=>{
 for(const u of [co,unrelated,learner,anonymous])assert.equal(decision(scope['.read'],u),false);
 assert.equal(decision(scope['.read'],own),true);
});
test('Shared record read permits only owner, exact verified partner with active faculty entitlement and student',()=>{
 for(const u of [own,co,learner])assert.equal(decision(rel['.read'],u),true);
 for(const u of [unrelated,anonymous,authFor(partner,partnerEmail,false),authFor('impostor',partnerEmail)])assert.equal(decision(rel['.read'],u),false);
 assert.equal(decision(rel['.read'],co,{...record,partnerEmail:otherEmail}),false);
 const revoked={...database,facultyInvites:{partner:{email:partnerEmail,active:false}}};
 assert.equal(decision(rel['.read'],co,record,record,revoked),false);
});
test('Partner can edit academic data, but cannot transfer identities, replace responsible professors or erase record',()=>{
 assert.equal(decision(rel['.write'],co,record,{...record,topic:'Revised topic',level:'Doutorado'}),true);
 for(const change of [{email:otherEmail},{partnerEmail:otherEmail},{advisorRole:'coadvisor'},{ownerName:'Other'},{partnerName:'Other'}])assert.equal(decision(rel['.write'],co,record,{...record,...change}),false);
 assert.equal(decision(rel['.write'],co,record,null),false);
 assert.equal(decision(rel['.write'],unrelated,record,record),false);
 assert.equal(decision(rel['.write'],learner,record,{...record,partnerEmail:otherEmail}),false);
});
test('Only exact verified invitee can claim active invitation; no self-promotion or third-party writes',()=>{
 const claim=rules.facultyClaims.$uid['.write'];
 assert.equal(decision(claim,co,null,{key:'partner'}),true);
 for(const u of [learner,unrelated,authFor(partner,partnerEmail,false),anonymous])assert.equal(decision(claim,u,null,{key:'partner'}),false);
 assert.equal(decision(claim,co,null,{key:'fake'}),false);
 assert.equal(decision(rules.facultyInvites.$key['.write'],co),false);
 assert.equal(decision(rules.facultyInvites.$key['.write'],own),true);
});
test('Shared link index can only be maintained by owner for the actual authorized partner',()=>{
 const expr=rules.facultyLinks.$key.links.$owner.$student['.write'];
 assert.equal(decision(expr,own,null,true),true);
 assert.equal(decision(expr,co,null,true),false);
 assert.equal(decision(expr,own,null,true,{...database,facultyLinks:{partner:{email:otherEmail}}}),false);
 assert.equal(decision(rules.facultyLinks.$key['.read'],co,{email:partnerEmail}),true);
 assert.equal(decision(rules.facultyLinks.$key['.read'],unrelated,{email:partnerEmail}),false);
});
test('Personal boards and private notes are owner only, even for shared partner',()=>{
 assert.equal(decision(rules.users.$uid.board['.read'],co,record,record,database,{$uid:owner}),false);
 assert.equal(decision(rules.users.$uid.mentoring['.read'],co,record,record,database,{$uid:owner}),false);
 assert.equal(decision(rules.users.$uid.mentoring['.read'],co,record,record,database,{$uid:partner}),true);
});
test('Distinct relationships for same email route independently, including Extensão',()=>{
 assert.ok(helpers.MODES.includes('Extensão'));
 assert.deepEqual(helpers.relationship(owner,helpers.relationKey(owner,owner,'a')),{owner,id:'a'});
 assert.deepEqual(helpers.relationship(partner,helpers.relationKey(partner,owner,'a')),{owner,id:'a'});
 assert.notEqual(helpers.relationKey(partner,owner,'a'),helpers.relationKey(partner,owner,'b'));
 assert.notEqual(helpers.relationKey(partner,owner,'a'),helpers.relationKey(partner,partner,'a'));
});

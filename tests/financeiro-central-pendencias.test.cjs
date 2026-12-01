'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
test('Pendências por natureza e data não misturam compromissos',()=>{
 const window={};vm.runInNewContext(read('financeiro-pendencias.js'),{window,document:{readyState:'loading',addEventListener(){},getElementById(){return null}},Intl,Date});
 const rows=[{kind:'boleto',vencimento:'2026-11-25',rest:10000},{kind:'cartao',vencimento:null,rest:20000},{kind:'receber',vencimento:'2026-11-25',rest:30000},{kind:'cartao',vencimento:'2026-11-26',rest:40000},{kind:'boleto',vencimento:'2026-11-30',rest:50000}];
 const r=window.frPendingUI.summarizeAgenda(rows,'2026-11-26');
 assert.equal(r['bills-late'].count,1);assert.equal(r['bills-late'].amount,10000);
 assert.equal(r['card-undated'].count,1);assert.equal(r['card-late'].count,0);
 assert.equal(r['receive-late'].amount,30000);assert.equal(r.today.count,1);
});
test('Cada pendência possui destino e fonte e a consulta não altera registros',()=>{
 const html=read('financeiro.html'),src=read('financeiro-pendencias.js');
 for(const key of ['bills-late','receive-late','card-late','today','bill-undated','card-undated','receive-undated','itau-new','itau-review','cash-category','card-planilha','card-importado'])assert.match(html,new RegExp('data-fp-action="'+key+'"'));
 assert.match(src,/state==='error'\?'Indisp\.'/);
 // Map.delete removes only local UI state; it is not a database write.
 assert.doesNotMatch(src.replaceAll('values.delete(id)',''),/\.insert\(|\.update\(|\.delete\(|\.rpc\(/);
 assert.doesNotMatch(src,/\bdb\s*\./);
 assert.match(read('financeiro-agenda-faturas.js'),/filter==='hoje'&&f.vencimento!==day/);
 assert.match(read('financeiro-historico.js'),/publish\('itau',null\)/);
});
test('Mostra apenas contagens positivas, oculta grupos vazios e diferencia falha de ausência de pendências',()=>{
 const elements=new Map();
 const make=()=>({hidden:false,textContent:'',classList:{toggle(){}}});
 const el=id=>{if(!elements.has(id))elements.set(id,make());return elements.get(id)};
 const groups=[['bills-late','receive-late','card-late','today'],['bill-undated','card-undated','receive-undated'],['itau-new','itau-review','cash-category'],['card-planilha','card-importado']].map(ids=>({...make(),querySelectorAll:()=>ids.map(id=>el('fp-'+id+'-tile'))}));
 el('fp-center').querySelectorAll=()=>groups;
 const window={};vm.runInNewContext(read('financeiro-pendencias.js'),{window,document:{readyState:'loading',addEventListener(){},getElementById:el},Intl,Date});
 const ui=window.frPendingUI,zero=group=>Object.fromEntries(ui.__test.keys[group].map(id=>[id,{count:0}]));
 for(const group of Object.keys(ui.__test.keys))ui.publish(group,zero(group));
 assert.ok(groups.every(g=>g.hidden));
 assert.equal(el('fp-note').hidden,true);
 assert.equal(el('fp-status').textContent,'Nenhuma pendência financeira no momento.');
 ui.publish('agenda',{...zero('agenda'),'bills-late':{count:3,amount:15000}});
 assert.equal(el('fp-bills-late-tile').hidden,false);
 assert.equal(el('fp-receive-late-tile').hidden,true);
 assert.equal(groups[0].hidden,false);
 assert.ok(groups.slice(1).every(g=>g.hidden));
 assert.equal(el('fp-note').hidden,false);
 ui.publish('agenda',zero('agenda'));
 assert.ok(groups.every(g=>g.hidden));
 ui.publish('itau',null);
 assert.ok(groups.every(g=>g.hidden));
 assert.match(el('fp-status').textContent,/Consulta indisponível: Itaú/);
 assert.doesNotMatch(el('fp-status').textContent,/Nenhuma pendência/);
 ui.publish('itau',{...zero('itau'),'itau-new':{count:2}});
 assert.equal(el('fp-itau-new-tile').hidden,false);
 assert.equal(groups[2].hidden,false);
});

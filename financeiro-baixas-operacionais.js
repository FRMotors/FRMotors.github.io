/* FR Motors | Dar baixa sem duplicar pagamentos.
 * Boletos operacionais + boletos avulsos, com vínculo a saídas CONFIRMADAS
 * do Fluxo de Caixa. A tela antiga de baixas de teste continua isolada. */
(function(){
'use strict';
const $=id=>document.getElementById(id);
const brl=v=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(Number(v)||0);
const dateBR=s=>s?String(s).slice(0,10).split('-').reverse().join('/'):'Sem data';
const esc=x=>String(x??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const cents=x=>Math.round(Number(x)*100);
const write=(id,t)=>{if($(id))$(id).textContent=t};
let accounts=[],avulsos=[],links=[],importedLinks=[],movements=[],otherUsed=new Set(),testUsed=new Set(),suppliers=new Map();
let loading=null,busy=false,deleteTarget=null,editingManualId=null;
let payTarget=null,payOpening=false,payReady=false,payDocsReady=false,payVersion=0;
const byId=new Map();
function validAmount(x){const n=Number(x),c=Math.round(n*100);return Number.isFinite(n)&&n>=0&&Number.isSafeInteger(c)&&Math.abs(n*100-c)<.00001?c:null}
async function allRows(builder,max=15000){
 const out=[],size=500;
 for(let i=0;i<max;i+=size){
  const {data,error}=await builder().range(i,i+size-1);
  if(error)throw error;
  out.push(...(data||[]));
  if(!data||data.length<size)return out;
 }
 throw Error('Consulta extensa demais; dados não carregados por completo.');
}
const paidLinks=()=>{
 const cp=new Map(),manual=new Map(),movement=new Set();
 links.forEach(x=>{
  if(x.conta_pagar_id)cp.set(x.conta_pagar_id,x);
  if(x.boleto_avulso_id)manual.set(x.boleto_avulso_id,{...x,source:'fluxo'});
  movement.add('fluxo:'+x.movimento_id);
 });
 importedLinks.forEach(x=>manual.set(x.boleto_avulso_id,{...x,source:'extrato'}));
 return {cp,manual,movement};
};
function collectOpen(){
 const linked=paidLinks();
 const list=[];
 accounts.forEach(x=>{
  if(x.situacao!=='aberto'||linked.cp.has(x.id))return;
  list.push({tipo:'homologado',id:x.id,fornecedor:x.fornecedor_nome,descricao:x.descricao,
   valor:Number(x.valor_referencia),valorConfirmado:x.valor_cheio_informado==null?null:Number(x.valor_cheio_informado),vencimento:x.vencimento,origem:'Planilha homologada',
   fornecedor_id:x.fornecedor_id,linha_origem_id:x.linha_origem_id});
 });
 avulsos.forEach(x=>{
  if(linked.manual.has(x.id))return;
  list.push({tipo:'avulso',id:x.id,fornecedor:x.fornecedor_nome,descricao:x.descricao,
   valor:Number(x.valor_referencia),vencimento:x.vencimento,origem:'Boleto adicionado',
   fornecedor_id:null});
 });
 return list.sort((a,b)=>String(a.vencimento||'9999-99-99').localeCompare(String(b.vencimento||'9999-99-99'))||
  a.fornecedor.localeCompare(b.fornecedor,'pt-BR'));
}
function effectiveValue(x){return x?.tipo==='homologado'&&Number.isFinite(x.valorConfirmado)&&x.valorConfirmado>0?x.valorConfirmado:x?.valor;}
function knownAdjustment(x){return x?.tipo==='homologado'?cents(effectiveValue(x))-cents(x.valor):0;}
function resetAdjustment(doc){
 const adjustment=doc?knownAdjustment(doc):0;
 $('op-pay-adjust').value=(adjustment/100).toFixed(2);
 $('op-pay-reason').value=adjustment?'Valor cheio informado no cadastro do boleto: '+brl(effectiveValue(doc))+'. Referência original preservada: '+brl(doc.valor)+'.':'';
}
function optLabel(x){
 return brl(effectiveValue(x))+' · '+x.fornecedor+' · '+dateBR(x.vencimento)+' · '+x.origem+(knownAdjustment(x)?' · original '+brl(x.valor):'');
}
function chosen(){
 const selected=$('op-pay-select')?.value||'';
 if(payTarget&&selected!==payTarget)return null;
 return byId.get(selected)||null;
}
function supplierDiscount(doc,bank){
 if(!doc||!bank||!doc.vencimento||bank.data_movimento>doc.vencimento)return null;
 const source=doc.fornecedor_id?
  suppliers.get(doc.fornecedor_id):
  [...suppliers.values()].find(x=>x.nome.trim().toLocaleUpperCase('pt-BR')===
    doc.fornecedor.trim().toLocaleUpperCase('pt-BR'));
 if(!source||!source.desconto_ate_vencimento)return null;
 const pct=Number(source.desconto_atual_pct);
 if(!Number.isFinite(pct)||pct<=0||pct>=100)return null;
 const value=cents(effectiveValue(doc));
 const diff=Math.round(value*pct/100);
 return value-diff===cents(bank.valor)?{pct,amount:diff}:null;
}
function dayGap(doc,bank){
 if(!doc?.vencimento||!bank?.data_movimento)return 0;
 const a=Date.parse(String(doc.vencimento).slice(0,10)+'T12:00:00Z');
 const b=Date.parse(String(bank.data_movimento).slice(0,10)+'T12:00:00Z');
 return Number.isFinite(a)&&Number.isFinite(b)?Math.abs(Math.round((b-a)/86400000)):0;
}
function availableBank(doc){
 if(!doc)return [];
 const paid=paidLinks().movement;
 const search=String($('op-pay-search')?.value||'').trim().toLocaleLowerCase('pt-BR');
 const paymentDate=$('op-pay-date-filter')?.value||'';
 return movements.filter(x=>{
  if((x.source==='fluxo'&&otherUsed.has(x.ref))||
    (x.source==='extrato'&&testUsed.has(x.ref))||paid.has(x.id))return false;
  if(paymentDate&&x.data_movimento!==paymentDate)return false;
  if(!search)return true;
  const corpus=[x.descricao,x.data_movimento,String(x.data_movimento).split('-').reverse().join('/'),brl(x.valor),String(x.valor),
    Number(x.valor).toFixed(2).replace('.',','),x.source==='fluxo'?'fluxo':'extrato']
    .join(' ').toLocaleLowerCase('pt-BR');
  return corpus.includes(search);
 }).sort((a,b)=>{
  const score=x=>{
   const exact=cents(x.valor)===cents(effectiveValue(doc));
   const hint=supplierDiscount(doc,x);
   const name=String(doc.fornecedor||'').trim().toLocaleUpperCase('pt-BR');
   const same=String(x.descricao||'').trim().toLocaleUpperCase('pt-BR')===name;
   return Number(exact)*1000+Number(Boolean(hint))*800+Number(same)*100+
    Math.max(0,30-dayGap(doc,x));
  };
  return score(b)-score(a)||b.data_movimento.localeCompare(a.data_movimento)||
   a.descricao.localeCompare(b.descricao);
 });
}
function updateDeleteButton(){
 const doc=chosen();
 const canDelete=Boolean(doc&&doc.tipo==='avulso'&&!paidLinks().manual.has(doc.id));
 const button=$('op-pay-delete');
 if(button){button.hidden=!canDelete;button.disabled=busy||!canDelete;}
 write('op-pay-delete-note',canDelete?
  'Este boleto foi cadastrado no aplicativo e ainda não tem baixa. Você pode excluí-lo.':
  doc?.tipo==='homologado'?'Boletos da planilha homologada são protegidos contra exclusão.':'');
}
function updateBank({preserve=false}={}){
 const doc=chosen();
 updateDeleteButton();
 const previous=$('op-pay-movement')?.value||'';
 const all=$('op-pay-dialog')?.open&&!payReady?[]:availableBank(doc),limit=250,candidates=all.slice(0,limit);
 const opts=candidates.map(x=>new Option(brl(x.valor)+' · '+dateBR(x.data_movimento)+' · '+x.descricao.slice(0,45)+
  (x.source==='extrato'?' · Extrato importado':' · Fluxo homologado')+
  (dayGap(doc,x)>3?' · Data diferente: '+dayGap(doc,x)+' dias':''),x.id));
 $('op-pay-movement').replaceChildren(new Option(doc?'Selecione uma saída já paga':'Selecione primeiro o boleto',''),...opts);
 if(preserve&&candidates.some(x=>x.id===previous))$('op-pay-movement').value=previous;
 write('op-pay-movement-count',doc?
  all.length+' saída(s) disponíveis'+(all.length>limit?' · exibindo as '+limit+' primeiras. Use a busca para localizar outra.':'')+
  ' Pagamentos já vinculados e cópias homologadas ficam ocultos. Use a data do pagamento para conferir todas as saídas daquele dia.':
  'Selecione um boleto para consultar os pagamentos.');
 if(doc&&$('op-pay-dialog')?.open&&!payReady)write('op-pay-movement-count','Aguardando a consulta segura das saídas. Se houver falha, use Recarregar lista.');
 write('op-pay-base',doc?brl(doc.valor):'—');
 write('op-pay-base-label',doc?.tipo==='avulso'?'Valor de referência do boleto':'Valor original da planilha');
 write('op-pay-source',doc?doc.origem+' · '+doc.fornecedor+' · vencimento '+dateBR(doc.vencimento)+(knownAdjustment(doc)?' · Valor corrigido: '+brl(effectiveValue(doc)):''):'Selecione um compromisso.');
 if($('op-pay-adjust-wrap'))$('op-pay-adjust-wrap').hidden=doc?.tipo!=='homologado';
 if($('op-pay-reason-wrap'))$('op-pay-reason-wrap').hidden=!doc;
 if(!preserve){
  $('op-pay-discount').value='0.00';$('op-pay-fees').value='0.00';
  resetAdjustment(doc);
  const bank=candidates.find(x=>x.id===$('op-pay-movement').value);
  if(bank){
   const guess=supplierDiscount(doc,bank);
   if(guess)$('op-pay-discount').value=(guess.amount/100).toFixed(2);
  }
 }
 recalc();
}
function movementChanged(){
 const doc=chosen(),bank=movements.find(x=>x.id===$('op-pay-movement').value);
 $('op-pay-discount').value='0.00';$('op-pay-fees').value='0.00';
 resetAdjustment(doc);
 if(bank){
  const rule=supplierDiscount(doc,bank);
  if(rule)$('op-pay-discount').value=(rule.amount/100).toFixed(2);
 }
 recalc();
}
function signedAmount(x){
 const n=Number(x),c=Math.round(n*100);
 return Number.isFinite(n)&&Number.isSafeInteger(c)&&Math.abs(n*100-c)<.00001?c:null;
}
function recalc(){
 const doc=chosen(),bank=movements.find(x=>x.id===$('op-pay-movement').value);
 const disc=validAmount($('op-pay-discount').value),fees=validAmount($('op-pay-fees').value);
 const signed=signedAmount($('op-pay-adjust').value);
 const adjust=doc?.tipo==='homologado'?signed:0;
 const full=doc?cents(doc.valor):null,paid=bank?cents(bank.valor):null;
 const gap=dayGap(doc,bank);
 const outside=Boolean(doc&&bank&&gap>3);
 const needsReason=Boolean(doc&&bank&&(adjust!==0||outside));
 if($('op-pay-reason-wrap'))$('op-pay-reason-wrap').hidden=!(doc?.tipo==='homologado'||outside);
 const reason=String($('op-pay-reason')?.value||'').trim();
 const reasonValid=reason.length>=12&&reason.length<=500;
 const calc=full===null||disc===null||fees===null||adjust===null?
  null:full-disc+fees+adjust;
 const correct=Boolean(doc&&bank&&disc!==null&&fees!==null&&adjust!==null&&
  disc<=full&&calc===paid&&(!needsReason||reasonValid));
 const diff=full!==null&&paid!==null&&fees!==null&&adjust!==null?
  full+fees+adjust-paid:null;
 const neededAdjustment=full!==null&&disc!==null&&fees!==null&&paid!==null?
  paid-(full-disc+fees):null;
 $('op-pay-use-difference').hidden=!(doc&&bank&&diff>0&&diff<=full&&disc!==diff);
 const neededFees=full!==null&&paid!==null&&disc!==null&&adjust!==null?paid-full+disc-adjust:null;
 if($('op-pay-use-fees'))$('op-pay-use-fees').hidden=!(doc&&bank&&neededFees!==null&&neededFees>0&&fees!==neededFees);
 $('op-pay-use-adjust').hidden=!(doc?.tipo==='homologado'&&bank&&
  neededAdjustment!==null&&neededAdjustment!==0&&adjust!==neededAdjustment);
 $('op-pay-confirm').disabled=busy||payOpening||!payReady||!correct||!$('op-pay-ack').checked;
 write('op-pay-real',bank?brl(bank.valor):'—');
 const rule=supplierDiscount(doc,bank);
 const gapNote=doc&&bank&&gap>3?
  ' Atenção: pagamento e vencimento têm '+gap+' dias de diferença.'+
  (outside?' Informe o motivo dessa diferença.':' Confira a data antes de confirmar.'):'';
 const valueNote=calc!==null&&paid!==null&&calc!==paid?
  ' Os valores divergem: registre o desconto ou juros efetivos, ou use "Ajuste da planilha" quando o valor original tiver sido corrigido.':'';
 const reasonNote=needsReason&&!reasonValid?
  ' Justificativa obrigatória: mínimo de 12 caracteres.':'';
 const desc=doc&&bank?
  'Valor da planilha '+brl(doc.valor)+' − desconto '+brl((disc||0)/100)+
  ' + juros '+brl((fees||0)/100)+' + ajuste '+(adjust===null?'—':brl(adjust/100))+
  ' = '+(calc===null?'—':brl(calc/100))+
  '. Pagamento real ('+(bank.source==='extrato'?'extrato importado':'Fluxo de Caixa')+'): '+brl(bank.valor)+'. '+
  (correct?'Valores conferem. O vínculo não cria nova saída.':
    'A confirmação fica bloqueada até conferir valor e justificativa.')+
  valueNote+reasonNote+gapNote+
  (rule?' Regra de desconto do fornecedor: '+rule.pct+'% até o vencimento.':''):
  'Escolha uma conta e uma saída já confirmada no banco.';
 write('op-pay-info',desc);
 return correct;
}
function updateManualList(){
 const body=$('op-manual-rows');if(!body)return;
 const linked=paidLinks().manual;
 const sorted=[...avulsos].sort((a,b)=>b.criado_em.localeCompare(a.criado_em));
 body.innerHTML=sorted.length?sorted.map(x=>{
  const l=linked.get(x.id);
  return '<tr><td>'+esc(dateBR(x.vencimento))+'</td><td><strong>'+esc(x.fornecedor_nome)+'</strong>'+
   '<small>'+esc(x.descricao||'Boleto adicionado')+'</small></td>'+
   '<td class="money">'+brl(x.valor_referencia)+'</td>'+
   '<td>'+(l?'<span class="state paid">'+(l.source==='extrato'?'Conciliado no extrato':'Conciliado no Fluxo')+'</span>':'<span class="state open">Em aberto</span>')+
   (l?'<small>Pago '+esc(dateBR(l.data_pagamento))+' · '+brl(l.valor_pago)+'</small>':'')+'</td>'+
   '<td>'+(l?'—':'<div class="fin-op-manual-actions">'+
    '<button type="button" class="btn" data-op-edit-manual="'+esc(x.id)+'">Editar</button>'+
    '<button type="button" class="btn" data-op-pay-manual="'+esc(x.id)+'">Dar baixa</button>'+
    '<button type="button" class="btn fin-op-delete-button" data-op-delete-manual="'+esc(x.id)+'">Mover para lixeira</button>'+
   '</div>')+'</td></tr>';
 }).join(''):'<tr><td colspan="5" class="empty">Nenhum boleto adicional registrado aqui. Use “Novo boleto” para incluir um compromisso esquecido.</td></tr>';
 write('op-manual-count',String(avulsos.filter(x=>!linked.has(x.id)).length)+' pendente(s) · '+avulsos.length+' cadastrado(s)');
}
async function load(){
 if(loading)return loading;
 const requestVersion=payVersion, currentDialog=()=>requestVersion===payVersion&&!!$('op-pay-dialog')?.open;
 if(currentDialog()){payReady=false;payDocsReady=false;$('op-pay-select').disabled=true;$('op-pay-movement').disabled=true;$('op-pay-ack').checked=false;updateBank();}
 loading=(async()=>{
  if(typeof db==='undefined'||!db)throw Error('Conexão financeira indisponível.');
  const {data:allowed,error:accessError}=await db.rpc('fluxo_caixa_autorizado');
  if(accessError||allowed!==true)throw Error('Acesso financeiro não autorizado.');
  const [cp,extra,linked,paidImported]=await Promise.all([
   allRows(()=>db.from('fin_contas_pagar').select('id,fornecedor_nome,fornecedor_id,descricao,valor_referencia,valor_cheio_informado,vencimento,situacao,linha_origem_id').is('arquivado_em',null).order('vencimento',{ascending:true})).catch(e=>{throw Error('fin_contas_pagar: '+(e.message||e));}),
   allRows(()=>db.from('fin_boletos_avulsos').select('id,fornecedor_nome,descricao,categoria,vencimento,valor_referencia,observacoes,criado_em').is('excluido_em',null).order('criado_em',{ascending:false})).catch(e=>{throw Error('fin_boletos_avulsos: '+(e.message||e));}),
   allRows(()=>db.from('fin_baixas_operacionais').select('conta_pagar_id,boleto_avulso_id,movimento_id,valor_pago,data_pagamento,desconto,juros').order('criado_em',{ascending:false})).catch(e=>{throw Error('fin_baixas_operacionais: '+(e.message||e));}),
   allRows(()=>db.from('fin_baixas_extrato_avulsos')
    .select('boleto_avulso_id,movimento_teste_id,valor_pago,data_pagamento,desconto,juros')
    .order('criado_em',{ascending:false})).catch(e=>{throw Error('fin_baixas_extrato_avulsos: '+(e.message||e));})
  ]);
  accounts=cp;avulsos=extra;links=linked;importedLinks=paidImported;
  updateManualList();
  if(currentDialog()||!$('op-pay-dialog')?.open){payDocsReady=true;populatePayOptions();}
  const [bank,used,vendors,testBank,usedTestParcels,usedTestExcel,usedTestCards,paidParts,paidExact,autoRefs,pixRefs,homologations,correspondences,importLines,reviews,receipts]=await Promise.all([
   allRows(()=>db.from('fin_movimentos').select('id,descricao,valor,data_movimento,meio_pagamento,estado,origem')
    .eq('tipo','saida').eq('estado','confirmado').in('origem',['fluxo_caixa_homologado','extrato_itau_homologado'])
    .order('data_movimento',{ascending:false})).catch(e=>{throw Error('fin_movimentos: '+(e.message||e));}),
   allRows(()=>db.from('fin_vinculos_pagamento').select('movimento_id').order('id',{ascending:false})).catch(e=>{throw Error('fin_vinculos_pagamento: '+(e.message||e));}),
   allRows(()=>db.from('fin_fornecedores').select('id,nome,desconto_atual_pct,desconto_ate_vencimento').order('nome',{ascending:true})).catch(e=>{throw Error('fin_fornecedores: '+(e.message||e));}),
   allRows(()=>db.from('fin_teste_movimentos')
    .select('id,descricao,valor,data_movimento,estado,referencia_cliente')
    .eq('tipo','saida').eq('estado','confirmado').like('referencia_cliente','extrato:%')
    .order('data_movimento',{ascending:false})).catch(e=>{throw Error('fin_teste_movimentos: '+(e.message||e));}),
   allRows(()=>db.from('fin_teste_vinculos').select('movimento_id').order('id',{ascending:false})).catch(e=>{throw Error('fin_teste_vinculos: '+(e.message||e));}),
   allRows(()=>db.from('fin_teste_excel_abertos_vinculos').select('movimento_id').order('vinculado_em',{ascending:false})).catch(e=>{throw Error('fin_teste_excel_abertos_vinculos: '+(e.message||e));}),
   allRows(()=>db.from('fin_teste_fatura_pagamentos').select('movimento_id').order('id',{ascending:false})).catch(e=>{throw Error('fin_teste_fatura_pagamentos: '+(e.message||e));}),
   allRows(()=>db.from('fin_faturas_pagamentos_parciais')
    .select('movimento_fluxo_id,movimento_extrato_id').order('confirmado_em',{ascending:false})).catch(e=>{throw Error('fin_faturas_pagamentos_parciais: '+(e.message||e));}),
   allRows(()=>db.from('fin_comprovacoes_documentais')
    .select('movimento_fluxo_id,movimento_extrato_id').order('conferido_em',{ascending:false})).catch(e=>{throw Error('fin_comprovacoes_documentais: '+(e.message||e));}),
   allRows(()=>db.from('fin_conciliacoes_documentais')
    .select('movimento_id').order('identificado_em',{ascending:false})).catch(e=>{throw Error('fin_conciliacoes_documentais: '+(e.message||e));}),
   allRows(()=>db.from('fin_pix_debito_referencias')
    .select('movimento_id').not('movimento_id','is',null)
    .order('migrado_em',{ascending:false})).catch(e=>{throw Error('fin_pix_debito_referencias: '+(e.message||e));}),
   allRows(()=>db.from('fin_itau_homologacoes').select('linha_id,movimento_id').order('linha_id')).catch(e=>{throw Error('fin_itau_homologacoes: '+(e.message||e));}),
   allRows(()=>db.from('fin_conciliacao_confirmacoes').select('linha_id,movimento_homologado_id').eq('situacao','conferido').order('linha_id')).catch(e=>{throw Error('fin_conciliacao_confirmacoes: '+(e.message||e));}),
   allRows(()=>db.from('fin_teste_import_linhas').select('id,movimento_id').not('movimento_id','is',null).order('id')).catch(e=>{throw Error('fin_teste_import_linhas: '+(e.message||e));}),
   allRows(()=>db.from('fin_revisoes_faturas_historicas').select('movimento_fluxo_id,movimento_extrato_id').eq('situacao','em_revisao').order('id')).catch(e=>{throw Error('fin_revisoes_faturas_historicas: '+(e.message||e));}),
   allRows(()=>db.from('fin_recebimentos').select('movimento_id').order('id')).catch(e=>{throw Error('fin_recebimentos: '+(e.message||e));})
  ]);
  const lineMap=new Map(importLines.map(x=>[x.id,x.movimento_id]));
  const mirrors=[...homologations.map(x=>({official:x.movimento_id,test:lineMap.get(x.linha_id)})),...correspondences.map(x=>({official:x.movimento_homologado_id,test:lineMap.get(x.linha_id)}))].filter(x=>x.official&&x.test);
  const mirroredTests=new Set(mirrors.map(x=>x.test));
  movements=[...bank.map(x=>({...x,source:'fluxo',ref:x.id,id:'fluxo:'+x.id})),
   ...testBank.filter(x=>!mirroredTests.has(x.id)).map(x=>({...x,source:'extrato',ref:x.id,id:'extrato:'+x.id}))];
  otherUsed=new Set([...used.map(x=>x.movimento_id),
   ...paidParts.map(x=>x.movimento_fluxo_id),...paidExact.map(x=>x.movimento_fluxo_id),
   ...autoRefs.map(x=>x.movimento_id),...pixRefs.map(x=>x.movimento_id),...reviews.map(x=>x.movimento_fluxo_id),...receipts.map(x=>x.movimento_id)].filter(Boolean));
  testUsed=new Set([...usedTestParcels,...usedTestExcel,...usedTestCards,...paidImported]
    .map(x=>x.movimento_id||x.movimento_teste_id)
    .concat([...paidParts.map(x=>x.movimento_extrato_id),
     ...paidExact.map(x=>x.movimento_extrato_id),...reviews.map(x=>x.movimento_extrato_id)]).filter(Boolean));
  for(const mirror of mirrors)if(testUsed.has(mirror.test))otherUsed.add(mirror.official);
  suppliers=new Map(vendors.map(x=>[x.id,x]));
  if(currentDialog()){payReady=true;$('op-pay-movement').disabled=busy;}
  if(currentDialog()||!$('op-pay-dialog')?.open)populatePayOptions();
 })();
 try{await loading}catch(e){
  if(currentDialog()){payReady=false;$('op-pay-movement').disabled=true;$('op-pay-ack').checked=false;write('op-pay-error','Não foi possível consultar todos os dados: '+(e.message||e)+'. Use Recarregar lista.');updateBank();}
  throw e;
 }finally{loading=null}
}
function populatePayOptions(){
 const list=$('op-pay-select'),previously=list.value;
 const wanted=payTarget||previously;
 byId.clear();
 const due=collectOpen(),original=[],manual=[];
 due.forEach(x=>{
  const id=x.tipo+':'+x.id;byId.set(id,x);
  const opt=new Option(optLabel(x),id);
  if(x.tipo==='avulso')manual.push(opt);else original.push(opt);
 });
 list.replaceChildren(new Option('Selecione um boleto pendente',''));
 if(original.length){const grp=document.createElement('optgroup');grp.label='Contas homologadas';original.forEach(x=>grp.append(x));list.append(grp)}
 if(manual.length){const grp=document.createElement('optgroup');grp.label='Boletos adicionados';manual.forEach(x=>grp.append(x));list.append(grp)}
 list.value=byId.has(wanted)?wanted:'';
 list.disabled=!payDocsReady||busy;
 if($('op-pay-dialog')?.open&&wanted&&!list.value){
  payTarget=null;$('op-pay-ack').checked=false;
  write('op-pay-error','O boleto solicitado não está mais pendente ou disponível. Selecione outro somente se for o compromisso correto.');
 }
 updateBank({preserve:payReady&&!payOpening&&!!list.value&&list.value===previously&&!!$('op-pay-dialog')?.open});
 write('op-pay-list-status',due.length+' boletos pendentes: '+original.length+' da planilha e '+manual.length+' cadastrados. '+(payReady?'Saídas consultadas.':''));
}
function openDialog(id){
 const dlg=$(id);if(dlg?.showModal)dlg.showModal();else dlg?.setAttribute('open','');
}
function closeDialog(id){if($(id)?.open)$(id).close()}
async function openPay(preselect){
 if(busy)return;
 const version=++payVersion;
 payTarget=typeof preselect==='string'&&preselect?preselect:null;
 payOpening=true;payReady=false;payDocsReady=false;
 const list=$('op-pay-select');
 list.replaceChildren(new Option('Carregando boletos…',''));list.disabled=true;
 $('op-pay-movement').replaceChildren(new Option('Carregando pagamentos…',''));
 $('op-pay-movement').disabled=true;$('op-pay-confirm').disabled=true;
 write('op-pay-error','');write('op-pay-list-status','Consultando os boletos pendentes…');
 write('op-pay-target-note','O boleto escolhido será selecionado automaticamente. Você também pode trocar a seleção.');
 $('op-pay-ack').checked=false;
 $('op-pay-search').value='';if($('op-pay-date-filter'))$('op-pay-date-filter').value='';
 if(!$('op-pay-dialog').open)openDialog('op-pay-dialog');
 updateBank();
 try{
  // Não reutiliza uma consulta anterior à abertura; a lista é reconstruída com dados atuais.
  if(loading)await loading.catch(()=>{});
  if(version!==payVersion||!$('op-pay-dialog').open)return;
  write('op-pay-error','');
  await load();
  if(version!==payVersion||!$('op-pay-dialog').open)return;
  payReady=true;
  const doc=chosen();
  write('op-pay-target-note',doc?'Selecionado: '+doc.fornecedor+' · vencimento '+dateBR(doc.vencimento)+' · '+brl(effectiveValue(doc))+'. Você pode escolher outro boleto.':'Selecione o boleto desejado.');
 }catch(e){if(version===payVersion){payReady=false;write('op-pay-error','Falha na consulta: '+(e.message||e)+'. Use Recarregar lista para tentar novamente.');}}
 finally{if(version===payVersion&&$('op-pay-dialog').open){payOpening=false;list.disabled=!payDocsReady;$('op-pay-movement').disabled=!payReady;updateBank();}}
}
function openAdd(){
 $('op-new-form').reset();
 write('op-new-status','Informe os dados do boleto esquecido. Ele será registrado em aberto, sem gerar saída financeira.');
 openDialog('op-new-dialog');
}
async function createManual(e){
 e.preventDefault();if(busy)return;
 const form=$('op-new-form');
 const value=validAmount(form.elements.valor.value);
 if(value===null||value<=0){write('op-new-status','Informe um valor válido.');return}
 busy=true;$('op-new-submit').disabled=true;
 try{
  const {data,error}=await db.rpc('fin_boleto_avulso_criar',{
   p_fornecedor:form.elements.fornecedor.value,
   p_vencimento:form.elements.vencimento.value||null,
   p_valor:value/100,
   p_descricao:form.elements.descricao.value,
   p_categoria:form.elements.categoria.value,
   p_observacoes:form.elements.observacoes.value
  });
  if(error)throw error;
  closeDialog('op-new-dialog');await load();
  window.frFinanceUI?.showToast('Boleto registrado em aberto. Nenhum pagamento foi criado.');
  await window.frOperationalPayablesUI?.refresh?.();
  await Promise.allSettled([
   window.frInvoicesAgendaUI?.refresh?.()||Promise.resolve(),
   window.frDeadlinesUI?.refresh?.()||Promise.resolve()
  ]);
  busy=false;await openPay('avulso:'+data.id);
 }catch(e){write('op-new-status','Não foi possível salvar boleto: '+(e.message||e))}
 finally{busy=false;$('op-new-submit').disabled=false}
}
async function openEdit(id){
 if(busy||$('op-manual-edit-dialog')?.open)return;
 try{await load()}catch(e){window.frFinanceUI?.showToast?.('Não foi possível consultar o boleto: '+(e.message||e),true);return;}
 if(busy||$('op-manual-edit-dialog')?.open)return;
 const doc=avulsos.find(x=>x.id===id);
 if(!doc){
  window.frFinanceUI?.showToast('Boleto não encontrado. Atualize a carteira.',true);return;
 }
 if(paidLinks().manual.has(id)){
  window.frFinanceUI?.showToast('Boleto conciliado não pode ser editado.',true);return;
 }
 const form=$('op-manual-edit-form');
 if(!form)return;
 editingManualId=id;
 form.elements.fornecedor.value=doc.fornecedor_nome||'';
 form.elements.vencimento.value=doc.vencimento||'';
 form.elements.valor.value=Number(doc.valor_referencia).toFixed(2);
 form.elements.categoria.value=doc.categoria||'';
 form.elements.descricao.value=doc.descricao||'';
 form.elements.observacoes.value=doc.observacoes||'';
 write('op-manual-edit-status','Alterações serão registradas para auditoria. Não será criado pagamento.');
 closeDialog('op-pay-dialog');
 openDialog('op-manual-edit-dialog');
}
async function saveManualEdit(e){
 e.preventDefault();
 if(busy||!editingManualId)return;
 const form=$('op-manual-edit-form');
 const value=validAmount(form.elements.valor.value);
 if(value===null||value<=0){write('op-manual-edit-status','Informe um valor positivo com até duas casas decimais.');return;}
 if(form.elements.fornecedor.value.trim().length<2){
  write('op-manual-edit-status','Informe um fornecedor válido.');return;
 }
 const id=editingManualId;
 busy=true;$('op-manual-edit-submit').disabled=true;
 try{
  const {data,error}=await db.rpc('fin_boleto_avulso_editar',{
   p_boleto:id,
   p_fornecedor:form.elements.fornecedor.value.trim(),
   p_vencimento:form.elements.vencimento.value||null,
   p_valor:value/100,
   p_descricao:form.elements.descricao.value.trim(),
   p_categoria:form.elements.categoria.value.trim(),
   p_observacoes:form.elements.observacoes.value.trim()
  });
  if(error)throw error;
  if(!['atualizado','sem_alteracoes'].includes(data?.resultado))throw Error('O banco não confirmou a alteração.');
  closeDialog('op-manual-edit-dialog');
  editingManualId=null;
  const results=await Promise.allSettled([
   load(),
   window.frOperationalPayablesUI?.refresh?.()||Promise.resolve(),
   window.frOperationalUI?.refresh?.()||Promise.resolve(),
   window.frRealDashboard?.refresh?.()||Promise.resolve(),
   (window.frInvoicesAgendaUI?.refreshAfterEdit?.()||window.frInvoicesAgendaUI?.refresh?.())||Promise.resolve(),
   window.frDeadlinesUI?.refresh?.()||Promise.resolve()
  ]);
  const failed=results.some(x=>x.status==='rejected');
  window.frFinanceUI?.showToast(data.resultado==='sem_alteracoes'?
   'Nenhuma informação do boleto foi alterada.':
   failed?'Boleto atualizado. Atualize as listas para sincronizar a visualização.':
   'Boleto atualizado com auditoria, sem alterar o caixa.',failed);
 }catch(error){
  write('op-manual-edit-status','Não foi possível atualizar o boleto: '+(error.message||error));
 }finally{busy=false;$('op-manual-edit-submit').disabled=false;}
}
function requestDelete(id){
 const doc=avulsos.find(x=>x.id===id);
 if(!doc){
  write('op-pay-error','Boleto não encontrado. Atualize a lista antes de excluir.');
  return;
 }
 if(paidLinks().manual.has(id)){
  write('op-pay-error','Um boleto já conciliado não pode ser excluído.');
  return;
 }
 deleteTarget={id:doc.id,fornecedor:doc.fornecedor_nome,valor:doc.valor_referencia,vencimento:doc.vencimento};
 write('op-delete-description',
  doc.fornecedor_nome+' · '+brl(doc.valor_referencia)+' · vencimento '+dateBR(doc.vencimento)+
  (doc.descricao?' · '+doc.descricao:''));
 write('op-delete-status','O boleto ficará na Lixeira de Boletos e poderá ser restaurado sem perder seu histórico.');
 openDialog('op-delete-dialog');
}
async function confirmDelete(e){
 e.preventDefault();
 if(busy||!deleteTarget)return;
 const target={...deleteTarget};
 busy=true;
 const confirm=$('op-delete-submit');
 if(confirm)confirm.disabled=true;
 try{
  const {data,error}=await db.rpc('fin_boleto_avulso_excluir',{p_boleto:target.id});
  if(error)throw error;
  if(!data||data.resultado!=='excluido')throw Error('O servidor não confirmou a exclusão.');
  deleteTarget=null;
  closeDialog('op-delete-dialog');
  const result=await Promise.allSettled([
   load(),
   window.frOperationalUI?.refresh?.()||Promise.resolve(),
   window.frOperationalPayablesUI?.refresh?.()||Promise.resolve(),
   window.frBoletoTrashUI?.refresh?.()||Promise.resolve(),
   window.frDeadlinesUI?.refresh?.()||Promise.resolve(),
   window.frForecastUI?.refresh?.()||Promise.resolve(),
   window.frRealDashboard?.refresh?.()||Promise.resolve(),
   window.frInvoicesAgendaUI?.refresh?.()||Promise.resolve()
  ]);
  const failure=result.find(x=>x.status==='rejected');
  window.frFinanceUI?.showToast(failure?
    'Boleto movido para a lixeira. Atualize a página para rever a lista.':
    'Boleto movido para a lixeira. Pode ser restaurado sem afetar o caixa.',Boolean(failure));
 }catch(error){
  write('op-delete-status','Não foi possível excluir: '+(error.message||error));
 }finally{
  busy=false;
  if(confirm)confirm.disabled=false;
  updateDeleteButton();
 }
}
async function confirmPay(e){
 e.preventDefault();
 if(busy||payOpening||!payReady||!recalc()||!$('op-pay-ack').checked)return;
 const doc=chosen(),payment=movements.find(x=>x.id===$('op-pay-movement').value);
 const discount=validAmount($('op-pay-discount').value),fees=validAmount($('op-pay-fees').value);
 const adjust=signedAmount($('op-pay-adjust').value);
 const reason=String($('op-pay-reason').value||'').trim();
 if(!doc||!payment||discount===null||fees===null||adjust===null)return;
 if(payTarget&&doc.tipo+':'+doc.id!==payTarget){write('op-pay-error','O boleto não corresponde ao selecionado na carteira.');return;}
 if(!window.confirm('Confirmar baixa de '+doc.fornecedor+' · vencimento '+dateBR(doc.vencimento)+' · valor do boleto '+brl(effectiveValue(doc))+(knownAdjustment(doc)?' (original '+brl(doc.valor)+')':'')+'? Pagamento de '+brl(payment.valor)+' em '+dateBR(payment.data_movimento)+'.'))return;
 busy=true;$('op-pay-confirm').disabled=true;
 try{
  const response=await db.rpc('fin_baixa_operacional_vincular_v2',{
   p_tipo:doc.tipo,p_boleto:doc.id,p_origem:payment.source,p_movimento:payment.ref,p_desconto:discount/100,p_juros:fees/100,p_ajuste:doc.tipo==='homologado'?adjust/100:0,p_justificativa:reason
  });
  if(response.error)throw response.error;
  if(!response.data||!response.data.vinculo_id)
   throw Error('O servidor não confirmou o vínculo com o pagamento real.');
  let warning='';
  if(payment.source==='extrato'&&doc.tipo==='homologado'){
   const sync=await db.rpc('fin_cp_sincronizar_conciliacoes');
   if(sync.error)warning=' Baixa do extrato salva, porém a carteira não sincronizou: '+sync.error.message;
  }
  await load();
  window.frFinanceUI?.showToast('Baixa vinculada a pagamento existente. Nenhuma saída duplicada.'+
    (warning?' Atualize a carteira.':''));
  await Promise.allSettled([window.frOperationalPayablesUI?.refresh?.()||Promise.resolve(),
   window.frOperationalUI?.refresh?.()||Promise.resolve(),
   window.frImportUI?.refresh?.()||Promise.resolve(),
   window.frAuditUI?.refresh?.()||Promise.resolve(),
   window.frAuditCurrentUI?.refresh?.()||Promise.resolve(),
   window.frDocumentsUI?.refresh?.()||Promise.resolve(),
   window.frManagerReportsUI?.refresh?.()||Promise.resolve(),
   window.frInvoicesAgendaUI?.refreshAfterEdit?.()||window.frInvoicesAgendaUI?.refresh?.()||Promise.resolve()]);
  closeDialog('op-pay-dialog');
  if(warning)window.frFinanceUI?.showToast(warning,true);
 }catch(error){
  write('op-pay-error','Falha ao vincular: '+(error.message||error)+'. Nenhum pagamento novo foi criado.');
 }finally{busy=false;recalc()}
}

function init(){
 if(!$('op-pay-dialog'))return;
 // Os formulários operacionais não podem ficar sob uma view [hidden].
 // Caso contrário, clicar nos atalhos da Visão geral abre o dialog dentro
 // de Contas a pagar, mas ele continua invisível. Manter dentro do #app
 // preserva o controle de acesso e funciona em todas as telas.
 const app=$('app');
 if(app){
  ['op-new-dialog','op-pay-dialog','op-manual-edit-dialog','op-delete-dialog']
   .forEach(id=>{const dlg=$(id);if(dlg&&dlg.parentElement!==app)app.appendChild(dlg)});
 }
 document.querySelectorAll('[data-ops-pay]').forEach(button=>
  button.addEventListener('click',()=>openPay().catch(e=>write('op-pay-error',String(e)))));
 document.querySelectorAll('[data-ops-new]').forEach(button=>button.addEventListener('click',openAdd));
 $('op-pay-select')?.addEventListener('change',()=>{
  if(busy||!payDocsReady)return;
  const selected=$('op-pay-select').value;
  payTarget=byId.has(selected)?selected:null;
  const doc=chosen();
  write('op-pay-target-note',doc?'Selecionado: '+doc.fornecedor+' · vencimento '+dateBR(doc.vencimento)+' · '+brl(effectiveValue(doc)):'Selecione o boleto desejado.');
  if(payReady)write('op-pay-error','');
  $('op-pay-ack').checked=false;$('op-pay-search').value='';if($('op-pay-date-filter'))$('op-pay-date-filter').value='';updateBank()
 });
 $('op-pay-retry')?.addEventListener('click',()=>openPay($('op-pay-select').value||payTarget).catch(e=>write('op-pay-error',String(e))));
 $('op-pay-search')?.addEventListener('input',()=>{$('op-pay-ack').checked=false;updateBank({preserve:true})});
 $('op-pay-date-filter')?.addEventListener('change',()=>{$('op-pay-ack').checked=false;updateBank({preserve:true})});
 $('op-pay-use-fees')?.addEventListener('click',()=>{const doc=chosen(),bank=movements.find(x=>x.id===$('op-pay-movement').value);if(!doc||!bank)return;const disc=validAmount($('op-pay-discount').value),adjust=doc.tipo==='homologado'?signedAmount($('op-pay-adjust').value):0;if(disc===null||adjust===null)return;const fee=cents(bank.valor)-cents(doc.valor)+disc-adjust;if(fee>0){$('op-pay-fees').value=(fee/100).toFixed(2);$('op-pay-ack').checked=false;recalc()}});
 $('op-pay-delete')?.addEventListener('click',()=>{
  const doc=chosen();
  if(doc?.tipo==='avulso')requestDelete(doc.id);
 });
 $('op-delete-form')?.addEventListener('submit',confirmDelete);
 $('op-delete-cancel')?.addEventListener('click',()=>{
  if(busy)return;
  deleteTarget=null;closeDialog('op-delete-dialog');
 });
 $('op-delete-dialog')?.addEventListener('cancel',e=>{if(busy)e.preventDefault()});
 $('op-delete-dialog')?.addEventListener('close',()=>{deleteTarget=null;});
 $('op-pay-movement')?.addEventListener('change',()=>{$('op-pay-ack').checked=false;movementChanged()});
 ['op-pay-discount','op-pay-fees','op-pay-adjust','op-pay-reason']
  .forEach(id=>$(id)?.addEventListener('input',()=>{$('op-pay-ack').checked=false;recalc()}));
 $('op-pay-ack')?.addEventListener('change',recalc);
 $('op-pay-use-difference')?.addEventListener('click',()=>{
  const doc=chosen(),bank=movements.find(x=>x.id===$('op-pay-movement').value);
  if(!doc||!bank)return;
  const fees=validAmount($('op-pay-fees').value);
  if(fees===null)return;
  const adjustment=signedAmount($('op-pay-adjust').value);
  if(adjustment===null)return;
  const diff=cents(doc.valor)+fees+adjustment-cents(bank.valor);
  if(diff>0&&diff<=cents(doc.valor)){$('op-pay-discount').value=(diff/100).toFixed(2);recalc()}
 });
 $('op-pay-use-adjust')?.addEventListener('click',()=>{
  const doc=chosen(),bank=movements.find(x=>x.id===$('op-pay-movement').value);
  const discount=validAmount($('op-pay-discount').value);
  const fees=validAmount($('op-pay-fees').value);
  if(doc?.tipo!=='homologado'||!bank||discount===null||fees===null)return;
  const adjustment=cents(bank.valor)-(cents(doc.valor)-discount+fees);
  $('op-pay-adjust').value=(adjustment/100).toFixed(2);
  $('op-pay-reason').focus();
  recalc();
 });
 $('op-pay-form')?.addEventListener('submit',confirmPay);
 $('op-new-form')?.addEventListener('submit',createManual);
 $('op-manual-edit-form')?.addEventListener('submit',saveManualEdit);
 $('op-manual-edit-dialog')?.addEventListener('close',()=>{if(!busy)editingManualId=null;});
 document.querySelectorAll('[data-op-close]').forEach(b=>
  b.addEventListener('click',()=>{
   if(busy&&(b.dataset.opClose==='op-pay-dialog'||b.dataset.opClose==='op-delete-dialog'||b.dataset.opClose==='op-manual-edit-dialog'))return;
   closeDialog(b.dataset.opClose);
  }));
 $('op-pay-dialog')?.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
 $('op-pay-dialog')?.addEventListener('close',()=>{if($('op-pay-dialog').open)return;payVersion++;payTarget=null;payOpening=false;payReady=false;payDocsReady=false;$('op-pay-ack').checked=false;$('op-pay-confirm').disabled=true;});
 if(!document.querySelector('[data-view-panel="payables"]')?.hidden){
  load().catch(e=>write('op-manual-count','Falha ao carregar boletos: '+(e.message||e)));
 }
 $('op-manual-rows')?.addEventListener('click',e=>{
  const button=e.target.closest('[data-op-pay-manual]');
  const del=e.target.closest('[data-op-delete-manual]');
  const edit=e.target.closest('[data-op-edit-manual]');
  if(edit)openEdit(edit.dataset.opEditManual);
  else if(button)openPay('avulso:'+button.dataset.opPayManual).catch(()=>{});
  else if(del)requestDelete(del.dataset.opDeleteManual);
 });
}
window.frBoletoUI={openPay,openAdd,openEdit,requestDelete,refresh:load};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();

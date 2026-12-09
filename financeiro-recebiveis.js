/* FR Motors · Contas a Receber. Somente usuários financeiros autorizados. */
(function(){
'use strict';
const $=id=>document.getElementById(id);
const normalizeSearch=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\s+/g,' ').trim().toLocaleLowerCase('pt-BR');
const priceSearch=v=>{if(v===null||v===undefined||v==='')return '';const n=Number(v);return Number.isFinite(n)?[n.toFixed(2),n.toFixed(2).replace('.',','),n.toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2}),'R$ '+n.toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})].join(' '):'';};
const state={accounts:[],clients:[],receipts:[],cash:[],loading:null,returnFromClient:false,focusedId:null};
const money=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
const fmt=x=>money.format(Number(x)||0);
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const localToday=()=>{const d=new Date();return new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(d)};
const showDate=x=>x?String(x).slice(0,10).split('-').reverse().join('/'): 'Sem data';
function cents(value){
 const n=Number(value),c=Math.round(n*100);
 return Number.isFinite(n)&&Number.isSafeInteger(c)&&c>0&&Math.abs(n*100-c)<0.000001?c:null;
}
function report(id,message,error=false){
 const el=$(id);if(!el)return;el.textContent=message;el.style.color=error?'#b42318':'';
}
function dialog(id){const d=$(id);if(!d?.open)d?.showModal()}
function close(id){const d=$(id);if(d?.open)d.close()}
function toast(message,error=false){window.frFinanceUI?.showToast?.(message,error)}
function isAllowed(){return typeof db!=='undefined'&&!!db}
async function fetchAll(create,limit=9000){
 const out=[],page=600;
 for(let from=0;from<limit;from+=page){
  const {data,error}=await create().range(from,from+page-1);
  if(error)throw error;
  out.push(...(data||[]));
  if(!data||data.length<page)return out;
 }
 throw Error('Consulta atingiu o limite de registros. Nenhum total parcial foi apresentado.');
}
function clientsSelect(preserve){
 const el=$('ar-invoice-client');if(!el)return;
 const chosen=preserve??el.value;
 el.replaceChildren(new Option('Selecione um cliente',''));
 for(const c of state.clients.filter(x=>x.ativo))el.add(new Option(c.nome,c.id));
 el.value=chosen||'';
}
function populate(){
 const filter=$('ar-filter').value;
 const search=normalizeSearch($('ar-search').value);
 const today=localToday();
 const list=state.accounts.filter(x=>{
  if(state.focusedId&&x.id!==state.focusedId)return false;
  const due=x.situacao!=='cancelado'&&x.situacao!=='recebido'&&x.vencimento<today;
  if(filter!=='todos' && (filter==='vencido'?!due:x.situacao!==filter))return false;
  const full=normalizeSearch([x.fin_receber_clientes?.nome,x.numero_documento,x.descricao,x.vencimento,showDate(x.vencimento),priceSearch(x.valor),priceSearch(x.valor_recebido),priceSearch(Number(x.valor)-Number(x.valor_recebido))].join(' '));
  return full.includes(search);
 });
 const pending=state.accounts.filter(x=>x.situacao==='aberto'||x.situacao==='parcial');
 const pendingTotal=pending.reduce((a,x)=>a+Math.round((Number(x.valor)-Number(x.valor_recebido))*100),0);
 const overdueTotal=pending.filter(x=>x.vencimento<today).reduce((a,x)=>a+Math.round((Number(x.valor)-Number(x.valor_recebido))*100),0);
 const receivedTotal=state.accounts.filter(x=>x.situacao!=='cancelado').reduce((a,x)=>a+Math.round(Number(x.valor_recebido)*100),0);
 $('ar-open-total').textContent=fmt(pendingTotal/100);
 $('ar-overdue-total').textContent=fmt(overdueTotal/100);
 $('ar-paid-total').textContent=fmt(receivedTotal/100);
 $('ar-open-count').textContent=String(pending.length);
 $('ar-count').textContent=list.length+' de '+state.accounts.length+' boleto(s)';
 $('ar-rows').innerHTML=list.length?list.map(x=>{
  const outstanding=Math.max(0,Number(x.valor)-Number(x.valor_recebido));
  const overdue=x.vencimento<today&&outstanding>0&&x.situacao!=='cancelado';
  const status=x.situacao==='recebido'?'Recebido':x.situacao==='cancelado'?'Cancelado':overdue?'Vencido':x.situacao==='parcial'?'Parcial':'Em aberto';
  const canReceive=x.situacao==='aberto'||x.situacao==='parcial';
  const canChange=x.situacao==='aberto'&&Number(x.valor_recebido)===0;
  const hasReceipts=state.receipts.some(r=>r.conta_receber_id===x.id);
  return '<tr>'+
  '<td>'+esc(showDate(x.vencimento))+'</td>'+
  '<td><span class="row-main">'+esc(x.fin_receber_clientes?.nome||'Cliente')+'</span><span class="row-sub">'+esc(x.numero_documento||'Sem número')+'</span></td>'+
  '<td>'+esc(x.descricao)+'</td><td class="money">'+fmt(x.valor)+'</td>'+
  '<td class="money">'+fmt(x.valor_recebido)+'</td><td class="money">'+fmt(outstanding)+'</td>'+
  '<td><span class="state '+(x.situacao==='recebido'?'paid':overdue?'overdue':'open')+'">'+esc(status)+'</span></td>'+
  '<td><div class="table-actions">'+
   (canReceive?'<button type="button" class="btn" data-ar-pay="'+esc(x.id)+'">Receber</button>':'')+
   (canChange?'<button type="button" class="btn" data-ar-edit="'+esc(x.id)+'">Editar</button><button type="button" class="btn" data-ar-cancel="'+esc(x.id)+'">Cancelar</button>':'')+
   (hasReceipts?'<button type="button" class="btn" data-ar-history="'+esc(x.id)+'">Histórico</button>':'')+
   '</div></td></tr>';
 }).join(''):'<tr><td colspan="8" class="empty">Nenhum boleto encontrado com os filtros selecionados.</td></tr>';
 report('ar-status',state.focusedId?(list.length?'Exibindo o compromisso selecionado na outra página. Use Limpar filtros para ver todos.':'Compromisso selecionado não encontrado. Limpe os filtros ou atualize.'):'Valores exibidos a partir dos registros oficiais do Supabase. A receber não é receita recebida.');
}
async function refresh(){
 if(state.loading)return state.loading;
 state.loading=(async()=>{
  if(!isAllowed())throw Error('Conexão Supabase indisponível.');
  const {data:auth,error:e}=await db.rpc('fluxo_caixa_autorizado');
  if(e||auth!==true)throw Error('Sua conta não está autorizada a consultar o Financeiro.');
  report('ar-status','Atualizando dados financeiros...');
  const [clients,accounts,receipts,cash]=await Promise.all([
   fetchAll(()=>db.from('fin_receber_clientes').select('id,nome,documento,email,telefone,ativo').order('nome')),
   fetchAll(()=>db.from('fin_contas_receber').select('id,cliente_id,numero_documento,descricao,emissao,vencimento,valor,valor_recebido,situacao,observacoes,criado_em,fin_receber_clientes(nome)').order('vencimento',{ascending:true}).order('id')),
   fetchAll(()=>db.from('fin_recebimentos').select('id,conta_receber_id,movimento_id,recebido_em,valor,meio,criado_em').order('recebido_em',{ascending:false})),
   fetchAll(()=>db.from('fin_movimentos').select('id,data_movimento,tipo,estado,descricao,valor,meio_pagamento,origem').eq('tipo','entrada').eq('estado','confirmado').order('data_movimento',{ascending:false}))
  ]);
  Object.assign(state,{clients,accounts,receipts,cash});
  clientsSelect();
  populate();
 })().catch(err=>{
  report('ar-status','Não foi possível carregar Contas a Receber: '+err.message,true);
  toast('Erro nas contas a receber: '+err.message,true);
 }).finally(()=>{state.loading=null});
 return state.loading;
}
function invoiceOpen(id){
 const f=$('ar-invoice-form');
 f.reset();delete f.dataset.chave;delete f.dataset.id;
 $('ar-invoice-feedback').textContent='';
 const record=id?state.accounts.find(x=>x.id===id):null;
 $('ar-invoice-title').textContent=record?'Editar boleto a receber':'Novo boleto a receber';
 $('ar-invoice-submit').textContent=record?'Salvar alterações':'Salvar boleto';
 clientsSelect(record?.cliente_id);
 f.elements.emissao.value=record?.emissao||localToday();
 f.elements.vencimento.value=record?.vencimento||'';
 if(record){
  f.dataset.id=record.id;
  f.elements.numero_documento.value=record.numero_documento||'';
  f.elements.descricao.value=record.descricao||'';
  f.elements.valor.value=Number(record.valor).toFixed(2);
  f.elements.observacoes.value=record.observacoes||'';
 }
 dialog('ar-invoice-dialog');
}
function clientOpen(fromInvoice){
 state.returnFromClient=!!fromInvoice;
 $('ar-client-form').reset();
 $('ar-client-feedback').textContent='';
 if(fromInvoice)close('ar-invoice-dialog');
 dialog('ar-client-dialog');
}
async function saveClient(e){
 e.preventDefault();const f=e.target,b=$('ar-client-submit');b.disabled=true;
 try{
  const x=Object.fromEntries(new FormData(f));
  const {data,error}=await db.rpc('fin_receber_criar_cliente',{
   p_nome:String(x.nome).trim(),p_documento:String(x.documento||'').trim()||null,
   p_email:String(x.email||'').trim()||null,p_telefone:String(x.telefone||'').trim()||null,
   p_observacoes:String(x.observacoes||'').trim()||null
  });
  if(error)throw error;if(!data)throw Error('O banco não confirmou o cliente.');
  await refresh();
  close('ar-client-dialog');
  if(state.returnFromClient){
   clientsSelect(data);dialog('ar-invoice-dialog');
   state.returnFromClient=false;
  }
  toast('Cliente cadastrado no Supabase.');
 }catch(err){report('ar-client-feedback',err.message,true)}finally{b.disabled=false}
}
async function saveInvoice(e){
 e.preventDefault();const f=e.target,b=$('ar-invoice-submit');b.disabled=true;
 try{
  const x=Object.fromEntries(new FormData(f));
  const value=cents(x.valor);
  if(value===null)throw Error('Informe um valor válido com duas casas decimais.');
  if(!x.cliente_id)throw Error('Selecione um cliente.');
  if(!x.emissao||!x.vencimento)throw Error('Informe emissão e vencimento.');
  const payload={cliente_id:x.cliente_id,numero_documento:x.numero_documento||null,
   descricao:String(x.descricao||'').trim(),emissao:x.emissao,vencimento:x.vencimento,
   valor:value/100,observacoes:x.observacoes||null};
  let error;
  if(f.dataset.id){
   ({error}=await db.rpc('fin_receber_alterar',{p_id:f.dataset.id,p_acao:'editar',p_dados:payload}));
  }else{
   const key=f.dataset.chave||(f.dataset.chave='fr-receber-conta-'+crypto.randomUUID());
   ({error}=await db.rpc('fin_receber_criar',{
    p_cliente:payload.cliente_id,p_numero:payload.numero_documento,p_descricao:payload.descricao,
    p_emissao:payload.emissao,p_vencimento:payload.vencimento,p_valor:payload.valor,
    p_observacoes:payload.observacoes,p_chave:key
   }));
  }
  if(error)throw error;
  delete f.dataset.chave;close('ar-invoice-dialog');
  await refresh();
  toast(f.dataset.id?'Boleto atualizado.':'Boleto registrado como valor a receber, sem entrada no caixa.');
 }catch(err){report('ar-invoice-feedback','Não foi possível salvar: '+err.message,true)}finally{b.disabled=false}
}
async function payOpen(id){
 const x=state.accounts.find(v=>v.id===id);
 if(!x)return;
 const f=$('ar-pay-form');f.reset();delete f.dataset.chave;f.dataset.id=id;
 $('ar-pay-feedback').textContent='';
 f.elements.data.value=localToday();
 f.elements.origem.value='existente';payEntriesError=false;$('ar-pay-existing').value='';
 f.elements.valor.value=(Number(x.valor)-Number(x.valor_recebido)).toFixed(2);
 $('ar-pay-subtitle').textContent=(x.fin_receber_clientes?.nome||'Cliente')+' · saldo '+fmt(Number(x.valor)-Number(x.valor_recebido));
 changePayOrigin();
 dialog('ar-pay-dialog');
 await refreshPayEntries();
}
function allocated(receipts,id){return receipts.filter(r=>r.movimento_id===id).reduce((s,r)=>s+Math.round(Number(r.valor)*100),0);}
function availableBalance(m,receipts){return Math.max(0,(cents(m.valor)||0)-allocated(receipts,m.id));}
function matchingEntries(cash,receipts,value,date){
 if(value===null)return {available:[],linked:[]};
 const matches=cash.filter(m=>m.tipo==='entrada'&&m.estado==='confirmado'&&cents(m.valor)>=value);
 const rank=m=>(availableBalance(m,receipts)===value?0:2)+(m.data_movimento===date?0:1);
 const sort=(a,b)=>rank(a)-rank(b)||String(b.data_movimento).localeCompare(String(a.data_movimento))||String(a.id).localeCompare(String(b.id));
 return {available:matches.filter(m=>availableBalance(m,receipts)>=value).sort(sort),linked:matches.filter(m=>availableBalance(m,receipts)<value&&allocated(receipts,m.id)>0).sort(sort)};
}
let payLoadVersion=0,payLoading=false,payEntriesError=false;
async function refreshPayEntries(){
 const f=$('ar-pay-form'),v=++payLoadVersion,id=f.dataset.id;payLoading=true;payEntriesError=false;
 $('ar-pay-submit').disabled=true;$('ar-pay-refresh').disabled=true;
 report('ar-pay-feedback','Atualizando entradas do extrato...');
 try{
  const [cash,receipts]=await Promise.all([
   fetchAll(()=>db.from('fin_movimentos').select('id,data_movimento,tipo,estado,descricao,valor,meio_pagamento,origem').eq('tipo','entrada').eq('estado','confirmado').order('data_movimento',{ascending:false}).order('id')),
   fetchAll(()=>db.from('fin_recebimentos').select('id,conta_receber_id,movimento_id,recebido_em,valor,meio,criado_em').order('recebido_em',{ascending:false}).order('id'))
  ]);
  if(v!==payLoadVersion||f.dataset.id!==id)return;
  state.cash=cash;state.receipts=receipts;
 }catch(e){if(v===payLoadVersion)payEntriesError=true;}
 finally{if(v===payLoadVersion){payLoading=false;$('ar-pay-refresh').disabled=false;changePayOrigin();}}
}
function movementChoices(){
 const f=$('ar-pay-form'),list=$('ar-pay-existing');
 if(!f||!list)return;
 const existing=f.elements.origem.value==='existente';
 if(payLoading){$('ar-pay-submit').disabled=true;return;}
 if(payEntriesError){list.replaceChildren(new Option('Consulta indisponível',''));$('ar-pay-submit').disabled=true;report('ar-pay-feedback','Não foi possível atualizar o extrato. Clique em Atualizar entradas antes de confirmar.',true);return;}
 const value=cents(f.elements.valor.value),date=f.elements.data.value;
 const {available,linked}=matchingEntries(state.cash,state.receipts,value,date);
 const same=available.filter(m=>m.data_movimento===date).length;
 const current=list.value;
 list.replaceChildren(new Option(available.length?'Selecione a entrada correspondente':'Nenhuma entrada com saldo suficiente',''));
 for(const m of available)list.add(new Option((m.data_movimento===date?'Data informada · ':'Outra data · ')+showDate(m.data_movimento)+' · Entrada '+fmt(m.valor)+' · Disponível '+fmt(availableBalance(m,state.receipts)/100)+' · '+String(m.descricao||'').slice(0,100),m.id));
 if(available.some(m=>m.id===current&&m.data_movimento===date))list.value=current;
 $('ar-pay-submit').disabled=existing&&!list.value;
 if(existing){
  let message=value===null?'Informe o valor recebido.':available.length?available.length+' entrada(s) com saldo suficiente, '+same+' na data informada. Confira o crédito e selecione a entrada; o restante ficará disponível para outros boletos.':linked.length?'Há '+linked.length+' entrada(s) sem saldo suficiente porque já foram vinculadas a recebimentos. Confira o histórico.':'Nenhuma entrada confirmada com saldo suficiente foi encontrada nas datas consultadas. Confira o extrato e o valor.';
  if(available.length&&linked.length)message+=' Outras '+linked.length+' entrada(s) já estão vinculadas.';
  report('ar-pay-feedback',message,!available.length);
 }
}
function changePayOrigin(){
 const f=$('ar-pay-form'),existing=f.elements.origem.value==='existente';
 $('ar-existing-label').hidden=!existing;
 $('ar-pay-existing').required=existing;
 if(existing)movementChoices();else{ $('ar-pay-submit').disabled=payLoading||payEntriesError;if(payEntriesError)report('ar-pay-feedback','Não foi possível atualizar o extrato. Clique em Atualizar entradas antes de confirmar.',true);else if(!payLoading)report('ar-pay-feedback','O recebimento criará uma nova entrada efetiva no caixa. Confira se já existe uma entrada em outra data.');}
}
async function savePay(e){
 e.preventDefault();const f=e.target,b=$('ar-pay-submit');if(payLoading||payEntriesError)return;b.disabled=true;
 try{
  const x=Object.fromEntries(new FormData(f)),amount=cents(x.valor);
  if(amount===null)throw Error('Informe um valor recebido válido.');
  const account=state.accounts.find(a=>a.id===f.dataset.id);
  if(!account)throw Error('Boleto não encontrado. Atualize a página.');
  const remaining=Math.round((Number(account.valor)-Number(account.valor_recebido))*100);
  if(amount>remaining)throw Error('O recebimento não pode superar o saldo restante.');
  if(!x.data)throw Error('Informe a data do recebimento.');
  if(x.origem==='existente'){
   const m=state.cash.find(m=>m.id===x.movimento);if(!m||m.data_movimento!==x.data||availableBalance(m,state.receipts)<amount)throw Error('Selecione uma entrada disponível e confira a data e o valor do extrato.');
   if(availableBalance(m,state.receipts)>amount&&!confirm('Vincular '+fmt(amount/100)+' a esta entrada de '+fmt(m.valor)+'? Restarão '+fmt((availableBalance(m,state.receipts)-amount)/100)+' disponíveis. Confira se o boleto pertence a esse crédito.'))return;
  }
  if(x.origem==='novo'){
   const {available:possible,linked}=matchingEntries(state.cash,state.receipts,amount,x.data);
   if(possible.length){
    if(!window.confirm('Atenção: já existem '+possible.length+' entrada(s) com saldo suficiente no caixa, inclusive em outras datas. Se uma delas for este pagamento, cancele e escolha Vincular entrada já registrada. Confirma que é um NOVO recebimento diferente?'))return;
   }else if(!window.confirm((linked.length?'Já existem '+linked.length+' entrada(s) desse valor vinculadas a outros recebimentos. Confira se não é o mesmo pagamento. ':'')+'Confirma que este valor foi recebido e ainda NÃO consta no extrato importado? Uma nova entrada será adicionada ao caixa.'))return;
  }
  const key=f.dataset.chave||(f.dataset.chave='fr-receber-pago-'+crypto.randomUUID());
  const {data,error}=await db.rpc('fin_receber_registrar',{
   p_conta:account.id,p_data:x.data,p_valor:amount/100,p_meio:x.meio||null,
   p_chave:key,p_movimento_existente:x.origem==='existente'?x.movimento:null
  });
  if(error)throw error;if(!data)throw Error('O banco não confirmou o recebimento.');
  delete f.dataset.chave;close('ar-pay-dialog');
  await refresh();
  window.frRealDashboard?.refresh?.();
  toast(x.origem==='existente'?'Boleto vinculado à entrada bancária existente.':'Recebimento registrado como entrada de caixa.');
 }catch(err){report('ar-pay-feedback',err.message,true)}finally{b.disabled=payLoading||payEntriesError||(f.elements.origem.value==='existente'&&!f.elements.movimento.value)}
}
async function cancelAccount(id){
 const x=state.accounts.find(a=>a.id===id);
 if(!x||x.situacao!=='aberto'||Number(x.valor_recebido)!==0)return;
 if(!window.confirm('Cancelar o boleto '+(x.numero_documento||x.descricao)+'? O registro continuará na auditoria.'))return;
 const {error}=await db.rpc('fin_receber_alterar',{p_id:id,p_acao:'cancelar',p_dados:{}});
 if(error){toast('Não foi possível cancelar: '+error.message,true);return}
 await refresh();toast('Boleto cancelado. Nenhuma entrada foi removida do caixa.');
}
let groupItems=new Map(),groupKey=null,groupBusy=false,groupReady=false;
const groupOutstanding=x=>Math.max(0,Math.round((Number(x.valor)-Number(x.valor_recebido))*100));
const groupOpenBills=()=>state.accounts.filter(x=>['aberto','parcial'].includes(x.situacao)&&groupOutstanding(x)>0);
const groupMovement=()=>state.cash.find(m=>m.id===$('ar-group-movement').value);
function findCombinations(items,target){
 const candidates=items.filter(x=>x.amount>0&&x.amount<=target).slice(0,100);
 const result=[];let steps=0;
 function walk(start,left,path){if(++steps>50000||result.length>=8)return;if(left===0){if(path.length>=2)result.push(path.slice());return;}if(path.length>=5)return;for(let i=start;i<candidates.length&&steps<50000&&result.length<8;i++){const x=candidates[i];if(x.amount<=left)walk(i+1,left-x.amount,[...path,x.id]);}}
 walk(0,target,[]);return result;
}
function groupEntries(){
 const select=$('ar-group-movement'),old=select.value,q=normalizeSearch($('ar-group-entry-search').value);
 select.replaceChildren(new Option('Selecione a entrada do extrato',''));
 const candidates=state.cash.filter(m=>m.tipo==='entrada'&&m.estado==='confirmado'&&availableBalance(m,state.receipts)>0&&normalizeSearch([m.descricao,showDate(m.data_movimento),priceSearch(m.valor),priceSearch(availableBalance(m,state.receipts)/100)].join(' ')).includes(q));
 candidates.sort((a,b)=>String(b.data_movimento).localeCompare(String(a.data_movimento))||String(a.id).localeCompare(String(b.id)));
 for(const m of candidates)select.add(new Option(showDate(m.data_movimento)+' · '+fmt(m.valor)+' · Disponível '+fmt(availableBalance(m,state.receipts)/100)+' · '+String(m.descricao||'').slice(0,100),m.id));
 if(candidates.some(m=>m.id===old))select.value=old;
 $('ar-group-entry-count').textContent=candidates.length+' entrada(s) disponível(is).';
}
function renderGroup(){
 const m=groupMovement(),balance=m?availableBalance(m,state.receipts):0;
 const q=normalizeSearch($('ar-group-bill-search').value);
 const bills=groupOpenBills(),filtered=bills.filter(x=>normalizeSearch([x.fin_receber_clientes?.nome,x.numero_documento,x.descricao,showDate(x.vencimento),priceSearch(groupOutstanding(x)/100)].join(' ')).includes(q));
 const root=$('ar-group-bills');root.innerHTML=filtered.length?filtered.map(x=>{const id=esc(x.id),val=groupItems.get(x.id);return '<div class="ar-group-row"><label class="ar-group-check"><input type="checkbox" data-group-check="'+id+'" '+(val!==undefined?'checked':'')+' '+(!m||groupBusy?'disabled':'')+'><span><strong>'+esc(x.fin_receber_clientes?.nome||'Cliente')+' · '+esc(x.numero_documento||x.descricao)+'</strong><small>Vencimento '+esc(showDate(x.vencimento))+' · Saldo '+fmt(groupOutstanding(x)/100)+'</small></span></label><label class="ar-group-amount">Valor a baixar<input type="number" min="0.01" max="'+(groupOutstanding(x)/100).toFixed(2)+'" step="0.01" data-group-amount="'+id+'" value="'+(val===null?'':((val??groupOutstanding(x))/100).toFixed(2))+'" '+(val===undefined||groupBusy?'disabled':'')+'></label></div>';}).join(''):'<p class="info-note">Nenhum boleto pendente encontrado.</p>';
 $('ar-group-linked').innerHTML=m?state.receipts.filter(r=>r.movimento_id===m.id).map(r=>{const x=state.accounts.find(a=>a.id===r.conta_receber_id);return '<div>'+esc(x?.fin_receber_clientes?.nome||'Cliente')+' · '+esc(x?.numero_documento||x?.descricao||r.conta_receber_id)+' · <strong>'+fmt(r.valor)+'</strong></div>';}).join('')||'Nenhuma baixa vinculada.':'Selecione uma entrada.';
 updateGroupTotals();
}
function updateGroupTotals(){
 for(const id of ['ar-group-movement','ar-group-entry-search','ar-group-bill-search','ar-group-meio','ar-group-close','ar-group-cancel'])$(id).disabled=groupBusy;
 const m=groupMovement(),balance=m?availableBalance(m,state.receipts):0,total=[...groupItems.values()].reduce((s,x)=>s+(Number.isSafeInteger(x)?x:0),0);
 const valid=[...groupItems].every(([id,v])=>{const a=state.accounts.find(x=>x.id===id);return a&&['aberto','parcial'].includes(a.situacao)&&Number.isSafeInteger(v)&&v>0&&v<=groupOutstanding(a);});
 $('ar-group-credit').textContent=m?fmt(m.valor):'—';$('ar-group-available').textContent=m?fmt(balance/100):'—';$('ar-group-selected').textContent=fmt(total/100);$('ar-group-rest').textContent=m?fmt((balance-total)/100):'—';
 $('ar-group-submit').disabled=groupBusy||!groupReady||!m||!groupItems.size||groupItems.size>100||!valid||total<=0||total>balance;
 $('ar-group-suggest').disabled=groupBusy||!groupReady||!m;
 report('ar-group-feedback',!m?'Escolha a entrada já registrada.':!valid?'Confira os valores individuais dos boletos.':total>balance?'O total selecionado supera o saldo disponível.':total===balance&&total>0?'Valores conciliados integralmente.':total>0?'O restante ficará disponível para novas baixas.':'Selecione os boletos e confira os valores.',!valid||total>balance);
}
function groupSelectionChanged(){groupKey=null;$('ar-group-suggestions').replaceChildren();updateGroupTotals();}
async function groupRefresh(){
 if(groupBusy)return;groupReady=false;groupBusy=true;updateGroupTotals();$('ar-group-refresh').disabled=true;
 try{const [accounts,receipts,cash]=await Promise.all([
 fetchAll(()=>db.from('fin_contas_receber').select('id,cliente_id,numero_documento,descricao,emissao,vencimento,valor,valor_recebido,situacao,observacoes,criado_em,fin_receber_clientes(nome)').order('vencimento').order('id')),
 fetchAll(()=>db.from('fin_recebimentos').select('id,conta_receber_id,movimento_id,recebido_em,valor,meio,criado_em').order('recebido_em',{ascending:false}).order('id')),
 fetchAll(()=>db.from('fin_movimentos').select('id,data_movimento,tipo,estado,descricao,valor,meio_pagamento,origem').eq('tipo','entrada').eq('estado','confirmado').order('data_movimento',{ascending:false}).order('id'))]);
 Object.assign(state,{accounts,receipts,cash});groupEntries();groupReady=true;populate();
 }catch(e){groupReady=false;report('ar-group-feedback','Não foi possível atualizar os dados. '+e.message,true);}
 finally{groupBusy=false;$('ar-group-refresh').disabled=false;renderGroup();if(!groupReady)report('ar-group-feedback','Consulta indisponível. Atualize antes de confirmar.',true);}
}
async function groupOpen(){
 if(groupBusy)return;groupItems.clear();groupKey=null;groupReady=false;$('ar-group-entry-search').value='';$('ar-group-bill-search').value='';$('ar-group-movement').replaceChildren(new Option('Carregando entradas…',''));$('ar-group-suggestions').replaceChildren();$('ar-group-meio').value='boleto';dialog('ar-group-dialog');renderGroup();await groupRefresh();
}
function suggestGroup(){
 const m=groupMovement();if(!m)return;const target=availableBalance(m,state.receipts);
 const bills=groupOpenBills(),combos=findCombinations(bills.map(x=>({id:x.id,amount:groupOutstanding(x)})),target),root=$('ar-group-suggestions');root.replaceChildren();
 if(!combos.length){root.textContent='Nenhuma combinação exata de 2 a 5 boletos encontrada na busca limitada. Selecione manualmente.';return;}
 for(const combo of combos){const b=document.createElement('button');b.className='btn';b.type='button';b.textContent=combo.map(id=>{const x=bills.find(a=>a.id===id);return (x.fin_receber_clientes?.nome||'Cliente')+' '+(x.numero_documento||x.descricao)+' ('+fmt(groupOutstanding(x)/100)+')';}).join(' + ');b.onclick=()=>{groupItems=new Map(combo.map(id=>[id,groupOutstanding(bills.find(x=>x.id===id))]));groupKey=null;renderGroup();};root.append(b);}
}
async function saveGroup(){
 if(groupBusy||$('ar-group-submit').disabled)return;const m=groupMovement(),items=[...groupItems].map(([conta,v])=>({conta,valor:v/100}));const total=items.reduce((s,x)=>s+Math.round(x.valor*100),0);
 if(!confirm('Confirmar '+items.length+' baixa(s), total '+fmt(total/100)+', usando a entrada de '+fmt(m.valor)+' em '+showDate(m.data_movimento)+'? Nenhuma nova entrada será criada.'))return;
 groupKey=groupKey||crypto.randomUUID();groupBusy=true;renderGroup();$('ar-group-refresh').disabled=true;
 try{const {data,error}=await db.rpc('fin_receber_registrar_lote',{p_movimento:m.id,p_itens:items,p_meio:$('ar-group-meio').value,p_chave:groupKey});if(error)throw error;if(!data||data.quantidade!==items.length)throw Error('Resposta não confirmada');groupItems.clear();groupKey=null;close('ar-group-dialog');await refresh();window.frRealDashboard?.refresh?.();window.frAgendaUI?.refresh?.();toast('Baixa agrupada concluída. Saldo da entrada: '+fmt(data.saldo_disponivel)+'. Nenhuma nova entrada criada.');}
 catch(e){report('ar-group-feedback','Não foi possível confirmar: '+e.message+'. Atualize para conferir a situação.',true);groupReady=false;}
 finally{groupBusy=false;$('ar-group-refresh').disabled=false;updateGroupTotals();if(!groupReady)report('ar-group-feedback','Baixa não confirmada. Atualize os registros antes de tentar novamente.',true);}
}
function historyOpen(id){
 const x=state.accounts.find(a=>a.id===id);
 if(!x)return;
 const receipts=state.receipts.filter(v=>v.conta_receber_id===id);
 $('ar-history-content').innerHTML=receipts.length?'<div class="table-wrap"><table class="data-table"><thead><tr><th>Data</th><th>Valor</th><th>Meio</th><th>Movimentação</th></tr></thead><tbody>'+
  receipts.map(r=>{const m=state.cash.find(x=>x.id===r.movimento_id),related=state.receipts.filter(x=>x.movimento_id===r.movimento_id);return '<tr><td>'+esc(showDate(r.recebido_em))+'</td><td>'+fmt(r.valor)+'</td><td>'+esc(r.meio||'Não informado')+'</td><td><small>'+esc(m?.descricao||r.movimento_id)+'</small>'+(m?'<div>Crédito '+fmt(m.valor)+' · restante '+fmt(availableBalance(m,state.receipts)/100)+'</div>':'')+(related.length>1?'<details><summary>'+related.length+' baixas vinculadas</summary>'+related.map(y=>{const a=state.accounts.find(x=>x.id===y.conta_receber_id);return '<div>'+esc(a?.fin_receber_clientes?.nome||'Cliente')+' · '+esc(a?.numero_documento||a?.descricao||y.conta_receber_id)+' · '+fmt(y.valor)+'</div>';}).join('')+'</details>':'')+'</td></tr>';}).join('')+
 '</tbody></table></div>':'<p>Nenhum recebimento confirmado.</p>';
 $('ar-history-title').textContent='Recebimentos · '+(x.numero_documento||x.descricao);
 dialog('ar-history-dialog');
}
async function focusRecord(id=null){
 state.focusedId=id;$('ar-filter').value='todos';$('ar-search').value='';
 await refresh();$('ar-filter')?.scrollIntoView?.({behavior:'smooth',block:'center'});
 $('ar-filter')?.focus?.({preventScroll:true});
}
function init(){
 const anchor=document.querySelector('[data-view-panel="payables"]');
 if(!anchor||!$('app'))return;
 const holder=document.createElement('div');
 holder.innerHTML="\n<section class=\"view\" data-view-panel=\"receivables\" hidden aria-label=\"Contas a receber\">\n <div class=\"section-header\">\n  <div><p class=\"eyebrow\">Financeiro · operações</p>\n   <h1 class=\"page-heading\">Contas a receber</h1>\n   <p class=\"page-description\">Boletos emitidos para empresas e clientes. O valor só entra no caixa quando há recebimento efetivo.</p>\n  </div>\n  <div class=\"header-buttons\">\n   <button class=\"btn\" id=\"ar-client-new\" type=\"button\">Novo cliente</button>\n   <button class=\"btn\" id=\"ar-group-new\" type=\"button\">Conciliar recebimentos agrupados</button>\n   <button class=\"btn btn-primary\" id=\"ar-invoice-new\" type=\"button\">Novo boleto a receber</button>\n  </div>\n </div>\n <div class=\"section-card-list\">\n  <article class=\"insight-card\"><span>Saldo a receber</span><strong id=\"ar-open-total\">R$ 0,00</strong><small>Ainda não entrou no caixa</small></article>\n  <article class=\"insight-card\"><span>Vencido</span><strong id=\"ar-overdue-total\">R$ 0,00</strong><small>Saldo de boletos com prazo vencido</small></article>\n  <article class=\"insight-card\"><span>Recebido</span><strong id=\"ar-paid-total\">R$ 0,00</strong><small>Entradas vinculadas, sem duplicar</small></article>\n  <article class=\"insight-card\"><span>Boletos pendentes</span><strong id=\"ar-open-count\">0</strong><small>Abertos e parcialmente recebidos</small></article>\n </div>\n <section class=\"card\" style=\"margin-top:18px\">\n  <div class=\"card-head\"><div><h2>Boletos emitidos</h2><p>Vencimentos, pagamentos parciais e valores recebidos.</p></div>\n   <button id=\"ar-refresh\" class=\"btn\" type=\"button\">Atualizar</button>\n  </div>\n  <div class=\"data-toolbar\">\n   <label class=\"search-box\"><input id=\"ar-search\" type=\"search\" placeholder=\"Buscar empresa, descrição, boleto ou valor\" aria-label=\"Pesquisar contas a receber\"></label>\n   <select id=\"ar-filter\" class=\"filter-select\" aria-label=\"Situação das contas a receber\">\n    <option value=\"todos\">Todos</option><option value=\"aberto\">Em aberto</option>\n    <option value=\"vencido\">Vencidos</option><option value=\"parcial\">Parcialmente recebidos</option>\n    <option value=\"recebido\">Recebidos</option><option value=\"cancelado\">Cancelados</option>\n   </select>\n   <button type=\"button\" class=\"btn\" id=\"ar-clear-filters\">Limpar filtros</button>\n  </div>\n  <p id=\"ar-status\" class=\"info-note\" role=\"status\">Carregando contas a receber...</p>\n  <div class=\"table-wrap\"><table class=\"data-table\"><thead><tr>\n   <th>Vencimento</th><th>Empresa / boleto</th><th>Descrição</th><th class=\"money\">Valor</th>\n   <th class=\"money\">Recebido</th><th class=\"money\">Saldo</th><th>Situação</th><th>Ações</th>\n  </tr></thead><tbody id=\"ar-rows\"><tr><td colspan=\"8\">Carregando...</td></tr></tbody></table></div>\n  <div class=\"table-footer\"><span id=\"ar-count\">0 boletos</span></div>\n  <p class=\"info-note\">Esta tela registra boletos que você já emitiu. Não gera um boleto bancário. Se o pagamento já está no extrato, vincule a entrada existente em vez de lançar outra.</p>\n </section>\n</section>";
 anchor.parentNode.insertBefore(holder.firstElementChild,anchor);
 $('main-content').insertAdjacentHTML('beforeend',"\n<dialog id=\"ar-client-dialog\" class=\"fin-dialog\" aria-labelledby=\"ar-client-title\">\n <div class=\"dialog-head\"><div><h2 id=\"ar-client-title\">Novo cliente ou empresa</h2><p>Quem deve pagar o boleto?</p></div><button type=\"button\" class=\"dialog-close\" data-ar-close=\"ar-client-dialog\" aria-label=\"Fechar\">×</button></div>\n <div class=\"dialog-body\"><form id=\"ar-client-form\" class=\"fields\">\n  <label style=\"grid-column:1/-1\">Empresa / nome<input name=\"nome\" minlength=\"2\" maxlength=\"160\" required placeholder=\"Razão social ou nome\"></label>\n  <label>CPF / CNPJ (opcional)<input name=\"documento\" maxlength=\"32\"></label>\n  <label>Telefone (opcional)<input name=\"telefone\" maxlength=\"40\"></label>\n  <label>E-mail (opcional)<input name=\"email\" type=\"email\" maxlength=\"254\"></label>\n  <label style=\"grid-column:1/-1\">Observações<input name=\"observacoes\" maxlength=\"500\"></label>\n  <div style=\"grid-column:1/-1\"><p id=\"ar-client-feedback\" class=\"status\" role=\"status\"></p>\n   <div class=\"form-actions\"><button type=\"button\" class=\"btn\" data-ar-close=\"ar-client-dialog\">Cancelar</button>\n   <button id=\"ar-client-submit\" class=\"btn btn-primary\" type=\"submit\">Salvar cliente</button></div>\n  </div>\n </form></div>\n</dialog>\n<dialog id=\"ar-invoice-dialog\" class=\"fin-dialog\" aria-labelledby=\"ar-invoice-title\">\n <div class=\"dialog-head\"><div><h2 id=\"ar-invoice-title\">Novo boleto a receber</h2><p>Não registra dinheiro em caixa antes do pagamento.</p></div><button type=\"button\" class=\"dialog-close\" data-ar-close=\"ar-invoice-dialog\" aria-label=\"Fechar\">×</button></div>\n <div class=\"dialog-body\"><form id=\"ar-invoice-form\" class=\"fields\">\n  <label style=\"grid-column:1/-1\">Empresa ou cliente<select name=\"cliente_id\" id=\"ar-invoice-client\" required><option value=\"\">Selecione</option></select></label>\n  <button id=\"ar-inline-client\" type=\"button\" class=\"btn\">Cadastrar novo cliente</button>\n  <label>Número do boleto / documento<input name=\"numero_documento\" maxlength=\"120\" placeholder=\"Ex.: BOLETO-001\"></label>\n  <label>Data de emissão<input name=\"emissao\" type=\"date\" required></label>\n  <label>Vencimento<input name=\"vencimento\" type=\"date\" required></label>\n  <label>Valor (R$)<input name=\"valor\" type=\"number\" min=\"0.01\" step=\"0.01\" required></label>\n  <label style=\"grid-column:1/-1\">Descrição<input name=\"descricao\" minlength=\"2\" maxlength=\"250\" required placeholder=\"Ex.: Serviço de manutenção\"></label>\n  <label style=\"grid-column:1/-1\">Observações<textarea name=\"observacoes\" maxlength=\"2000\" rows=\"2\"></textarea></label>\n  <div style=\"grid-column:1/-1\"><p id=\"ar-invoice-feedback\" class=\"status\" role=\"status\"></p>\n   <div class=\"form-actions\"><button type=\"button\" class=\"btn\" data-ar-close=\"ar-invoice-dialog\">Cancelar</button>\n    <button id=\"ar-invoice-submit\" type=\"submit\" class=\"btn btn-primary\">Salvar boleto</button></div>\n  </div>\n </form></div>\n</dialog>\n<dialog id=\"ar-pay-dialog\" class=\"fin-dialog\" aria-labelledby=\"ar-pay-title\">\n <div class=\"dialog-head\"><div><h2 id=\"ar-pay-title\">Dar baixa no recebimento</h2><p id=\"ar-pay-subtitle\"></p></div><button type=\"button\" class=\"dialog-close\" data-ar-close=\"ar-pay-dialog\" aria-label=\"Fechar\">×</button></div>\n <div class=\"dialog-body\"><form id=\"ar-pay-form\" class=\"fields\">\n  <label>Data do recebimento<input name=\"data\" type=\"date\" required></label>\n  <label>Valor recebido (R$)<input name=\"valor\" type=\"number\" min=\"0.01\" step=\"0.01\" required></label>\n  <label>Meio<select name=\"meio\"><option value=\"boleto\">Boleto</option><option value=\"pix\">PIX</option><option value=\"transferencia\">Transferência</option><option value=\"dinheiro\">Dinheiro</option><option value=\"debito\">Débito</option><option value=\"outro\">Outro</option></select></label>\n  <label>Origem do dinheiro<select name=\"origem\" id=\"ar-pay-origin\">\n    <option value=\"novo\">Registrar nova entrada de caixa</option>\n    <option value=\"existente\">Vincular entrada já registrada no extrato</option>\n   </select></label>\n  <label id=\"ar-existing-label\" style=\"grid-column:1/-1\" hidden>Entrada bancária existente<select name=\"movimento\" id=\"ar-pay-existing\"><option value=\"\">Selecione uma entrada com saldo suficiente</option></select></label>\n  <div style=\"grid-column:1/-1\"><button class=\"btn\" type=\"button\" id=\"ar-pay-refresh\">Atualizar entradas</button></div>\n  <div style=\"grid-column:1/-1\"><p class=\"info-note\">Caso o dinheiro já apareça no extrato bancário importado, escolha <strong>Vincular entrada já registrada</strong>. Não crie um segundo lançamento para o mesmo recebimento.</p>\n   <p id=\"ar-pay-feedback\" class=\"status\" role=\"status\"></p>\n   <div class=\"form-actions\"><button type=\"button\" class=\"btn\" data-ar-close=\"ar-pay-dialog\">Cancelar</button>\n    <button id=\"ar-pay-submit\" class=\"btn btn-primary\" type=\"submit\">Confirmar recebimento</button></div>\n  </div>\n </form></div>\n</dialog>\n<dialog id=\"ar-history-dialog\" class=\"fin-dialog\" aria-labelledby=\"ar-history-title\">\n <div class=\"dialog-head\"><div><h2 id=\"ar-history-title\">Histórico de recebimentos</h2><p>Pagamentos já vinculados ao caixa.</p></div><button type=\"button\" class=\"dialog-close\" data-ar-close=\"ar-history-dialog\" aria-label=\"Fechar\">×</button></div>\n <div class=\"dialog-body\"><div id=\"ar-history-content\"></div><div class=\"form-actions\"><button type=\"button\" class=\"btn\" data-ar-close=\"ar-history-dialog\">Fechar</button></div></div>\n</dialog>");
 const groupStyle=document.createElement('style');groupStyle.textContent='#ar-group-dialog{width:min(850px,96vw);max-width:96vw}.ar-group-metrics{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin:12px 0}.ar-group-metrics>div{border:1px solid var(--stroke);border-radius:10px;padding:9px;display:grid;gap:4px}.ar-group-metrics small,.ar-group-row small{font-size:11px;color:var(--muted)}.ar-group-row{display:flex;align-items:center;justify-content:space-between;gap:10px;border-bottom:1px solid var(--stroke);padding:9px 0}.ar-group-check{display:flex;align-items:center;gap:8px;flex:1;min-width:0}.ar-group-check input{width:20px;height:20px;flex:none}.ar-group-check span{display:grid;gap:4px;overflow-wrap:anywhere}.ar-group-amount{display:grid;gap:4px;font-size:11px;width:125px;flex:none}.ar-group-amount input{width:100%}#ar-group-bills{max-height:320px;overflow:auto}#ar-group-suggestions{display:grid;gap:6px;margin:8px 0}#ar-group-suggestions button{white-space:normal;text-align:left}#ar-group-linked{font-size:12px;line-height:1.6}.ar-group-field{display:grid;gap:6px;margin:8px 0}.ar-group-field input,.ar-group-field select{width:100%;min-width:0}@media(max-width:600px){.ar-group-metrics{grid-template-columns:1fr 1fr}.ar-group-amount{width:100px}.ar-group-row{gap:6px}}';document.head.append(groupStyle);
 $('main-content').insertAdjacentHTML('beforeend','<dialog id="ar-group-dialog" class="fin-dialog" aria-labelledby="ar-group-title"><div class="dialog-head"><div><h2 id="ar-group-title">Conciliar recebimentos agrupados</h2><p>Distribua uma entrada existente entre um ou mais boletos.</p></div><button class="dialog-close" type="button" id="ar-group-close" aria-label="Fechar">×</button></div><div class="dialog-body"><label class="ar-group-field">Buscar entrada por valor, data ou descrição<input type="search" id="ar-group-entry-search" placeholder="Ex.: BOLETOS RECEBIDOS"></label><label class="ar-group-field">Entrada bancária<select id="ar-group-movement"><option value="">Selecione</option></select></label><p class="info-note" id="ar-group-entry-count"></p><button type="button" class="btn" id="ar-group-refresh">Atualizar entradas e boletos</button><div class="ar-group-metrics"><div><small>Crédito original</small><strong id="ar-group-credit">—</strong></div><div><small>Disponível</small><strong id="ar-group-available">—</strong></div><div><small>Selecionado</small><strong id="ar-group-selected">—</strong></div><div><small>Saldo restante</small><strong id="ar-group-rest">—</strong></div></div><details><summary>Boletos já vinculados a esta entrada</summary><div id="ar-group-linked"></div></details><label class="ar-group-field">Buscar boletos<input type="search" id="ar-group-bill-search" placeholder="Cliente, número ou valor"></label><button type="button" class="btn" id="ar-group-suggest">Sugerir combinações exatas</button><div id="ar-group-suggestions"></div><div id="ar-group-bills"></div><label class="ar-group-field">Meio de recebimento<select id="ar-group-meio"><option value="boleto">Boleto</option><option value="pix">PIX</option><option value="transferencia">Transferência</option><option value="dinheiro">Dinheiro</option><option value="debito">Débito</option><option value="outro">Outro</option></select></label><p id="ar-group-feedback" role="status" class="status"></p><div class="form-actions"><button type="button" class="btn" id="ar-group-cancel">Cancelar</button><button type="button" class="btn btn-primary" id="ar-group-submit" disabled>Confirmar baixas</button></div></div></dialog>');
 $('ar-group-new').onclick=groupOpen;$('ar-group-refresh').onclick=groupRefresh;$('ar-group-submit').onclick=saveGroup;$('ar-group-suggest').onclick=suggestGroup;
 $('ar-group-close').onclick=$('ar-group-cancel').onclick=()=>{if(!groupBusy)close('ar-group-dialog');};
 $('ar-group-dialog').addEventListener('cancel',e=>{if(groupBusy)e.preventDefault();});
 $('ar-group-entry-search').oninput=()=>{if(groupBusy)return;const old=$('ar-group-movement').value;groupEntries();if(old!==$('ar-group-movement').value){groupItems.clear();groupSelectionChanged();}renderGroup();};
 $('ar-group-movement').onchange=()=>{groupItems.clear();groupSelectionChanged();renderGroup();};
 $('ar-group-bill-search').oninput=renderGroup;$('ar-group-meio').onchange=()=>{groupKey=null;};
 $('ar-group-bills').addEventListener('change',e=>{const id=e.target.dataset.groupCheck;if(!id||groupBusy)return;const x=state.accounts.find(a=>a.id===id);if(e.target.checked&&x)groupItems.set(id,groupOutstanding(x));else groupItems.delete(id);groupSelectionChanged();renderGroup();});
 $('ar-group-bills').addEventListener('input',e=>{const id=e.target.dataset.groupAmount;if(!id||groupBusy)return;groupItems.set(id,cents(e.target.value));groupSelectionChanged();});
 $('ar-refresh').addEventListener('click',()=>refresh());
 $('ar-invoice-new').addEventListener('click',()=>invoiceOpen());
 $('ar-client-new').addEventListener('click',()=>clientOpen(false));
 $('ar-inline-client').addEventListener('click',()=>clientOpen(true));
 $('ar-search').addEventListener('input',()=>{state.focusedId=null;populate()});
 $('ar-filter').addEventListener('change',()=>{state.focusedId=null;populate()});
 $('ar-clear-filters').addEventListener('click',()=>focusRecord());
 $('ar-client-form').addEventListener('submit',saveClient);
 $('ar-invoice-form').addEventListener('submit',saveInvoice);
 $('ar-pay-form').addEventListener('submit',savePay);
 $('ar-pay-origin').addEventListener('change',changePayOrigin);
 $('ar-pay-form').elements.valor.addEventListener('input',movementChoices);
 $('ar-pay-form').elements.data.addEventListener('change',movementChoices);
 $('ar-pay-refresh').addEventListener('click',refreshPayEntries);
 $('ar-pay-existing').addEventListener('change',()=>{
  const v=state.cash.find(m=>m.id===$('ar-pay-existing').value);
  if(v){$('ar-pay-form').elements.data.value=v.data_movimento;if(v.meio_pagamento&&['boleto','pix','debito','dinheiro','transferencia','outro'].includes(v.meio_pagamento))$('ar-pay-form').elements.meio.value=v.meio_pagamento;}
  movementChoices();
 });
 document.querySelectorAll('[data-ar-close]').forEach(b=>b.addEventListener('click',()=>{
  const id=b.dataset.arClose;close(id);
  if(id==='ar-client-dialog'&&state.returnFromClient){dialog('ar-invoice-dialog');state.returnFromClient=false}
 }));
 document.addEventListener('click',e=>{
  const button=e.target.closest('[data-ar-pay],[data-ar-edit],[data-ar-cancel],[data-ar-history]');
  if(!button)return;
  const d=button.dataset;
  if(d.arPay)payOpen(d.arPay);
  else if(d.arEdit)invoiceOpen(d.arEdit);
  else if(d.arCancel)cancelAccount(d.arCancel);
  else if(d.arHistory)historyOpen(d.arHistory);
 });
 const current=new URLSearchParams(location.search).get('view');
 if(current==='receivables')$('main-content').querySelector('[data-view-panel="receivables"]').hidden=false;
 window.frReceberUI={refresh,focusRecord};
 if(current==='receivables')refresh();
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);
else init();
})();

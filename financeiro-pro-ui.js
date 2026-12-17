/* FR Motors Financeiro · enterprise UI controller. Operação oficial com histórico e conciliações separados. */
(function(){
'use strict';
const byId=id=>document.getElementById(id);
const escapeHTML=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const currency=v=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(Number(v)||0);
const dateBR=v=>{if(!v)return '—';const p=String(v).slice(0,10).split('-');return p.length===3?p[2]+'/'+p[1]+'/'+p[0]:'—'};
const iconPaths={
 dashboard:'<rect x="3" y="3" width="7" height="8" rx="1.2"/><rect x="14" y="3" width="7" height="5" rx="1.2"/><rect x="14" y="12" width="7" height="9" rx="1.2"/><rect x="3" y="15" width="7" height="6" rx="1.2"/>',
 activity:'<path d="M3 12h4l3-7 4 14 3-7h4"/>',
 receipt:'<path d="M5 3h14v18l-3-2-3 2-3-2-3 2-2-2V3z"/><path d="M9 8h6M9 12h6"/>',
 calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4M17 3v4M3 10h18"/>',
 credit:'<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20M6 15h3"/>',
 settings:'<path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z"/><path d="M19 13.3a7 7 0 0 0 0-2.6l2-1.5-2-3.4-2.3.9a7 7 0 0 0-2.3-1.3L14 3h-4l-.4 2.4a7 7 0 0 0-2.3 1.3L5 5.8 3 9.2l2 1.5a7 7 0 0 0 0 2.6L3 14.8l2 3.4 2.3-.9a7 7 0 0 0 2.3 1.3L10 21h4l.4-2.4a7 7 0 0 0 2.3-1.3l2.3.9 2-3.4-2-1.5Z"/>',
 bolt:'<path d="M13 2 4 13h7l-1 9 10-12h-7l0-8Z"/>',
 chart:'<path d="M3 3v18h18"/><rect x="7" y="13" width="3" height="5" rx=".5"/><rect x="12" y="9" width="3" height="9" rx=".5"/><rect x="17" y="5" width="3" height="13" rx=".5"/>',
 arrowup:'<path d="M12 19V5M5 12l7-7 7 7"/>',
 arrowdown:'<path d="M12 5v14M5 12l7 7 7-7"/>',
 plus:'<path d="M12 5v14M5 12h14"/>',
 search:'<circle cx="10.8" cy="10.8" r="7.8"/><path d="m17 17 4 4"/>',
 refresh:'<path d="M20 11a8 8 0 0 0-14-5L4 8M4 3v5h5M4 13a8 8 0 0 0 14 5l2-2M15 16h5v5"/>',
 download:'<path d="M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4"/>',
 menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',
 close:'<path d="M5 5l14 14M19 5 5 19"/>',
 chevron:'<path d="m9 18 6-6-6-6"/>',
 shield:'<path d="M12 22s9-4 9-11V5l-9-3-9 3v6c0 7 9 11 9 11Z"/><path d="m9 12 2 2 4-4"/>',
 bank:'<path d="m3 9 9-6 9 6M4 10h16M6 11v8M10 11v8M14 11v8M18 11v8M3 21h18"/>',
 alert:'<path d="M12 3 2.5 20h19L12 3Z"/><path d="M12 9v5M12 17h.01"/>',
 wallet:'<rect x="3" y="6" width="18" height="15" rx="2"/><path d="M4 10h17M7 3h12"/><path d="M16 15h2"/>',
 file:'<path d="M6 2h8l5 5v15H6V2Z"/><path d="M14 2v6h5M9 13h7M9 17h7"/>',
 check:'<path d="m5 12 4 4L19 6"/>',
 arrowright:'<path d="M5 12h14m-6-6 6 6-6 6"/>'
};
function svg(name){return '<svg aria-hidden="true" viewBox="0 0 24 24">'+(iconPaths[name]||iconPaths.file)+'</svg>'}
function applyIcons(root=document){root.querySelectorAll('[data-icon]').forEach(n=>{const name=n.getAttribute('data-icon');if(name in iconPaths)n.innerHTML=svg(name)})}
const state={moves:[],dues:[],purchases:[],suppliers:[]};
let view='overview';
const NAV_VIEWS=['overview','movements','receivables','payables','agenda','imports','itau','history','expenses','forecast','reports','cardbills','audit'];
const SECTION_SLUGS={'vl-title-section':'payments','ag-title':'agenda'};
const VIEWPORT_KEY='fr-financeiro-viewport-atual';
const SIDEBAR_KEY='fr-financeiro-sidebar-desktop-recolhida';
function syncNavigationUrl(next,section){
 try{
  const url=new URL(window.location.href);
  url.searchParams.set('view',next);
  if((next==='expenses'||next==='agenda')&&section)url.searchParams.set('section',section);
  else url.searchParams.delete('section');
  window.history.replaceState(window.history.state,'',url.pathname+url.search+url.hash);
 }catch(_){
  // A navegação interna continua funcionando mesmo se o navegador bloquear a alteração do URL.
 }
}
function rememberViewport(){
 try{
  window.sessionStorage.setItem(VIEWPORT_KEY,JSON.stringify({
   url:window.location.pathname+window.location.search+window.location.hash,
   x:window.scrollX,y:window.scrollY
  }));
 }catch(_){}
}
function restoreViewportOnReload(){
 const nav=window.performance?.getEntriesByType?.('navigation')?.[0];
 const reload=nav?.type==='reload'||window.performance?.navigation?.type===1;
 if(!reload)return false;
 try{
  const saved=JSON.parse(window.sessionStorage.getItem(VIEWPORT_KEY)||'null');
  const current=window.location.pathname+window.location.search+window.location.hash;
  if(!saved||saved.url!==current||!Number.isFinite(saved.y)||saved.y<0)return false;
  const app=byId('app');
  const restore=()=>{
   const apply=()=>window.scrollTo({left:Number(saved.x)||0,top:saved.y,behavior:'instant'});
   window.requestAnimationFrame(()=>window.requestAnimationFrame(apply));
  };
  if(app?.classList.contains('hidden')){
   const observer=new MutationObserver(()=>{
    if(!app.classList.contains('hidden')){observer.disconnect();restore()}
   });
   observer.observe(app,{attributes:true,attributeFilter:['class']});
  }else restore();
  return true;
 }catch(_){return false}
}
function selectView(next,options={}){
 // Páginas legadas de demonstração não devem aparecer como financeiras operacionais.
 // Movimentações do site possuem uma visualização oficial própria.
 const classificationRequested=next==='classify';
 if(classificationRequested){
  next='imports'; // Links antigos agora abrem a classificação dentro da Administração.
  const detail=byId('imports-classificacao');if(detail)detail.open=true;
 }
 if(next==='settings')next='overview';
 if(next==='deadlines')next='agenda'; // link legado para Agenda Financeira
 if(next==='purchases')next='cardbills'; // link antigo de compras parceladas
 if(next==='operational'){
  next='imports'; // Base migrada acessível em Administração
  const accordion=byId('imports-base-migrada');if(accordion)accordion.open=true;
 }
 if(!NAV_VIEWS.includes(next))next='overview';
 view=next;
 if(options.syncUrl!==false)syncNavigationUrl(next);
 document.querySelectorAll('[data-view-panel]').forEach(n=>{n.hidden=n.getAttribute('data-view-panel')!==next});
 document.querySelectorAll('[data-view]').forEach(n=>{
  const active=n.getAttribute('data-view')===next;
  n.classList.toggle('active',active);
  if(active)n.setAttribute('aria-current','page');else n.removeAttribute('aria-current');
 });
 const names={overview:'Visão geral',movements:'Movimentações',receivables:'Contas a receber',payables:'Contas a pagar',agenda:'Agenda Financeira',purchases:'Compras parceladas',imports:'Administração',settings:'Configurações',itau:'Itaú · Histórico',history:'Outras fontes',operational:'Base migrada',expenses:'Autopeças e compras',forecast:'Projeção de caixa',reports:'Relatórios gerenciais',classify:'Classificar despesas',cardbills:'Cartões',audit:'Central de auditoria'};
 if(byId('crumb-page'))byId('crumb-page').textContent=names[next];
 document.title=names[next]+' | Financeiro FR Motors';
 closeSidebar();
 if(next==='imports')window.frImportUI?.refresh?.();
 if(next==='imports')window.frPixRulesUI?.refresh?.();
 if(next==='itau'||next==='history')window.frHistoryUI?.open?.(next);
 if(next==='overview'||next==='reports')window.frHistoryUI?.refresh?.().catch?.(()=>{});
  
  if(next==='overview')window.frRealDashboard?.refresh?.();
  if(next==='overview')window.frPendingUI?.refresh?.();
   if(next==='overview')window.frOrdersProfitUI?.refresh?.();
   if(next==='overview')window.frDeadlinesUI?.refresh?.();
  if(next==='overview')window.frCashDetailUI?.refresh?.();
  
  if(next==='expenses')window.frDocumentsUI?.refresh?.();
  if(next==='expenses')window.frDocsReconcileUI?.refresh?.();
  if(next==='expenses')window.frDocumentLinksUI?.refresh?.();
  if(next==='agenda')window.frInvoicesAgendaUI?.refresh?.();
  if(next==='receivables')window.frReceberUI?.refresh?.();
   if(next==='payables')window.frOperationalPayablesUI?.refresh?.();
   if(next==='payables')window.frBoletoTrashUI?.refresh?.();
   if(next==='payables')window.frDeadlinesUI?.refresh?.();
   if(next==='forecast')window.frForecastUI?.refresh?.();
   if(next==='reports'){window.frManagerReportsUI?.refresh?.();window.frCategoryReportUI?.refresh?.();window.frOrdersProfitUI?.refresh?.();}
   if(next==='imports'&&byId('imports-classificacao')?.open)window.frClassificationUI?.refresh?.();
   if(next==='cardbills'){
  window.frCardCategoriesUI?.refresh?.();
  window.frCardBillsUI?.refresh?.();
  window.frCardInstallmentsUI?.refresh?.();
  window.frDocsReconcileUI?.refresh?.();
  window.frDocumentLinksUI?.refresh?.();
 }
 if(next==='imports'&&byId('imports-base-migrada')?.open)window.frOperationalUI?.open?.();
    if(next==='audit'){window.frAuditUI?.refresh?.();window.frAuditCurrentUI?.refresh?.();}
  if(next==='payables')window.frBoletoUI?.refresh?.().catch?.(()=>{});
 if(classificationRequested&&!options.preserveScroll){
  requestAnimationFrame(()=>byId('imports-classificacao')?.scrollIntoView({behavior:'smooth',block:'start'}));
 }else if(!options.preserveScroll)window.scrollTo({top:0,behavior:'auto'});
}
function isMobileSidebar(){return window.matchMedia('(max-width:760px)').matches}
function syncSidebarToggle(){
 const mobile=isMobileSidebar();
 const open=mobile?document.body.classList.contains('sidebar-open'):
  !document.body.classList.contains('sidebar-collapsed');
 const sidebar=byId('sidebar');
 if(sidebar)sidebar.inert=!open;
 const btn=byId('menu-toggle');
 if(!btn)return;
 btn.setAttribute('aria-expanded',String(open));
 btn.setAttribute('aria-controls','sidebar');
 const label=mobile?(open?'Fechar menu':'Abrir menu'):
  (open?'Recolher barra lateral':'Expandir barra lateral');
 btn.setAttribute('aria-label',label);
 btn.title=label;
}
function closeSidebar(){
 document.body.classList.remove('sidebar-open');
 byId('sidebar-overlay')?.setAttribute('hidden','');
 syncSidebarToggle();
}
function openSidebar(){
 document.body.classList.add('sidebar-open');
 byId('sidebar-overlay')?.removeAttribute('hidden');
 syncSidebarToggle();
}
function toggleSidebar(){
 if(isMobileSidebar()){
  document.body.classList.contains('sidebar-open')?closeSidebar():openSidebar();
  return;
 }
 const collapsed=document.body.classList.toggle('sidebar-collapsed');
 try{window.localStorage.setItem(SIDEBAR_KEY,collapsed?'1':'0')}catch(_){}
 syncSidebarToggle();
}
function initSidebar(){
 try{document.body.classList.toggle('sidebar-collapsed',window.localStorage.getItem(SIDEBAR_KEY)==='1')}
 catch(_){}
 syncSidebarToggle();
 window.addEventListener('resize',()=>{
  if(!isMobileSidebar())closeSidebar();
  syncSidebarToggle();
 });
}
function openModal(name){
 const dlg=byId('modal-'+name);
 if(dlg?.showModal){dlg.showModal();dlg.querySelector('input:not([readonly]),select,button')?.focus()}
 else showToast('O navegador não permite abrir esta janela.',true);
}
function closeModal(name){const dlg=byId('modal-'+name);if(dlg?.open)dlg.close()}
function showToast(message,error=false){
 const root=byId('toast-area');if(!root)return;
 const el=document.createElement('div');el.className='toast'+(error?' toast-error':'');
 el.setAttribute('role','status');el.textContent=message;root.append(el);
 setTimeout(()=>el.remove(),4300);
}
function supplierName(id){
 return state.suppliers.find(x=>x.id===id)?.nome||'Não informado';
}
function emptyMessage(title,sub,iconName='receipt'){
 return '<div class="empty-state"><span class="icon">'+svg(iconName)+'</span><strong>'+escapeHTML(title)+'</strong><p>'+escapeHTML(sub)+'</p></div>';
}
function statusChip(type,date,other){
 if(type==='entrada')return '<span class="state in">Entrada</span>';
 if(type==='saida')return '<span class="state out">Saída</span>';
 if(type==='pago')return '<span class="state paid">Pago</span>';
 if(type==='aberto'&&date&&date<todayLocal())return '<span class="state overdue">Vencido</span>';
 if(type==='aberto')return '<span class="state open">Em aberto</span>';
 return '<span class="state">'+escapeHTML(type||other||'Pendente')+'</span>';
}
function datesMonth(ym){const [y,m]=ym.split('-').map(Number);return new Date(Date.UTC(y,m-1,1));}
function monthString(d){return d.toISOString().slice(0,7)}
function chartMonths(){
 const max=byId('to')?.value||todayLocal();const anchor=datesMonth(max.slice(0,7));
 return Array.from({length:6},(_,i)=>{const d=new Date(anchor);d.setUTCMonth(d.getUTCMonth()-(5-i));return {ym:monthString(d),label:new Intl.DateTimeFormat('pt-BR',{month:'short',timeZone:'UTC'}).format(d).replace('.','')};});
}
function updateChart(){
 const months=chartMonths(),rows=state.moves.filter(x=>x.estado==='confirmado'),bucket=new Map(months.map(m=>[m.ym,{in:0,out:0}]));
 rows.forEach(r=>{const m=r.data_movimento?.slice(0,7);if(bucket.has(m))bucket.get(m)[r.tipo==='entrada'?'in':'out']+=Number(r.valor)});
 const vals=months.map(m=>bucket.get(m.ym)),max=Math.max(1,...vals.flatMap(v=>[v.in,v.out]));
 const el=byId('cash-chart');if(!el)return;
 if(!rows.length){el.innerHTML=emptyMessage('Gráfico aguardando dados','Os valores aparecerão quando forem criadas movimentações de teste.','chart');return}
 el.innerHTML='<div class="chart-plot">'+months.map((m,i)=>{
  const v=vals[i],a=v.in?Math.max(3,Math.round(v.in/max*100)):0,b=v.out?Math.max(3,Math.round(v.out/max*100)):0;
  return '<div class="chart-group"><div class="chart-bars"><div class="chart-bar" style="height:'+a+'%" title="'+escapeHTML(m.label+' • Entradas '+currency(v.in))+'"></div><div class="chart-bar out" style="height:'+b+'%" title="'+escapeHTML(m.label+' • Saídas '+currency(v.out))+'"></div></div><div class="chart-month">'+escapeHTML(m.label)+'</div></div>'
 }).join('')+'</div>';
}
function filteredMoves(){
 const query=(byId('search-moves')?.value||'').trim().toLocaleLowerCase('pt-BR');
 const type=byId('type-filter')?.value||'all';
 return state.moves.filter(x=>{
  if(type!=='all'&&x.tipo!==type)return false;
  const text=[x.descricao,x.categoria,supplierName(x.fornecedor_id),x.data_movimento].join(' ').toLocaleLowerCase('pt-BR');
  return text.includes(query);
 });
}
function potentialCpfValueError(r){
 return Boolean(r.referencia_origem?.startsWith('extrato:') &&
   r.valor>=10000 && /\d{3}\.\d{3}\.\d{3}[-\u2212\u2013]\s*$/.test(r.descricao));
}
function movementsHTML(rows,showAll=false){
 if(!rows.length)return '<tr><td colspan="6">'+emptyMessage('Nenhum lançamento encontrado','Experimente alterar os filtros ou cadastrar uma movimentação.','activity')+'</td></tr>';
 return rows.map(r=>'<tr>'+
  '<td><span class="row-main">'+escapeHTML(dateBR(r.data_movimento))+'</span><span class="row-sub">'+escapeHTML(r.meio_pagamento||r.categoria||'Lançamento')+'</span></td>'+
  '<td><span class="row-main">'+escapeHTML(r.descricao)+'</span><span class="row-sub">'+escapeHTML(r.categoria||'Sem categoria')+(potentialCpfValueError(r)?' · <span class="review-badge">Revisar valor / CPF</span>':'')+'</span></td>'+
  '<td>'+(r.estado==='cancelado'?statusChip('cancelado'):statusChip(r.tipo))+'</td>'+
  '<td>'+escapeHTML(supplierName(r.fornecedor_id))+'</td>'+
  '<td class="money" style="color:'+(r.tipo==='entrada'?'#188369':'#344c5b')+'">'+(r.tipo==='entrada'?'+ ':'− ')+currency(r.valor)+'</td>'+
 '<td class="edit-cell">'+(r.origem==='app'&&r.referencia_origem?.startsWith('site-financeiro-mov-')&&r.estado==='confirmado'?'<button type="button" class="row-edit-button" data-edit-record="movimento" data-edit-id="'+escapeHTML(r.id)+'">Editar</button>':'<span class="row-sub">Histórico protegido</span>')+'</td>'+
 '</tr>').join('');
}
function updateMoves(){
 const totalSuspicious=state.moves.filter(potentialCpfValueError).length;
 if(byId('financial-review-banner')){
  byId('financial-review-banner').classList.toggle('hidden',!totalSuspicious);
  byId('financial-review-count').textContent=totalSuspicious+' lançamento(s) com valor suspeito após CPF';
 }
 const rows=filteredMoves();
 if(byId('rows'))byId('rows').innerHTML=movementsHTML(rows);
 if(byId('recent-rows'))byId('recent-rows').innerHTML=movementsHTML(state.moves.slice(0,6));
 if(byId('moves-count'))byId('moves-count').textContent=rows.length+' lançamento(s) exibidos';
 if(byId('recent-count'))byId('recent-count').textContent=Math.min(6,state.moves.length)+' lançamento(s) recente(s)';
}
function updateDue(){
 const query=(byId('search-dues')?.value||'').trim().toLocaleLowerCase('pt-BR');
 const filtered=state.dues.filter(x=>[supplierName(x.fin_compras?.fornecedor_id),x.fin_compras?.descricao,x.vencimento].join(' ').toLocaleLowerCase('pt-BR').includes(query));
 const today=todayLocal();
 if(byId('due'))byId('due').innerHTML=filtered.length?filtered.map(x=>{
  const supplier=supplierName(x.fin_compras?.fornecedor_id);
  return '<tr><td><span class="row-main">'+escapeHTML(dateBR(x.vencimento))+'</span></td>'+
   '<td><span class="row-main">'+escapeHTML(supplier)+'</span><span class="row-sub">'+escapeHTML(x.fin_compras?.descricao||'Compra de autopeças')+'</span></td>'+
   '<td>Parcela '+escapeHTML(x.numero)+'</td><td class="money">'+currency(x.valor_cheio)+'</td>'+
   '<td>'+statusChip(x.status,x.vencimento)+'</td>'+
   '<td style="text-align:right"><div class="table-actions"><button type="button" class="row-edit-button" data-edit-record="compra" data-edit-id="'+escapeHTML(x.fin_compras?.id||'')+'">Editar</button><button type="button" class="muted-action" data-pay-id="'+escapeHTML(x.id)+'">Baixar</button></div></td></tr>';
 }).join(''):'<tr><td colspan="6">'+emptyMessage('Nenhuma parcela em aberto','Cadastre uma compra para criar os próximos compromissos.','calendar')+'</td></tr>';
 const upcoming=state.dues.slice(0,5);
 if(byId('upcoming-list'))byId('upcoming-list').innerHTML=upcoming.length?upcoming.map(x=>{
  const m=x.vencimento?.slice(5,7),day=x.vencimento?.slice(8,10);
  const label=new Intl.DateTimeFormat('pt-BR',{month:'short',timeZone:'UTC'}).format(new Date(x.vencimento+'T12:00:00Z')).replace('.','');
  return '<div class="upcoming-row"><div class="upcoming-date"><strong>'+escapeHTML(day)+'</strong><small>'+escapeHTML(label||m)+'</small></div>'+
   '<div class="upcoming-info"><strong>'+escapeHTML(supplierName(x.fin_compras?.fornecedor_id))+'</strong><span>'+escapeHTML(x.fin_compras?.descricao||'Parcela '+x.numero)+'</span></div>'+
   '<div class="upcoming-amount">'+currency(x.valor_cheio)+'</div></div>';
 }).join(''):emptyMessage('Nenhum vencimento','As parcelas cadastradas aparecerão aqui.','calendar');
 if(byId('dues-count'))byId('dues-count').textContent=filtered.length+' parcela(s)';
 const overdue=state.dues.filter(x=>x.vencimento<today);
 const in7=new Date(today+'T12:00:00Z');in7.setUTCDate(in7.getUTCDate()+7);
 const seven=in7.toISOString().slice(0,10);
 const soon=state.dues.filter(x=>x.vencimento>=today&&x.vencimento<=seven);
 const total=state.dues.reduce((sum,x)=>sum+Number(x.valor_cheio),0);
 if(byId('pending-value'))byId('pending-value').textContent=currency(total);
 if(byId('overdue-value'))byId('overdue-value').textContent=currency(overdue.reduce((s,x)=>s+Number(x.valor_cheio),0));
 if(byId('soon-count'))byId('soon-count').textContent=String(soon.length);
 if(byId('due-kpi-foot'))byId('due-kpi-foot').textContent=overdue.length?overdue.length+' parcela(s) vencida(s)':'Nenhum atraso registrado';
}
function purchasesHTML(rows){
 if(!rows.length)return '<tr><td colspan="6">'+emptyMessage('Nenhuma compra cadastrada','Registre uma compra para acompanhar fornecedores e parcelas.','receipt')+'</td></tr>';
 return rows.map(x=>{
 const parts=x.fin_parcelas||[];
 const allPaid=parts.length>0&&parts.every(p=>p.status==='pago');
 const anyPaid=parts.some(p=>p.status==='pago');
 const allCancelled=parts.length>0&&parts.every(p=>p.status==='cancelado');
 const badge=allCancelled?statusChip('cancelado'):allPaid?statusChip('pago'):anyPaid?'<span class="state open">Parcial</span>':statusChip('aberto');
 const editable=x.origem==='app'&&x.referencia_origem?.startsWith('site-financeiro-compra-')&&parts.length>0&&parts.every(p=>p.status==='aberto');
 return '<tr><td><span class="row-main">'+escapeHTML(dateBR(x.data_compra))+'</span></td>'+
 '<td><span class="row-main">'+escapeHTML(x.descricao||'Compra sem descrição')+'</span><span class="row-sub">'+escapeHTML(x.forma_pagamento||'')+'</span></td>'+
 '<td>'+escapeHTML(supplierName(x.fornecedor_id))+'</td>'+
 '<td class="money">'+currency(x.valor_total)+'</td>'+
 '<td>'+badge+'</td><td class="edit-cell">'+(editable?'<button type="button" class="row-edit-button" data-edit-record="compra" data-edit-id="'+escapeHTML(x.id)+'">Editar</button>':'<span class="row-sub">Somente consulta</span>')+'</td></tr>'; }).join('');
}
function updatePurchases(){
 const q=(byId('search-purchases')?.value||'').trim().toLocaleLowerCase('pt-BR');
 const rows=state.purchases.filter(x=>[x.descricao,supplierName(x.fornecedor_id),x.data_compra].join(' ').toLocaleLowerCase('pt-BR').includes(q));
 if(byId('purchases-rows'))byId('purchases-rows').innerHTML=purchasesHTML(rows);
 if(byId('purchase-count'))byId('purchase-count').textContent=rows.length+' compra(s) exibida(s)';
}
function csvEscape(v){const s=String(v??'');return '"'+s.replace(/"/g,'""')+'"'}
function exportMovements(){
 const rows=filteredMoves();
 const cols=[['Data','Tipo','Descrição','Categoria','Fornecedor','Valor (R$)','Estado']].concat(rows.map(x=>[x.data_movimento,x.tipo,x.descricao,x.categoria||'',supplierName(x.fornecedor_id),Number(x.valor).toFixed(2).replace('.',','),x.estado]));
 const csv='\ufeff'+cols.map(row=>row.map(csvEscape).join(';')).join('\r\n');
 const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8;'}));
 const link=document.createElement('a');link.href=url;link.download='fr-motors-financeiro-movimentacoes.csv';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),500);
 showToast('Exportação de movimentações preparada.');
}
function sync(payload){
 state.moves=payload.moves||[];state.dues=payload.dues||[];state.purchases=payload.purchases||[];state.suppliers=payload.suppliers||[];
 updateChart();updateMoves();updateDue();updatePurchases();
 const net=state.moves.reduce((v,x)=>v+(x.estado==='confirmado'?(x.tipo==='entrada'?Number(x.valor):-Number(x.valor)):0),0);
 if(byId('k-net'))byId('k-net').style.color=net<0?'var(--bad)':net>0?'var(--good)':'var(--ink)';
 if(byId('last-refresh'))byId('last-refresh').textContent='Atualizado '+new Intl.DateTimeFormat('pt-BR',{hour:'2-digit',minute:'2-digit'}).format(new Date());
 const card=byId('last-record');if(card)card.textContent='Banco oficial • '+(state.moves.length+state.purchases.length)+' registros consultados';
}
function afterSaved(kind){
 const dlg=kind==='purchase'?'purchase':kind==='pay'?'pay':'move';
 closeModal(dlg);
 window.frInvoicesAgendaUI?.refresh?.();
 window.frOperationalPayablesUI?.refresh?.();
 showToast(kind='purchase'?'Compra oficial cadastrada.':kind==='pay'?'Boleto baixado no banco oficial.':'Movimentação oficial cadastrada.');
  window.frDeadlinesUI?.refresh?.();
  window.frForecastUI?.refresh?.();
  window.frManagerReportsUI?.refresh?.();
  window.frCategoryReportUI?.refresh?.();
  window.frClassificationUI?.refresh?.();
  window.frCardBillsUI?.refresh?.();
  window.frAuditUI?.refresh?.();
}
function changePeriod(name){
 const end=todayLocal();let start;
 if(name==='month')start=end.slice(0,7)+'-01';
 else if(name==='quarter'){const d=new Date(end+'T12:00:00Z');d.setUTCMonth(d.getUTCMonth()-2);start=d.toISOString().slice(0,7)+'-01'}
 else start=end.slice(0,4)+'-01-01';
 byId('from').value=start;byId('to').value=end;
 document.querySelectorAll('[data-period]').forEach(x=>x.classList.toggle('active',x.dataset.period===name));
 if(typeof render==='function')render().catch(e=>showToast(e.message,true));
}
function scrollToExpensesSection(id){
 if(!['vl-title-section','ag-title'].includes(id))return;
 const target=byId(id)?.closest('section');
 if(!target)return;
 for(let p=target.parentElement;p;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true;
 target.setAttribute('tabindex','-1');
 target.scrollIntoView({behavior:'smooth',block:'start'});
 try{target.focus({preventScroll:true})}catch(_){}
}
function setup(){
 applyIcons();
 initSidebar();
 byId('cb-installments-jump')?.addEventListener('click',()=>{
  const section=byId('cb-installments-collapse');if(section){section.open=true;section.scrollIntoView({behavior:'smooth',block:'start'});}
 });
 byId('cb-back-faturas')?.addEventListener('click',()=>byId('cb-detail-title')?.scrollIntoView({behavior:'smooth',block:'start'}));
 document.querySelectorAll('[data-view]').forEach(btn=>btn.addEventListener('click',()=>selectView(btn.dataset.view)));
 byId('imports-classificacao')?.addEventListener('toggle',e=>{
  if(e.target.open&&view==='imports')window.frClassificationUI?.refresh?.();
 });
 byId('imports-base-migrada')?.addEventListener('toggle',e=>{
  if(e.target.open)window.frOperationalUI?.open?.();
 });
 document.querySelectorAll('[data-jump-section]').forEach(btn=>btn.addEventListener('click',()=>{
   const id=btn.dataset.jumpSection,destination=id==='ag-title'?'agenda':'expenses';
   selectView(destination);
   syncNavigationUrl(destination,SECTION_SLUGS[id]);
   scrollToExpensesSection(id);
  }));
  document.querySelectorAll('[data-open]').forEach(btn=>btn.addEventListener('click',()=>{
  const target=btn.dataset.open;
  if(btn.dataset.dismissDialog){
    const previous=byId(btn.dataset.dismissDialog);
    if(previous?.open)previous.close();
  }
  if(target==='purchase'){
    const mode=btn.dataset.purchaseMode||'boleto';
    const form=byId('purchase-form');
    if(form?.elements?.forma_pagamento)form.elements.forma_pagamento.value=mode;
  }
  openModal(target);
}));
 document.querySelectorAll('[data-close-modal]').forEach(btn=>btn.addEventListener('click',()=>closeModal(btn.dataset.closeModal)));
 document.querySelectorAll('[data-period]').forEach(btn=>btn.addEventListener('click',()=>changePeriod(btn.dataset.period)));
 byId('menu-toggle')?.addEventListener('click',toggleSidebar);
 byId('sidebar-overlay')?.addEventListener('click',closeSidebar);
 document.querySelectorAll('dialog').forEach(d=>d.addEventListener('click',e=>{if(e.target===d)d.close()}));
 document.addEventListener('keydown',e=>{if(e.key==='Escape')closeSidebar()});
 byId('search-moves')?.addEventListener('input',updateMoves);
 byId('type-filter')?.addEventListener('change',updateMoves);
 byId('search-dues')?.addEventListener('input',updateDue);
 byId('search-purchases')?.addEventListener('input',updatePurchases);
 byId('export-moves')?.addEventListener('click',exportMovements);
 byId('refresh-data')?.addEventListener('click',()=>{
  if(view==='overview'){window.frPendingUI?.refresh?.();window.frRealDashboard?.refresh?.();window.frOrdersProfitUI?.refresh?.();window.frCashDetailUI?.refresh?.();}
  else if(view==='cardbills'){
    window.frCardBillsUI?.refresh?.();
    window.frCardInstallmentsUI?.refresh?.();
  }else if(view==='imports'&&byId('imports-classificacao')?.open){
    window.frClassificationUI?.refresh?.();
  }else if(view==='reports'){
    window.frManagerReportsUI?.refresh?.();
    window.frCategoryReportUI?.refresh?.();
  }else if(view==='forecast'){
    window.frForecastUI?.refresh?.();
  }else if(view==='payables'){
    window.frDeadlinesUI?.refresh?.();
    window.frOperationalPayablesUI?.refresh?.();
    window.frBoletoTrashUI?.refresh?.();
  }else if(view==='itau'||view==='history'){
    window.frHistoryUI?.refresh?.().then(()=>showToast('Histórico atualizado.')).catch(e=>showToast('Erro ao atualizar histórico: '+e.message,true));
  }else if(typeof render==='function')render().then(()=>showToast('Dados atualizados.')).catch(e=>showToast('Erro ao atualizar: '+e.message,true));
 });
 document.addEventListener('click',e=>{
  const p=e.target.closest('[data-pay-id]');
  if(p){selectView('payables');openModal('pay');if(typeof openPaymentParcel==='function')openPaymentParcel(p.dataset.payId);else{if(byId('pay-installment'))byId('pay-installment').value=p.dataset.payId;if(typeof refreshPaymentSuggestion==='function')refreshPaymentSuggestion()}}
 });
 window.addEventListener('pagehide',rememberViewport);
 const params=new URLSearchParams(window.location.search);
 const requestedView=params.get('view');
 const initialView=
  requestedView==='settings'?'overview':
  requestedView==='deadlines'?'agenda':
  requestedView==='purchases'?'cardbills':
  requestedView==='operational'?'imports':
  requestedView==='classify'?'imports':
  NAV_VIEWS.includes(requestedView)?requestedView:'overview';
 // Ao carregar, respeitar a aba do URL e não forçar a página de volta para o topo.
 if(requestedView==='classify'){
  const classify=byId('imports-classificacao');if(classify)classify.open=true;
 }
 if(initialView==='imports'&&(requestedView==='operational'||params.get('section')==='base-migrada')){
  const base=byId('imports-base-migrada');if(base)base.open=true;
 }
 selectView(initialView,{syncUrl:false,preserveScroll:true});
 if(requestedView!==initialView)syncNavigationUrl(initialView);
 if(requestedView==='classify')requestAnimationFrame(()=>byId('imports-classificacao')?.scrollIntoView({behavior:'auto',block:'start'}));
 const restored=restoreViewportOnReload();
 if(!restored&&['expenses','agenda'].includes(initialView)&&['payments','agenda'].includes(params.get('section'))){
  const target=params.get('section')==='agenda'?'ag-title':'vl-title-section';
  requestAnimationFrame(()=>scrollToExpensesSection(target));
 }
}
window.frFinanceUI={sync,afterSaved,showToast,selectView,openModal,closeModal,applyIcons,getSnapshot:()=>({moves:state.moves,purchases:state.purchases,dues:state.dues,suppliers:state.suppliers})};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',setup);else setup();
})();

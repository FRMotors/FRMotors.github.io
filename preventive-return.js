(()=>{
'use strict';
const q=id=>document.getElementById(id);
const trigger=document.createElement('button');trigger.type='button';trigger.className='btn';trigger.id='pmReturnOpen';trigger.textContent='Sem retorno há +6 meses';
q('pmRefresh').insertAdjacentElement('afterend',trigger);
const modal=document.createElement('div');modal.id='returnSixModal';modal.className='modal-backdrop';modal.setAttribute('role','dialog');modal.setAttribute('aria-modal','true');modal.setAttribute('aria-labelledby','returnSixTitle');
modal.innerHTML='<div class="modal-card pm-card"><div class="pm-head"><div><h3 id="returnSixTitle">Clientes sem retorno há mais de 6 meses</h3><p>Lembretes de revisão e relacionamento, com base na última visita registrada. Não indicam um diagnóstico ou serviço obrigatório.</p></div><button class="btn pm-x" type="button" id="r6Close" aria-label="Fechar">&times;</button></div><div class="pm-totals" id="r6Totals"></div><div class="pm-filter"><input id="r6Search" placeholder="Buscar cliente, placa ou veículo" aria-label="Pesquisar clientes"><select id="r6Filter" aria-label="Situação"><option value="pendente">Pendentes</option><option value="contatado">Contatados</option><option value="dispensado">Dispensados</option><option value="todos">Todos</option></select></div><div class="pm-controls"><button class="btn" type="button" id="r6Refresh">Atualizar lista</button></div><p class="pm-note" id="r6Status" role="status" aria-live="polite"></p><div id="r6List"></div><div class="pm-controls" id="r6Pages"><button class="btn" id="r6Prev" type="button">Anterior</button><span id="r6Page" class="pm-note"></span><button class="btn" id="r6Next" type="button">Próxima</button></div></div>';
document.body.append(modal);
const style=document.createElement('style');style.textContent='#returnSixModal{z-index:10001}#r6Pages{justify-content:center;align-items:center}#r6Pages button:disabled{opacity:.45}#r6List button:disabled{opacity:.5}@media(max-width:600px){#returnSixModal{padding:8px}}@media print{#returnSixModal,#pmReturnOpen{display:none!important}}';document.head.append(style);
let items=[],page=0,revision=0,busy=false,ready=false;const PAGE=30,VIEW='lembretes_retorno_seis_meses',TRACK='lembretes_retorno_cliente';
const n=(tag,text,cls)=>{const el=document.createElement(tag);if(text!=null)el.textContent=text;if(cls)el.className=cls;return el;};
const status=t=>q('r6Status').textContent=t;
const norm=t=>String(t||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase();
const date=s=>s?String(s).slice(0,10).split('-').reverse().join('/'):'—';
function phone(s){let p=String(s||'').replace(/\D/g,'');if(p.length===10||p.length===11)p='55'+p;return /^55[1-9][0-9]{9,10}$/.test(p)?p:'';}
function contact(r){return phone(r.celular)||phone(r.telefone);}
function button(label,cb,disabled=false){const b=n('button',label,'btn');b.type='button';b.disabled=busy||disabled;b.onclick=cb;return b;}
function render(){
const counts={pendente:0,contatado:0,dispensado:0};for(const r of items)counts[r.situacao]++;
q('r6Totals').replaceChildren(...[['pendente','Pendentes'],['contatado','Contatados'],['dispensado','Dispensados']].map(([k,v])=>{const e=n('div',null,'pm-total');e.append(n('strong',String(counts[k])),n('span',v));return e;}));
const text=norm(q('r6Search').value.trim()),filter=q('r6Filter').value;
const shown=items.filter(r=>(filter==='todos'||r.situacao===filter)&&(!text||norm([r.cliente,r.placa,r.veiculo,r.ultima_os].join(' ')).includes(text)||norm(r.placa).replace(/[^A-Z0-9]/g,'').includes(text.replace(/[^A-Z0-9]/g,'')||'\0')));
const pages=Math.max(1,Math.ceil(shown.length/PAGE));page=Math.max(0,Math.min(page,pages-1));q('r6Prev').disabled=busy||page===0;q('r6Next').disabled=busy||page+1>=pages;q('r6Page').textContent='Página '+(page+1)+' de '+pages+' · '+shown.length+' cliente(s)';
const list=q('r6List');list.replaceChildren();if(!shown.length){list.append(n('p',ready?'Nenhum cliente nesta seleção.':'Consultando clientes…','pm-note'));return;}
for(const r of shown.slice(page*PAGE,(page+1)*PAGE)){
const box=n('article',null,'pm-record'),head=n('div',null,'pm-record-head');
head.append(n('strong',r.cliente),n('span',r.situacao==='pendente'?'Sem retorno':r.situacao==='contatado'?'Contatado':'Dispensado','pm-tag '+(r.situacao==='pendente'?'vencidos':'')));
box.append(head,n('small',[r.placa,r.veiculo].filter(Boolean).join(' · ')||'Veículo não informado'),n('small','Última visita: '+date(r.ultima_visita)+' · '+r.dias_sem_retorno+' dias sem retorno'),n('small','O.S. '+r.ultima_os+' · Lembrete desde '+date(r.data_retorno)),n('small',contact(r)?'Telefone: '+(r.celular||r.telefone):'Sem telefone válido'));
if(r.contato_atualizado_em&&r.situacao!=='pendente')box.append(n('small','Atualizado em '+new Date(r.contato_atualizado_em).toLocaleString('pt-BR')));
const actions=n('div',null,'pm-controls');
if(r.situacao==='pendente'){actions.append(button('WhatsApp',()=>whats(r),!contact(r)),button('Registrar contato',()=>save(r,'contatado')),button('Dispensar',()=>{if(confirm('Dispensar este lembrete até um novo ciclo de retorno?'))save(r,'dispensado');}));}else actions.append(button('Reabrir',()=>save(r,'pendente')));
box.append(actions);list.append(box);
}}
function lock(v){busy=v;q('r6Refresh').disabled=v;q('r6Close').disabled=v;render();}
async function load(){const v=++revision;const user=state.user?.id;if(!user)return;ready=false;status('Consultando a última visita de cada cliente…');lock(true);
try{let rows=[],offset=0;while(true){const {data,error}=await db.from(VIEW).select('*').order('ultima_visita',{ascending:false}).order('cod_cliente',{ascending:true}).range(offset,offset+499);if(v!==revision||state.user?.id!==user)return;if(error)throw error;rows.push(...data);if(data.length<500)break;offset+=data.length;}items=rows;ready=true;status(rows.length+' cliente(s) elegível(is). Lista recalculada a cada consulta.');}catch(e){if(v!==revision)return;items=[];ready=true;status('Não foi possível consultar os lembretes. Verifique sua conexão.');}finally{if(v===revision)lock(false);}}
function whats(r){const tel=contact(r);if(!tel)return;const msg='Olá, '+r.cliente+'! Aqui é da FR Motors. Faz mais de seis meses desde sua última visita'+(r.placa?' com o veículo '+r.placa:'')+'. Gostaríamos de saber como está o veículo e, se desejar, agendar uma avaliação preventiva. Podemos ajudar?';window.open('https://wa.me/'+tel+'?text='+encodeURIComponent(msg),'_blank','noopener,noreferrer');status('Mensagem preparada. Registre o contato após enviá-la.');}
async function save(r,situacao){if(busy||!state.user)return;const user=state.user.id,v=revision;lock(true);try{let result=await db.from(TRACK).insert({cod_cliente:r.cod_cliente,ultima_os:r.ultima_os,situacao});if(result.error?.code==='23505'){result=await db.from(TRACK).update({situacao,atualizado_em:new Date().toISOString()}).eq('criado_por',user).eq('cod_cliente',r.cod_cliente).eq('ultima_os',r.ultima_os).select('cod_cliente').maybeSingle();if(!result.error&&!result.data)throw Error('Registro não encontrado');}if(result.error)throw result.error;if(v!==revision||state.user?.id!==user)return;await load();}catch(e){if(v===revision)status('Não foi possível registrar a situação. Tente novamente.');}finally{if(v===revision)lock(false);}}
trigger.onclick=()=>{if(!state.user)return;page=0;q('r6Search').value='';q('r6Filter').value='pendente';q('preventiveModal').classList.remove('show');modal.classList.add('show');load();};
q('r6Close').onclick=()=>{if(busy)return;modal.classList.remove('show');q('preventiveModal').classList.add('show');};
q('r6Refresh').onclick=()=>{if(!busy)load();};q('r6Search').oninput=()=>{page=0;render();};q('r6Filter').onchange=()=>{page=0;render();};
q('r6Prev').onclick=()=>{page--;render();};q('r6Next').onclick=()=>{page++;render();};
db.auth.onAuthStateChange(event=>{if(event==='SIGNED_OUT'){revision++;items=[];ready=false;busy=false;modal.classList.remove('show');render();}});
})();
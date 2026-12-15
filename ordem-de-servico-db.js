(()=>{
'use strict';
const db=window.supabase?.createClient('https://rtdndffvbxhrhftqstwx.supabase.co','sb_publishable_GNEnPdYBORFFfjBpBCzwxw_ELB234Ip');
const get=id=>document.getElementById(id);
let sessionUser=null,current=null,busy=false,offset=0,baseline='',authVersion=0;
let draftOwner=null,initialized=false,authPending=true,storageOK=true,applying=false;
const draftPrefix='frmotors:os:tab-draft:v1:';
const draftKey=owner=>draftPrefix+(owner||'offline');
const draftNote=s=>{const node=get('osDraftStatus');if(node&&node.textContent!==s)node.textContent=s;};
const pageSize=30;
let plateVersion=0,plateTimer=null,plateLoading=false,plateResults=[],plateResultUser=null;
const normalizePlate=s=>String(s||'').toUpperCase().replace(/[^A-Z0-9]/g,'');
const validPlate=s=>/^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/.test(s);
const plateFields=['cliente','contato','cpf','cep','numero','carro','marca','motor','ano','cor'];
const identityFields=new Set(['contato','cpf','cep','numero']);
const status=(s)=>{get('osDbStatus').textContent=s;};
function snapshot(){return {fields:Object.fromEntries(FIELDS.filter(([id])=>id!=='os').map(([id])=>[id,get(id).value])),fuel:get('fuel').value,services:get('services').value,marks:marks.map(s=>[...s].sort((a,b)=>a-b))};}
function stamp(){return JSON.stringify([get('os').value,snapshot()]);}
function dirty(){return stamp()!==baseline;}
function readDraft(owner){
 try{const raw=sessionStorage.getItem(draftKey(owner));if(!raw)return null;const d=JSON.parse(raw);
  if(d?.version!==1||d.owner!==owner||!Array.isArray(d.dados?.marks)||!d.dados?.fields||typeof d.baseline!=='string')return null;
  return d;
 }catch{storageOK=false;return null;}
}
function clearDraft(owner=draftOwner){
 try{sessionStorage.removeItem(draftKey(owner));}catch{storageOK=false;}
}
function persistDraft(){
 if(!initialized||applying||!dirty())return;
 try{sessionStorage.setItem(draftKey(draftOwner),JSON.stringify({version:1,owner:draftOwner,number:get('os').value,dados:snapshot(),current,baseline,savedAt:new Date().toISOString()}));
 storageOK=true;draftNote('Rascunho protegido nesta aba · '+new Date().toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit',second:'2-digit'})+' · Ainda não salvo no sistema.');
 }catch{storageOK=false;draftNote('Não foi possível proteger o rascunho neste navegador. Salve a O.S. antes de sair.');}
}
function applyData(d,number){
 resetVehicleImport();resetPlateLookup();applying=true;
 try{for(const [field] of FIELDS)get(field).value=field==='os'?String(number??''):String(d.fields?.[field]??'');
 get('fuel').value=String(d.fuel??'');get('services').value=String(d.services??'');
 marks.forEach((s,i)=>{s.clear();for(const n of Array.isArray(d.marks?.[i])?d.marks[i]:[])if(Number.isInteger(n)&&n>=1&&n<=6)s.add(n);});
 updateMarks();
 }finally{applying=false;}
}
function restoreDraft(owner){
 const d=readDraft(owner);
 if(!d){draftNote(storageOK?'Rascunho automático ativo nesta aba.':'Armazenamento local indisponível. Salve a O.S. antes de sair.');return false;}
 current=d.current?.id&&typeof d.current.atualizado_em==='string'?d.current:null;
 applyData(d.dados,d.number);baseline=d.baseline;
 draftNote('Rascunho recuperado automaticamente. Confira os dados e salve a O.S. no sistema.');return true;
}
function hasProtectedDraft(){
 try{return Array.from({length:sessionStorage.length},(_,i)=>sessionStorage.key(i)).some(k=>k?.startsWith(draftPrefix)&&k!==draftKey(null));}catch{return false;}
}
function onDraftChange(){
 if(!initialized||applying)return;
 if(dirty())persistDraft();else{clearDraft();draftNote('Sem alterações pendentes. Rascunho automático ativo nesta aba.');}
}

function syncButtons(){syncPlateButtons();get('osSave').disabled=!sessionUser||busy;get('osHistory').disabled=!sessionUser||busy;get('osSearch').disabled=!sessionUser||busy;get('osMore').disabled=!sessionUser||busy;get('clear').disabled=busy||!initialized;get('form').inert=busy||!initialized;get('os').readOnly=!!current;get('osSave').textContent=current?'Atualizar O.S.':'Salvar O.S.';}
function setBusy(v){busy=v;if(v){resetVehicleImport();resetPlateLookup();}syncButtons();}
function resetState(){current=null;get('os').readOnly=false;baseline=stamp();syncButtons();status(sessionUser?'Nova O.S. • Número em branco = automático.':'Entre no sistema para salvar e consultar O.S.');}
document.addEventListener('os-cleared',()=>{if(!initialized)return;resetVehicleImport();resetPlateLookup();clearDraft();resetState();draftNote('Rascunho descartado. Nova O.S. pronta para preencher.');});
get('form').addEventListener('input',onDraftChange);get('form').addEventListener('change',onDraftChange);
document.addEventListener('os-damage-changed',onDraftChange);
window.addEventListener('pagehide',persistDraft);document.addEventListener('visibilitychange',()=>{if(document.hidden)persistDraft();});
baseline=stamp();syncButtons();
window.addEventListener('beforeunload',e=>{if(initialized&&dirty()){persistDraft();e.preventDefault();e.returnValue='';}});
function msg(error){if(error?.code==='23505')return 'Este número já existe. Abra a O.S. pelo histórico ou use outro número.';if(error?.code==='42501'||error?.status===401)return 'Sem permissão ou sessão expirada. Entre novamente no sistema.';return 'Não foi possível concluir. Confira a conexão e tente novamente.';}
function activateOwner(owner){
 if(initialized&&draftOwner===owner)return;
 resetVehicleImport();resetPlateLookup();
 if(initialized){persistDraft();applying=true;try{get('form').reset();marks.forEach(s=>s.clear());updateMarks();}finally{applying=false;}
  current=null;get('osRows').replaceChildren();get('osHistoryPanel').hidden=true;baseline=stamp();}
 draftOwner=owner;initialized=true;restoreDraft(owner);syncButtons();
}
function lockOwner(){
 resetVehicleImport();resetPlateLookup();
 if(initialized)persistDraft();
 applying=true;try{get('form').reset();marks.forEach(s=>s.clear());updateMarks();}finally{applying=false;}
 current=null;initialized=false;draftOwner=null;baseline=stamp();get('osRows').replaceChildren();get('osHistoryPanel').hidden=true;syncButtons();
 draftNote('Entre novamente com a mesma conta para recuperar o rascunho desta aba.');
}
async function auth(){
 const v=++authVersion;
 try{
  if(!db)throw Error('Banco indisponível');
  const {data,error}=await db.auth.getUser();if(v!==authVersion)return;
  if(error)throw error;
  const user=data.user&&!data.user.is_anonymous?data.user.id:null;
  sessionUser=user;authPending=false;
  if(user){
   // Uma edição offline iniciada sem conta é transferida somente nesta mesma aba.
   if(initialized&&draftOwner===null&&dirty()&&!readDraft(user)){clearDraft(null);draftOwner=user;persistDraft();}
   else activateOwner(user);
   syncButtons();status('Conectado • Preencha e salve a O.S.');
  }else{
   if(initialized&&draftOwner!==null)lockOwner();
   if(!initialized&&!hasProtectedDraft())activateOwner(null);
   syncButtons();status('Entre no sistema para salvar e consultar O.S.');
  }
 }catch{
  if(v!==authVersion)return;sessionUser=null;authPending=false;resetPlateLookup();
  // Falha de rede não é troca de usuário: preserve a edição visível e seu rascunho.
  if(!initialized&&!hasProtectedDraft())activateOwner(null);
  if(!initialized)draftNote('Rascunho protegido. Restabeleça a conexão e a sessão para recuperar os dados.');
  syncButtons();status('Sessão indisponível. Os dados digitados permanecem protegidos nesta aba.');
 }
}
if(db){db.auth.onAuthStateChange(event=>{
 if(event==='SIGNED_OUT'){authVersion++;sessionUser=null;lockOwner();status('Sessão encerrada. Entre novamente para recuperar o rascunho.');return;}
 setTimeout(auth,0);
});}auth();
window.addEventListener('online',()=>auth());
function plateMessage(s){const n=get('osPlateStatus');if(n)n.textContent=s;}
function syncPlateButtons(){
 const b=get('osPlateSearch');if(b)b.disabled=!sessionUser||busy||!initialized||plateLoading||!validPlate(normalizePlate(get('placa').value));
 const panel=get('osPlateResults');if(panel)panel.querySelectorAll('button').forEach(b=>b.disabled=!sessionUser||busy||!initialized||plateLoading);
}
function resetPlateLookup(){
 plateVersion++;clearTimeout(plateTimer);plateTimer=null;plateLoading=false;plateResults=[];plateResultUser=null;
 const panel=get('osPlateResults');if(panel){panel.replaceChildren();panel.hidden=true;}
 plateMessage('');syncPlateButtons();
}
function plateNode(tag,text,cls){const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e;}
function fmtVisit(s){return /^\d{4}-\d{2}-\d{2}$/.test(String(s||''))?s.split('-').reverse().join('/'):'Data não informada';}
function comparableName(s){return String(s||'').trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\s+/g,' ').toUpperCase();}
function planPlateFill(row,existing){
 const changes={},skipped=[];
 const name=comparableName(existing.cliente),prior=comparableName(row.cliente);
 const sameOwner=!name||!!prior&&name===prior;
 for(const key of plateFields){
  const value=String(row[key]??'').trim();
  if(!value)continue;
  if(identityFields.has(key)&&(!prior||!sameOwner)){skipped.push(key);continue;}
  if(String(existing[key]??'').trim()){if(comparableName(existing[key])!==comparableName(value))skipped.push(key);continue;}
  changes[key]=value.toLocaleUpperCase('pt-BR');
 }
 return {changes,skipped};
}
function fillPlate(row){
 if(!sessionUser||busy||!initialized||plateResultUser!==sessionUser||!plateResults.includes(row)||normalizePlate(get('placa').value)!==row.placa)return;
 const existing=Object.fromEntries(plateFields.map(id=>[id,get(id).value]));
 const {changes,skipped}=planPlateFill(row,existing);
 const ids=Object.keys(changes);
 if(!ids.length){plateMessage('Nenhum campo vazio disponível para preencher. Confira os dados manualmente.');return;}
 if(!confirm('Utilizar os dados de '+(row.cliente||'cliente não informado')+' · '+row.placa+'? Confirme se o veículo e o proprietário são os mesmos. Somente campos vazios serão preenchidos.'))return;
 for(const [id,value] of Object.entries(changes)){const node=get(id);node.value=value.slice(0,node.maxLength>0?node.maxLength:100);}
 get('placa').value=row.placa;
 render();onDraftChange();
 resetPlateLookup();
 plateMessage(ids.length+' campo(s) preenchido(s). '+(skipped.length?'Dados existentes ou de proprietário diferente foram preservados. ':'')+'Confira a quilometragem atual e a identificação do cliente.');
}
function renderPlateResults(){
 const root=get('osPlateResults');if(!root)return;
 root.replaceChildren();root.hidden=!plateResults.length;
 for(let i=0;i<plateResults.length;i++){
  const r=plateResults[i],box=plateNode('article',null,'os-plate-result');
  const meta=plateNode('small',r.fonte+' · O.S. '+(r.referencia||'não informada')+' · '+fmtVisit(r.data_visita));
  const title=plateNode('strong',[r.marca,r.carro].filter(Boolean).join(' · ')||'Veículo sem descrição');
  const client=plateNode('span',r.cliente||'Cliente não informado');
  const km=plateNode('small','Último KM neste registro: '+(r.km_anterior||'não informado'));
  const button=plateNode('button','Preencher campos vazios','btn');button.type='button';button.onclick=()=>fillPlate(r);
  if(i===0)box.append(plateNode('small','Registro mais recente','os-plate-recent'));
  box.append(meta,title,client,km,button);root.append(box);
 }
 syncPlateButtons();
}
async function lookupPlate(){
 clearTimeout(plateTimer);plateTimer=null;
 if(!sessionUser||busy||!initialized||!get('osPlateResults'))return;
 const plate=normalizePlate(get('placa').value);
 if(!validPlate(plate)){resetPlateLookup();plateMessage('Informe uma placa completa (ABC1234 ou ABC1D23).');return;}
 resetPlateLookup();const v=plateVersion,user=sessionUser,record=current?.id||null;plateLoading=true;syncPlateButtons();plateMessage('Consultando histórico pela placa…');
 try{
  const {data,error}=await db.rpc('os_buscar_placa',{p_placa:plate,p_excluir:record});
  if(v!==plateVersion||sessionUser!==user||normalizePlate(get('placa').value)!==plate||record!==(current?.id||null))return;
  if(error)throw error;
  plateResults=(data||[]).filter(r=>r.placa===plate);plateResultUser=user;
  renderPlateResults();plateMessage(plateResults.length?'Confira o proprietário e escolha o registro. Os campos já preenchidos serão preservados.':'Nenhum histórico localizado para esta placa. Continue o cadastro manual.');
 }catch(e){if(v===plateVersion)plateMessage('Não foi possível consultar a placa. Confira a sessão e a conexão e tente novamente.');}
 finally{if(v===plateVersion){plateLoading=false;syncPlateButtons();}}
}
get('osPlateSearch')?.addEventListener('click',lookupPlate);
get('placa').addEventListener('input',()=>{
 resetPlateLookup();
 if(sessionUser&&initialized&&!busy&&validPlate(normalizePlate(get('placa').value)))plateTimer=setTimeout(lookupPlate,450);
});
get('placa').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();lookupPlate();}});

const importLabels={placa:'Placa',marca:'Marca',carro:'Modelo',ano:'Ano',motor:'Motor',cor:'Cor'};
function parseVehicleText(raw){
 const aliases={
 'PLACA':'placa','MARCA':'marca','MODELO':'carro','MARCA/MODELO':'combined','MARCA / MODELO':'combined','MARCA E MODELO':'combined','VEICULO':'combined','VERSAO':'versao','ANO':'ano','ANO/MODELO':'ano','ANO DE FABRICACAO':'fab','ANO FABRICACAO':'fab','ANO FAB':'fab','ANO MODELO':'modelYear','ANO DE MODELO':'modelYear','COR':'cor','COR PREDOMINANTE':'cor','MOTOR':'motor','MOTORIZACAO':'motor',
 'COMBUSTIVEL':'ignore','CHASSI':'ignore','RENAVAM':'ignore','FIPE':'ignore','VALOR FIPE':'ignore','CODIGO FIPE':'ignore','COD FIPE':'ignore','VALOR':'ignore','MUNICIPIO':'ignore','CIDADE':'ignore','UF':'ignore','ESTADO':'ignore','TIPO':'ignore','ESPECIE':'ignore','CATEGORIA':'ignore','PROCEDENCIA':'ignore','SITUACAO':'ignore','POTENCIA':'ignore','CILINDRADA':'ignore','PROPRIETARIO':'ignore','CPF':'ignore','CNPJ':'ignore','KM':'ignore','QUILOMETRAGEM':'ignore','DATA DA CONSULTA':'ignore'};
 const text=String(raw||'').slice(0,12000).replace(/\r\n?/g,'\n').replace(/\u00a0/g,' ').normalize('NFC');
 const norm=text.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase();
 const labels=Object.keys(aliases).sort((a,b)=>b.length-a.length).join('|');
 const re=new RegExp('(?:^|[\\s;|])('+labels+')[ \\t]*(?:[:：=][ \\t]*|[ \\t]+[-–][ \\t]+|\\n|\\t+)','g');
 const matches=[...norm.matchAll(re)], values={},conflicts=new Set();
 for(let i=0;i<matches.length;i++){
  const m=matches[i],key=aliases[m[1]];if(key==='ignore')continue;
  let v=text.slice(m.index+m[0].length,matches[i+1]?.index??text.length).split(/[\n;|]/).map(s=>s.trim()).find(Boolean)||'';
  v=v.replace(/^[•·\s]+|[•·\s]+$/g,'').trim();
  if(!v||v.length>100||/^(?:N\/?A|N[AÃ]O INFORMADO|N[AÃ]O DISPON[IÍ]VEL|SEM INFORMA[CÇ][AÃ]O|[-–]+)$/i.test(v))continue;
  if(key==='placa'){v=normalizePlate(v);if(!validPlate(v))continue;}
  if(['ano','fab','modelYear'].includes(key)){const years=v.match(/\b(?:19|20)\d{2}\b/g)||[];if(!years.length||years.length>2)continue;v=years.join('/');}
  v=v.toLocaleUpperCase('pt-BR');
  if(values[key]&&values[key]!==v)conflicts.add(key);else values[key]=v;
 }
 for(const key of conflicts)delete values[key];
 const out={};for(const k of ['placa','marca','carro','motor','cor'])if(values[k])out[k]=values[k];
 if(!out.carro&&values.combined){out.carro=values.combined;if(out.marca&&out.carro.startsWith(out.marca+' '))out.carro=out.carro.slice(out.marca.length+1).trim();}
 if(!out.carro&&values.versao)out.carro=values.versao;
 if(values.fab&&values.modelYear)out.ano=values.fab===values.modelYear?values.fab:values.fab+'/'+values.modelYear;
 else if(values.ano)out.ano=values.ano;
 else if(values.modelYear||values.fab)out.ano=values.modelYear||values.fab;
 return {fields:out,ambiguous:conflicts.size>0,plateConflict:conflicts.has('placa')};
}
function planVehicleImport(fields,existing){
 const imported=fields.placa||'',present=normalizePlate(existing.placa);
 if(imported&&present&&imported!==present)return {mismatch:true,changes:{},skipped:[]};
 const changes={},skipped=[];
 for(const key of Object.keys(importLabels)){
  const v=String(fields[key]||'').trim();if(!v)continue;
  const old=String(existing[key]||'').trim();
  if(old){if((key==='placa'?normalizePlate(old):comparableName(old))!==(key==='placa'?normalizePlate(v):comparableName(v)))skipped.push(key);continue;}
  changes[key]=v;
 }
 return {mismatch:false,changes,skipped};
}
let importPlan=null;
function resetVehicleImport(){
 importPlan=null;
 const panel=get('osImportPanel'),toggle=get('osImportToggle'),raw=get('osImportText'),result=get('osImportResult'),note=get('osImportStatus'),apply=get('osImportApply');
 if(panel)panel.hidden=true;if(toggle)toggle.setAttribute('aria-expanded','false');if(raw)raw.value='';if(result)result.replaceChildren();if(note)note.textContent='';if(apply)apply.disabled=true;
}
function currentVehicleFields(){return Object.fromEntries(Object.keys(importLabels).map(k=>[k,get(k).value]));}
function reviewVehicleImport(){
 if(!initialized||busy)return;
 const parsed=parseVehicleText(get('osImportText').value);
 const result=get('osImportResult'),note=get('osImportStatus'),apply=get('osImportApply');
 result.replaceChildren();importPlan=null;apply.disabled=true;
 if(parsed.plateConflict){note.textContent='O texto contém placas diferentes. Confira e cole os dados de apenas um veículo.';return;}
 if(!Object.keys(parsed.fields).length){note.textContent='Não reconheci campos. Cole dados com rótulos como Marca: …, Modelo: …, Ano: … e Cor: ….';return;}
 const plan=planVehicleImport(parsed.fields,currentVehicleFields());
 if(plan.mismatch){note.textContent='A placa copiada é diferente da placa da O.S. Confira antes de importar.';return;}
 for(const [key,v] of Object.entries(parsed.fields)){
  const row=plateNode('div',null,'os-import-field');
  row.append(plateNode('strong',importLabels[key]),plateNode('span',v),plateNode('small',key in plan.changes?'Preencher':plan.skipped.includes(key)?'Campo existente mantido':'Já preenchido'));
  result.append(row);
 }
 note.textContent=(parsed.ambiguous?'Rótulos com valores divergentes foram ignorados. ':'')+(Object.keys(plan.changes).length?'Confira os dados identificados. Somente os campos vazios serão preenchidos.':'Não há campos vazios para preencher.');
 importPlan={raw:get('osImportText').value,fields:parsed.fields,existing:JSON.stringify(currentVehicleFields())};
 apply.disabled=!Object.keys(plan.changes).length;
}
function applyVehicleImport(){
 if(!initialized||busy||!importPlan)return;
 if(importPlan.raw!==get('osImportText').value||importPlan.existing!==JSON.stringify(currentVehicleFields())){reviewVehicleImport();return;}
 const plan=planVehicleImport(importPlan.fields,currentVehicleFields());
 if(plan.mismatch||!Object.keys(plan.changes).length)return;
 for(const [key,v] of Object.entries(plan.changes)){const n=get(key);n.value=v.slice(0,n.maxLength>0?n.maxLength:100);}
 render();onDraftChange();const added=Object.keys(plan.changes).length;
 resetVehicleImport();resetPlateLookup();plateMessage(added+' campo(s) importado(s). Confira os dados do veículo.');
}
get('osImportToggle')?.addEventListener('click',()=>{
 if(!initialized||busy)return;
 const panel=get('osImportPanel');if(!panel.hidden){resetVehicleImport();return;}
 panel.hidden=false;get('osImportToggle').setAttribute('aria-expanded','true');get('osImportText').focus();
});
get('osImportReview')?.addEventListener('click',reviewVehicleImport);
get('osImportApply')?.addEventListener('click',applyVehicleImport);
get('osImportText')?.addEventListener('input',()=>{importPlan=null;get('osImportApply').disabled=true;get('osImportResult').replaceChildren();get('osImportStatus').textContent='';});

get('osSave').addEventListener('click',async()=>{
 if(!sessionUser||busy)return;
 const dados=snapshot(),number=get('os').value.trim(),activeUser=sessionUser;
 if(!dados.fields.cliente.trim()||(!dados.fields.carro.trim()&&!dados.fields.placa.trim())){status('Informe o cliente e o carro ou a placa antes de salvar.');return;}
 if(number&&!/^[0-9]{1,12}$/.test(number)||number&&Number(number)<1){status('Informe um número de O.S. válido ou deixe em branco para gerar automaticamente.');return;}
 if(get('shareImage').disabled){status('Reduza a descrição para caber no modelo de impressão.');return;}
 setBusy(true);status('Salvando O.S.…');
 try{
 let result;
 if(current){result=await db.from('ordens_servico').update({dados}).eq('id',current.id).eq('atualizado_em',current.atualizado_em).select('id,numero,atualizado_em').maybeSingle();}
 else{const payload=number?{numero:Number(number),dados}:{dados};for(let i=0;i<5;i++){result=await db.from('ordens_servico').insert(payload).select('id,numero,atualizado_em').single();if(number||result.error?.code!=='23505')break;}}
 if(activeUser!==sessionUser)return;
 if(result.error)throw result.error;
 if(!result.data){status('Esta O.S. foi alterada em outro dispositivo. Reabra pelo histórico antes de salvar.');return;}
 current=result.data;get('os').value=String(current.numero);render();baseline=stamp();clearDraft();draftNote('O.S. salva no sistema. Nenhum rascunho pendente.');status('O.S. '+current.numero+' salva no sistema.');
 if(!get('osHistoryPanel').hidden)await loadHistory(true);
 }catch(e){status(msg(e));}finally{setBusy(false);}
});
function makeRow(row){const b=document.createElement('button');b.type='button';b.className='btn os-record';const title=document.createElement('strong');title.textContent='O.S. '+row.numero+' · '+(row.cliente||'SEM CLIENTE');const detail=document.createElement('span');detail.textContent=[row.placa,row.carro,new Date(row.atualizado_em).toLocaleDateString('pt-BR')].filter(Boolean).join(' · ');b.append(title,detail);b.addEventListener('click',()=>openRecord(row.id));return b;}
async function loadHistory(reset){
 if(!sessionUser)return;
 const activeUser=sessionUser;if(reset){offset=0;get('osRows').replaceChildren();}
 const q=get('osFind').value.trim();if(q&&!/^[0-9]{1,12}$/.test(q)){get('osHistoryNotice').textContent='Pesquise pelo número da O.S.';get('osMore').hidden=true;return;}
 get('osHistoryNotice').textContent='Consultando…';
 let query=db.from('ordens_servico').select('id,numero,atualizado_em,cliente:dados->fields->>cliente,placa:dados->fields->>placa,carro:dados->fields->>carro').order('atualizado_em',{ascending:false}).order('id',{ascending:false}).range(offset,offset+pageSize-1);
 if(q)query=query.eq('numero',Number(q));const {data,error}=await query;
 if(activeUser!==sessionUser)return;
 if(error){get('osHistoryNotice').textContent=msg(error);get('osMore').hidden=true;return;}
 data.forEach(row=>get('osRows').append(makeRow(row)));offset+=data.length;get('osMore').hidden=data.length<pageSize;get('osHistoryNotice').textContent=offset?offset+' O.S. exibida(s).':'Nenhuma O.S. encontrada.';
}
async function history(reset){if(busy||!sessionUser)return;setBusy(true);try{await loadHistory(reset);}catch(e){get('osHistoryNotice').textContent=msg(e);}finally{setBusy(false);}}
get('osHistory').addEventListener('click',()=>{const p=get('osHistoryPanel');p.hidden=!p.hidden;if(!p.hidden)history(true);});
get('osSearch').addEventListener('click',()=>history(true));get('osMore').addEventListener('click',()=>history(false));get('osFind').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();history(true);}});
async function openRecord(id){if(busy||!sessionUser)return;if(dirty()&&!confirm('Descartar as alterações não salvas e abrir esta O.S.?'))return;setBusy(true);const activeUser=sessionUser;
 try{const {data,error}=await db.from('ordens_servico').select('id,numero,atualizado_em,dados').eq('id',id).single();if(activeUser!==sessionUser)return;if(error)throw error;const d=data.dados||{};applyData(d,data.numero);current={id:data.id,numero:data.numero,atualizado_em:data.atualizado_em};baseline=stamp();clearDraft();draftNote('O.S. carregada. Alterações serão protegidas nesta aba.');status('O.S. '+current.numero+' carregada.');get('osHistoryPanel').hidden=true;
 }catch(e){status(msg(e));}finally{setBusy(false);}}
})();
(()=>{
'use strict';
const db=window.supabase?.createClient('https://rtdndffvbxhrhftqstwx.supabase.co','sb_publishable_GNEnPdYBORFFfjBpBCzwxw_ELB234Ip');
const get=id=>document.getElementById(id);
let sessionUser=null,current=null,busy=false,offset=0,baseline='',authVersion=0;
const pageSize=30;
const status=(s)=>{get('osDbStatus').textContent=s;};
function snapshot(){return {fields:Object.fromEntries(FIELDS.filter(([id])=>id!=='os').map(([id])=>[id,get(id).value])),fuel:get('fuel').value,services:get('services').value,marks:marks.map(s=>[...s].sort((a,b)=>a-b))};}
function stamp(){return JSON.stringify([get('os').value,snapshot()]);}
function dirty(){return stamp()!==baseline;}
function syncButtons(){get('osSave').disabled=!sessionUser||busy;get('osHistory').disabled=!sessionUser||busy;get('osSearch').disabled=!sessionUser||busy;get('osMore').disabled=!sessionUser||busy;get('clear').disabled=busy;get('form').inert=busy;get('os').readOnly=!!current;get('osSave').textContent=current?'Atualizar O.S.':'Salvar O.S.';}
function setBusy(v){busy=v;syncButtons();}
function resetState(){current=null;get('os').readOnly=false;baseline=stamp();syncButtons();status(sessionUser?'Nova O.S. • Número em branco = automático.':'Entre no sistema para salvar e consultar O.S.');}
document.addEventListener('os-cleared',resetState);
baseline=stamp();syncButtons();
window.addEventListener('beforeunload',e=>{if(dirty()){e.preventDefault();e.returnValue='';}});
function msg(error){if(error?.code==='23505')return 'Este número já existe. Abra a O.S. pelo histórico ou use outro número.';if(error?.code==='42501'||error?.status===401)return 'Sem permissão ou sessão expirada. Entre novamente no sistema.';return 'Não foi possível concluir. Confira a conexão e tente novamente.';}
async function auth(){const v=++authVersion;if(!db){status('Conexão com o banco indisponível. A impressão continua disponível.');return;}try{const {data,error}=await db.auth.getUser();if(v!==authVersion)return;const old=sessionUser;sessionUser=!error&&data.user&&!data.user.is_anonymous?data.user.id:null;if(old&&old!==sessionUser){get('form').reset();marks.forEach(s=>s.clear());updateMarks();get('osRows').replaceChildren();get('osHistoryPanel').hidden=true;resetState();}syncButtons();status(sessionUser?'Conectado • Preencha e salve a O.S.':'Entre no sistema para salvar e consultar O.S.');}catch{sessionUser=null;syncButtons();status('Não foi possível verificar sua sessão. A impressão continua disponível.');}}
if(db){db.auth.onAuthStateChange(()=>{setTimeout(auth,0);});}auth();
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
 current=result.data;get('os').value=String(current.numero);render();baseline=stamp();status('O.S. '+current.numero+' salva no sistema.');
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
 try{const {data,error}=await db.from('ordens_servico').select('id,numero,atualizado_em,dados').eq('id',id).single();if(activeUser!==sessionUser)return;if(error)throw error;const d=data.dados||{};for(const [field] of FIELDS){get(field).value=field==='os'?String(data.numero):String(d.fields?.[field]??'');}get('fuel').value=String(d.fuel??'');get('services').value=String(d.services??'');marks.forEach((s,i)=>{s.clear();for(const n of Array.isArray(d.marks?.[i])?d.marks[i]:[]){if(Number.isInteger(n)&&n>=1&&n<=6)s.add(n);}});current={id:data.id,numero:data.numero,atualizado_em:data.atualizado_em};updateMarks();baseline=stamp();status('O.S. '+current.numero+' carregada.');get('osHistoryPanel').hidden=true;
 }catch(e){status(msg(e));}finally{setBusy(false);}}
})();
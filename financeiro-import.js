/* FR Motors · Importações financeiras na base de testes.
   O arquivo é lido no navegador; somente lançamentos confirmados são salvos. */
(function(){
'use strict';
const $=id=>document.getElementById(id);
const cash=v=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(v||0);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const monthNames={jan:1,fev:2,mar:3,abr:4,mai:5,jun:6,jul:7,ago:8,set:9,out:10,nov:11,dez:12};
let current=null,preview=[],invalid=0,working=false,bankImported=[],linkedBank=new Set();
let cardRows=[],selectedCard=null;
let reconcilePairKey='';
let duplicateInventory=new Map(),duplicateCheckReady=false,previewGeneration=0;
const pdfModule='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.10.38/pdf.min.mjs';
const pdfWorker='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.10.38/pdf.worker.min.mjs';
function notice(id,message,bad=false){const el=$(id);if(!el)return;el.textContent=message;el.className='status '+(bad?'bad':'ok')}
function numMoney(value){
 let s=String(value??'').trim().replace(/[\u2212\u2013\u2014]/g,'-');
 if(!s)return null;
 const signCandidate=s.replace(/R\$/gi,'').trim();
 const negative=/^-|\(.*\)|\bD(?:R|EBITO)?\b/i.test(signCandidate)||/-\s*$/.test(signCandidate);
 s=s.replace(/R\$|\s|\u00a0|[A-Za-z()]/g,'').replace(/[+\-]/g,'');
 if(!/^[0-9.,]+$/.test(s))return null;
 const comma=s.lastIndexOf(','),dot=s.lastIndexOf('.');
 if(comma>=0&&dot>=0)s=comma>dot?s.replace(/\./g,'').replace(',','.'):s.replace(/,/g,'');
 else if(comma>=0){const decimals=s.length-comma-1;s=decimals===3?s.replace(/,/g,''):s.replace(',','.')}
 else if(dot>=0){const decimals=s.length-dot-1;if(decimals===3)s=s.replace(/\./g,'')}
 const n=Number(s);
 if(!Number.isFinite(n)||n===0)return n===0?0:null;
 const cents=Math.round(n*100);
 if(!Number.isSafeInteger(cents))return null;
 return (negative?-1:1)*cents/100;
}
function dateISO(value,format='dmy',yearHint=new Date().getFullYear()){
 if(value instanceof Date&&!Number.isNaN(value.valueOf()))return new Date(Date.UTC(value.getFullYear(),value.getMonth(),value.getDate())).toISOString().slice(0,10);
 let s=String(value??'').trim();
 if(!s)return null;
 // Datas seriais de planilhas Excel no sistema de datas de 1900.
 if(/^\d{5}(?:\.\d+)?$/.test(s)){
  const serial=Math.floor(Number(s));
  if(serial>=20000&&serial<=90000){
   const d=new Date(Date.UTC(1899,11,30)+serial*86400000);
   return d.toISOString().slice(0,10);
  }
 }
 let y,m,d;
 if(/^\d{4}-\d{2}-\d{2}/.test(s)){[y,m,d]=s.slice(0,10).split('-').map(Number)}
 else if(/^\d{8}(?:\d|$)/.test(s)&&Number(s.slice(0,4))>=1990&&Number(s.slice(0,4))<=2100){
  y=Number(s.slice(0,4));m=Number(s.slice(4,6));d=Number(s.slice(6,8));
 }else{
  const match=s.match(/^(\d{1,2})[\/\-.](\d{1,2})(?:[\/\-.](\d{2,4}))?(?:\s|$)/);
  if(match){
   const first=Number(match[1]),second=Number(match[2]);
   d=format==='mdy'?second:first;m=format==='mdy'?first:second;
   y=match[3]?Number(match[3]):yearHint;
   if(y<100)y+=y<70?2000:1900;
  }else{
   const named=s.toLowerCase().match(/^(\d{1,2})\s+(jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)[a-zç]*[.\s,]*(\d{2,4})?$/);
   if(!named)return null;
   d=Number(named[1]);m=monthNames[named[2]];y=named[3]?Number(named[3]):yearHint;
   if(y<100)y+=2000;
  }
 }
 if(!Number.isInteger(y)||y<1990||y>2100||!Number.isInteger(m)||m<1||m>12||!Number.isInteger(d)||d<1||d>31)return null;
 const utc=new Date(Date.UTC(y,m-1,d));
 if(utc.getUTCFullYear()!==y||utc.getUTCMonth()!==m-1||utc.getUTCDate()!==d)return null;
 return utc.toISOString().slice(0,10);
}
function delimiter(sample){
 const row=sample.split(/\r?\n/).find(x=>x.trim()&&!/^sep=/i.test(x))||sample.split(/\r?\n/)[0]||'';
 const choices=[';',',','\t','|'];
 return choices.sort((a,b)=>row.split(b).length-row.split(a).length)[0];
}
function parseCSV(text){
 text=text.replace(/^\ufeff/,'');
 const sepMatch=text.match(/^sep=(.)\s*\r?\n/i),sep=sepMatch?sepMatch[1]:delimiter(text);
 if(sepMatch)text=text.slice(sepMatch[0].length);
 const rows=[];let row=[],cell='',quoted=false;
 for(let i=0;i<text.length;i++){
  const ch=text[i];
  if(quoted){
   if(ch==='"'&&text[i+1]==='"'){cell+='"';i++}
   else if(ch==='"')quoted=false;
   else cell+=ch;
  }else if(ch==='"'&&cell.trim()==='')quoted=true;
  else if(ch===sep){row.push(cell.trim());cell=''}
  else if(ch==='\n'||ch==='\r'){
   if(ch==='\r'&&text[i+1]==='\n')i++;
   row.push(cell.trim());if(row.some(v=>String(v).trim()))rows.push(row);
   row=[];cell='';
  }else cell+=ch;
 }
 row.push(cell.trim());if(row.some(v=>String(v).trim()))rows.push(row);
 return rows;
}
function decodeBuffer(bytes){
 try{return new TextDecoder('utf-8',{fatal:true}).decode(bytes)}
 catch(e){return new TextDecoder('windows-1252').decode(bytes)}
}
function parseOFX(text){
 const chunks=[...text.matchAll(/<STMTTRN>([\s\S]*?)(?=<\/STMTTRN>|<STMTTRN>|<\/BANKTRANLIST>|<\/CCSTMTRS>|<\/STMTRS>|$)/gi)];
 function tag(s,name){const m=s.match(new RegExp('<'+name+'>\\s*([^\\r\\n<]+)','i'));return (m?.[1]||'').trim()}
 const out=[['Data','Descrição','Valor']];
 const meta=[];
 for(const [,chunk] of chunks){
  const date=tag(chunk,'DTPOSTED').slice(0,8);
  const value=tag(chunk,'TRNAMT');
  const desc=[tag(chunk,'NAME'),tag(chunk,'MEMO')].filter(Boolean).join(' · ').slice(0,400)||tag(chunk,'TRNTYPE');
  if(!date||!value||!desc)continue;
  out.push([date,desc,value]);
  meta.push({externalId:tag(chunk,'FITID')||null});
 }
 return {rows:out,meta};
}
function pdfLineRows(lines,kind='banco'){
 const out=[['Data','Descrição','Valor']],meta=[],checkpoints=[],unresolved=[];
 const clean=s=>String(s||'').replace(/[\s\u200b\u00ad]+/g,' ').trim();
 const normalized=lines.map(clean);
 const isItau=kind==='banco'&&normalized.some(s=>/SALDO TOTAL DISPON[IÍ]VEL DIA|SALDO EM CONTA CORRENTE|RENDIMENTOS\s+REND PAGO APLIC/i.test(s));
 let balance=null,delta=0,recovered=0,rendimentos=0,rendimentosCentavos=0;
 for(let index=0;index<lines.length;index++){
  const text=lines[index];
  const line=normalized[index];
  const match=line.match(/^(\d{2}[\/\-.]\d{2}(?:[\/\-.]\d{2,4})?|\d{4}-\d{2}-\d{2})\s+(.+)$/);
  if(!match)continue;
  const body=match[2].trim();
  // Somente um número com DUAS casas decimais é candidato a valor.
  // Não juntar agrupamentos de milhares separados por espaços: "CPF ...-32 500,00"
  // significa CPF terminado em -32, seguido de PIX de R$ 500,00.
  // Milhares no padrão BR permanecem válidos: 1.234,56 ou 50.000,00.
  const moneyRx=/(?<![\d.,])(?:\(\s*)?(?:R\$\s*)?[+\-\u2212\u2013]?\s*(?:R\$\s*)?(?:\d{1,3}(?:\.\d{3})+|\d+)[.,]\d{2}(?:\s*[\-\u2212\u2013]|\s*\))?(?![\d.,])/g;
  const amounts=[...body.matchAll(moneyRx)];
  if(!amounts.length)continue;
  // Última quantia continua sendo assumida como valor da operação.
  // Extratos com coluna de saldo devem ser conferidos na prévia.
  const amount=amounts[amounts.length-1];
  let desc=body.slice(0,amount.index).trim();
  const value=numMoney(amount[0]);
  if(isItau&&/^SALDO ANTERIOR\b/i.test(desc)&&value!==null){balance=Math.round(value*100);delta=0;continue;}
  if(isItau&&/^SALDO (TOTAL DISPON[IÍ]VEL DIA|EM CONTA CORRENTE)\b/i.test(desc)&&value!==null){const reported=Math.round(value*100);if(balance!==null)checkpoints.push({date:match[1],difference:reported-balance-delta});balance=reported;delta=0;continue;}
  if(isItau&&amounts.length===1&&value!==null&&value>0){
   // O Itaú centraliza a data e o valor verticalmente entre as duas linhas
   // da descrição. Não dependa da ordem exata de fragmentos do PDF.js.
   const around=direction=>{const result=[];for(let n=1;n<=3;n++){
    const t=normalized[index+direction*n];if(!t)continue;
    if(/^\d{2}[\/\-.]\d{2}(?:[\/\-.]\d{2,4})?\b|^\d{4}-\d{2}-\d{2}\b/.test(t))break;
    result.push(t);
   }return result;};
   const before=around(-1),after=around(1);
   const candidates=[desc,...before,...after,before.slice().reverse().join(' '),after.join(' ')];
   const prefix=candidates.find(t=>/^(?:RENDIMENTOS\s+)?REND\s+PAGO\s+APLIC(?:\s+AUT)?(?:\s+(?:MAIS|APR))?$/i.test(t));
   const suffix=candidates.find(t=>/^(?:AUT\s+)?(?:MAIS|APR)$/i.test(t));
   const partial=!desc||/^(?:RENDIMENTOS(?:\s+REND(?:\s+PAGO(?:\s+APLIC)?)?)?|REND\s+PAGO\s+APLIC(?:\s+AUT)?|AUT(?:\s+(?:MAIS|APR))?|MAIS|APR)$/i.test(desc);
   if(partial&&prefix&&(suffix||/\b(?:MAIS|APR)$/i.test(prefix))){
    const product=(prefix.match(/\b(MAIS|APR)$/i)||suffix?.match(/\b(MAIS|APR)$/i))?.[1];
    if(product){desc='RENDIMENTOS REND PAGO APLIC AUT '+product.toUpperCase();recovered++;}
   }
  }
  if(!desc){if(isItau&&value!==null)unresolved.push({date:match[1],value:Math.round(value*100)});continue;}
  if(/^(SALDO|TOTAL|LIMITE)/i.test(desc))continue;
  if(isItau&&value>0&&/^(?:RENDIMENTOS\s+)?REND\s+PAGO\s+APLIC\b/i.test(desc)){rendimentos++;rendimentosCentavos+=Math.round(value*100);}
  if(isItau&&value!==null)delta+=Math.round(value*100);
  out.push([match[1],desc,amount[0].trim()]);
  meta.push({pdf:true});
 }
 return {rows:out,meta,pdfAudit:isItau?{checkpoints,recovered,rendimentos,rendimentosCentavos,unresolved}:null};
}
async function parsePDF(buffer,kind){
 const pdfjs=await import(pdfModule);
 pdfjs.GlobalWorkerOptions.workerSrc=pdfWorker;
 const pdf=await pdfjs.getDocument({
  data:new Uint8Array(buffer.slice(0)),
  isEvalSupported:false
 }).promise;
 if(pdf.numPages>50)throw Error('PDF com mais de 50 páginas. Use CSV ou exporte um período menor.');
 if(window.frSicoobParser){
  const specialized=await window.frSicoobParser.parse(pdf,kind);
  if(specialized)return specialized;
 }
 const lines=[];
 for(let p=1;p<=pdf.numPages;p++){
  const page=await pdf.getPage(p),content=await page.getTextContent();
  const groups=new Map();
  for(const item of content.items){
   const str=(item.str||'').trim();if(!str)continue;
   const x=item.transform?.[4]||0,y=item.transform?.[5]||0,key=Math.round(y*2)/2;
   if(!groups.has(key))groups.set(key,[]);
   groups.get(key).push({x,str});
  }
  for(const [,items] of [...groups.entries()].sort((a,b)=>b[0]-a[0])){
   lines.push(items.sort((a,b)=>a.x-b.x).map(i=>i.str).join(' '));
  }
 }
 const result=pdfLineRows(lines,kind);
 if(result.rows.length<2)throw Error('Não encontrei transações legíveis no PDF. Se for imagem, exporte em CSV ou OFX. PDFs de alguns bancos precisam de um modelo específico.');
 return result;
}
function hashHex(buffer){
 return crypto.subtle.digest('SHA-256',buffer).then(bytes=>[...new Uint8Array(bytes)].map(x=>x.toString(16).padStart(2,'0')).join(''));
}
function guessYear(file){
 const year=file.name.match(/20(?:2\d|3\d)/);return year?Number(year[0]):new Date().getFullYear();
}
function setRows(rows,meta=[]){
 current.rows=rows;
 current.meta=meta;
 const headerOptions=$('import-header');
 headerOptions.replaceChildren();
 rows.slice(0,Math.min(30,rows.length)).forEach((row,index)=>{
  headerOptions.add(new Option('Linha '+(index+1)+' · '+row.slice(0,3).join(' | ').slice(0,120),index));
 });
 const keywords=/(data|descri|hist[oó]rico|lan[çc]amento|valor|d[eé]bito|cr[eé]dito|amount|date|memo|detalhes|estabelecimento|transa[çc][aã]o|dia)/i;
 const header=rows.findIndex(row=>Array.isArray(row)&&row.some(v=>keywords.test(String(v))));
 headerOptions.value=String(header<0?0:Math.min(header,29));
 mapColumns();
}
function mapColumns(){
 if(!current?.rows)return;
 const headerIndex=Number($('import-header').value||0);
 const head=current.rows[headerIndex]||[];
 const len=Math.max(head.length,...current.rows.slice(0,50).map(r=>r.length),0);
 const options=Array.from({length:len},(_,i)=>({i,label:String(head[i]||'Coluna '+(i+1)).slice(0,70)}));
 const mappings=[
  ['import-col-date',/(^data$|date|dt |data lan|lan[çc]amento)/i,0],
  ['import-col-desc',/(descri|hist[oó]rico|estabelecimento|nome|memo|detalhe|lan[çc]amento|comerciante|transa[çc][aã]o)/i,1],
  ['import-col-amount',/(^valor$|valor \(r\$\)|amount|total r\$|quantia|montante)/i,2],
  ['import-col-debit',/(^d[eé]bito|valor d[eé]bito|sa[ií]da)/i,-1],
  ['import-col-credit',/(^cr[eé]dito|valor cr[eé]dito|entrada)/i,-1]
 ];
 for(const [id,regex,fallback] of mappings){
  const el=$(id),oldValue=el.value;
  el.replaceChildren(new Option('Não selecionar',''));
  for(const {i,label} of options)el.add(new Option((i+1)+'. '+label,String(i)));
  let match=options.find(x=>regex.test(x.label));
  // Para CSV com coluna genérica "Valor", respeitar seu campo.
  if(!match&&fallback>=0)match=options[fallback];
  el.value=match?String(match.i):'';
 }
 $('import-map-empty').classList.add('hidden');$('import-map').classList.remove('hidden');
}
function selectedKind(){return document.querySelector('input[name="import-kind"]:checked')?.value||'banco'}
function invoiceCardKey(value){
 const key=String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[\s._-]+/g,' ').trim();
 return ({'BRADESCO':'BRADESCO PRIME','BRAD PRIME':'BRADESCO PRIME','SICOOB VISA PLATINUM':'SICOOB','BRADESCO FERNANDA':'BRAD FERNANDA'})[key]||key;
}
function invoiceAccountName(value){const key=invoiceCardKey(value);return key==='BRADESCO PRIME'?'BRADESCO':key==='BRAD FERNANDA'?'BRAD. FERNANDA':key;}
function previousInvoicePayment(row){
 const desc=String(row.desc||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().trim();
 return row.nature==='estorno'&&/^(?:PAGTO\.?\s+POR\s+DEB\.?\s+EM\s+C\s*\/\s*C|(?:PAGAMENTO|PAGTO\.?|PGTO\.?)\s+(?:DA\s+|DE\s+)?FATURA\b|PAGAMENTO RECEBIDO\b)/.test(desc);
}
function resetInvoiceConfirmation(clear=false){
 const ack=$('import-invoice-ack');if(ack)ack.checked=false;
 if(clear){for(const id of ['import-invoice-card','import-invoice-month','import-invoice-total','import-invoice-due'])if($(id))$(id).value='';}
}
function invoiceConfirmation(){
 if(selectedKind()!=='cartao')return null;
 const account=invoiceCardKey($('import-account').value),card=invoiceCardKey($('import-invoice-card')?.value),month=$('import-invoice-month')?.value||'',raw=$('import-invoice-total')?.value||'',total=numMoney(raw),due=$('import-invoice-due')?.value||null;
 if(!account||!card||card!==account||!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)||!total||total<=0||total>=1000000000000||!$('import-invoice-ack')?.checked)return null;
 return {card,month:month+'-01',total,due};
}
function setupInvoiceConfirmation(account){
 const panel=$('import-invoice-confirmation');if(!panel)return;
 panel.hidden=selectedKind()!=='cartao';
 if(panel.hidden)return;
 resetInvoiceConfirmation();
 $('import-invoice-card').value=invoiceCardKey(account);
 if(!$('import-invoice-total').value&&Number(current?.sicoob?.totalFaturaCentavos)>0)$('import-invoice-total').value=(current.sicoob.totalFaturaCentavos/100).toFixed(2).replace('.',',');
 const refs=current?.paymentRefs||[];
 $('import-invoice-evidence').textContent=refs.length?refs.length+' referência(s) de pagamento anterior serão guardadas separadamente, sem baixa automática.':'O total impresso é independente da soma dos lançamentos selecionados.';
}
function showSicoobPayments(){
 const payments=current?.sicoob?.pagamentosDocumentados||[];
 const card=$('sicoob-payments-panel');
 if(!card)return;
 card.classList.toggle('hidden',payments.length===0||selectedKind()!=='cartao');
 $('sicoob-payments-list').replaceChildren();
 if(!payments.length)return;
 for(const item of payments){
  const line=document.createElement('div');line.className='sicoob-payment-item';
  const date=document.createElement('span');date.textContent=item.data.split('-').reverse().join('/');
  const label=document.createElement('span');label.textContent=item.descricao;
  const amount=document.createElement('strong');amount.textContent=cash(item.valor);
  line.append(date,label,amount);$('sicoob-payments-list').append(line);
 }
 notice('sicoob-payments-status','Valores identificados no PDF. Para usá-los na conciliação, guarde as referências; nenhuma saída será registrada no caixa.');
}
async function saveSicoobPayments(accountOverride=null){
 const docs=current?.sicoob?.pagamentosDocumentados||[];
 if(!docs.length)throw Error('Nenhum pagamento anterior reconhecido neste arquivo.');
 if(typeof db==='undefined'||!db)throw Error('Entre no Financeiro para guardar as referências.');
 const {data:imports,error:lookupError}=await db.from('fin_teste_importacoes')
  .select('id,conta_nome').eq('tipo','cartao').eq('arquivo_hash',current.hash).limit(30);
 if(lookupError)throw lookupError;
 if(!imports?.length)throw Error('Importe primeiro as compras da fatura. Depois será possível guardar os pagamentos que aparecem no PDF.');
 const desired=(accountOverride||$('import-account').value||'').trim().toLowerCase();
 const matched=imports.find(r=>r.conta_nome.trim().toLowerCase()===desired);
 const imp=matched||(imports.length===1?imports[0]:null);
 if(!imp)throw Error('O mesmo PDF está vinculado a várias contas. Informe o nome da conta usada na importação original.');
 const {data,error}=await db.rpc('fin_teste_guardar_pagamentos_fatura',{
  p_tipo:'cartao',p_conta:imp.conta_nome,p_hash:current.hash,
  p_itens:docs.map((p,i)=>({indice:i,data:p.data,descricao:p.descricao,valor:p.valor}))
 });
 if(error)throw error;
 notice('sicoob-payments-status',
  'Referências guardadas: '+data.novos+' nova(s), '+data.ja_existentes+' existente(s). '+
  'Consulte Faturas de cartão e pagamentos para escolher a fatura anterior correspondente.');
 await window.frFaturasUI?.refresh?.();
 return data;
}
async function saveSicoobPaymentsFromButton(){
 if(working)return;
 working=true;
 $('sicoob-save-payments').disabled=true;
 try{await saveSicoobPayments()}
 catch(e){notice('sicoob-payments-status','Não foi possível guardar: '+e.message,true)}
 finally{working=false;$('sicoob-save-payments').disabled=false}
}
function updateKind(){
 previewGeneration++;duplicateCheckReady=false;duplicateInventory=new Map();
 const kind=selectedKind();
 resetInvoiceConfirmation(true);
 $('import-sign-bank').classList.toggle('hidden',kind!=='banco');
 $('import-sign-card').classList.toggle('hidden',kind!=='cartao');
 $('import-preview-card').hidden=true;
 preview=[];
 showSicoobPayments();
 notice('import-read-status','Confira os lançamentos antes de importar. Arquivos não são enviados integralmente ao banco.');
}
async function readFile(){
 previewGeneration++;duplicateCheckReady=false;duplicateInventory=new Map();
 const file=$('import-file').files?.[0];
 if(!file)return;
 if(working)return;
 working=true;
 try{
  if(file.size>25*1024*1024)throw Error('Limite de 25 MB por arquivo.');
  const buffer=await file.arrayBuffer(),bytes=new Uint8Array(buffer);
  const ext=file.name.toLowerCase().split('.').pop();
  if(!['csv','ofx','qfx','xlsx','xls','pdf'].includes(ext))throw Error('Use CSV, OFX, QFX, XLS, XLSX ou PDF.');
  const hash=await hashHex(buffer);
  current={file,buffer,hash,ext,year:guessYear(file),rows:[],meta:[],workbook:null,special:false};
  resetInvoiceConfirmation(true);
  if($('import-year'))$('import-year').value=String(current.year);
  $('import-preview-card').hidden=true;preview=[];invalid=0;
  if(ext==='csv'){
   current.rows=parseCSV(decodeBuffer(bytes));
  }else if(ext==='ofx'||ext==='qfx'){
   const parsed=parseOFX(decodeBuffer(bytes));
   current.rows=parsed.rows;current.meta=parsed.meta;current.special=true;
  }else if(ext==='pdf'){
   notice('import-read-status','Extraindo as linhas de texto do PDF...');
   const parsed=await parsePDF(buffer,selectedKind());
   current.rows=parsed.rows;current.meta=parsed.meta;current.special=true;
   current.sicoob=parsed.sicoob||null;
   current.pdfAudit=parsed.pdfAudit||null;
   if(current.sicoob){
     current.year=parsed.year;
     if($('import-year'))$('import-year').value=String(parsed.year);
     if(!$('import-account').value.trim())$('import-account').value='Sicoob Visa Platinum';
   }
  }else{
   if(!window.XLSX)throw Error('Leitor Excel indisponível. Verifique sua conexão ou exporte para CSV.');
   current.workbook=window.XLSX.read(buffer,{type:'array',cellDates:false});
   $('import-sheet').replaceChildren(...current.workbook.SheetNames.map(name=>new Option(name,name)));
   current.rows=window.XLSX.utils.sheet_to_json(current.workbook.Sheets[current.workbook.SheetNames[0]],{header:1,raw:false,defval:''});
  }
  if(current.rows.length<2)throw Error('O arquivo não contém transações reconhecíveis.');
  showSicoobPayments();
  $('import-sheet-wrap').classList.toggle('hidden',!current.workbook);
  $('import-header-wrap').classList.toggle('hidden',current.special);
  setRows(current.rows,current.meta);
  notice('import-read-status',file.name+' lido: '+(current.rows.length-1)+' linha(s) candidatas. Configure as colunas e gere a prévia.');
  if(ext==='pdf'&&current.sicoob){
    const v=n=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format((n||0)/100);
    const s=current.sicoob;
    $('import-map-tip').textContent='Sicoob Visa Platinum identificado: '+s.compras+' compras ('+v(s.comprasCentavos)+') e '+
      s.encargos+' encargos ('+v(s.encargosCentavos)+'). Subtotal de compras conferido com a fatura. '+
      'Pagamentos de fatura anterior ('+v(Math.abs(s.pagamentosAnterioresCentavos))+') não entram como estornos; saldo total impresso: '+v(s.totalFaturaCentavos)+'.';
  }else if(ext==='pdf')$('import-map-tip').textContent=current.pdfAudit?pdfAuditMessage(current.pdfAudit):'PDF experimental: confira atentamente datas, ano e valores, principalmente quando o extrato mostrar uma coluna de saldo.';
  else $('import-map-tip').textContent='Confira o formato da data e as colunas. Valores individuais, não saldos ou totais de fatura.';
 }catch(e){
  current=null;showSicoobPayments();$('import-map').classList.add('hidden');$('import-map-empty').classList.remove('hidden');
  $('import-preview-card').hidden=true;
  notice('import-read-status','Não foi possível ler: '+e.message,true);
 }finally{working=false}
}
function pdfAuditMessage(a){
 const differences=a.checkpoints.filter(x=>x.difference!==0);
 const recovered=' Rendimentos identificados: '+(a.rendimentos||0)+' ('+cash((a.rendimentosCentavos||0)/100)+').'+(a.recovered?' '+a.recovered+' reconstruído(s) de linhas quebradas.':'')+((a.unresolved||[]).length?' ATENÇÃO: '+a.unresolved.length+' linha(s) com data e valor sem descrição reconhecida: '+a.unresolved.map(x=>x.date+' '+cash(x.value/100)).join('; ')+'. Utilize OFX/CSV ou um PDF legível para concluir a conferência.':'');
 if(!a.checkpoints.length)return 'Itaú: não foi possível conferir os saldos impressos. Confira o PDF antes de importar.'+recovered;
 return 'Itaú: '+a.checkpoints.length+' saldo(s) diário(s) conferido(s).'+recovered+(differences.length?' Diferença entre saldo impresso e lançamentos lidos: '+differences.map(x=>x.date+' '+cash(x.difference/100)).join('; ')+'. Revise o extrato. Nenhum ajuste será criado automaticamente.':' Todos os saldos conferem com as linhas lidas.');
}
function looksLikeSummary(desc,kind){
 const s=String(desc).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
 if(/^(saldo|total|limite disponivel|limite total|encerramento|vencimento|valor total)\b/.test(s))return true;
 if(kind==='cartao' && /(^pagamento\b|(^|\b)(pagto|pgto|pagamento|pag\.)\b.*(fatura|cartao|boleto)|deb(?:ito)?\s+aut.*(cartao|fatura)|creditos? de pagamento|total da fatura|saldo anterior|saldo credor|fatura anterior|liquidacao.*fatura)/.test(s))return true;
 return false;
}
// A categoria inicial é preenchida, mas cada linha pode ter sua classificação própria.
const importDefaultCategory=nature=>({
 entrada:'RECEBIMENTOS',saida:'EXTRATO BANCÁRIO',
 compra:'COMPRAS NO CARTÃO',estorno:'ESTORNOS'
})[nature]||'OUTROS';
const importPersonalName=row=>String(row.customDesc||'').trim();
const importCategory=row=>String(row.category||'').trim();
const importLabelError=row=>{
 const name=importPersonalName(row),category=importCategory(row);
 if(name.length>150||(name.length>0&&name.length<2))return 'Informe um nome personalizado de 2 a 150 caracteres.';
 if(category.length<2||category.length>100)return 'Toda movimentação precisa de uma categoria entre 2 e 100 caracteres.';
 return '';
};
const importPayloadRow=(row,fingerprint)=>({
 fingerprint,data:row.date,
 // A descrição do banco é a chave original e nunca pode receber o apelido.
 descricao:row.desc,
 descricao_personalizada:importPersonalName(row)||null,
 categoria:importCategory(row),categoria_manual:Boolean(row.categoryEdited),
 valor:row.valor,natureza:row.nature
});
function formatChoice(row){
 const val=id=>{const idx=$(id).value;return idx===''?null:row[Number(idx)]};
 const date=dateISO(val('import-col-date'),$('import-date-format').value,Number($('import-year')?.value)||current.year);
 const desc=String(val('import-col-desc')??'').replace(/\s+/g,' ').trim().slice(0,400);
 const debit=numMoney(val('import-col-debit')),credit=numMoney(val('import-col-credit'));
 const hasSplit=($('import-col-debit').value!==''||$('import-col-credit').value!=='');
 let signed=numMoney(val('import-col-amount'));
 if(hasSplit){
  if(debit&&credit)return {error:'Débito e crédito simultâneos',desc};
  if(debit)signed=-Math.abs(debit);
  else if(credit)signed=Math.abs(credit);
  else signed=null;
 }
 if(!date||!desc||signed===null||signed===0)return {error:'Data, descrição ou valor indisponível',desc};
 const kind=selectedKind();
 let nature;
 if(kind==='banco'){
  const out=$('import-sign').value==='negative-out'?signed<0:signed>0;
  nature=out?'saida':'entrada';
 }else{
  const purchase=$('import-card-sign').value==='positive-purchase'?signed>0:signed<0;
  nature=purchase?'compra':'estorno';
 }
 return {date,desc,valor:Math.abs(signed),nature,defaultInclude:!looksLikeSummary(desc,kind)};
}
function validateSource(){
 if(!current||!current.rows?.length)throw Error('Selecione um arquivo primeiro.');
 const account=$('import-account').value.trim();
 if(account.length<2)throw Error('Informe um identificador para a conta ou cartão.');
 if(!$('import-col-date').value||!$('import-col-desc').value)throw Error('Selecione as colunas de data e descrição.');
 if($('import-col-amount').value===''&&$('import-col-debit').value===''&&$('import-col-credit').value==='')throw Error('Selecione a coluna de valor ou as colunas de débito/crédito.');
 return selectedKind()==='cartao'?invoiceAccountName(account):account;
}
function descriptionIdentity(desc){
 const value=String(desc||'');
 const id=value.match(/[0-9]{2}[.][0-9]{3}[.][0-9]{3}\/[0-9]{4}-[0-9]{2}|[0-9]{3}[.][0-9]{3}[.][0-9]{3}-[0-9]{2}/);
 if(id)return 'doc:'+id[0].replace(/[^0-9]/g,'');
 return 'texto:'+normalizedBankName(value).replace(/[^a-z0-9]+/g,'');
}
function rendimentoKey(item){const desc=item?.desc??item?.descricao;const nature=item?.nature??item?.natureza;const date=item?.date??item?.data_lancamento;const value=Number(item?.valor);return nature==='entrada'&&date&&Number.isFinite(value)&&/^\s*(?:RENDIMENTOS\s+)?REND PAGO APLIC\b/i.test(String(desc||''))?'rend-review|'+String(date).slice(0,10)+'|'+Math.round(value*100):'';}
function duplicateKey(item){
 const date=item?.date||item?.data_lancamento;
 const nature=item?.nature||item?.natureza;
 const description=item?.desc??item?.descricao;
 const value=Number(item?.valor);
 if(!date||!nature||!Number.isFinite(value)||!description)return '';
 return [String(date).slice(0,10),String(nature),Math.round(value*100),descriptionIdentity(description)].join('|');
}
function normalizedBankName(s){
 return String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
}
/* Os arquivos são janelas potencialmente sobrepostas. A maior ocorrência
 * por arquivo, e não a soma das ocorrências de todos os arquivos, é o
 * parâmetro para bloquear repetidos sem excluir duas compras reais iguais. */
async function existingFinancialDuplicates(kind,account){
 const imports=await fetchAll(()=>db.from('fin_teste_importacoes')
  .select('id,conta_nome').eq('tipo',kind).order('criado_em',{ascending:false}));
 const ids=(imports||[]).filter(x=>kind==='cartao'?invoiceCardKey(x.conta_nome)===invoiceCardKey(account):normalizedBankName(x.conta_nome)===normalizedBankName(account)).map(x=>x.id);
 const perFile=new Map();
 for(let n=0;n<ids.length;n+=30){
  const part=await fetchAll(()=>db.from('fin_teste_import_linhas')
   .select('id,importacao_id,data_lancamento,natureza,valor,descricao')
   .in('importacao_id',ids.slice(n,n+30)).order('id',{ascending:true}));
  for(const item of part){
   const key=duplicateKey(item);
   if(!key)continue;
   const fileMap=perFile.get(item.importacao_id)||new Map();
   fileMap.set(key,(fileMap.get(key)||0)+1);
   const rk=kind==='banco'&&/itau|itaú/i.test(account)?rendimentoKey(item):'';if(rk)fileMap.set(rk,(fileMap.get(rk)||0)+1);
   perFile.set(item.importacao_id,fileMap);
  }
 }
 const highest=new Map();
 for(const fileMap of perFile.values()){
  for(const [key,amount] of fileMap){
   highest.set(key,Math.max(amount,highest.get(key)||0));
  }
 }
 return highest;
}
function markRepeatedLines(){
 const counts=new Map();
 for(const row of preview){
  const key=duplicateKey(row);
  const seen=(counts.get(key)||0)+1;
  if(key)counts.set(key,seen);
  const duplicate=duplicateCheckReady&&key&&seen<=(duplicateInventory.get(key)||0);
  const rk=selectedKind()==='banco'&&/itau|itaú/i.test($('import-account').value)?rendimentoKey(row):'';
  const aliasReview=Boolean(rk&&(duplicateInventory.get(rk)||0)>0&&!duplicate);
  const review=duplicateCheckReady&&!duplicate&&Boolean(key)&&(seen>1||aliasReview);
  const previouslyBlocked=Boolean(row.duplicate||row.reviewSameFile);
  row.duplicate=Boolean(duplicate);
  row.reviewSameFile=review;row.reviewRendimento=aliasReview;
  if(row.duplicate){row.selected=false}
  else if(review&&!row.userToggled){row.selected=false}
  else if(previouslyBlocked&&!row.userToggled){row.selected=row.defaultSelected}
 }
}
async function buildPreview(){
 const generation=++previewGeneration;
 try{
  duplicateCheckReady=false;duplicateInventory=new Map();
  const account=validateSource();const rows=current.rows.slice(Number($('import-header').value)+1);
  if(rows.length>4000)throw Error('Arquivo com mais de 4.000 linhas. Faça uma exportação de período menor.');
  preview=[];invalid=0;let offset=Number($('import-header').value)+1;
  const refs=(current.sicoob?.pagamentosDocumentados||[]).map((p,i)=>({indice:i,data:p.data,descricao:p.descricao,valor:p.valor}));
  current.paymentRefs=selectedKind()==='cartao'?refs:[];
  const seen=new Map();
  for(let i=0;i<rows.length;i++){
   const r=rows[i],result=formatChoice(r);
   if(result.error){invalid++;continue;}
   if(selectedKind()==='cartao'&&previousInvoicePayment(result)){
    if(!refs.some(p=>p.data===result.date&&p.valor===result.valor&&p.descricao===result.desc))refs.push({indice:10000+i+offset,data:result.date,descricao:result.desc,valor:result.valor});
    continue;
   }
   // Identificador estável por arquivo e linha, não pelo valor interpretado.
   // Corrigir R$ 50.000 para R$ 500 na prévia não cria uma nova identidade.
   const base=[selectedKind(),account.toUpperCase(),
      current.hash,'linha:'+(i+offset)].join('|');
   const n=seen.get(base)||0;seen.set(base,n+1);
   const defaultSelected=current.meta[i]?.defaultInclude??result.defaultInclude;
   preview.push({...result,base,occurrence:n,selected:defaultSelected,defaultSelected,
      originalValue:result.valor,rawAmount:result.valor.toFixed(2).replace('.',','),
      customDesc:'',category:importDefaultCategory(result.nature),categoryEdited:false,
      index:i+offset,duplicate:false,userToggled:false});
  }
  if(!preview.length&&!(selectedKind()==='cartao'&&current.paymentRefs.length))throw Error('Nenhuma transação válida. Revise as colunas e o formato das datas.');
  if(preview.length>1500)throw Error('Foram identificadas mais de 1.500 transações; selecione um período menor.');
  $('import-preview-card').hidden=false;
  setupInvoiceConfirmation(account);
  notice('import-read-status','Comparando lançamentos com arquivos já importados desta conta ou cartão...');
  drawPreview();
  duplicateInventory=await existingFinancialDuplicates(selectedKind(),account);
  if(generation!==previewGeneration)return;
  duplicateCheckReady=true;
  markRepeatedLines();
  drawPreview();
  const duplicateCount=preview.filter(r=>r.duplicate).length;
  notice('import-read-status',duplicateCount?
   'Verificação concluída: '+duplicateCount+' repetição(ões) entre arquivos bloqueada(s). Apenas lançamentos novos podem ser selecionados.':
   'Verificação concluída. Nenhuma repetição entre arquivos identificada nesta conta.');
 }catch(e){
  if(generation!==previewGeneration)return;
  duplicateCheckReady=false;
  notice('import-read-status','Não foi possível verificar repetições: '+e.message+'. A importação está bloqueada até concluir a verificação.',true);
  if(preview.length){drawPreview()}else $('import-preview-card').hidden=true;
 }
}
function drawPreview(){
 if(duplicateCheckReady)markRepeatedLines();
 const body=$('import-preview-body'),kind=selectedKind(),opts=kind==='banco'?
   [['entrada','Entrada'],['saida','Saída']]:[['compra','Compra'],['estorno','Estorno']];
 body.innerHTML=preview.map((r,i)=>'<tr data-pidx="'+i+'" data-excluded="'+(!r.selected)+'" data-duplicate="'+Boolean(r.duplicate)+'" data-review="'+Boolean(r.reviewSameFile)+'"><td>'+
  '<input type="checkbox" data-import-check="'+i+'" '+(r.selected?'checked':'')+(r.duplicate?' disabled':'')+' aria-label="Incluir linha '+r.index+'"></td>'+
  '<td>'+esc(r.date.split('-').reverse().join('/'))+'</td>'+
  '<td class="import-desc-cell"><label class="import-mini-label" for="import-custom-name-'+i+'">Nome personalizado (opcional)</label>'+
  '<input type="text" id="import-custom-name-'+i+'" data-import-label="'+i+'" maxlength="150" value="'+esc(r.customDesc||'')+'" placeholder="Ex.: Pró-labore" aria-label="Novo nome para linha '+r.index+'">'+
  '<small class="import-bank-original"><strong>Original do banco:</strong> '+esc(r.desc)+'</small>'+
  '<small class="import-line-number">Linha '+r.index+'</small></td>'+
  '<td><select data-import-nature="'+i+'" aria-label="Natureza linha '+r.index+'">'+opts.map(([value,label])=>
    '<option value="'+value+'"'+(r.nature===value?' selected':'')+'>'+label+'</option>').join('')+'</select></td>'+
  '<td class="import-category-cell"><label class="import-mini-label" for="import-custom-category-'+i+'">Categoria</label>'+
  '<input type="text" id="import-custom-category-'+i+'" list="import-category-options" data-import-category="'+i+'" maxlength="100" value="'+esc(r.category)+'" required placeholder="Selecione ou digite" aria-label="Categoria da linha '+r.index+'">'+
  '<small class="import-category-note">'+(r.categoryEdited?'Definida manualmente':'Padrão editável')+'</small></td>'+
  '<td class="money"><input class="import-edit-value" type="text" inputmode="decimal" data-import-value="'+i+'" aria-label="Valor em reais da linha '+r.index+'" value="'+esc(r.rawAmount)+'" title="Corrija o valor antes de importar" /></td>'+
  '<td>'+(r.duplicate?'<span class="import-duplicate-badge" title="Mesmo dia, tipo, valor e identificação da operação, presente em outro arquivo desta conta ou cartão">Repetição bloqueada</span>':
    !duplicateCheckReady?'<span class="import-checking">Verificando...</span>':
    r.reviewSameFile?'<span class="import-review-badge" title="'+(r.reviewRendimento?'Rendimento do mesmo dia e valor encontrado com outra descrição. Confira se é a mesma operação.':'Operação igual dentro do mesmo arquivo. Confirme se é distinta.')+'">Conferir no PDF</span>':
    '<span class="import-new-badge">Sem repetição</span>')+'</td></tr>').join('');
 updateCounts();
}
function skippedBankYield(){return preview.filter(r=>!r.duplicate&&!r.selected&&r.nature==='entrada'&&/^\s*(?:RENDIMENTOS\s+)?REND\s+PAGO\s+APLIC\b/i.test(r.desc));}
function updateCounts(){
 const rows=preview.filter(x=>x.selected);
 const repeats=preview.filter(x=>x.duplicate).length;
 const review=preview.filter(x=>x.reviewSameFile).length;
 const amountInvalid=rows.filter(r=>r.valor===null||!Number.isFinite(r.valor)||r.valor<=0);
 const labelInvalid=rows.filter(r=>Boolean(importLabelError(r)));
 const net=rows.reduce((v,r)=>v+(['entrada','estorno'].includes(r.nature)?1:-1)*(r.valor||0),0);
 $('import-preview-count').textContent=rows.length+' selecionados'+(repeats?' · '+repeats+' repetidos bloqueados':'')+(review?' · '+review+' para conferir':'');
 $('import-count-all').textContent=String(preview.length);
 $('import-count-selected').textContent=String(rows.length);
 $('import-count-skipped').textContent=String(invalid+preview.length-rows.length);
 $('import-total-selected').textContent=cash(selectedKind()==='banco'?net:-net);
 const isCard=selectedKind()==='cartao',confirmed=invoiceConfirmation();
 $('import-confirm').disabled=working||!duplicateCheckReady||(!isCard&&Boolean(current?.pdfAudit?.unresolved?.length))||(!isCard&&rows.length===0)||rows.length>1500||amountInvalid.length>0||labelInvalid.length>0||(isCard&&!confirmed);
 $('import-confirm').textContent=isCard?'Importar e confirmar fatura':'Importar lançamentos selecionados';
 if($('import-invoice-status'))$('import-invoice-status').textContent=isCard?(confirmed?'Total confirmado para '+confirmed.month.slice(0,7)+': '+cash(confirmed.total)+(rows.length?' · '+rows.length+' lançamento(s) selecionado(s).':' · Sem novos lançamentos; apenas o total será confirmado.'):'Confira o cartão, mês, total impresso e marque a confirmação.'):'';
 $('import-select-all').checked=preview.some(r=>!r.duplicate&&!r.reviewSameFile)&&preview.filter(r=>!r.duplicate&&!r.reviewSameFile).every(r=>r.selected);
 $('import-preview-warning').textContent=!duplicateCheckReady?
  'Verificação de repetições pendente para esta conta ou cartão. Não é possível importar enquanto a conferência não for concluída.':
  amountInvalid.length?amountInvalid.length+' linha(s) com valor inválido. Corrija o valor antes de importar.':
  labelInvalid.length?labelInvalid.length+' linha(s) com nome ou categoria inválidos. Cada movimentação precisa de categoria.':
  repeats||review?
  repeats+' repetição(ões) entre arquivos bloqueada(s); '+review+' ocorrência(s) igual(is) no mesmo PDF desmarcada(s) para conferência. Se forem operações distintas, marque cada uma manualmente.':
  rows.length?'Sem repetições entre arquivos identificadas nesta conta. Confira cada valor antes de salvar.':
  'Nenhuma linha nova selecionada para importar.';
 if(kindForAudit()&&current?.pdfAudit){$('import-preview-warning').textContent+=' '+pdfAuditMessage(current.pdfAudit);const omitted=skippedBankYield();if(omitted.length)$('import-preview-warning').textContent+=' ATENÇÃO: '+omitted.length+' rendimento(s) ainda não confirmado(s) está(ão) desmarcado(s): '+omitted.map(r=>r.date+' '+cash(r.valor)).join('; ')+'. Confira antes de salvar.';}
}
function kindForAudit(){return selectedKind()==='banco';
}
async function saveImport(){
 if(working)return;
 try{
  const account=validateSource();
  if(!duplicateCheckReady)throw Error('A verificação de repetições ainda não foi concluída.');
  markRepeatedLines();
  const selected=preview.filter(x=>x.selected&&!x.duplicate);
  const kind=selectedKind(),confirmed=invoiceConfirmation();
  if(kind==='cartao'&&!confirmed)throw Error('Confirme o cartão, o mês e o total impresso da fatura.');
  if(kind!=='cartao'&&!selected.length)throw Error('Nenhum lançamento novo para importar. Os repetidos foram bloqueados.');
  if(kind==='banco'&&current.pdfAudit?.unresolved?.length)throw Error('Há linhas com valor e sem descrição reconhecida. Use OFX/CSV ou confira o PDF antes de importar.');
  if(kind==='banco'&&current.pdfAudit){const omitted=skippedBankYield();if(omitted.length&&!window.confirm('Rendimentos desmarcados e ainda não bloqueados como duplicados: '+omitted.map(r=>r.date+' '+cash(r.valor)).join('; ')+'. Confirma que já conferiu esses créditos e que devem ficar de fora?'))return;
   if((!current.pdfAudit.checkpoints.length||current.pdfAudit.checkpoints.some(x=>x.difference!==0)||invalid>0)&&!window.confirm(pdfAuditMessage(current.pdfAudit)+'\nLinhas inválidas na prévia: '+invalid+'.\n\nConfirma que revisou os valores e deseja importar somente os lançamentos comprovados?'))return;
  }
  if(kind==='cartao'&&selected.some(previousInvoicePayment))throw Error('Pagamento anterior não pode ser importado como estorno.');
  if(selected.some(r=>r.valor===null||!Number.isFinite(r.valor)||r.valor<=0))throw Error('Corrija os valores inválidos antes de importar.');
  const invalidLabel=selected.find(row=>importLabelError(row));
  if(invalidLabel)throw Error('Linha '+invalidLabel.index+': '+importLabelError(invalidLabel));
  working=true;$('import-confirm').disabled=true;
  notice('import-save-status','Calculando identificadores e conferindo duplicidades...');
  const payload=[];
  for(let i=0;i<selected.length;i++){
   const row=selected[i];
   const fingerprint=await hashHex(new TextEncoder().encode(row.base+'|'+row.occurrence));
   payload.push(importPayloadRow(row,fingerprint));
  }
  notice('import-save-status','Gravando '+payload.length+' movimentações verificadas no Supabase...');
  const common={p_conta:account,p_nome:current.file.name.slice(0,255),p_hash:current.hash,p_linhas:payload};
  const {data,error}=kind==='cartao'?await db.rpc('fin_importar_fatura_confirmada',{
   ...common,p_cartao:confirmed.card,p_mes:confirmed.month,p_total:confirmed.total,p_vencimento:confirmed.due,p_ciente:true,p_pagamentos:current.paymentRefs||[]
  }):await db.rpc('fin_teste_importar_extrato',{
   p_tipo:kind,...common
  });
  if(error)throw error;
  let evidenceMessage='';
  if(kind==='cartao'){
   if(!data?.fatura_id||Math.round(Number(data.valor_total)*100)!==Math.round(confirmed.total*100))throw Error('O servidor não confirmou o total da fatura.');
   evidenceMessage=' Fatura de '+confirmed.month.slice(0,7)+' confirmada em '+cash(confirmed.total)+'. '+(data.referencias_pagamento||0)+' referência(s) de pagamentos anteriores guardadas sem baixa automática.';
   resetInvoiceConfirmation();
  }else if(current?.sicoob?.pagamentosDocumentados?.length){
    try{
      const saved=await saveSicoobPayments(account);
      evidenceMessage=' Referências de pagamentos anteriores guardadas: '+(saved.novos+saved.ja_existentes)+'.';
    }catch(e){
      evidenceMessage=' Atenção: referências dos pagamentos não foram guardadas: '+e.message;
      notice('sicoob-payments-status',evidenceMessage,true);
    }
  }
  const blocked=preview.filter(x=>x.duplicate).length;
  const repeatMessage=blocked?' '+blocked+' possível(is) repetição(ões) bloqueada(s) na prévia.':'';
  const bankItau=selectedKind()==='banco'&&/itau|itaú/i.test(account);
  const boundary=bankItau?' Extrato salvo na base de importações; o caixa homologado não é alterado automaticamente. Consulte o resumo no painel Itaú.':'';
  notice('import-save-status','Importação concluída. Novos: '+data.importadas+' · Repetidos ignorados pelo banco: '+data.duplicadas+'.'+repeatMessage+evidenceMessage+boundary);
  window.frFinanceUI?.showToast(data.importadas+' lançamento(s) importado(s). '+(data.duplicadas+blocked)+' repetidos não adicionados.'+boundary);
  const updates=await Promise.allSettled([refresh(),typeof render==='function'?render():Promise.resolve(),
    window.frPixRulesUI?.refresh?.()||Promise.resolve(),
    bankItau?(window.frHistoryUI?.refresh?.()||Promise.resolve()):Promise.resolve(),
    selectedKind()==='banco'?(window.frImportCategoriasUI?.refresh?.()||Promise.resolve()):Promise.resolve()]);
  if(kind==='cartao'){
   const cardUpdates=await Promise.allSettled([window.frCardBillsUI?.refresh?.(),window.frInvoicesAgendaUI?.refresh?.(),window.frRealDashboard?.refresh?.(),window.frForecastUI?.refresh?.(),window.frCardCategoriesUI?.refresh?.(),window.frDocsReconcileUI?.refresh?.(),window.frDocumentLinksUI?.refresh?.(true),window.frManagerReportsUI?.refresh?.(),window.frPendingUI?.refresh?.()]);
   if(cardUpdates.some(x=>x.status==='rejected'))notice('import-save-status','Fatura confirmada em '+cash(confirmed.total)+', mas alguma tela não conseguiu atualizar. Atualize a página.',true);
  }
  if(bankItau&&updates[3]?.status==='rejected'){
   const reason=String(updates[3].reason?.message||updates[3].reason||'erro desconhecido');
   notice('import-save-status','Extrato importado com sucesso, mas a atualização do Itaú não passou na conferência: '+reason+'. Nenhum dado homologado foi alterado.',true);
   window.frFinanceUI?.showToast('Atenção: extrato salvo, porém saldo Itaú ainda não validado.',true);
  }
 }catch(e){notice('import-save-status','Importação não concluída: '+e.message,true)}
 finally{working=false;updateCounts()}
}
async function fetchAll(makeQuery,max=6000){
 const out=[],page=650;
 for(let off=0;off<max;off+=page){
  const {data,error}=await makeQuery().range(off,off+page-1);
  if(error)throw error;
  out.push(...(data||[]));
  if(!data||data.length<page)return out;
 }
 throw Error('Mais de '+max+' registros. Utilize intervalos menores.');
}
async function refreshHistory(){
 const all=await fetchAll(()=>db.from('fin_teste_importacoes')
  .select('id,tipo,conta_nome,arquivo_nome,linhas_selecionadas,criado_em')
  .order('criado_em',{ascending:false}));
 const visible=all.filter(r=>window.frImportVisibility?.isVisible?.(r.conta_nome)!==false);
 const hidden=all.length-visible.length;
 const rows=visible.slice(0,50);
 $('import-history-rows').innerHTML=rows.length?rows.map(r=>
  '<tr><td>'+esc(new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short'}).format(new Date(r.criado_em)))+'</td>'+
  '<td><span class="row-main">'+esc(r.arquivo_nome)+'</span></td>'+
  '<td>'+esc(r.tipo==='banco'?'Extrato bancário':'Fatura do cartão')+'</td>'+
  '<td>'+esc(r.conta_nome)+'</td>'+
  '<td class="money">'+esc(r.linhas_selecionadas)+'</td></tr>').join(''):
  '<tr><td colspan="5" class="empty">'+(hidden?
   'Arquivos de outros bancos e cartões ocultos. Marque “Mostrar outros bancos e cartões” acima para consultá-los.':
   'Ainda não há arquivos importados nesta seleção.')+'</td></tr>';
 $('import-history-count').textContent=rows.length+' arquivo(s) exibido(s)'+
  (hidden?' · '+hidden+' histórico(s) oculto(s)':'')+
  ' · A origem e os arquivos permanecem preservados.';
}
async function refreshCards(){
 const all=await fetchAll(()=>db.from('fin_teste_cartao_lancamentos')
 .select('id,importacao_id,cartao_nome,data_lancamento,descricao,categoria,natureza,valor')
 .order('data_lancamento',{ascending:false}).order('id',{ascending:false}));
 cardRows=all;
 const visible=all.filter(r=>window.frImportVisibility?.isVisible?.(r.cartao_nome)!==false);
 const hidden=all.length-visible.length;
 const byFile=new Map();
 all.forEach(r=>{
  const key=r.importacao_id+'|'+duplicateKey(r);
  byFile.set(key,(byFile.get(key)||0)+1);
 });
 const flagged=visible.filter(r=>(byFile.get(r.importacao_id+'|'+duplicateKey(r))||0)>1);
 const body=$('import-card-rows');
 body.innerHTML=visible.length?visible.slice(0,100).map(r=>'<tr><td>'+esc(r.data_lancamento.split('-').reverse().join('/'))+'</td>'+
  '<td><span class="row-main">'+esc(r.descricao)+'</span>'+
   ((byFile.get(r.importacao_id+'|'+duplicateKey(r))||0)>1?
    '<span class="import-review-badge" title="Compras idênticas no mesmo extrato; confirme no PDF antes de corrigir.">Conferir repetição</span>':'')+
   '</td><td>'+esc(r.cartao_nome)+'</td>'+
  '<td>'+esc(r.categoria||'(sem categoria no histórico)')+'</td>'+
  '<td><span class="state '+(r.nature==='estorno'?'in':'out')+'">'+(r.nature==='estorno'?'Estorno':'Compra')+'</span></td>'+
  '<td class="money">'+(r.nature==='estorno'?'− ':'')+cash(r.valor)+'</td>'+
  '<td class="edit-cell"><button type="button" class="row-edit-button" data-card-edit="'+esc(r.id)+'">Editar</button></td></tr>').join(''):
  '<tr><td colspan="7" class="empty">'+(hidden?
   'Lançamentos de outros cartões ocultos. Ative “Mostrar outros bancos e cartões” para consultá-los.':
   'Nenhuma compra de cartão importada nesta seleção.')+'</td></tr>';
 const purchases=visible.filter(r=>r.nature==='compra').reduce((s,r)=>s+Number(r.valor),0);
 const refunds=visible.filter(r=>r.nature==='estorno').reduce((s,r)=>s+Number(r.valor),0);
 $('import-card-count').textContent=visible.length+' lançamento(s) visível(is)';
 $('import-card-summary').textContent='Compras visíveis: '+cash(purchases)+' · Estornos visíveis: '+cash(refunds)+
  ' · Líquido visível: '+cash(purchases-refunds)+
  ' · Últimos 100 registros visíveis exibidos.'+(hidden?' '+hidden+' lançamento(s) oculto(s).':'')+
  (flagged.length?' Atenção: '+flagged.length+' linha(s) com data, tipo, valor e descrição iguais dentro do mesmo PDF, preservadas para conferência.':'');
}
function cardStatus(message,bad=false){notice('card-edit-status',message,bad)}
function toggleCardBusy(state){
 working=state;
 for(const id of ['card-edit-save','card-edit-delete','card-delete-confirm-button'])
  if($(id))$(id).disabled=state;
}
function closeCardEditor(){
 if(working)return;
 const dlg=$('modal-import-card');if(dlg?.open)dlg.close();
}
function editCard(id){
 if(working)return;
 const row=cardRows.find(x=>x.id===id);
 if(!row){window.frFinanceUI?.showToast('Lançamento não encontrado. Atualize a lista.',true);return}
 selectedCard=id;
 $('card-edit-date').value=row.data_lancamento;
 $('card-edit-value').value=Number(row.valor).toFixed(2);
 $('card-edit-description').value=row.descricao;
 $('card-edit-nature').value=row.natureza;
 $('card-delete-confirm').classList.add('hidden');
 $('card-edit-form').classList.remove('hidden');
 cardStatus('');
 $('modal-import-card').showModal();
}
async function saveCard(e){
 e.preventDefault();
 if(!selectedCard||working)return;
 const value=numMoney($('card-edit-value').value);
 if(value===null||value<=0)return cardStatus('Valor inválido.',true);
 if(!$('card-edit-date').value||!$('card-edit-description').value.trim())return cardStatus('Data e descrição são obrigatórias.',true);
 try{
  toggleCardBusy(true);
  const {error}=await db.rpc('fin_teste_ajustar_cartao',{
   p_id:selectedCard,p_acao:'editar',p_data:$('card-edit-date').value,
   p_descricao:$('card-edit-description').value.trim(),p_valor:value,
   p_natureza:$('card-edit-nature').value
  });
  if(error)throw error;
  $('modal-import-card').close();
  window.frFinanceUI?.showToast('Gasto importado atualizado.');
  await Promise.allSettled([refreshCards(),window.frFaturasUI?.refresh?.()||Promise.resolve()]);
 }catch(e){cardStatus('Erro ao editar cartão: '+e.message,true)}
 finally{toggleCardBusy(false)}
}
function startDeleteCard(){
 if(!selectedCard||working)return;
 $('card-delete-confirm').classList.remove('hidden');
 $('card-edit-form').classList.add('hidden');
 $('card-delete-confirm-button').focus();
}
async function deleteCard(){
 if(!selectedCard||working)return;
 try{
  toggleCardBusy(true);
  const {error}=await db.rpc('fin_teste_ajustar_cartao',{
   p_id:selectedCard,p_acao:'excluir'
  });
  if(error)throw error;
  $('modal-import-card').close();
  window.frFinanceUI?.showToast('Lançamento de cartão excluído dos testes, com auditoria.');
  await Promise.allSettled([refreshCards(),window.frFaturasUI?.refresh?.()||Promise.resolve()]);
 }catch(e){cardStatus('Erro ao excluir cartão: '+e.message,true)}
 finally{toggleCardBusy(false)}
}
// Chave de negócio mantida entre lotes: a mesma conta histórica não pode
// ser quitada duas vezes apenas porque uma nova planilha foi homologada.
function excelOpenKey(item){
 const original=String(item.dados?.linha_original||'').trim()||('linha:'+item.linha_excel);
 const name=String(item.descricao||'').trim().toLocaleUpperCase('pt-BR');
 return original+'|'+name+'|'+(item.data_evento||'sem-data')+'|'+Math.round(Number(item.valor)*100);
}
async function refreshReconcile(){
 const [moves,links,dues,cardLinks,excelLinks,latestLotResponse,supplierResponse,importedAvulsos,operCpLinks,operCp,partialFaturas,exactDocuments]=await Promise.all([
  fetchAll(()=>db.from('fin_teste_movimentos')
   .select('id,descricao,valor,data_movimento,referencia_cliente,estado')
   .eq('tipo','saida').eq('estado','confirmado').like('referencia_cliente','extrato:%')
   .order('data_movimento',{ascending:false}).order('id',{ascending:false})),
  fetchAll(()=>db.from('fin_teste_vinculos').select('movimento_id').order('id',{ascending:true})),
  fetchAll(()=>db.from('fin_teste_parcelas')
   .select('id,vencimento,valor_cheio,status,fin_teste_compras(fornecedor_id,descricao)')
   .eq('status','aberto').order('vencimento',{ascending:true}).order('id',{ascending:true})),
  fetchAll(()=>db.from('fin_teste_fatura_pagamentos').select('movimento_id').order('id',{ascending:false})),
  fetchAll(()=>db.from('fin_teste_excel_abertos_vinculos')
   .select('movimento_id,origem_chave').order('vinculado_em',{ascending:false})),
  db.from('fin_teste_excel_lotes').select('id,arquivo_nome,resumo_excel').eq('status','conferido')
   .order('criado_em',{ascending:false}).order('id',{ascending:false}).limit(1).maybeSingle(),
  db.from('fin_fornecedores').select('id,nome,desconto_atual_pct,desconto_ate_vencimento'),
  fetchAll(()=>db.from('fin_baixas_extrato_avulsos').select('movimento_teste_id').order('criado_em',{ascending:false})),
  fetchAll(()=>db.from('fin_baixas_operacionais').select('conta_pagar_id').not('conta_pagar_id','is',null).order('criado_em',{ascending:false})),
  fetchAll(()=>db.from('fin_contas_pagar').select('id,origem_chave').order('criado_em',{ascending:false})),
  fetchAll(()=>db.from('fin_faturas_pagamentos_parciais').select('movimento_extrato_id')
   .not('movimento_extrato_id','is',null).order('confirmado_em',{ascending:false})),
  fetchAll(()=>db.from('fin_comprovacoes_documentais').select('movimento_extrato_id')
   .not('movimento_extrato_id','is',null).order('conferido_em',{ascending:false}))
 ]);
 if(latestLotResponse.error)throw latestLotResponse.error;
 if(supplierResponse.error)throw supplierResponse.error;
 const lot=latestLotResponse.data;
 const excelOpen=lot?await fetchAll(()=>db.from('fin_teste_excel_linhas')
  .select('id,grupo,linha_excel,codigo_origem,data_evento,descricao,valor,dados')
  .eq('lote_id',lot.id).eq('grupo','abertos_fluxo')
  .order('linha_excel',{ascending:true})):[];

 // Detectar uma importação incompleta antes de permitir qualquer vínculo.
 if(lot){
  const expected=lot.resumo_excel?.grupos?.abertos_fluxo;
  const cents=excelOpen.reduce((sum,x)=>sum+Math.round(Number(x.valor)*100),0);
  if(!expected||excelOpen.length!==Number(expected.quantidade)||
   cents!==Math.round(Number(expected.soma)*100)){
   throw Error('A aba ABERTOS FLUXO diverge do resumo homologado. Confira a planilha antes de conciliar.');
  }
 }
 const accountKeyById=new Map(operCp.map(x=>[x.id,x.origem_chave]));
 const alreadyLinked=new Set([...excelLinks.map(x=>x.origem_chave),
  ...operCpLinks.map(x=>accountKeyById.get(x.conta_pagar_id)).filter(Boolean)]);
 const availableExcel=excelOpen.filter(x=>
  String(x.dados?.situacao||'').trim().toLocaleUpperCase('pt-BR')==='EM ABERTO'&&
  !alreadyLinked.has(excelOpenKey(x)));

 linkedBank=new Set([...links.map(x=>x.movimento_id),...cardLinks.map(x=>x.movimento_id),
  ...excelLinks.map(x=>x.movimento_id),...importedAvulsos.map(x=>x.movimento_teste_id),
  ...partialFaturas.map(x=>x.movimento_extrato_id),...exactDocuments.map(x=>x.movimento_extrato_id)]);
 bankImported=moves.filter(x=>!linkedBank.has(x.id));
 const beforeMove=$('reconcile-move').value,beforePar=$('reconcile-parcel').value;
 $('reconcile-move').replaceChildren(new Option('Selecione uma saída do extrato',''),
  ...bankImported.map(r=>new Option(cash(r.valor)+' · '+r.data_movimento.split('-').reverse().join('/')+
   ' · '+r.descricao.slice(0,36),r.id)));

 const suppliers=supplierResponse.data||[];
 const supplierByName=new Map(suppliers.map(s=>[String(s.nome).trim().toLocaleUpperCase('pt-BR'),s]));
 const manualGroup=document.createElement('optgroup');manualGroup.label='Parcelas do aplicativo';
 const manualOptions=dues.map(r=>{
  const name=suppliers.find(s=>s.id===r.fin_teste_compras?.fornecedor_id)?.nome||'Fornecedor';
  manualGroup.append(new Option(cash(r.valor_cheio)+' · '+name+' · '+
   (r.vencimento?.split('-').reverse().join('/')||'Sem data'),'app:'+r.id));
  const selectedSupplier=suppliers.find(s=>s.id===r.fin_teste_compras?.fornecedor_id);
  return {id:'app:'+r.id,kind:'app',valor:Number(r.valor_cheio),vencimento:r.vencimento,
   fornecedor:selectedSupplier?.nome||name,
   desconto_pct:Number(selectedSupplier?.desconto_atual_pct||0),
   desconto_ate_vencimento:Boolean(selectedSupplier?.desconto_ate_vencimento)};
 });
 const excelGroup=document.createElement('optgroup');excelGroup.label='Excel homologado · ABERTOS FLUXO';
 const excelOptions=availableExcel.map(r=>{
  const supplier=r.dados?.fornecedor||r.descricao||'Sem descrição';
  const date=r.data_evento?r.data_evento.split('-').reverse().join('/'):'Sem vencimento';
  excelGroup.append(new Option(cash(Number(r.valor))+' · '+supplier+' · '+date+
   ' · linha '+r.linha_excel,'excel:'+r.id));
  const selectedSupplier=supplierByName.get(String(supplier).trim().toLocaleUpperCase('pt-BR'));
  return {id:'excel:'+r.id,kind:'excel',valor:Number(r.valor),vencimento:r.data_evento,
   fornecedor:supplier,
   desconto_pct:Number(selectedSupplier?.desconto_atual_pct||0),
   desconto_ate_vencimento:Boolean(selectedSupplier?.desconto_ate_vencimento)};
 });
 const select=$('reconcile-parcel');
 select.replaceChildren(new Option('Selecione um boleto ou compromisso em aberto',''),manualGroup,excelGroup);
 const cached=manualOptions.concat(excelOptions);
 select.dataset.cached=JSON.stringify(cached);
 if(bankImported.some(x=>x.id===beforeMove))$('reconcile-move').value=beforeMove;
 if(cached.some(x=>x.id===beforePar))select.value=beforePar;
 const note=$('reconcile-source-note');
 if(note){
  note.textContent=(lot?'Planilha: '+lot.arquivo_nome+'. ':'Nenhuma planilha homologada disponível. ')+
   availableExcel.length+' compromisso(s) do Excel disponíveis de '+excelOpen.length+
   ' · '+alreadyLinked.size+' vínculo(s) históricos registrados · '+
   dues.length+' parcela(s) manuais disponíveis. Não serão criados novos pagamentos.';
 }
 suggestReconcileDiscount();
}
function selectedReconcileParcel(){
 let opts=[];try{opts=JSON.parse($('reconcile-parcel').dataset.cached||'[]')}catch(e){}
 return opts.find(x=>x.id===$('reconcile-parcel').value);
}
// O extrato informa o valor efetivamente debitado. O boleto guarda o valor
// cheio ou previsto. Só sugerimos desconto automático quando a regra do
// fornecedor, a data e o valor líquido conferem exatamente (em centavos).
function matchedReconcileDiscount(move,part){
 if(!move||!part||!part.vencimento||!move.data_movimento||
    move.data_movimento>part.vencimento||!part.desconto_ate_vencimento)return null;
 const rate=Number(part.desconto_pct);
 if(!Number.isFinite(rate)||rate<=0||rate>=100)return null;
 const full=Math.round(Number(part.valor)*100),paid=Math.round(Number(move.valor)*100);
 const discount=Math.round(full*rate/100);
 if(discount<=0||full-discount!==paid)return null;
 return {discount,rate};
}
function reconcileSelection(){
 const move=bankImported.find(x=>x.id===$('reconcile-move').value);
 const part=selectedReconcileParcel();
 return {move,part};
}
function suggestReconcileDiscount(){
 const {move,part}=reconcileSelection();
 const key=(move?.id||'')+'|'+(part?.id||'');
 if(key!==reconcilePairKey){
  reconcilePairKey=key;
  $('reconcile-discount').value='0.00';
  $('reconcile-fees').value='0.00';
  const match=matchedReconcileDiscount(move,part);
  if(match)$('reconcile-discount').value=(match.discount/100).toFixed(2);
 }
 checkReconcile();
}
function applyReconcileDifference(){
 const {move,part}=reconcileSelection();
 if(!move||!part)return;
 const full=Math.round(Number(part.valor)*100),paid=Math.round(Number(move.valor)*100);
 const fees=numMoney($('reconcile-fees').value);
 if(fees===null||fees<0||!Number.isSafeInteger(full)||!Number.isSafeInteger(paid))return;
 const difference=full+Math.round(fees*100)-paid;
 if(difference<=0||difference>full)return;
 $('reconcile-discount').value=(difference/100).toFixed(2);
 checkReconcile();
}
function checkReconcile(){
 const move=bankImported.find(x=>x.id===$('reconcile-move').value);
 const part=selectedReconcileParcel();
 const discount=numMoney($('reconcile-discount').value),fees=numMoney($('reconcile-fees').value);
 const valid=Boolean(move&&part&&discount!==null&&discount>=0&&fees!==null&&fees>=0&&
  discount<=part.valor&&Math.round((part.valor-discount+fees)*100)===Math.round(Number(move.valor)*100));
 $('reconcile-submit').disabled=!valid||working;
 const source=part?.kind==='excel'?'Valor previsto da planilha':'Valor cheio do boleto';
 const automatic=matchedReconcileDiscount(move,part);
 const discountCents=discount===null?null:Math.round(discount*100);
 const fullCents=part?Math.round(Number(part.valor)*100):0;
 const bankCents=move?Math.round(Number(move.valor)*100):0;
 const feesCents=fees===null?0:Math.round(fees*100);
 const outstandingDiff=fullCents+feesCents-bankCents;
 const automaticApplied=Boolean(automatic&&automatic.discount===discountCents&&feesCents===0);
 const diffButton=$('reconcile-use-difference');
 if(diffButton){
  diffButton.hidden=!(move&&part&&!valid&&discount!==null&&fees!==null&&
   outstandingDiff>0&&outstandingDiff<=fullCents);
  diffButton.disabled=working;
  if(!diffButton.hidden)diffButton.textContent='Usar diferença de '+cash(outstandingDiff/100)+' como desconto';
 }
 const note=$('reconcile-discount-note');
 if(note){
  note.textContent=!move||!part?
   'Selecione um boleto e uma saída bancária. O desconto será sugerido quando houver correspondência segura.':
   automaticApplied?
   'Desconto de '+automatic.rate+'% ('+cash(automatic.discount/100)+') identificado para '+part.fornecedor+
   ' no pagamento até o vencimento. Confira e confirme a conciliação.':
   valid?
   'Valor pago no banco conferido. Não será descontado novamente nem criado outro pagamento.':
   outstandingDiff>0&&outstandingDiff<=fullCents?
   'O banco debitou '+cash(outstandingDiff/100)+' a menos. Confira se essa diferença é realmente desconto antes de aplicá-la.':
   'Confira os valores, a data e a origem do boleto. Descontos não são aplicados automaticamente em atraso.';
 }
 const message=!move||!part?'Escolha uma saída bancária e um compromisso em aberto.':
  source+' '+cash(part.valor)+' − desconto '+cash(discount||0)+' + juros '+cash(fees||0)+
  ' = '+cash(part.valor-(discount||0)+(fees||0))+'. Saída bancária: '+cash(move.valor)+'. '+
  (valid?'Valores conferem. Pode vincular sem duplicar a saída.':'Confira o desconto ou os juros para igualar o débito bancário.');
 $('reconcile-check').textContent=message;
 $('reconcile-check').classList.toggle('reconcile-valid',valid);
 $('reconcile-check').classList.toggle('reconcile-invalid',Boolean(move&&part&&!valid));
}
async function reconcile(){
 if(working)return;
 const move=$('reconcile-move').value,part=selectedReconcileParcel();
 if(!move||!part||$('reconcile-submit').disabled)return;
 const discount=numMoney($('reconcile-discount').value),fees=numMoney($('reconcile-fees').value);
 if(discount===null||fees===null)return;
 working=true;$('reconcile-submit').disabled=true;
 try{
  const excel=part.kind==='excel',id=part.id.slice(excel?6:4);
  const {data,error}=excel?
   await db.rpc('fin_teste_conciliar_aberto_excel',{
    p_movimento:move,p_aberto:id,p_desconto:discount,p_juros:fees
   }):
   await db.rpc('fin_teste_vincular_pagamento_importado',{
    p_movimento:move,p_parcela:id,p_desconto:discount,p_juros:fees
   });
  if(error)throw error;
  let syncWarning='';
  if(excel){
   const {error:syncError}=await db.rpc('fin_cp_sincronizar_conciliacoes');
   if(syncError)syncWarning=' Atenção: vínculo bancário confirmado, mas a carteira operacional não sincronizou: '+syncError.message;
  }
  const message=excel?
   'Compromisso da planilha vinculado à saída bancária existente. O histórico foi preservado e não foi criado outro pagamento.':
   'Boleto do aplicativo baixado com a saída bancária existente. Nenhuma movimentação extra foi criada.';
  notice('reconcile-status',message+syncWarning,Boolean(syncWarning));
  window.frFinanceUI?.showToast(excel?'Conta da planilha conciliada sem duplicação.':'Boleto conciliado sem duplicação.');
  await Promise.allSettled([typeof render==='function'?render():Promise.resolve(),
   refresh(),window.frHomologPayablesUI?.refresh?.()||Promise.resolve(),
   window.frOperationalPayablesUI?.refresh?.()||Promise.resolve()]);
 }catch(e){notice('reconcile-status','Falha na conciliação: '+e.message,true)}
 finally{working=false;checkReconcile()}
}

let pendingRefresh=null;
async function refresh(){
 if(typeof db==='undefined'||!db)return;
 if(pendingRefresh)return pendingRefresh;
 pendingRefresh=Promise.allSettled([refreshCards(),refreshReconcile(),refreshHistory(),window.frFaturasUI?.refresh?.()||Promise.resolve()])
  .then(results=>{
    const errors=results.filter(r=>r.status==='rejected').map(r=>r.reason?.message||'Erro de conexão');
    if(errors.length)notice('reconcile-status','Atualização parcial: '+errors.join('; '),true);
  }).finally(()=>{pendingRefresh=null});
 return pendingRefresh;
}
function init(){
 const form=$('import-file');if(!form)return;
 form.addEventListener('change',()=>readFile());
 document.querySelectorAll('input[name="import-kind"]').forEach(el=>el.addEventListener('change',updateKind));
 $('import-sheet').addEventListener('change',()=>{
  if(!current?.workbook)return;
  current.rows=window.XLSX.utils.sheet_to_json(current.workbook.Sheets[$('import-sheet').value],{header:1,raw:false,defval:''});
  current.meta=[];setRows(current.rows);
  previewGeneration++;duplicateCheckReady=false;duplicateInventory=new Map();
  $('import-preview-card').hidden=true;
 });
 $('import-header').addEventListener('change',mapColumns);
 $('import-preview-button').addEventListener('click',buildPreview);
 $('import-confirm').addEventListener('click',saveImport);
 for(const id of ['import-invoice-card','import-invoice-month','import-invoice-total','import-invoice-due'])$(id)?.addEventListener('input',()=>{resetInvoiceConfirmation();updateCounts()});
 $('import-invoice-ack')?.addEventListener('change',updateCounts);
 $('import-account')?.addEventListener('input',()=>{if(!current||working)return;previewGeneration++;duplicateCheckReady=false;resetInvoiceConfirmation(true);$('import-preview-card').hidden=true;});
 $('sicoob-save-payments').addEventListener('click',saveSicoobPaymentsFromButton);
 $('import-preview-body').addEventListener('input',event=>{
  const name=event.target.closest('[data-import-label]');
  const category=event.target.closest('[data-import-category]');
  if(name){
   const row=preview[Number(name.dataset.importLabel)];
   if(row)row.customDesc=name.value;
  }
  if(category){
   const row=preview[Number(category.dataset.importCategory)];
   if(row){row.category=category.value;row.categoryEdited=true}
  }
  if(name||category)updateCounts();
 });
 $('import-preview-body').addEventListener('change',event=>{
  const check=event.target.closest('[data-import-check]'),nature=event.target.closest('[data-import-nature]');
  const amount=event.target.closest('[data-import-value]');
  if(check){const i=Number(check.dataset.importCheck);if(preview[i]&&!preview[i].duplicate){preview[i].selected=check.checked;preview[i].userToggled=true}check.closest('tr').dataset.excluded=String(!check.checked)}
  if(nature){
   const i=Number(nature.dataset.importNature);
   if(preview[i]){
    preview[i].nature=nature.value;
    if(!preview[i].categoryEdited)preview[i].category=importDefaultCategory(nature.value);
   }
  }
  if(amount){
    const i=Number(amount.dataset.importValue);
    const n=numMoney(amount.value);
    if(preview[i]){
      preview[i].rawAmount=amount.value;
      preview[i].valor=(n!==null&&n>0)?Math.abs(n):null;
    }
    amount.classList.toggle('import-invalid-value',n===null||n<=0);
  }
  if(nature||amount)drawPreview();else updateCounts();
 });
 $('import-select-all').addEventListener('change',e=>{
  preview.forEach(r=>{if(!r.duplicate&&!r.reviewSameFile){r.selected=e.target.checked;r.userToggled=true}});drawPreview();
 });
 $('import-toggle-all').addEventListener('click',()=>{
  const target=preview.some(x=>!x.selected&&!x.duplicate&&!x.reviewSameFile);
  preview.forEach(r=>{if(!r.duplicate&&!r.reviewSameFile){r.selected=target;r.userToggled=true}});drawPreview();
 });
 $('import-card-rows').addEventListener('click',event=>{
  const btn=event.target.closest('[data-card-edit]');
  if(btn)editCard(btn.dataset.cardEdit);
 });
 $('card-edit-form').addEventListener('submit',saveCard);
 $('card-edit-close').addEventListener('click',closeCardEditor);
 $('card-edit-cancel').addEventListener('click',closeCardEditor);
 $('card-edit-delete').addEventListener('click',startDeleteCard);
 $('card-delete-cancel').addEventListener('click',()=>{
  $('card-delete-confirm').classList.add('hidden');
  $('card-edit-form').classList.remove('hidden');
  $('card-edit-delete').focus();
 });
 $('card-delete-confirm-button').addEventListener('click',deleteCard);
 $('modal-import-card').addEventListener('close',()=>{
  selectedCard=null;
  $('card-delete-confirm').classList.add('hidden');
  $('card-edit-form').classList.remove('hidden');
 });
 $('import-reload').addEventListener('click',refresh);
 ['reconcile-move','reconcile-parcel'].forEach(id=>
  $(id).addEventListener('change',suggestReconcileDiscount));
 ['reconcile-discount','reconcile-fees'].forEach(id=>
  $(id).addEventListener('input',checkReconcile));
 $('reconcile-use-difference')?.addEventListener('click',applyReconcileDifference);
 $('reconcile-submit').addEventListener('click',reconcile);
 updateKind();
}
window.frImportUI={refresh,parseCSV,parseOFX,numMoney,dateISO};
window.frImportUI.__test={invoiceCardKey,invoiceAccountName,previousInvoicePayment,pdfLineRows,pdfAuditMessage,rendimentoKey};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();

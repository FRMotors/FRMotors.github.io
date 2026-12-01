'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
test('Conta Bradesco existente conserva identidade e pagamentos anteriores não são estornos',()=>{
 const window={};vm.runInNewContext(read('financeiro-import.js'),{window,document:{readyState:'loading',addEventListener(){}}});
 const x=window.frImportUI.__test;
 assert.equal(x.invoiceCardKey('BRAD. PRIME'),'BRADESCO PRIME');
 assert.equal(x.invoiceAccountName('Bradesco Prime'),'BRADESCO');
 assert.equal(x.invoiceCardKey('BRAD. FERNANDA'),'BRAD FERNANDA');
 assert.equal(x.previousInvoicePayment({desc:'PAGTO. POR DEB EM C/C',nature:'estorno'}),true);
 assert.equal(x.previousInvoicePayment({desc:'MERCADO PAGO*TESTE',nature:'estorno'}),false);
});
test('Importação de cartão exige confirmação e usa RPC que atualiza a fatura',()=>{
 const html=read('financeiro.html'),js=read('financeiro-import.js');
 for(const id of ['import-invoice-card','import-invoice-month','import-invoice-total','import-invoice-due','import-invoice-ack'])assert.match(html,new RegExp('id="'+id+'"'));
 assert.match(js,/kind==='cartao'\?await db\.rpc\('fin_importar_fatura_confirmada'/);
 assert.match(js,/p_total:confirmed.total/);
 assert.match(js,/isCard&&!confirmed/);
 assert.match(js,/window\.frCardBillsUI\?\.refresh/);
});
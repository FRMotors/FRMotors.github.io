'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'..','financeiro.html'),'utf8');
const fn=new Function(html.slice(html.indexOf('function purchaseTotals('),html.indexOf('function clearPurchaseConfirmation('))+'return purchaseTotals;')();
test('Renegociação em 12x conserva principal e soma com encargos, apenas em boleto',()=>{
 const p=fn(120000,Array(12).fill(11000),12,'boleto');
 assert.equal(p.valid,true);assert.equal(p.sum,132000);assert.equal(p.extra,12000);assert.equal(p.renegotiation,true);
 assert.equal(fn(120000,Array(12).fill(10000),12,'boleto').renegotiation,false);
 assert.equal(fn(120000,Array(12).fill(11000),12,'cartao_credito').renegotiation,false);
 assert.equal(fn(120000,Array(11).fill(11000),12,'boleto').valid,false);
 assert.equal(fn(120000,[0,...Array(11).fill(11000)],12,'boleto').valid,false);
});
test('Confirmação vinculada aos valores e envio separado ao servidor',()=>{
 assert.match(html,/purchaseConfirmedSignature===purchaseSignature\(\)/);
 assert.match(html,/db\.rpc\('fin_criar_renegociacao_boletos'/);
 assert.match(html,/p_valor_original:cents\/100,p_total_confirmado:actual\/100/);
 assert.match(html,/id="purchase-renegotiation-ack"/);
});
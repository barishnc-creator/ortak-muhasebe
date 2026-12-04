// Partner satış özeti: katalog fiyatıyla satış ve partnerin kazancı (kuruş, tam sayı).
// Çalıştır: node --test tests/
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const a=html.indexOf('const partnerOrders='),b=html.indexOf('function partnerMonths');
assert.ok(a>0&&b>a,'partnerSales kodu bulunamadı');
const src=html.slice(a,b);

function load(S){
 const N=v=>{const x=parseFloat(String(v??'').replace(',','.'));return Number.isFinite(x)?x:0};
 const lower=s=>String(s||'').trim().toLocaleLowerCase('tr-TR'),hasV=v=>v!=null&&v!=='';
 const kSold=o=>N(o.sold),kRet=o=>N(o.ret),kAt=o=>o.kons?Math.max(0,N(o.qty)-kSold(o)-kRet(o)):0;
 const oq=o=>o.kons?kSold(o):N(o.qty),otot=o=>oq(o)*N(o.price);
 const prod=i=>S.prod.find(p=>p.id===i),pname=id=>prod(id)?.n||'Silinmiş ürün',td=()=>'2026-11-05';
 const pprices=()=>S.pprices,ppGet=(paId,pid)=>pprices().find(x=>x.partner===paId&&x.prod===pid);
 return new Function('S','N','lower','hasV','kAt','oq','otot','prod','pname','td','pprices','ppGet',src+';return {partnerSales,partnerSaleLines,partnerOwedK,partnerPaidK}')(S,N,lower,hasV,kAt,oq,otot,prod,pname,td,pprices,ppGet);
}
const pa={id:'pa1',name:'Mavi Dükkan'};
const run=(ord,{prod=[{id:'p1',n:'Vazo',price:120}],pprices=[],tx=[]}={},per)=>load({ord,prod,pprices,tx}).partnerSales(pa,per);
const fn=(ord,{prod=[{id:'p1',n:'Vazo',price:120}],pprices=[],tx=[]}={})=>load({ord,prod,pprices,tx});

test('normal sipariş: katalog fiyatı ürünün liste fiyatıdır',()=>{
 const {tot}=run([{partner:'pa1',prod:'p1',qty:3,price:80,date:'2026-10-02'}]);
 assert.equal(tot.catK,36000);assert.equal(tot.earnK,12000);
});
test('partner kataloğu siparişi: son müşterinin gördüğü fiyat (sp) kullanılır',()=>{
 const {tot}=run([{partner:'pa1',source:'partner',prod:'p1',qty:2,price:100,sp:150,date:'2026-10-02'}]);
 assert.equal(tot.catK,30000);assert.equal(tot.earnK,10000);
});
test('partnerin satış fiyatı kayıtlıysa liste fiyatı yerine o kullanılır',()=>{
 const {tot}=run([{cust:'mavi dükkan',prod:'p1',qty:1,price:90,date:'2026-10-02'}],{pprices:[{partner:'pa1',prod:'p1',price:90,sale:130}]});
 assert.equal(tot.catK,13000);assert.equal(tot.earnK,4000);
});
test('konsinye: yalnızca satılan adet sayılır',()=>{
 const {tot}=run([{partner:'pa1',prod:'p1',kons:true,qty:10,price:50,date:'2026-09-01',kh:[{d:'2026-10-03',sold:4}]}],{prod:[{id:'p1',n:'Vazo',price:75}]});
 assert.equal(tot.catK,30000);assert.equal(tot.earnK,10000);
});
test('kuruş tam sayıdır, float hatası yok',()=>{
 const {tot}=run([{partner:'pa1',prod:'p1',qty:3,price:0.1,date:'2026-10-02'}],{prod:[{id:'p1',n:'Kalem',price:0.3}]});
 assert.equal(tot.catK,90);assert.equal(tot.earnK,60);assert.ok(Number.isInteger(tot.earnK));
});
test('dönem filtresi uygulanır; zararına satış negatif kazanç olur',()=>{
 const ord=[{partner:'pa1',prod:'p1',qty:1,price:80,date:'2026-09-02'},{partner:'pa1',prod:'p1',qty:1,price:130,date:'2026-10-02'}];
 assert.equal(run(ord,{},'2026-09').tot.earnK,4000);
 assert.equal(run(ord,{},'2026-10').tot.earnK,-1000);
 assert.equal(run(ord).tot.catK,24000);
});

// ---- Kasaya yansıma ve partnerin hesabı ----
test('partner satışı kasaya katalog tutarıyla girer (partnere kazancı kadar borçlanırız)',()=>{
 const f=fn([{id:'o1',partner:'pa1',prod:'p1',qty:3,price:80,date:'2026-10-02'}]);
 const L=f.partnerSaleLines(pa);
 assert.equal(L.length,1);assert.equal(L[0].kasaK,36000);assert.equal(L[0].catK,36000);assert.equal(L[0].earnK,12000);
 assert.equal(f.partnerOwedK(pa),12000);
});
test('eski düzende partnerden alınmış tahsilat (paid) kasaya ikinci kez girmez',()=>{
 const f=fn([{id:'o1',partner:'pa1',prod:'p1',qty:3,price:80,paid:100,date:'2026-10-02'}]);
 const [l]=f.partnerSaleLines(pa);
 assert.equal(l.kasaK,36000-10000);assert.equal(l.catK,36000);
});
test('konsinye: her satış kaydı ayrı satır, yalnız satılan adet; paid ilk satırlardan düşer',()=>{
 const f=fn([{id:'o1',partner:'pa1',prod:'p1',kons:true,qty:10,price:50,paid:150,date:'2026-09-01',kh:[{d:'2026-10-03',sold:2},{d:'2026-10-20',sold:4}]}],{prod:[{id:'p1',n:'Vazo',price:75}]});
 const L=f.partnerSaleLines(pa);
 assert.deepEqual(L.map(l=>l.id),['ps:o1:0','ps:o1:1']);
 assert.deepEqual(L.map(l=>l.catK),[15000,30000]);
 assert.deepEqual(L.map(l=>l.kasaK),[0,30000]);   // 150 TL önceden tahsil edilmişti
 assert.equal(L.reduce((a,l)=>a+l.earnK,0),15000); // 6 adet × (75−50) TL
});
test('partner ödemesi borcumuzu düşürür, yalnız o partnerin gider kayıtları sayılır',()=>{
 const tx=[{t:'gider',amt:50,pa:'pa1'},{t:'gider',amt:20.5,pa:'pa1'},{t:'gider',amt:999,pa:'pa2'},{t:'gelir',amt:10,pa:'pa1'},{t:'gider',amt:70,desc:'başka gider'}];
 const f=fn([{id:'o1',partner:'pa1',prod:'p1',qty:3,price:80,date:'2026-10-02'}],{tx});
 assert.equal(f.partnerPaidK(pa),7050);
 assert.equal(f.partnerOwedK(pa),12000-7050);
});
test('satış yoksa kasaya satır ve borç yok; ödeme fazlaysa partnerin borcu (eksi) görünür',()=>{
 const f=fn([],{tx:[{t:'gider',amt:10,pa:'pa1'}]});
 assert.equal(f.partnerSaleLines(pa).length,0);assert.equal(f.partnerOwedK(pa),-1000);
});

// Node-only shared print and PDF range normalization.
const assert=require('node:assert/strict');
const path=require('node:path');
const {options}=require(process.argv[2]?path.resolve(process.argv[2]):'../print-options');
const {pdfOptions}=require('../page-export');
const zeros=[0x0660,0x06f0,0x0966,0x09e6,0x0ae6,0x0be6,0x0c66,0x0ce6,0x0d66,0x0e50,0xff10];
let count=0;
for(const zero of zeros){
 const local=s=>s.replace(/[0-9]/g,n=>String.fromCharCode(zero+Number(n)));
 assert.deepEqual(options({pages:local('8,3-5,1,4–6,8')})?.pageRanges,
   [{from:0,to:0},{from:2,to:5},{from:7,to:7}],local('1'));
 assert.deepEqual(options({pages:local('9999')})?.pageRanges,[{from:9998,to:9998}]);
 assert.equal(pdfOptions({pages:local('3,1-2,5')})?.pageRanges,'1-3,5');
 for(const bad of ['0','01','3-2','10000','1,','1.2','1,,2','1'.repeat(257)])
   assert.equal(options({pages:local(bad)}),null,local(bad));
 count++;
}
for(const bad of ['²','Ⅲ','①','½','፩','-१','१e२','१⁄२','١\u200e٢','１+２'])
 assert.equal(options({pages:bad}),null,bad);
assert.deepEqual(options({pages:'३،১-２,๔',margin:'24',silent:true,deviceName:'ignored'}),
 {silent:false,printBackground:true,margins:{marginType:'custom',top:24,bottom:24,left:24,right:24},pageRanges:[{from:0,to:3}]});
assert.deepEqual(options({pages:'١\u200e'}).pageRanges,[{from:0,to:0}]);
assert.equal(options({pages:'१',margin:'bad'}),null);
console.log('PASS '+count+'/11 decimal blocks, bounded malformed inputs, mixed-script range and PDF conversion');

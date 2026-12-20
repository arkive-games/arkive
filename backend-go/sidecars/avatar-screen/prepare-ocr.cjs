'use strict'
const { mkdirSync, copyFileSync } = require('node:fs')
const { join, dirname } = require('node:path')
const target = join(__dirname,'node_modules','.arkive-ocr')
mkdirSync(target,{recursive:true})
for(const code of ['eng','chi_sim']){
  const root=dirname(require.resolve('@tesseract.js-data/'+code+'/package.json'))
  copyFileSync(join(root,'4.0.0_best_int',code+'.traineddata.gz'),join(target,code+'.traineddata.gz'))
}

import {build} from 'esbuild'
import {cpSync,mkdirSync,rmSync} from 'node:fs'
rmSync('dist',{recursive:true,force:true})
mkdirSync('dist',{recursive:true})
cpSync('public','dist',{recursive:true})
await build({entryPoints:['src/app.ts'],bundle:true,minify:true,format:'esm',outfile:'dist/app.js',target:'es2022'})
console.log('Built promotion-mini/dist')

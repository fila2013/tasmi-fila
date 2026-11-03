import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
const root = process.cwd();
const css = await fs.readFile(path.join(root, 'src/components/certificates/sheet.module.css'),'utf8');
const html = '<!doctype html><meta charset="utf-8"><title>Pratinjau tipografi sertifikat</title><style>body{margin:24px;background:#eee}h1{font:18px Arial}'+css+'</style><h1>Pratinjau tipografi sertifikat · Bold</h1><div class="sheet" style="width:794px;height:560px;--certificate-color:#49501f"><header class="masthead defaultMasthead"><img class="defaultLogo" src="/certificate/logo-fix.png" alt="Logo sekolah"></header><img class="bismillah" src="/certificate/bismillah-reference.svg" alt="Bismillah"><div class="title"><p>Sertifikat</p><h2>Tasmi’</h2></div><p class="number">Nomor : STT/421.2-SDIT FIL</p></div>';
// Keep the original A4/F4 height while limiting the viewport to the header.
const page = html.replace('height:560px','height:1122.52px');
http.createServer(async (req,res)=>{try{if(req.url==='/'){res.setHeader('Content-Type','text/html; charset=utf-8');res.end(page);return;} const rel=decodeURIComponent(req.url.split('?')[0]); const file=path.resolve(root,'public','.'+rel);if(!file.startsWith(path.join(root,'public')+path.sep)){res.writeHead(403).end();return;}res.setHeader('Content-Type',file.endsWith('.svg')?'image/svg+xml':file.endsWith('.ttf')?'font/ttf':'image/png');res.end(await fs.readFile(file));}catch{res.writeHead(404).end();}}).listen(3003,'127.0.0.1',()=>console.log('Typography preview http://127.0.0.1:3003'));

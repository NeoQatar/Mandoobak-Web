const ts = require('typescript');
const fs = require('node:fs');
const nav = {};
new Function('exports',ts.transpileModule(fs.readFileSync(__dirname+'/../src/lib/erp-navigation.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText)(nav);
const routes = new Set(['/dashboard','/login','/signup','/forgot-password']);
for (const section of nav.erpNavigation) for (const item of section.items) routes.add(item.href || '/erp/'+section.slug+'/'+item.slug);
(async()=>{
  for (const url of routes) {
    const response = await fetch('http://127.0.0.1:3006'+url,{redirect:'manual',signal:AbortSignal.timeout(90000)});
    const html = await response.text();
    console.log(response.status,url);
    if (!response.ok || html.includes('NEXT_HTTP_ERROR_FALLBACK;404')) process.exitCode = 1;
  }
  console.log(routes.size,'distinct routes');
})();

require('./check-build-globs.cjs');
const {spawnSync}=require('node:child_process');
const {isMitigatedBuildAdvisory,isMitigatedExcelGlobAdvisory,excelGlobMitigationHolds}=require('./dependency-policy.cjs');
const fs=require('node:fs'),path=require('node:path');
function readExcelGlobEvidence(){
 try{
  const pkgPath=require.resolve('exceljs/package.json'),pkg=JSON.parse(fs.readFileSync(pkgPath,'utf8'));
  const bundle=fs.readFileSync(path.join(path.dirname(pkgPath),pkg.browser),'utf8');
  const assetsDir=path.join(__dirname,'..','dist','assets');
  const assets=fs.existsSync(assetsDir)?fs.readdirSync(assetsDir).filter(name=>name.endsWith('.js')).map(name=>fs.readFileSync(path.join(assetsDir,name),'utf8')):[];
  return {browserField:pkg.browser,browserBundle:bundle,siteAssets:assets};
 }catch{return {};}
}
const excelGlobVerified=excelGlobMitigationHolds(readExcelGlobEvidence());
if(excelGlobVerified)console.log('Verified exceljs browser bundle and site assets do not include glob (GHSA-c6wh-w8c3-cv3g)');
const isMitigated=advisory=>isMitigatedBuildAdvisory(advisory)||(excelGlobVerified&&isMitigatedExcelGlobAdvisory(advisory));
if(!process.env.npm_execpath)throw Error('Run this check through pnpm run audit:checked');
const cli=process.env.npm_execpath;
const isScript=/\.(?:c?js|mjs)$/i.test(cli);
const result=spawnSync(isScript?process.execPath:cli,[...(isScript?[cli]:[]),'audit','--json','--audit-level=moderate'],{encoding:'utf8',timeout:60000});
if(result.error || ![0,1].includes(result.status))throw Error(result.error?.message || result.stderr || 'Dependency audit failed');
let data;try{data=JSON.parse(result.stdout);}catch{throw Error('Dependency audit did not return valid JSON');}
if(data.error || !data.advisories || !data.metadata?.vulnerabilities)throw Error('Dependency audit returned an unsupported result');
const advisories=Object.values(data.advisories),mitigated=advisories.filter(isMitigated),remaining=advisories.filter(advisory=>!isMitigated(advisory));
const blocking=remaining.filter(advisory=>['moderate','high','critical'].includes(advisory.severity));
console.log(`${mitigated.length} verified build-tool advisory mitigated; ${blocking.length} other blocking advisories`);
for(const advisory of remaining)console.log(`${advisory.severity}: ${advisory.module_name} - ${advisory.url}`);
if(blocking.length)process.exitCode=1;

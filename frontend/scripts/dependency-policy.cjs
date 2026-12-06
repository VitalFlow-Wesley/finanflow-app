const id='GHSA-fc5q-39xc-vjpf';
exports.isMitigatedBuildAdvisory=advisory=>advisory.module_name==='picomatch' && advisory.url===`https://github.com/advisories/${id}` && Array.isArray(advisory.findings) && advisory.findings.length>0 && advisory.findings.every(finding=>finding.version==='4.0.7' && Array.isArray(finding.paths) && finding.paths.length>0 && finding.paths.every(path=>path.split('>').includes('vite')));

// glob (GHSA-c6wh-w8c3-cv3g) vem só de exceljs > archiver (código de Node para zipar pastas).
// Não existe versão compatível com o archiver; o exceljs usa no navegador o arquivo já empacotado
// (campo "browser"), que não contém o glob. A exceção só vale se isso for verdade NESTA execução.
const GLOB_ADVISORY = 'GHSA-c6wh-w8c3-cv3g';
const GLOB_FINGERPRINT = /archiver-utils|require\(["']glob["']\)|glob\.sync/;
exports.isMitigatedExcelGlobAdvisory = (advisory) =>
  advisory.module_name === 'glob' &&
  advisory.url === `https://github.com/advisories/${GLOB_ADVISORY}` &&
  Array.isArray(advisory.findings) && advisory.findings.length > 0 &&
  advisory.findings.every((finding) => finding.version === '7.2.3' && Array.isArray(finding.paths) && finding.paths.length > 0 &&
    finding.paths.every((path) => path.startsWith('.>exceljs>') && path.endsWith('>glob')));
exports.excelGlobMitigationHolds = ({ browserField, browserBundle, siteAssets }) =>
  browserField === './dist/exceljs.min.js' &&
  typeof browserBundle === 'string' && browserBundle.length > 0 && !GLOB_FINGERPRINT.test(browserBundle) &&
  Array.isArray(siteAssets) && siteAssets.length > 0 && siteAssets.every((text) => !GLOB_FINGERPRINT.test(text));

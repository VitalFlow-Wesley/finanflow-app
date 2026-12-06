import test from "node:test";
import assert from "node:assert/strict";
import policy from "../scripts/dependency-policy.cjs";
test("audit mitigation is restricted to the patched Vite paths of one advisory",()=>{
 const advisory={module_name:"picomatch",url:"https://github.com/advisories/GHSA-fc5q-39xc-vjpf",findings:[{version:"4.0.7",paths:[".>vite>picomatch",".>vite>tinyglobby>picomatch"]}]};
 assert.equal(policy.isMitigatedBuildAdvisory(advisory),true);
 assert.equal(policy.isMitigatedBuildAdvisory({...advisory,url:"https://github.com/advisories/GHSA-other"}),false);
 assert.equal(policy.isMitigatedBuildAdvisory({...advisory,findings:[{version:"2.3.2",paths:[".>vite>picomatch"]}]}),false);
 assert.equal(policy.isMitigatedBuildAdvisory({...advisory,findings:[{version:"4.0.7",paths:[".>runtime-api>picomatch"]}]}),false);
 assert.equal(policy.isMitigatedBuildAdvisory({...advisory,findings:[]}),false);
});

const globAdvisory = (extra = {}) => ({ module_name: "glob", url: "https://github.com/advisories/GHSA-c6wh-w8c3-cv3g", findings: [{ version: "7.2.3", paths: [".>exceljs>archiver>archiver-utils>glob", ".>exceljs>unzipper>fstream>rimraf>glob"] }], ...extra });
test("glob exception is limited to one advisory, one version and exceljs-only paths", () => {
  assert.equal(policy.isMitigatedExcelGlobAdvisory(globAdvisory()), true);
  assert.equal(policy.isMitigatedExcelGlobAdvisory(globAdvisory({ url: "https://github.com/advisories/GHSA-outro" })), false);
  assert.equal(policy.isMitigatedExcelGlobAdvisory(globAdvisory({ module_name: "minimatch" })), false);
  assert.equal(policy.isMitigatedExcelGlobAdvisory(globAdvisory({ findings: [] })), false);
  assert.equal(policy.isMitigatedExcelGlobAdvisory(globAdvisory({ findings: [{ version: "10.0.0", paths: [".>exceljs>archiver>glob"] }] })), false);
  assert.equal(policy.isMitigatedExcelGlobAdvisory(globAdvisory({ findings: [{ version: "7.2.3", paths: [".>vite>glob"] }] })), false);
  assert.equal(policy.isMitigatedExcelGlobAdvisory(globAdvisory({ findings: [{ version: "7.2.3", paths: [".>exceljs>archiver>glob", ".>app>glob"] }] })), false);
});
test("glob exception only holds when the browser bundle and the site assets really exclude glob", () => {
  const ok = { browserField: "./dist/exceljs.min.js", browserBundle: "!function(){/* exceljs */}()", siteAssets: ["console.log(1)"] };
  assert.equal(policy.excelGlobMitigationHolds(ok), true);
  assert.equal(policy.excelGlobMitigationHolds({ ...ok, browserField: "./dist/outro.js" }), false);
  assert.equal(policy.excelGlobMitigationHolds({ ...ok, browserField: undefined }), false);
  assert.equal(policy.excelGlobMitigationHolds({ ...ok, browserBundle: "" }), false);
  assert.equal(policy.excelGlobMitigationHolds({ ...ok, browserBundle: 'x=require("glob")' }), false);
  assert.equal(policy.excelGlobMitigationHolds({ ...ok, siteAssets: [] }), false);
  assert.equal(policy.excelGlobMitigationHolds({ ...ok, siteAssets: ["ok", "var a=archiver-utils"] }), false);
  assert.equal(policy.excelGlobMitigationHolds({ ...ok, siteAssets: ["glob.sync(x)"] }), false);
  assert.equal(policy.excelGlobMitigationHolds({}), false);
});

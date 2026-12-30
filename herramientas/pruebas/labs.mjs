import { analizarProyecto, resolverReferencia } from '../../engine/apis/labs.js';
import { createNetlifySite, deployGitHubPages, deployNetlify } from '../../labs/publishers.js';
import engineModule from '../../engine/engine.js';
import { MODULES } from '../../main.js';
import translations from '../../interfaz/i18n/labs.js';
import { readFile } from 'node:fs/promises';
import { webcrypto } from 'node:crypto';

if (!globalThis.crypto?.subtle) globalThis.crypto = webcrypto;
let ok = 0;
const T = (condition, message) => {
  if (!condition) { console.error('FALLA:', message); process.exitCode = 1; }
  else ok++;
};
const makeResponse = (status, data = {}) => ({
  status, ok: status >= 200 && status < 300,
  json: async () => data
});
const projectFiles = [
  { path: 'index.html', text: '<!doctype html><html lang="es"><head><meta name="viewport" content="width=device-width"><title>Demo</title><link href="site.css"></head><body><img src="logo.png" alt="Logo"><script type="module" src="app.js"></script></body></html>' },
  { path: 'site.css', text: 'body { color: #123; }' },
  { path: 'logo.png', text: 'image' },
  { path: 'app.js', text: 'console.log("ok")' }
];
const fixture = files => ({
  carpeta: 'demo', nombre: 'Demo', tipo: 'web', principal: 'index.html',
  archivos: files.map(file => ({ name: `demo/${file.path}`, text: file.text }))
});

T(MODULES.some(([name, path]) => name === 'labs' && path === './labs/labs.js'), 'Labs está registrado como módulo activo');
T(resolverReferencia('pages/index.html', '../assets/site.css') === 'assets/site.css', 'diagnóstico resuelve referencias relativas');
T(resolverReferencia('index.html', '../../outside.css') === '', 'diagnóstico detecta escape de la raíz');
T(resolverReferencia('index.html', '/') === 'index.html' && resolverReferencia('index.html', './') === 'index.html', 'diagnóstico permite enlaces a la raíz del sitio');
T(analizarProyecto(null).counts.error === 1 && !analizarProyecto(null).publishable, 'diagnóstico devuelve un resultado consistente para proyectos inválidos');
const valid = analizarProyecto(fixture(projectFiles));
T(valid.publishable && valid.counts.error === 0 && valid.files.length === 4, 'proyecto web bien formado queda publicable');
const missing = analizarProyecto(fixture([{ ...projectFiles[0], text: projectFiles[0].text.replace('site.css', 'missing.css') }, ...projectFiles.slice(1)]));
T(missing.issues.some(issue => issue.code === 'missing-reference' && issue.path === 'index.html'), 'detecta referencias locales inexistentes');
const secret = analizarProyecto(fixture([...projectFiles, { path: '.env', text: 'PRIVATE=value' }]));
T(!secret.publishable && secret.issues.some(issue => issue.code === 'possible-secret'), 'bloquea archivos secretos');
const traversal = analizarProyecto({ ...fixture(projectFiles), archivos: [...fixture(projectFiles).archivos, { name: 'demo/../outside.html', text: 'no' }] });
T(!traversal.publishable && traversal.issues.some(issue => issue.code === 'unsafe-path'), 'rechaza archivos fuera de la carpeta');
const duplicate = analizarProyecto(fixture([...projectFiles, { path: 'APP.js', text: 'duplicate' }]));
T(!duplicate.publishable && duplicate.issues.some(issue => issue.code === 'duplicate-path'), 'detecta colisiones de rutas sin distinguir mayúsculas');
const noEntry = analizarProyecto(fixture(projectFiles.filter(file => file.path !== 'index.html')));
T(!noEntry.publishable && noEntry.issues.some(issue => issue.code === 'missing-entry'), 'bloquea proyectos sin index.html raíz');
const overLimit = analizarProyecto(fixture(projectFiles), { maxBytes: 2 });
T(!overLimit.publishable && overLimit.issues.some(issue => issue.code === 'project-too-large'), 'aplica el límite de tamaño');

const created = await createNetlifySite({ token: '  netlify-test  ', name: 'Demo Site' }, async (url, options) => {
  T(url.endsWith('/sites') && options.method === 'POST', 'Netlify crea sitios en el endpoint esperado');
  T(options.headers.Authorization === 'Bearer netlify-test' && options.credentials === 'omit' && options.redirect === 'error', 'Netlify limpia tokens y evita credenciales y redirecciones automáticas');
  T(JSON.parse(options.body).name === 'demo-site', 'Netlify normaliza el nombre del sitio');
  return makeResponse(201, { id: 'site-1234', ssl_url: 'https://demo.netlify.app' });
});
T(created.id === 'site-1234' && created.url === 'https://demo.netlify.app', 'Netlify devuelve Site ID y URL');

const indexHash = [...new Uint8Array(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(projectFiles[0].text)))]
  .map(byte => byte.toString(16).padStart(2, '0')).join('');
const netlifyCalls = [];
const duplicateFiles = [...projectFiles, { path: 'copy.html', text: projectFiles[0].text }];
const duplicateHash = indexHash;
const netlifyResult = await deployNetlify({ token: ' netlify-test ', siteId: 'site-1234', files: duplicateFiles }, async (url, options) => {
  netlifyCalls.push({ url, options });
  if (url.endsWith('/sites/site-1234/deploys')) return makeResponse(200, { id: 'deploy-1', state: 'building', required: [duplicateHash] });
  if (/\/files\/(?:index\.html|copy\.html)$/.test(url)) return makeResponse(200);
  if (url.endsWith('/deploys/deploy-1')) return makeResponse(200, { id: 'deploy-1', state: 'ready', ssl_url: 'https://demo.netlify.app' });
  throw new Error(`Unexpected Netlify endpoint ${url}`);
}, async () => {});
T(netlifyResult.ready && netlifyResult.url === 'https://demo.netlify.app', 'Netlify confirma estado ready y URL pública');
T(netlifyCalls.length === 4 && netlifyCalls[0].options.headers.Authorization === 'Bearer netlify-test', 'Netlify registra hashes, sube todos los archivos requeridos y consulta el estado');
T(netlifyCalls[1].options.headers.Authorization === 'Bearer netlify-test', 'la carga binaria también recorta el token antes de enviarlo');
T(netlifyCalls.some(call => call.url.endsWith('/files/index.html')) && netlifyCalls.some(call => call.url.endsWith('/files/copy.html')), 'Netlify sube ambas rutas cuando archivos distintos comparten contenido');

const githubCalls = [];
const githubResult = await deployGitHubPages({ token: 'github-test', owner: 'demo-owner', repo: 'demo-site', files: projectFiles }, async (url, options) => {
  githubCalls.push({ url, options });
  if (url.endsWith('/repos/demo-owner/demo-site')) return makeResponse(200, { html_url: 'https://github.com/demo-owner/demo-site', permissions: { push: true } });
  if (url.endsWith('/git/ref/heads/gh-pages') || (url.endsWith('/pages') && options.method === 'GET')) return makeResponse(404, { message: 'Not Found' });
  if (url.endsWith('/git/trees')) return makeResponse(201, { sha: 'tree-1' });
  if (url.endsWith('/git/commits')) return makeResponse(201, { sha: 'commit-1' });
  if (url.endsWith('/git/refs')) return makeResponse(201, { ref: 'refs/heads/gh-pages' });
  if (url.endsWith('/pages') && options.method === 'POST') return makeResponse(201, { html_url: 'https://demo-owner.github.io/demo-site/' });
  throw new Error(`Unexpected GitHub endpoint ${url}`);
});
T(githubResult.branch === 'gh-pages' && githubResult.commit === 'commit-1', 'GitHub Pages crea la rama dedicada');
T(githubResult.url === 'https://demo-owner.github.io/demo-site/', 'GitHub Pages devuelve la URL pública esperada');
T(githubCalls.some(call => call.url.endsWith('/git/trees') && JSON.parse(call.options.body).tree.length === projectFiles.length), 'GitHub Pages carga el árbol completo de archivos');
T(githubCalls.some(call => call.url.endsWith('/git/refs') && JSON.parse(call.options.body).ref === 'refs/heads/gh-pages'), 'GitHub Pages crea la referencia de la rama');
T(githubCalls.every(call => call.options.credentials === 'omit' && call.options.redirect === 'error'), 'GitHub rechaza credenciales automáticas y redirecciones');

const existingCalls = [];
const existingResult = await deployGitHubPages({ token: 'github-test', owner: 'demo-owner', repo: 'demo-site', files: projectFiles }, async (url, options) => {
  existingCalls.push({ url, options });
  if (url.endsWith('/repos/demo-owner/demo-site')) return makeResponse(200, { html_url: 'https://github.com/demo-owner/demo-site', permissions: { push: true } });
  if (url.endsWith('/git/ref/heads/gh-pages')) return makeResponse(200, { object: { sha: 'old-commit' } });
  if (url.endsWith('/pages')) return makeResponse(200, { build_type: 'workflow', source: { branch: 'main', path: '/' } });
  if (url.endsWith('/git/trees')) return makeResponse(201, { sha: 'new-tree' });
  if (url.endsWith('/git/commits')) return makeResponse(201, { sha: 'new-commit' });
  if (url.endsWith('/git/refs/heads/gh-pages')) return makeResponse(200, { ref: 'refs/heads/gh-pages' });
  throw new Error(`Unexpected GitHub endpoint ${url}`);
});
const updateRef = existingCalls.find(call => call.url.endsWith('/git/refs/heads/gh-pages'));
const updateCommit = existingCalls.find(call => call.url.endsWith('/git/commits'));
T(updateRef?.options.method === 'PATCH' && JSON.parse(updateRef.options.body).force === false, 'GitHub Pages actualiza la rama existente sin forzar ni sobrescribir una carrera');
T(JSON.parse(updateCommit.options.body).parents[0] === 'old-commit', 'el nuevo commit conserva el historial de gh-pages existente');
T(existingResult.pageError?.key?.includes('GitHub Pages está configurado con GitHub Actions') && !existingCalls.some(call => call.url.endsWith('/pages') && call.options.method !== 'GET'), 'no altera la configuración de Pages administrada por Actions');

const engine = engineModule.init({ use: name => ({ archivos: {}, creador: {} })[name] });
T(engine.has('labs') && typeof engine.api('labs').publishGitHubPages === 'function', 'Engine registra la API de Labs');

let rejected = false;
try { await deployNetlify({ token: 'x', siteId: 'site-1234', files: [{ path: '../escape', text: 'x' }] }, async () => { throw new Error('must not fetch'); }); }
catch { rejected = true; }
T(rejected, 'los clientes de publicación rechazan rutas no seguras antes de llamar a la red');
rejected = false;
try { await deployNetlify({ token: 'x', siteId: 'site-1234', files: [...projectFiles, { path: 'Index.html', text: 'duplicate' }] }, async () => { throw new Error('must not fetch'); }); }
catch { rejected = true; }
T(rejected, 'el publicador también rechaza rutas duplicadas sin distinguir mayúsculas');
const locales = Object.keys(translations);
const keys = Object.keys(translations.en).sort().join('|');
T(locales.length === 7 && locales.every(locale => Object.keys(translations[locale]).sort().join('|') === keys), 'las traducciones de Labs cubren las mismas claves en los siete idiomas');
T(locales.every(locale => Object.values(translations[locale]).every(value => typeof value === 'string' && value.trim())), 'ningún idioma de Labs tiene traducciones vacías');
const expectedLabKeys = [
  'La publicación se bloquea si el diagnóstico detecta errores o posibles secretos.',
  'No se encontró el archivo local referenciado.',
  'El token de {provider} no es válido o ha caducado.',
  'Analiza el informe de NoduStudio Labs, prioriza los problemas y explica cómo corregirlos. No modifiques ni publiques el proyecto.'
];
T(expectedLabKeys.every(key => Object.hasOwn(translations.en, key)), 'las vistas, diagnósticos y errores del proveedor están traducidos');
const auditSource = await readFile(new URL('../auditar.mjs', import.meta.url), 'utf8');
T(auditSource.includes("i18n/labs.js"), 'el auditor incluye las traducciones del módulo Labs');

console.log(`Labs: ${ok} comprobaciones.`);

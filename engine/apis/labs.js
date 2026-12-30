import { createNetlifySite, deployGitHubPages, deployNetlify } from '../../labs/publishers.js';

const MAX_PROJECT_FILES = 500;
const MAX_PROJECT_BYTES = 8 * 1024 * 1024;
const META_FILE = '.nodustudio.json';
const SECRET_PATH = /(?:^|\/)(?:\.env(?:\..*)?|\.npmrc|credentials\.json|id_(?:rsa|ed25519)|[^/]+\.(?:pem|key|p12|pfx))$/i;
const SECRET_VALUE = /(?:-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|github_pat_[A-Za-z0-9_]{20,}|gh[pousr]_[A-Za-z0-9_]{20,}|nfp_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|Bearer\s+[A-Za-z0-9._-]{24,}|sk-[A-Za-z0-9_-]{24,})/;

function linea(text, index) {
  return text.slice(0, index).split('\n').length;
}

function rutaRelativa(path, root) {
  const prefix = `${root}/`;
  if (typeof path !== 'string' || !path.startsWith(prefix)) return null;
  const relative = path.slice(prefix.length).replace(/\\/g, '/');
  if (!relative || relative.startsWith('/') || relative.split('/').some(part => !part || part === '.' || part === '..')) return null;
  return relative;
}

function referenciaLocal(reference) {
  const value = String(reference || '').trim();
  if (!value || /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(value)) return null;
  let path;
  try { path = decodeURIComponent(value.split(/[?#]/, 1)[0]).replace(/\\/g, '/'); }
  catch { return ''; }
  return path;
}

function resolverReferencia(origen, reference) {
  const path = referenciaLocal(reference);
  if (path === null) return null;
  if (!path) return '';
  if (path === '/') return 'index.html';
  const parts = path.startsWith('/') ? [] : origen.split('/').slice(0, -1);
  for (const part of path.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') {
      if (!parts.length) return '';
      parts.pop();
    } else parts.push(part);
  }
  const resolved = parts.join('/');
  return path.endsWith('/') ? resolved ? `${resolved}/` : 'index.html' : resolved;
}

function analizarProyecto(project, { maxBytes = MAX_PROJECT_BYTES, maxFiles = MAX_PROJECT_FILES } = {}) {
  const issues = [], files = [], paths = new Map();
  const add = (severity, code, path = '', lineNumber = 1) => {
    issues.push({ severity, code, path, line: lineNumber });
  };
  if (!project || typeof project.carpeta !== 'string' || !Array.isArray(project.archivos)) {
    return {
      project: null, files,
      issues: [{ severity: 'error', code: 'invalid-project', path: '', line: 1 }],
      totalBytes: 0, counts: { error: 1, warning: 0 }, publishable: false
    };
  }

  for (const document of project.archivos) {
    if (!document || document.deleted || typeof document.text !== 'string') continue;
    const path = rutaRelativa(document.name, project.carpeta);
    if (!path || path === META_FILE) {
      if (path !== META_FILE) add('error', 'unsafe-path', String(document.name || ''), 1);
      continue;
    }
    if (paths.has(path.toLowerCase())) add('error', 'duplicate-path', path, 1);
    paths.set(path.toLowerCase(), path);
    const size = new TextEncoder().encode(document.text).length;
    files.push({ path, text: document.text, size });
  }

  const totalBytes = files.reduce((total, file) => total + file.size, 0);
  if (!files.length) add('error', 'empty-project');
  if (files.length > maxFiles) add('error', 'too-many-files');
  if (totalBytes > maxBytes) add('error', 'project-too-large');
  for (const file of files) {
    if (SECRET_PATH.test(file.path) || SECRET_VALUE.test(file.text)) add('error', 'possible-secret', file.path, 1);
  }

  const fileMap = new Map(files.map(file => [file.path, file]));
  const lowerMap = new Map(files.map(file => [file.path.toLowerCase(), file.path]));
  const entry = fileMap.get('index.html');
  if (!entry) add('error', 'missing-entry', 'index.html', 1);

  const checkReference = (file, reference, index) => {
    const target = resolverReferencia(file.path, reference);
    if (target === null) return;
    if (!target) { add('error', 'unsafe-reference', file.path, linea(file.text, index)); return; }
    const exists = fileMap.has(target) || (target.endsWith('/') && fileMap.has(`${target}index.html`));
    if (!exists) {
      const actual = lowerMap.get(target.toLowerCase());
      add('error', actual ? 'case-mismatch' : 'missing-reference', file.path, linea(file.text, index));
    }
  };

  for (const file of files) {
    if (/\.html?$/i.test(file.path)) {
      if (!/<title(?:\s[^>]*)?>[\s\S]*?<\/title\s*>/i.test(file.text)) add('warning', 'missing-title', file.path, 1);
      if (!/<meta\b[^>]*name\s*=\s*["']viewport["']/i.test(file.text)) add('warning', 'missing-viewport', file.path, 1);
      if (!/<html\b[^>]*\blang\s*=/i.test(file.text)) add('warning', 'missing-language', file.path, 1);
      const images = /<img\b[^>]*>/gi;
      for (const match of file.text.matchAll(images)) {
        if (!/\balt\s*=/i.test(match[0])) add('warning', 'image-alt', file.path, linea(file.text, match.index));
      }
      const refs = /\b(?:src|href|poster)\s*=\s*(["'])(.*?)\1/gi;
      for (const match of file.text.matchAll(refs)) checkReference(file, match[2], match.index);
    }
    if (/\.css$/i.test(file.path)) {
      const refs = /url\(\s*(?:(["'])(.*?)\1|([^)]*?))\s*\)/gi;
      for (const match of file.text.matchAll(refs)) checkReference(file, match[2] ?? match[3], match.index);
    }
    if (/\.(?:m?js|ts)$/i.test(file.path)) {
      const refs = /(?:\bfrom\s*|\bimport\s*\(\s*)["']([^"']+)["']/g;
      for (const match of file.text.matchAll(refs)) {
        if (!match[1].startsWith('.')) continue;
        const target = resolverReferencia(file.path, match[1]);
        if (!target) { add('error', 'unsafe-reference', file.path, linea(file.text, match.index)); continue; }
        const possible = [target, `${target}.js`, `${target}.mjs`, `${target}.json`, `${target}/index.js`];
        if (!possible.some(path => fileMap.has(path))) add('error', 'missing-reference', file.path, linea(file.text, match.index));
      }
    }
  }

  const counts = issues.reduce((result, issue) => { result[issue.severity]++; return result; }, { error: 0, warning: 0 });
  return {
    project: { id: project.carpeta, name: String(project.nombre || project.carpeta), principal: String(project.principal || 'index.html') },
    files,
    issues,
    totalBytes,
    counts,
    publishable: counts.error === 0 && !!entry && files.length <= maxFiles && totalBytes <= maxBytes
  };
}

export { MAX_PROJECT_BYTES, MAX_PROJECT_FILES, analizarProyecto, resolverReferencia };

export default {
  init(app) {
    const archivos = app.use('archivos');
    const creador = app.use('creador');
    async function projects() {
      return (await creador.proyectos())
        .filter(project => project.tipo === 'web')
        .map(({ carpeta, nombre, principal, principalId, archivos: projectFiles }) => ({
          id: carpeta, name: nombre, principal, principalId, files: projectFiles.length
        }));
    }
    async function inspect(projectId) {
      const project = (await creador.proyectos()).find(item => item.carpeta === projectId && item.tipo === 'web');
      if (!project) throw new Error('El proyecto web seleccionado ya no existe.');
      const files = (await archivos.lista()).filter(file => !file.deleted && file.name.startsWith(`${project.carpeta}/`));
      return analizarProyecto({ ...project, archivos: files });
    }
    async function publishNetlify({ projectId, token, siteId, onProgress } = {}) {
      const report = await inspect(projectId);
      if (!report.publishable) throw new Error('Corrige los errores del diagnóstico antes de publicar.');
      return deployNetlify({ token, siteId, files: report.files, onProgress });
    }
    async function publishGitHubPages({ projectId, token, owner, repo, onProgress } = {}) {
      const report = await inspect(projectId);
      if (!report.publishable) throw new Error('Corrige los errores del diagnóstico antes de publicar.');
      return deployGitHubPages({ token, owner, repo, files: report.files, onProgress });
    }
    return { projects, inspect, createNetlifySite, publishNetlify, publishGitHubPages };
  }
};


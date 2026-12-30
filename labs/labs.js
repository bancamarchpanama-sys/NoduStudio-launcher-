import { esc } from '../main.js';
import { LABS_VERSION } from './metadata.js';

const ISSUE_LABELS = {
  'invalid-project': 'El proyecto no tiene una estructura válida.',
  'unsafe-path': 'La ruta sale de la carpeta del proyecto o no es válida.',
  'duplicate-path': 'Hay rutas duplicadas que solo cambian en mayúsculas o minúsculas.',
  'empty-project': 'El proyecto no contiene archivos publicables.',
  'too-many-files': 'El proyecto supera el máximo de 500 archivos.',
  'project-too-large': 'El proyecto supera el límite de 8 MB.',
  'possible-secret': 'Posible credencial o archivo secreto. Quita el secreto antes de publicar.',
  'missing-entry': 'Falta index.html en la raíz del proyecto.',
  'unsafe-reference': 'Una referencia local usa una ruta no segura.',
  'case-mismatch': 'La referencia existe, pero no coincide en mayúsculas y minúsculas.',
  'missing-reference': 'No se encontró el archivo local referenciado.',
  'missing-title': 'La página no tiene un elemento title.',
  'missing-viewport': 'La página no declara el meta viewport.',
  'missing-language': 'El elemento html no declara el idioma.',
  'image-alt': 'Una imagen no declara el atributo alt.',
  'missing-anchor': 'El fragmento no existe en la página enlazada.',
  'duplicate-id': 'El id aparece más de una vez.',
  'unlabeled-control': 'Control de formulario sin etiqueta accesible.',
  'unreachable-page': 'Página no alcanzable desde index.html.',
  'check-file-missing': 'El archivo de la comprobación guardada ya no existe.',
  'check-required-text': 'Falta el texto requerido por la comprobación guardada.',
  'check-forbidden-text': 'La comprobación encontró texto que debía estar ausente.'
};

function issueMarkup(issue, t) {
  const label = issue.checkName
    ? `${issue.checkName}: ${t(ISSUE_LABELS[issue.code] || 'No se pudo analizar este elemento.')}`
    : issue.message || t(ISSUE_LABELS[issue.code] || 'No se pudo analizar este elemento.');
  return `<li class="labs-issue is-${issue.severity}"><span class="labs-issue-state">${esc(t(issue.severity === 'error' ? 'Error' : 'Aviso'))}</span><div><b>${esc(label)}</b><small>${issue.path ? `${esc(issue.path)} · ` : ''}${esc(t('Línea'))} ${issue.line}</small></div></li>`;
}

function injectResponsiveProbe(text) {
  const probe = `<script>(function(){var last='';function check(){try{var d=document.documentElement,v=window.innerWidth,w=d.scrollWidth;var result={viewport:v,document:w,overflow:w>v+1};var key=JSON.stringify(result);if(key!==last){last=key;console.info('NODUSTUDIO_LABS_RESPONSIVE '+key)}}catch(e){console.warn('NODUSTUDIO_LABS_RESPONSIVE_ERROR')}}window.addEventListener('load',function(){setTimeout(check,100)},{once:true});window.addEventListener('resize',function(){setTimeout(check,150)});setTimeout(check,500)})();</script>`;
  return `${String(text || '')}\n${probe}`;
}

function bytesLabel(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

function publishLink(container, message, url, t) {
  container.replaceChildren();
  const text = document.createElement('span');
  text.textContent = localize(message, t);
  container.append(text);
  if (!url) return;
  try {
    const target = new URL(url);
    if (target.protocol !== 'https:') return;
    const link = document.createElement('a');
    link.href = target.href;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = target.href;
    container.append(document.createTextNode(' '), link);
  } catch {
    const item = document.createElement('li');
    item.textContent = t('El navegador no pudo medir esta vista.');
    item.classList.add('is-warning');
    $('[data-labs-live]').append(item);
  }
}

function localize(message, t) {
  const key = typeof message === 'string' ? message : message?.key;
  const params = typeof message === 'object' ? message.params || {} : {};
  return Object.entries(params).reduce((result, [name, value]) => result.replaceAll(`{${name}}`, typeof value === 'object' ? localize(value, t) : String(value)), t(key || 'No se pudo completar la publicación.'));
}

export default {
  name: 'labs',
  deps: ['engine', 'ejecutar', 'ia'],
  init(app) {
    const t = key => app.use('idiomas').T(key);
    const labsApi = app.use('engine').api('labs');

    async function pantalla(el, ctx = {}) {
      let projects;
      try { projects = await labsApi.projects(); }
      catch (error) {
        el.innerHTML = `<main class="labs-page"><h1>NoduStudio Labs</h1><p role="alert">${esc(t(error?.message || 'No se pudieron cargar los proyectos web.'))}</p><a class="btn btn-ghost" href="#/launcher">${esc(t('Volver al Launcher'))}</a></main>`;
        return;
      }
      const requested = ctx.q?.project || '';
      let selectedId = projects.some(project => project.id === requested) ? requested : projects[0]?.id || '';
      let report = null, runner = null, previewDocs = [], previewObserver = null;
      el.innerHTML = `<main class="labs-page">
        <header class="labs-head"><div><p class="labs-kicker">NODUSTUDIO LABS · ${esc(LABS_VERSION)}</p><h1>NoduStudio Labs</h1><p>${esc(t('Revisa, prueba y publica proyectos web con controles antes de subir archivos.'))}</p></div><a class="btn btn-ghost" href="#/launcher">${esc(t('Volver al Launcher'))}</a></header>
        <aside class="labs-safety"><b>${esc(t('Publicación explícita y credenciales temporales'))}</b><p>${esc(t('La publicación puede hacer públicos todos los archivos del proyecto. Los tokens solo se usan durante la acción, no se guardan y no se envían a NoduStudio. Nunca incluyas secretos ni datos privados en un sitio público.'))}</p><p>${esc(t('El análisis es estático: no ejecuta compiladores ni verifica servicios de backend; las comprobaciones de accesibilidad son básicas.'))}</p></aside>
        <section class="labs-project-card">
          <label class="labs-project-select">${esc(t('Proyecto web'))}<select class="campo" data-labs-project ${projects.length ? '' : 'disabled'}>${projects.length ? projects.map(project => `<option value="${esc(project.id)}" ${project.id === selectedId ? 'selected' : ''}>${esc(project.name)} · ${project.files} ${esc(t('archivos'))}</option>`).join('') : `<option value="">${esc(t('No hay proyectos web. Crea uno desde NoduStudio IDE.'))}</option>`}</select></label>
          <div class="labs-actions"><button class="btn btn-primario" type="button" data-labs-audit ${projects.length ? '' : 'disabled'}>${esc(t('Analizar proyecto'))}</button><button class="btn" type="button" data-labs-preview ${projects.length ? '' : 'disabled'}>${esc(t('Abrir vista previa'))}</button><button class="btn" type="button" data-labs-ai disabled>${esc(t('Revisar informe con NoduStudio AI'))}</button></div><p class="labs-disclosure">${esc(t('Al abrir NoduStudio AI se comparte solo el nombre del proyecto y este informe (errores y avisos), no el código fuente. La consulta no se envía hasta que la revises y la envíes desde AI.'))}</p>
          <p class="labs-status" data-labs-status role="status" aria-live="polite">${esc(t('Analiza el proyecto para ver los resultados y habilitar la publicación.'))}</p>
        </section>
        <section class="labs-project-card labs-checks" aria-labelledby="labs-checks-title"><div class="labs-section-head"><div><p class="labs-kicker">${esc(t('REVISIÓN ESTÁTICA'))}</p><h2 id="labs-checks-title">${esc(t('Pruebas guardadas del proyecto'))}</h2></div></div><p class="labs-disclosure">${esc(t('Las comprobaciones guardadas son literales: buscan texto en archivos y no ejecutan código.'))}</p><form class="labs-check-form" data-labs-check-form><label>${esc(t('Nombre de la comprobación'))}<input class="campo" name="name" maxlength="80" required></label><label>${esc(t('Archivo'))}<select class="campo" name="path" data-labs-check-path required><option value="">${esc(t('Analiza el proyecto para ver los resultados y habilitar la publicación.'))}</option></select></label><label>${esc(t('Debe contener (opcional)'))}<input class="campo" name="mustContain" maxlength="200"></label><label>${esc(t('No debe contener (opcional)'))}<input class="campo" name="mustNotContain" maxlength="200"></label><button class="btn" type="submit" data-labs-check-save>${esc(t('Guardar comprobación'))}</button></form><ul class="labs-history-list" data-labs-check-list><li>${esc(t('No hay comprobaciones guardadas.'))}</li></ul></section>
        <section class="labs-report" data-labs-report hidden aria-labelledby="labs-report-title"><div class="labs-section-head"><div><p class="labs-kicker">${esc(t('REVISIÓN ESTÁTICA'))}</p><h2 id="labs-report-title">${esc(t('Informe del proyecto'))}</h2></div><span class="labs-counts" data-labs-counts></span></div><p class="labs-pages" data-labs-pages></p><ul class="labs-issues" data-labs-issues></ul></section>
        <section class="labs-preview" data-labs-preview-panel hidden aria-labelledby="labs-preview-title"><div class="labs-section-head"><div><p class="labs-kicker">${esc(t('PRUEBA AISLADA'))}</p><h2 id="labs-preview-title">${esc(t('Vista adaptable'))}</h2></div><div class="labs-viewports"><button class="btn" type="button" data-labs-width="375" aria-pressed="true">${esc(t('Móvil'))}</button><button class="btn" type="button" data-labs-width="768" aria-pressed="false">${esc(t('Tablet'))}</button><button class="btn" type="button" data-labs-width="100%" aria-pressed="false">${esc(t('Escritorio'))}</button></div></div><p class="labs-live-title">${esc(t('Prueba en vivo'))}</p><ul class="labs-live-results" data-labs-live role="log" aria-live="polite"><li>${esc(t('Medición pendiente; cambia de tamaño para probar overflow.'))}</li></ul><div class="labs-preview-frame" data-labs-runner></div></section>
        <section class="labs-publish" aria-labelledby="labs-publish-title"><div class="labs-section-head"><div><p class="labs-kicker">${esc(t('PUBLICACIÓN'))}</p><h2 id="labs-publish-title">${esc(t('Desplegar sitio web'))}</h2></div><p>${esc(t('La publicación se bloquea si el diagnóstico detecta errores o posibles secretos.'))}</p></div>
          <div class="labs-publish-grid">
            <article class="labs-provider"><h3>Netlify</h3><p>${esc(t('Usa un Personal access token de Netlify. Puedes crear un sitio aquí o publicar en un Site ID existente.'))}</p><label>${esc(t('Nombre del sitio nuevo'))}<input class="campo" data-netlify-name maxlength="50" autocomplete="off"></label><label>${esc(t('Site ID de Netlify'))}<input class="campo" data-netlify-site maxlength="80" autocomplete="off" spellcheck="false"></label><label>${esc(t('Token de Netlify'))}<input class="campo" data-netlify-token type="password" autocomplete="new-password" autocapitalize="off" spellcheck="false"></label><div class="labs-provider-actions"><button class="btn" type="button" data-netlify-create>${esc(t('Crear sitio'))}</button><button class="btn btn-primario" type="button" data-netlify-publish disabled>${esc(t('Publicar en Netlify'))}</button></div><p class="labs-provider-status" data-netlify-status role="status"></p></article>
            <article class="labs-provider"><h3>GitHub Pages</h3><p>${esc(t('El token necesita acceso de escritura al repositorio y permiso para configurar Pages. Se publicará una rama gh-pages dedicada.'))}</p><p>${esc(t('GitHub Pages reemplazará el contenido de gh-pages. Si Pages usa GitHub Actions, Labs no cambiará esa configuración; el flujo podría requerir ajustes manuales.'))}</p><label>${esc(t('Propietario de GitHub'))}<input class="campo" data-github-owner maxlength="39" autocomplete="off" autocapitalize="off"></label><label>${esc(t('Repositorio'))}<input class="campo" data-github-repo maxlength="100" autocomplete="off" autocapitalize="off"></label><label>${esc(t('Token de GitHub'))}<input class="campo" data-github-token type="password" autocomplete="new-password" autocapitalize="off" spellcheck="false"></label><button class="btn btn-primario" type="button" data-github-publish disabled>${esc(t('Publicar en GitHub Pages'))}</button><p class="labs-provider-status" data-github-status role="status"></p></article>
          </div>
        </section>
        <section class="labs-history labs-project-card" aria-labelledby="labs-history-title"><div class="labs-section-head"><div><p class="labs-kicker">${esc(t('PUBLICACIÓN'))}</p><h2 id="labs-history-title">${esc(t('Historial de publicaciones'))}</h2></div></div><p class="labs-disclosure">${esc(t('La copia local permite volver a desplegar versiones recientes. Las credenciales se solicitan de nuevo y nunca se guardan.'))}</p><ul class="labs-history-list" data-labs-history><li>${esc(t('No hay publicaciones guardadas en este dispositivo.'))}</li></ul></section>
      </main>`;

      const $ = selector => el.querySelector(selector);
      const status = $('[data-labs-status]');
      const select = $('[data-labs-project]');
      const reportPanel = $('[data-labs-report]');
      const auditButton = $('[data-labs-audit]');
      const previewButton = $('[data-labs-preview]');
      const aiButton = $('[data-labs-ai]');
      const previewPanel = $('[data-labs-preview-panel]');
      const netlifyToken = $('[data-netlify-token]');
      const githubToken = $('[data-github-token]');
      const providerStatus = (name, message, url = '') => publishLink($(`[data-${name}-status]`), message, url, t);
      const setBusy = (button, busy, message = '') => { button.disabled = busy; if (message) status.textContent = t(message); };
      const getProject = () => projects.find(project => project.id === selectedId);

      const showReport = result => {
        report = result;
        reportPanel.hidden = false;
        $('[data-labs-counts]').textContent = `${result.counts.error} ${t('errores')} · ${result.counts.warning} ${t('avisos')} · ${result.files.length} ${t('archivos')}`;
        $('[data-labs-pages]').textContent = `${t('Páginas')}: ${result.pages?.length || 0}`;
        $('[data-labs-issues]').innerHTML = result.issues.length
          ? result.issues.map(issue => issueMarkup(issue, t)).join('')
          : `<li class="labs-issue is-ok">${esc(t('No se encontraron problemas en las comprobaciones disponibles.'))}</li>`;
        aiButton.disabled = false;
        $('[data-netlify-publish]').disabled = !result.publishable;
        $('[data-github-publish]').disabled = !result.publishable;
        status.textContent = t(result.publishable ? 'No hay errores bloqueantes. Revisa los avisos antes de publicar.' : 'Corrige los errores antes de publicar.');
        updateCheckForm(result);
      };

      const renderChecks = async () => {
        const list = $('[data-labs-check-list]');
        try {
          const checks = await labsApi.listChecks(selectedId);
          list.innerHTML = checks.length ? checks.map(check => `<li><span><b>${esc(check.name)}</b><small>${esc(check.path)}</small></span><button class="btn" type="button" data-labs-check-delete="${esc(check.id)}">${esc(t('Eliminar'))}</button></li>`).join('') : `<li>${esc(t('No hay comprobaciones guardadas.'))}</li>`;
        } catch (error) { list.innerHTML = `<li role="alert">${esc(error.message || t('No se pudo analizar el proyecto.'))}</li>`; }
      };

      const updateCheckForm = result => {
        $('[data-labs-check-path]').innerHTML = result.files.map(file => `<option value="${esc(file.path)}">${esc(file.path)}</option>`).join('');
        renderChecks();
      };

      const refreshHistory = async (projectId = selectedId) => {
        const list = $('[data-labs-history]');
        try {
          const history = await labsApi.deploymentHistory(projectId);
          list.innerHTML = history.length ? history.map(item => {
            const provider = item.provider === 'netlify' ? 'Netlify' : 'GitHub Pages';
            const destination = item.provider === 'netlify' ? item.destination.siteId : `${item.destination.owner}/${item.destination.repo}`;
            const date = Number.isFinite(Date.parse(item.createdAt)) ? new Date(item.createdAt).toLocaleString() : '';
            return `<li><span><b>${esc(provider)} · ${esc(destination)}</b><small>${esc(date)}</small></span><button class="btn" type="button" data-labs-restore="${esc(item.id)}" ${item.snapshotAvailable ? '' : 'disabled'}>${esc(t('Redesplegar esta versión'))}</button></li>`;
          }).join('') : `<li>${esc(t('No hay publicaciones guardadas en este dispositivo.'))}</li>`;
        } catch (error) { list.innerHTML = `<li role="alert">${esc(error.message || t('No se pudo analizar el proyecto.'))}</li>`; }
      };

      const runAudit = async () => {
        if (!selectedId) return;
        setBusy(auditButton, true, 'Analizando proyecto…');
        report = null;
        reportPanel.hidden = true;
        $('[data-netlify-publish]').disabled = true;
        $('[data-github-publish]').disabled = true;
        aiButton.disabled = true;
        try { showReport(await labsApi.inspect(selectedId)); }
        catch (error) { status.textContent = t(error.message || 'No se pudo analizar el proyecto.'); }
        finally { auditButton.disabled = false; }
      };

      const openPreview = async () => {
        if (!selectedId) return;
        setBusy(previewButton, true, 'Preparando vista previa…');
        try {
          showReport(await labsApi.inspect(selectedId));
          const project = getProject();
          const entry = report.files.find(file => file.path === project?.principal) ||
            report.files.find(file => file.path === 'index.html');
          if (!entry || !/\.html?$/i.test(entry.path)) throw new Error(t('No se encontró una página HTML para abrir la vista previa.'));
          previewDocs = report.files.map(file => ({ name: `${selectedId}/${file.path}`, text: /\.html?$/i.test(file.path) ? injectResponsiveProbe(file.text) : file.text }));
          const doc = previewDocs.find(file => file.name === `${selectedId}/${entry.path}`);
          previewPanel.hidden = false;
          $('[data-labs-live]').innerHTML = `<li>${esc(t('Medición pendiente; cambia de tamaño para probar overflow.'))}</li>`;
          const runnerEl = $('[data-labs-runner]');
          previewObserver?.disconnect();
          runner?.destroy();
          runner = app.use('ejecutar').montar(runnerEl);
          await runner.run(doc, previewDocs);
          const previewFrame = runnerEl.querySelector('iframe');
          if (previewFrame) { previewFrame.style.width = '375px'; previewFrame.style.maxWidth = '100%'; }
          const consoleEl = runnerEl.querySelector('.cons');
          if (consoleEl) {
            const seen = new Set();
            const collect = () => {
              for (const line of consoleEl.children) {
                const text = line.textContent || '';
                if (text.startsWith('NODUSTUDIO_LABS_RESPONSIVE ')) {
                  try {
                    const value = JSON.parse(text.slice('NODUSTUDIO_LABS_RESPONSIVE '.length));
                    const key = `${value.viewport}:${value.document}`;
                    if (seen.has(key)) continue;
                    if (!seen.size) $('[data-labs-live]').replaceChildren();
                    seen.add(key);
                    const item = document.createElement('li');
                    item.textContent = value.overflow
                      ? t('Desbordamiento horizontal detectado ({document}px / {viewport}px).').replace('{document}', value.document).replace('{viewport}', value.viewport)
                      : t('Sin desbordamiento horizontal ({viewport}px).').replace('{viewport}', value.viewport);
                    item.classList.toggle('is-warning', !!value.overflow);
                    $('[data-labs-live]').prepend(item);
                  } catch {}
                } else if (line.classList.contains('error') || line.classList.contains('warn')) {
                  const key = `${line.className}:${text}`;
                  if (seen.has(key)) continue;
                  seen.add(key);
                  const item = document.createElement('li');
                  item.textContent = text.slice(0, 300);
                  item.classList.add('is-warning');
                  $('[data-labs-live]').append(item);
                }
              }
            };
            previewObserver = new MutationObserver(collect);
            previewObserver.observe(consoleEl, { childList: true, subtree: true });
            collect();
          }
          status.textContent = t('Vista previa aislada lista. Los enlaces y la red siguen protegidos por el entorno del IDE.');
        } catch (error) { status.textContent = t(error.message || 'No se pudo abrir la vista previa.'); }
        finally { previewButton.disabled = false; }
      };

      const auditContext = () => {
        if (!report) return null;
        const issues = report.issues.map(issue => `${issue.severity.toUpperCase()} ${issue.path}${issue.path ? ':' + issue.line : ''}: ${issue.checkName ? `${issue.checkName}: ` : ''}${t(ISSUE_LABELS[issue.code] || 'No se pudo analizar este elemento.')}`);
        return {
          nombre: `NoduStudio Labs · ${report.project.name}`,
          texto: [
            `Proyecto web: ${report.project.name}`,
            `Archivos: ${report.files.length}; errores: ${report.counts.error}; avisos: ${report.counts.warning}.`,
            ...issues
          ].join('\n').slice(0, 20_000)
        };
      };

      const confirmReview = (provider, destination, reviewed) => new Promise(resolve => {
        const warningCount = reviewed.counts.warning;
        const names = reviewed.files.map(file => `<li>${esc(file.path)} <small>${bytesLabel(file.size)}</small></li>`).join('');
        let closed = false;
        const sheet = app.use('ui').hoja({
          titulo: t('Revisar publicación'),
          alCerrar: () => { if (!closed) resolve(false); },
          html: `<div class="labs-review"><p><b>${esc(provider)}</b> · ${esc(t('Destino'))}: ${esc(destination)}</p><p>${reviewed.files.length} ${esc(t('archivos'))} · ${esc(t('Total'))}: ${bytesLabel(reviewed.totalBytes)}</p><details open><summary>${esc(t('Archivos que se publicarán'))}</summary><ul class="labs-review-files">${names}</ul></details><div class="labs-review-issues">${reviewed.issues.filter(issue => issue.severity === 'warning').map(issue => issueMarkup(issue, t)).join('')}</div><label><input type="checkbox" data-review-files> ${esc(t('Confirmo que he revisado los archivos y el destino.'))}</label><label><input type="checkbox" data-review-public> ${esc(t('Entiendo que el sitio será público y sustituirá el contenido del destino.'))}</label>${warningCount ? `<p>${esc(t('Revisar los avisos antes de continuar.'))} (${warningCount})</p><label><input type="checkbox" data-review-warnings> ${esc(t('Revisar los avisos antes de continuar.'))}</label>` : ''}<div class="labs-review-actions"><button class="btn btn-ghost" type="button" data-review-cancel>${esc(t('Cancelar'))}</button><button class="btn btn-primario" type="button" data-review-accept disabled>${esc(t('Publicar ahora'))}</button></div></div>`
        });
        const accept = sheet.el.querySelector('[data-review-accept]');
        const controls = [...sheet.el.querySelectorAll('input[type=checkbox]')];
        const update = () => { accept.disabled = !controls.every(input => input.checked); };
        controls.forEach(input => input.addEventListener('change', update));
        sheet.el.querySelector('[data-review-cancel]').addEventListener('click', () => sheet.cerrar());
        accept.addEventListener('click', () => { closed = true; resolve(true); sheet.cerrar(); });
      });

      const saveHistory = async (projectId, provider, destination, result, reviewed) => {
        try {
          await labsApi.recordDeployment({ projectId, provider, destination, result, files: reviewed.files });
          if (selectedId === projectId) await refreshHistory(projectId);
        } catch (error) {
          providerStatus(provider, { key: 'Publicación completada, pero no se pudo guardar su copia local: {error}', params: { error: error.message || '' } }, result.url);
        }
      };

      const restore = async deploymentId => {
        const item = (await labsApi.deploymentHistory(selectedId)).find(record => record.id === deploymentId);
        if (!item?.snapshotAvailable) return;
        const provider = item.provider === 'netlify' ? 'Netlify' : 'GitHub';
        const destination = item.provider === 'netlify' ? item.destination.siteId : `${item.destination.owner}/${item.destination.repo}`;
        const reviewed = await labsApi.reviewDeployment(selectedId, deploymentId);
        if (!reviewed.publishable) throw new Error(t('Corrige los errores antes de publicar.'));
        if (!(await confirmReview(provider, destination, reviewed))) return;
        const credentials = await app.use('ui').dialogo({
          titulo: t('Introduce token de {provider}').replace('{provider}', provider),
          campos: [{ id: 'token', label: t('Introduce token de {provider}').replace('{provider}', provider), tipo: 'password' }],
          ok: t('Publicar ahora')
        });
        if (!credentials?.token?.trim()) return;
        providerStatus(item.provider, item.provider === 'netlify' ? 'Publicando en Netlify…' : 'Publicando en GitHub Pages…');
        try {
          const result = await labsApi.restoreDeployment({
            projectId: selectedId, deploymentId, token: credentials.token, reviewed, reviewedDestination: item.destination,
            onProgress: (done, total) => providerStatus(item.provider, item.provider === 'netlify'
              ? `Subiendo archivos a Netlify: ${done}/${total}…`
              : `Preparando archivos para GitHub: ${done}/${total}…`)
          });
          providerStatus(item.provider, item.provider === 'netlify' ? 'Publicación de Netlify lista.' : 'Publicación enviada a GitHub Pages. Puede tardar unos minutos en estar disponible.', result.url);
          await refreshHistory();
        } catch (error) { providerStatus(item.provider, error?.key ? error : error.message || 'No se pudo completar la publicación.'); }
      };

      const createSite = async () => {
        const button = $('[data-netlify-create]');
        const token = netlifyToken.value.trim();
        button.disabled = true;
        providerStatus('netlify', 'Creando sitio de Netlify…');
        try {
          const result = await labsApi.createNetlifySite({ token, name: $('[data-netlify-name]').value || getProject()?.name });
          $('[data-netlify-site]').value = result.id;
          providerStatus('netlify', 'Sitio de Netlify creado. Conserva el Site ID para publicarlo después.', result.url);
        } catch (error) { providerStatus('netlify', error?.key ? error : error.message || 'No se pudo crear el sitio de Netlify.'); }
        finally { netlifyToken.value = ''; button.disabled = false; }
      };

      const publishNetlify = async () => {
        const button = $('[data-netlify-publish]');
        if (!report?.publishable || !selectedId) { providerStatus('netlify', 'Analiza y corrige el proyecto antes de publicar.'); return; }
        const projectId = selectedId;
        const token = netlifyToken.value.trim(), siteId = $('[data-netlify-site]').value.trim();
        button.disabled = true;
        try {
          const reviewed = await labsApi.inspect(projectId);
          if (selectedId !== projectId) return;
          showReport(reviewed);
          if (!reviewed.publishable) throw new Error(t('Corrige los errores antes de publicar.'));
          if (!(await confirmReview('Netlify', siteId || $('[data-netlify-name]').value.trim(), reviewed))) return;
          if (selectedId !== projectId) return;
          providerStatus('netlify', 'Publicando en Netlify…');
          const result = await labsApi.publishNetlify({
            projectId, token, siteId, reviewed,
            onProgress: (done, total) => providerStatus('netlify', `Subiendo archivos a Netlify: ${done}/${total}…`)
          });
          providerStatus('netlify', result.ready ? 'Publicación de Netlify lista.' : 'Netlify recibió la publicación y sigue procesándola.', result.url);
          await saveHistory(projectId, 'netlify', { siteId }, result, reviewed);
        } catch (error) { providerStatus('netlify', error?.key ? error : error.message || 'No se pudo publicar en Netlify.'); }
        finally { netlifyToken.value = ''; button.disabled = !report?.publishable; }
      };

      const publishGitHub = async () => {
        const button = $('[data-github-publish]');
        if (!report?.publishable || !selectedId) { providerStatus('github', 'Analiza y corrige el proyecto antes de publicar.'); return; }
        const projectId = selectedId;
        const token = githubToken.value.trim(), owner = $('[data-github-owner]').value.trim(), repo = $('[data-github-repo]').value.trim();
        button.disabled = true;
        try {
          const reviewed = await labsApi.inspect(projectId);
          if (selectedId !== projectId) return;
          showReport(reviewed);
          if (!reviewed.publishable) throw new Error(t('Corrige los errores antes de publicar.'));
          if (!(await confirmReview('GitHub Pages', `${owner}/${repo} · gh-pages`, reviewed))) return;
          if (selectedId !== projectId) return;
          providerStatus('github', 'Publicando en GitHub Pages…');
          const result = await labsApi.publishGitHubPages({
            projectId, token, owner, repo, reviewed,
            onProgress: (done, total) => providerStatus('github', `Preparando archivos para GitHub: ${done}/${total}…`)
          });
          providerStatus('github', result.pageError
            ? { key: 'Los archivos están en gh-pages, pero no se pudo configurar Pages: {error}', params: { error: result.pageError } }
            : 'Publicación enviada a GitHub Pages. Puede tardar unos minutos en estar disponible.',
          result.url);
          await saveHistory(projectId, 'github', { owner, repo }, result, reviewed);
        } catch (error) { providerStatus('github', error?.key ? error : error.message || 'No se pudo publicar en GitHub Pages.'); }
        finally { githubToken.value = ''; button.disabled = !report?.publishable; }
      };

      const click = event => {
        const action = event.target.closest('[data-labs-audit], [data-labs-preview], [data-labs-ai], [data-netlify-create], [data-netlify-publish], [data-github-publish], [data-labs-width], [data-labs-check-delete], [data-labs-restore]');
        if (!action) return;
        if (action.hasAttribute('data-labs-audit')) runAudit();
        else if (action.hasAttribute('data-labs-preview')) openPreview();
        else if (action.hasAttribute('data-labs-ai')) {
          const context = auditContext();
          if (context) app.use('ia').abrirLabs(context);
        } else if (action.hasAttribute('data-netlify-create')) createSite();
        else if (action.hasAttribute('data-netlify-publish')) publishNetlify();
        else if (action.hasAttribute('data-github-publish')) publishGitHub();
        else if (action.hasAttribute('data-labs-check-delete')) {
          action.disabled = true;
          labsApi.deleteCheck(selectedId, action.dataset.labsCheckDelete).then(runAudit)
            .catch(error => { status.textContent = t(error.message || 'No se pudo analizar el proyecto.'); action.disabled = false; });
        } else if (action.hasAttribute('data-labs-restore')) restore(action.dataset.labsRestore).catch(error => { status.textContent = t(error.message || 'No se pudo completar la publicación.'); });
        else if (action.hasAttribute('data-labs-width')) {
          const frame = $('[data-labs-runner] iframe');
          if (frame) { frame.style.width = action.dataset.labsWidth === '100%' ? '100%' : `${action.dataset.labsWidth}px`; frame.style.maxWidth = '100%'; }
          el.querySelectorAll('[data-labs-width]').forEach(button => button.setAttribute('aria-pressed', String(button === action)));
        }
      };
      const change = event => {
        if (event.target !== select) return;
        selectedId = select.value;
        report = null;
        reportPanel.hidden = true;
        previewPanel.hidden = true;
        aiButton.disabled = true;
        $('[data-netlify-publish]').disabled = true;
        $('[data-github-publish]').disabled = true;
        status.textContent = t('Analiza el proyecto para ver los resultados y habilitar la publicación.');
        runner?.destroy();
        previewObserver?.disconnect();
        runner = null;
        renderChecks();
        refreshHistory();
      };
      const submit = event => {
        if (event.target !== $('[data-labs-check-form]')) return;
        event.preventDefault();
        const form = event.target, values = Object.fromEntries(new FormData(form));
        const button = form.querySelector('[data-labs-check-save]');
        button.disabled = true;
        labsApi.saveCheck(selectedId, values).then(() => { form.reset(); return runAudit(); })
          .catch(error => { status.textContent = t(error.message || 'No se pudo analizar el proyecto.'); })
          .finally(() => { button.disabled = false; });
      };
      el.addEventListener('click', click);
      el.addEventListener('change', change);
      el.addEventListener('submit', submit);
      renderChecks();
      refreshHistory();
      return () => {
        el.removeEventListener('click', click);
        el.removeEventListener('change', change);
        el.removeEventListener('submit', submit);
        previewObserver?.disconnect();
        runner?.destroy();
        netlifyToken.value = '';
        githubToken.value = '';
      };
    }

    return { pantalla };
  },
  routes: { labs: (el, ctx, app) => app.use('labs').pantalla(el, ctx) }
};

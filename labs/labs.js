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
  'image-alt': 'Una imagen no declara el atributo alt.'
};

function issueMarkup(issue, t) {
  const label = t(ISSUE_LABELS[issue.code] || 'No se pudo analizar este elemento.');
  return `<li class="labs-issue is-${issue.severity}"><span class="labs-issue-state">${esc(t(issue.severity === 'error' ? 'Error' : 'Aviso'))}</span><div><b>${esc(label)}</b><small>${issue.path ? `${esc(issue.path)} · ` : ''}${esc(t('Línea'))} ${issue.line}</small></div></li>`;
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
  } catch {}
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
      let report = null, runner = null, previewDocs = [];
      el.innerHTML = `<main class="labs-page">
        <header class="labs-head"><div><p class="labs-kicker">NODUSTUDIO LABS · ${esc(LABS_VERSION)}</p><h1>NoduStudio Labs</h1><p>${esc(t('Revisa, prueba y publica proyectos web con controles antes de subir archivos.'))}</p></div><a class="btn btn-ghost" href="#/launcher">${esc(t('Volver al Launcher'))}</a></header>
        <aside class="labs-safety"><b>${esc(t('Publicación explícita y credenciales temporales'))}</b><p>${esc(t('La publicación puede hacer públicos todos los archivos del proyecto. Los tokens solo se usan durante la acción, no se guardan y no se envían a NoduStudio. Nunca incluyas secretos ni datos privados en un sitio público.'))}</p><p>${esc(t('El análisis es estático: no ejecuta compiladores ni verifica servicios de backend; las comprobaciones de accesibilidad son básicas.'))}</p></aside>
        <section class="labs-project-card">
          <label class="labs-project-select">${esc(t('Proyecto web'))}<select class="campo" data-labs-project ${projects.length ? '' : 'disabled'}>${projects.length ? projects.map(project => `<option value="${esc(project.id)}" ${project.id === selectedId ? 'selected' : ''}>${esc(project.name)} · ${project.files} ${esc(t('archivos'))}</option>`).join('') : `<option value="">${esc(t('No hay proyectos web. Crea uno desde NoduStudio IDE.'))}</option>`}</select></label>
          <div class="labs-actions"><button class="btn btn-primario" type="button" data-labs-audit ${projects.length ? '' : 'disabled'}>${esc(t('Analizar proyecto'))}</button><button class="btn" type="button" data-labs-preview ${projects.length ? '' : 'disabled'}>${esc(t('Abrir vista previa'))}</button><button class="btn" type="button" data-labs-ai disabled>${esc(t('Revisar informe con NoduStudio AI'))}</button></div><p class="labs-disclosure">${esc(t('Al abrir NoduStudio AI se comparte solo el nombre del proyecto y este informe (errores y avisos), no el código fuente. La consulta no se envía hasta que la revises y la envíes desde AI.'))}</p>
          <p class="labs-status" data-labs-status role="status" aria-live="polite">${esc(t('Analiza el proyecto para ver los resultados y habilitar la publicación.'))}</p>
        </section>
        <section class="labs-report" data-labs-report hidden aria-labelledby="labs-report-title"><div class="labs-section-head"><div><p class="labs-kicker">${esc(t('REVISIÓN ESTÁTICA'))}</p><h2 id="labs-report-title">${esc(t('Informe del proyecto'))}</h2></div><span class="labs-counts" data-labs-counts></span></div><ul class="labs-issues" data-labs-issues></ul></section>
        <section class="labs-preview" data-labs-preview-panel hidden aria-labelledby="labs-preview-title"><div class="labs-section-head"><div><p class="labs-kicker">${esc(t('PRUEBA AISLADA'))}</p><h2 id="labs-preview-title">${esc(t('Vista adaptable'))}</h2></div><div class="labs-viewports"><button class="btn" type="button" data-labs-width="375">${esc(t('Móvil'))}</button><button class="btn" type="button" data-labs-width="768">${esc(t('Tablet'))}</button><button class="btn" type="button" data-labs-width="100%">${esc(t('Escritorio'))}</button></div></div><div class="labs-preview-frame" data-labs-runner></div></section>
        <section class="labs-publish" aria-labelledby="labs-publish-title"><div class="labs-section-head"><div><p class="labs-kicker">${esc(t('PUBLICACIÓN'))}</p><h2 id="labs-publish-title">${esc(t('Desplegar sitio web'))}</h2></div><p>${esc(t('La publicación se bloquea si el diagnóstico detecta errores o posibles secretos.'))}</p></div>
          <div class="labs-publish-grid">
            <article class="labs-provider"><h3>Netlify</h3><p>${esc(t('Usa un Personal access token de Netlify. Puedes crear un sitio aquí o publicar en un Site ID existente.'))}</p><label>${esc(t('Nombre del sitio nuevo'))}<input class="campo" data-netlify-name maxlength="50" autocomplete="off"></label><label>${esc(t('Site ID de Netlify'))}<input class="campo" data-netlify-site maxlength="80" autocomplete="off" spellcheck="false"></label><label>${esc(t('Token de Netlify'))}<input class="campo" data-netlify-token type="password" autocomplete="new-password" autocapitalize="off" spellcheck="false"></label><div class="labs-provider-actions"><button class="btn" type="button" data-netlify-create>${esc(t('Crear sitio'))}</button><button class="btn btn-primario" type="button" data-netlify-publish disabled>${esc(t('Publicar en Netlify'))}</button></div><label class="labs-consent"><input type="checkbox" data-netlify-confirm> ${esc(t('Confirmo que publicaré estos archivos como sitio público en Netlify.'))}</label><p class="labs-provider-status" data-netlify-status role="status"></p></article>
            <article class="labs-provider"><h3>GitHub Pages</h3><p>${esc(t('El token necesita acceso de escritura al repositorio y permiso para configurar Pages. Se publicará una rama gh-pages dedicada.'))}</p><p>${esc(t('GitHub Pages reemplazará el contenido de gh-pages. Si Pages usa GitHub Actions, Labs no cambiará esa configuración; el flujo podría requerir ajustes manuales.'))}</p><label>${esc(t('Propietario de GitHub'))}<input class="campo" data-github-owner maxlength="39" autocomplete="off" autocapitalize="off"></label><label>${esc(t('Repositorio'))}<input class="campo" data-github-repo maxlength="100" autocomplete="off" autocapitalize="off"></label><label>${esc(t('Token de GitHub'))}<input class="campo" data-github-token type="password" autocomplete="new-password" autocapitalize="off" spellcheck="false"></label><button class="btn btn-primario" type="button" data-github-publish disabled>${esc(t('Publicar en GitHub Pages'))}</button><label class="labs-consent"><input type="checkbox" data-github-confirm> ${esc(t('Confirmo que reemplazaré la rama gh-pages y publicaré estos archivos como sitio público.'))}</label><p class="labs-provider-status" data-github-status role="status"></p></article>
          </div>
        </section>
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
        $('[data-labs-issues]').innerHTML = result.issues.length
          ? result.issues.map(issue => issueMarkup(issue, t)).join('')
          : `<li class="labs-issue is-ok">${esc(t('No se encontraron problemas en las comprobaciones disponibles.'))}</li>`;
        aiButton.disabled = false;
        $('[data-netlify-publish]').disabled = !result.publishable;
        $('[data-github-publish]').disabled = !result.publishable;
        status.textContent = t(result.publishable ? 'No hay errores bloqueantes. Revisa los avisos antes de publicar.' : 'Corrige los errores antes de publicar.');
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
          previewDocs = report.files.map(file => ({ name: `${selectedId}/${file.path}`, text: file.text }));
          const doc = previewDocs.find(file => file.name === `${selectedId}/${entry.path}`);
          previewPanel.hidden = false;
          const runnerEl = $('[data-labs-runner]');
          runner?.destroy();
          runner = app.use('ejecutar').montar(runnerEl);
          await runner.run(doc, previewDocs);
          status.textContent = t('Vista previa aislada lista. Los enlaces y la red siguen protegidos por el entorno del IDE.');
        } catch (error) { status.textContent = t(error.message || 'No se pudo abrir la vista previa.'); }
        finally { previewButton.disabled = false; }
      };

      const auditContext = () => {
        if (!report) return null;
        const issues = report.issues.map(issue => `${issue.severity.toUpperCase()} ${issue.path}${issue.path ? ':' + issue.line : ''}: ${t(ISSUE_LABELS[issue.code] || 'No se pudo analizar este elemento.')}`);
        return {
          nombre: `NoduStudio Labs · ${report.project.name}`,
          texto: [
            `Proyecto web: ${report.project.name}`,
            `Archivos: ${report.files.length}; errores: ${report.counts.error}; avisos: ${report.counts.warning}.`,
            ...issues
          ].join('\n').slice(0, 20_000)
        };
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
        if (!$('[data-netlify-confirm]').checked) { providerStatus('netlify', 'Confirma que quieres publicar el sitio.'); return; }
        const token = netlifyToken.value.trim(), siteId = $('[data-netlify-site]').value.trim();
        button.disabled = true;
        providerStatus('netlify', 'Publicando en Netlify…');
        try {
          const result = await labsApi.publishNetlify({
            projectId: selectedId, token, siteId,
            onProgress: (done, total) => providerStatus('netlify', `Subiendo archivos a Netlify: ${done}/${total}…`)
          });
          providerStatus('netlify', result.ready ? 'Publicación de Netlify lista.' : 'Netlify recibió la publicación y sigue procesándola.', result.url);
        } catch (error) { providerStatus('netlify', error?.key ? error : error.message || 'No se pudo publicar en Netlify.'); }
        finally { netlifyToken.value = ''; button.disabled = !report?.publishable; $('[data-netlify-confirm]').checked = false; }
      };

      const publishGitHub = async () => {
        const button = $('[data-github-publish]');
        if (!report?.publishable || !selectedId) { providerStatus('github', 'Analiza y corrige el proyecto antes de publicar.'); return; }
        if (!$('[data-github-confirm]').checked) { providerStatus('github', 'Confirma el reemplazo de gh-pages y la publicación pública.'); return; }
        const token = githubToken.value.trim(), owner = $('[data-github-owner]').value.trim(), repo = $('[data-github-repo]').value.trim();
        button.disabled = true;
        providerStatus('github', 'Publicando en GitHub Pages…');
        try {
          const result = await labsApi.publishGitHubPages({
            projectId: selectedId, token, owner, repo,
            onProgress: (done, total) => providerStatus('github', `Preparando archivos para GitHub: ${done}/${total}…`)
          });
          providerStatus('github', result.pageError
            ? { key: 'Los archivos están en gh-pages, pero no se pudo configurar Pages: {error}', params: { error: result.pageError } }
            : 'Publicación enviada a GitHub Pages. Puede tardar unos minutos en estar disponible.',
          result.url);
        } catch (error) { providerStatus('github', error?.key ? error : error.message || 'No se pudo publicar en GitHub Pages.'); }
        finally { githubToken.value = ''; button.disabled = !report?.publishable; $('[data-github-confirm]').checked = false; }
      };

      const click = event => {
        const action = event.target.closest('[data-labs-audit], [data-labs-preview], [data-labs-ai], [data-netlify-create], [data-netlify-publish], [data-github-publish], [data-labs-width]');
        if (!action) return;
        if (action.hasAttribute('data-labs-audit')) runAudit();
        else if (action.hasAttribute('data-labs-preview')) openPreview();
        else if (action.hasAttribute('data-labs-ai')) {
          const context = auditContext();
          if (context) app.use('ia').abrirLabs(context);
        } else if (action.hasAttribute('data-netlify-create')) createSite();
        else if (action.hasAttribute('data-netlify-publish')) publishNetlify();
        else if (action.hasAttribute('data-github-publish')) publishGitHub();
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
        runner = null;
      };
      el.addEventListener('click', click);
      el.addEventListener('change', change);
      return () => {
        el.removeEventListener('click', click);
        el.removeEventListener('change', change);
        runner?.destroy();
        netlifyToken.value = '';
        githubToken.value = '';
      };
    }

    return { pantalla };
  },
  routes: { labs: (el, ctx, app) => app.use('labs').pantalla(el, ctx) }
};

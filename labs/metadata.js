export const LABS_VERSION = '0.1.0 Alpha';
export const LABS_CHANGES = {
  added: [
    'NoduStudio Labs revisa proyectos web, detecta referencias locales rotas y permite probarlos en la vista previa aislada del IDE.',
    'La publicación explícita a Netlify y GitHub Pages usa tokens temporales que no se guardan en la aplicación.',
    'El diagnóstico se puede enviar a NoduStudio AI como contexto; no se envía hasta que la persona revise y confirme la consulta.'
  ],
  fixed: [],
  issues: [
    'La revisión estática no ejecuta compiladores externos ni verifica servicios de backend.'
  ],
  progress: [
    'Añadir más pruebas automatizadas de navegador y comprobaciones accesibles.'
  ]
};

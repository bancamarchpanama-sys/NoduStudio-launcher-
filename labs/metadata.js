export const LABS_VERSION = '0.2.0 Alpha';
export const LABS_CHANGES = {
  added: [
    'La auditoría recorre el sitio desde index.html y detecta páginas inaccesibles, fragmentos rotos, ids repetidos y controles sin etiqueta.',
    'La vista adaptable mide desbordamiento horizontal en el iframe aislado y muestra errores y avisos de la consola.',
    'Cada proyecto puede guardar comprobaciones literales repetibles que bloquean publicaciones cuando fallan.',
    'La revisión previa muestra destino, lista de archivos, tamaño y avisos; la publicación comprueba que los archivos sigan coincidiendo con lo revisado.',
    'El historial local conserva hasta tres copias recientes por proyecto y permite volver a desplegarlas con credenciales solicitadas de nuevo.'
  ],
  fixed: [],
  issues: [
    'La auditoría es estática; la medición responsive es una comprobación visual de desbordamiento y no sustituye pruebas completas de dispositivo ni de accesibilidad.',
    'El historial y sus snapshots solo viven en el almacenamiento local de este navegador; no se sincronizan ni guardan tokens.'
  ],
  progress: []
};

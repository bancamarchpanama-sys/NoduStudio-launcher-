export const LABS_VERSION = '0.3.0 Alpha';
export const LABS_CHANGES = {
  added: [
    'La auditoría recorre el sitio desde index.html y detecta páginas inaccesibles, fragmentos rotos, ids repetidos y controles sin etiqueta.',
    'La vista adaptable mide desbordamiento horizontal en el iframe aislado y muestra errores y avisos de la consola.',
    'Cada proyecto puede guardar comprobaciones literales repetibles que bloquean publicaciones cuando fallan.',
    'La revisión previa muestra destino, lista de archivos, tamaño y avisos; la publicación comprueba que los archivos sigan coincidiendo con lo revisado.',
    'El historial local conserva hasta tres copias recientes por proyecto y permite volver a desplegarlas con credenciales solicitadas de nuevo.',
    'La publicación muestra el estado más reciente de Netlify/GitHub Pages y enlaza a previews, sitios, dominios y configuración de variables/secrets.',
    'Integridad de paquetes con manifiestos SHA-256, firmas ECDSA P-256 y licencias verificables; la clave privada se exporta cifrada y solo se desbloquea en memoria.'
  ],
  fixed: [],
  issues: [
    'La auditoría es estática; la medición responsive es una comprobación visual de desbordamiento y no sustituye pruebas completas de dispositivo ni de accesibilidad.',
    'El historial y sus snapshots solo viven en el almacenamiento local de este navegador; no se sincronizan ni guardan tokens.',
    'La firma asocia el manifiesto con una clave, no demuestra por sí sola la identidad de su propietario ni que el contenido sea seguro; verifica la huella por un canal confiable.',
    'Las licencias firmadas son artefactos verificables y no se aplican como DRM o control de acceso infalible.'
  ],
  progress: []
};

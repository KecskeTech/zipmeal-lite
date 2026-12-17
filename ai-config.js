/* ZiPMEAL Lite – AI kapcsolók
 *
 * A publikus (GitHub Pages) buildben minden AI funkció ki van kapcsolva.
 * A Docker szerver a /ai-config.js kérést dinamikusan válaszolja: csak akkor
 * ad igaz flaget, ha a megfelelő AI env változók be vannak állítva. A
 * jelszó és a provider kulcs soha nem kerül ebbe a fájlba.
 */
window.ZIPMEAL_AI = {
  parserFallback: false,
  autoSelect: false,
  authRequired: false,
  authenticated: false,
  parserEndpoint: '/api/ai/parse',
  selectEndpoint: '/api/ai/select',
  sessionEndpoint: '/api/ai/session',
  parserModel: '',
  selectModel: '',
  selectDays: 62,
  promptVersion: 'menu-parser-v1',
};

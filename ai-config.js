/* ZiPMEAL Lite – AI kapcsolók
 *
 * A publikus (GitHub Pages) buildben minden AI funkció ki van kapcsolva.
 * A Docker szerver a /ai-config.js kérést dinamikusan válaszolja, és csak
 * akkor engedi az LLM parser fallbacket, ha az AI_API_KEY és AI_MODEL be van
 * állítva. Így a nyilvános oldal nem hív AI-t, a self-host viszont igen.
 */
window.ZIPMEAL_AI = {
  parserFallback: false,
  endpoint: '/api/ai/parse',
  model: '',
};

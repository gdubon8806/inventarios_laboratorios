// MODO DEMO: sustituto de `firebase/app-check` (no hace nada: no hay servidor que verificar).
export class ReCaptchaV3Provider {
  constructor(key) { this.key = key; }
}
export const initializeAppCheck = () => ({ demo: true });

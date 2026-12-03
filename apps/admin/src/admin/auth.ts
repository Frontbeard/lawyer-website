/**
 * La sesión la maneja el servidor (Edge Function `netlify/edge-functions/acceso.ts`):
 * si este código está corriendo en el navegador, es porque ya se validó el
 * login. Acá no hay credenciales: nunca tienen que llegar al navegador.
 */

export function isLoggedIn(): boolean {
  return true
}

/** Cierra la sesión en el servidor (borra la cookie) y vuelve al login. */
export function logout() {
  window.location.assign("/api/salir")
}

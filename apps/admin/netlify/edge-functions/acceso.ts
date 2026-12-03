/**
 * Puerta del panel: nada del sitio (ni el JavaScript ni las plantillas que
 * lleva adentro) se entrega sin una sesión válida.
 *
 * - Las credenciales se comparan acá, en el servidor, contra variables de
 *   entorno privadas (ADMIN_EMAIL, ADMIN_PASSWORD). No llevan el prefijo
 *   VITE_, así que nunca terminan en el código que baja el navegador.
 * - La sesión es una cookie firmada con HMAC (SESSION_SECRET), HttpOnly,
 *   Secure y SameSite=Strict, que vence a las 12 horas.
 * - Sin sesión, cualquier dirección muestra el login (una página suelta, sin
 *   el bundle del panel) y, al entrar, vuelve a donde se quería ir.
 */
import type { Config, Context } from "@netlify/edge-functions"

const COOKIE = "mr_sesion"
const DURACION_SEG = 60 * 60 * 12

const enc = new TextEncoder()

function env(nombre: string): string {
  return Netlify.env.get(nombre) ?? ""
}

async function clave(): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    enc.encode(env("SESSION_SECRET")),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  )
}

function aHex(buf: ArrayBuffer): string {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("")
}

async function firmar(texto: string): Promise<string> {
  return aHex(await crypto.subtle.sign("HMAC", await clave(), enc.encode(texto)))
}

/** Compara sin cortar en el primer carácter distinto (no filtra por tiempo). */
async function iguales(a: string, b: string): Promise<boolean> {
  const k = await clave()
  const [ha, hb] = await Promise.all([
    crypto.subtle.sign("HMAC", k, enc.encode(a)),
    crypto.subtle.sign("HMAC", k, enc.encode(b)),
  ])
  const x = new Uint8Array(ha)
  const y = new Uint8Array(hb)
  let dif = 0
  for (let i = 0; i < x.length; i++) dif |= x[i] ^ y[i]
  return dif === 0
}

async function sesionValida(req: Request): Promise<boolean> {
  const valor = (req.headers.get("cookie") ?? "")
    .split(/;\s*/)
    .find((c) => c.startsWith(`${COOKIE}=`))
    ?.slice(COOKIE.length + 1)
  if (!valor) return false
  const [vence, firma] = valor.split(".")
  if (!vence || !firma || Number(vence) < Date.now() / 1000) return false
  return iguales(firma, await firmar(vence))
}

function cookie(valor: string, maxAge: number): string {
  return `${COOKIE}=${valor}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`
}

/** Solo rutas internas del panel: evita que `volverA` mande a otro sitio. */
function destinoSeguro(v: string | null): string {
  return v && v.startsWith("/") && !v.startsWith("//") ? v : "/"
}

async function ingresar(req: Request): Promise<Response> {
  const form = await req.formData()
  const email = String(form.get("email") ?? "").trim().toLowerCase()
  const password = String(form.get("password") ?? "")
  const volverA = destinoSeguro(String(form.get("volverA") ?? "/"))

  const esperadoEmail = env("ADMIN_EMAIL").trim().toLowerCase()
  const esperadoPass = env("ADMIN_PASSWORD")
  if (!esperadoEmail || !esperadoPass || !env("SESSION_SECRET")) {
    return paginaLogin(volverA, "El panel no está configurado.", 500)
  }

  const okEmail = await iguales(email, esperadoEmail)
  const okPass = await iguales(password, esperadoPass)
  if (!okEmail || !okPass) {
    // Una pausa corta por intento fallido: frena a quien prueba contraseñas.
    await new Promise((r) => setTimeout(r, 800))
    return paginaLogin(volverA, "Email o contraseña incorrectos.", 401)
  }

  const vence = String(Math.floor(Date.now() / 1000) + DURACION_SEG)
  return new Response(null, {
    status: 303,
    headers: { location: volverA, "set-cookie": cookie(`${vence}.${await firmar(vence)}`, DURACION_SEG) },
  })
}

function salir(): Response {
  return new Response(null, {
    status: 303,
    headers: { location: "/login", "set-cookie": cookie("", 0) },
  })
}

function escapar(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!)
}

function paginaLogin(volverA: string, error = "", status = 200): Response {
  const html = `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Acceso | Dra. Martina Renó</title>
<style>
  *{box-sizing:border-box}
  body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;
    font-family:Inter,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif;
    background:linear-gradient(180deg,#f4f6fb,#e6ebf5);color:#141a26}
  main{width:100%;max-width:420px}
  h1{margin:0 0 6px;text-align:center;font-size:30px;letter-spacing:-.02em}
  p.sub{margin:0 0 28px;text-align:center;color:#5b6475}
  form{background:#fff;border:1px solid #dde3ee;border-radius:18px;padding:28px;
    box-shadow:0 10px 30px rgba(20,26,38,.08);display:grid;gap:16px}
  label{display:grid;gap:6px;font-size:14px;font-weight:500}
  input{font:inherit;padding:11px 12px;border:1px solid #cfd6e3;border-radius:10px;outline:none}
  input:focus{border-color:#2f4a6d;box-shadow:0 0 0 3px rgba(47,74,109,.15)}
  button{font:inherit;font-weight:600;padding:12px;border:0;border-radius:999px;
    background:#111;color:#fff;cursor:pointer}
  button:hover{background:#2b2b2b}
  .error{margin:0;padding:10px 12px;border-radius:10px;background:#fdecec;color:#9b1c1c;font-size:14px}
</style>
</head>
<body>
<main>
  <h1>Acceso</h1>
  <p class="sub">Panel de gestión de modelos de demandas</p>
  <form method="post" action="/api/ingresar">
    ${error ? `<p class="error" role="alert">${escapar(error)}</p>` : ""}
    <input type="hidden" name="volverA" value="${escapar(volverA)}">
    <label>Email
      <input name="email" type="email" autocomplete="username" required autofocus>
    </label>
    <label>Contraseña
      <input name="password" type="password" autocomplete="current-password" required>
    </label>
    <button type="submit">Ingresar</button>
  </form>
</main>
</body>
</html>`
  return new Response(html, {
    status,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "x-frame-options": "DENY",
      "content-security-policy": "frame-ancestors 'none'",
    },
  })
}

export default async (req: Request, context: Context) => {
  const url = new URL(req.url)

  if (url.pathname === "/api/ingresar" && req.method === "POST") return ingresar(req)
  if (url.pathname === "/api/salir") return salir()

  if (await sesionValida(req)) {
    if (url.pathname === "/login") return Response.redirect(new URL("/", url), 303)
    const res = await context.next()
    // `private`: nada del panel queda en un caché compartido. Los archivos con
    // hash en el nombre sí pueden quedar en el navegador de quien entró.
    res.headers.set(
      "cache-control",
      url.pathname.startsWith("/assets/") ? "private, max-age=86400, immutable" : "private, no-store",
    )
    return res
  }

  const volverA = url.pathname === "/login" ? destinoSeguro(url.searchParams.get("volverA")) : url.pathname + url.search
  if (url.pathname !== "/login" && req.headers.get("accept")?.includes("text/html")) {
    return Response.redirect(new URL(`/login?volverA=${encodeURIComponent(volverA)}`, url), 303)
  }
  if (url.pathname !== "/login") return new Response("No autorizado", { status: 401 })
  return paginaLogin(volverA)
}

export const config: Config = { path: "/*" }

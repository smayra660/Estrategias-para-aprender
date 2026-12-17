const COOKIE_ACCESS = "access_token";
const COOKIE_REFRESH = "refresh_token";

function json(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...headers },
  });
}

function readCookie(request, name) {
  const cookies = request.headers.get("cookie") || "";
  const entry = cookies.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${name}=`));
  return entry ? decodeURIComponent(entry.slice(name.length + 1)) : "";
}

function cookie(name, value, maxAge) {
  return `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}

function clearCookies() {
  return [
    cookie(COOKIE_ACCESS, "", 0),
    cookie(COOKIE_REFRESH, "", 0),
  ];
}

function sameOrigin(request) {
  return request.headers.get("origin") === new URL(request.url).origin;
}

async function authRequest(env, path, body) {
  const response = await fetch(`${env.SUPABASE_URL}/auth/v1/${path}`, {
    method: "POST",
    headers: {
      apikey: env.SUPABASE_PUBLISHABLE_KEY,
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    return { error: payload.msg || payload.message || payload.error_description || "No se pudo completar la solicitud." };
  }
  return { data: payload };
}

async function hasAccess(env, accessToken) {
  const response = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/has_access`, {
    method: "POST",
    headers: {
      apikey: env.SUPABASE_PUBLISHABLE_KEY,
      authorization: `Bearer ${accessToken}`,
      "content-type": "application/json",
    },
    body: "{}",
  });
  if (!response.ok) return false;
  return response.json().catch(() => false);
}

async function redeemCode(env, accessToken, code) {
  const response = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/redeem_access_code`, {
    method: "POST",
    headers: {
      apikey: env.SUPABASE_PUBLISHABLE_KEY,
      authorization: `Bearer ${accessToken}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({ p_code: code }),
  });
  if (!response.ok) return false;
  return response.json().catch(() => false);
}

function sessionResponse(data) {
  const headers = new Headers({ "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  headers.append("set-cookie", cookie(COOKIE_ACCESS, data.access_token, data.expires_in || 3600));
  if (data.refresh_token) headers.append("set-cookie", cookie(COOKIE_REFRESH, data.refresh_token, 60 * 60 * 24 * 30));
  return new Response(JSON.stringify({ ok: true }), { headers });
}

async function handleApi(request, env) {
  if (!sameOrigin(request)) return json({ error: "Solicitud no permitida." }, 403);
  if (request.method !== "POST") return json({ error: "Método no permitido." }, 405);

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "Solicitud no válida." }, 400);
  }

  if (request.url.endsWith("/api/signup")) {
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    if (!email || password.length < 8) return json({ error: "Escribe un correo y una contraseña de al menos 8 caracteres." }, 400);
    const result = await authRequest(env, "signup", { email, password });
    if (result.error) return json({ error: result.error }, 400);
    return json({ ok: true, message: "Cuenta creada. Revisa tu correo para confirmarla y luego inicia sesión con tu código." });
  }

  if (request.url.endsWith("/api/login") || request.url.endsWith("/api/redeem")) {
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    if (!email || !password) return json({ error: "Escribe tu correo y contraseña." }, 400);
    const result = await authRequest(env, "token?grant_type=password", { email, password });
    if (result.error) return json({ error: "No se pudo iniciar sesión. Revisa el correo, la contraseña y la confirmación del correo." }, 401);

    if (request.url.endsWith("/api/redeem")) {
      const code = String(body.code || "").trim();
      if (!code) return json({ error: "Escribe el código de acceso que recibiste." }, 400);
      const redeemed = await redeemCode(env, result.data.access_token, code);
      if (!redeemed) return json({ error: "El código no es válido, no corresponde a este correo o ya fue utilizado." }, 403);
    } else if (!(await hasAccess(env, result.data.access_token))) {
      return json({ error: "Esta cuenta aún no tiene acceso. Si compraste la aplicación, canjea el código asociado a tu correo." }, 403);
    }

    if (!(await hasAccess(env, result.data.access_token))) {
      return json({ error: "No se pudo confirmar la autorización. Inténtalo de nuevo." }, 403);
    }
    return sessionResponse(result.data);
  }

  if (request.url.endsWith("/api/logout")) {
    const headers = new Headers({ "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
    for (const value of clearCookies()) headers.append("set-cookie", value);
    return new Response(JSON.stringify({ ok: true }), { headers });
  }

  return json({ error: "No encontrado." }, 404);
}

async function licensedSession(request, env) {
  let accessToken = readCookie(request, COOKIE_ACCESS);
  if (accessToken && await hasAccess(env, accessToken)) {
    return { accessToken, refreshToken: readCookie(request, COOKIE_REFRESH) };
  }

  const refreshToken = readCookie(request, COOKIE_REFRESH);
  if (!refreshToken) return null;
  const refreshed = await authRequest(env, "token?grant_type=refresh_token", { refresh_token: refreshToken });
  if (refreshed.error || !refreshed.data.access_token || !(await hasAccess(env, refreshed.data.access_token))) return null;
  return { accessToken: refreshed.data.access_token, refreshToken: refreshed.data.refresh_token, refreshed: refreshed.data };
}

async function serveLogin(env, request) {
  const url = new URL("/login.html", request.url);
  return env.ASSETS.fetch(new Request(url, request));
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/login.html") return serveLogin(env, request);

    if (url.pathname.startsWith("/api/")) return handleApi(request, env);

    const session = await licensedSession(request, env);
    if (!session) {
      if (request.method === "GET" || request.method === "HEAD") {
        if (url.pathname === "/") return serveLogin(env, request);
        return Response.redirect(new URL("/login.html", request.url), 302);
      }
      return json({ error: "Inicia sesión con una cuenta autorizada." }, 401);
    }

    const response = await env.ASSETS.fetch(request);
    const headers = new Headers(response.headers);
    headers.set("cache-control", "private, no-store");
    const result = new Response(response.body, { status: response.status, statusText: response.statusText, headers });
    if (session.refreshed) result.headers.append("set-cookie", cookie(COOKIE_ACCESS, session.refreshed.access_token, session.refreshed.expires_in || 3600));
    if (session.refreshed?.refresh_token) result.headers.append("set-cookie", cookie(COOKIE_REFRESH, session.refreshed.refresh_token, 60 * 60 * 24 * 30));
    return result;
  },
};

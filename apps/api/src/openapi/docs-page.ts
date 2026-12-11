const page = `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>SiHGEM · Documentación de la API</title>
<style>
  :root { --navy:#0b1f3a; --blue:#1d4ed8; --sky:#38bdf8; --text:#0f172a; --muted:#64748b; --line:#e2e8f0; }
  * { box-sizing: border-box; }
  body { margin:0; font-family: "Segoe UI", system-ui, -apple-system, sans-serif; color:var(--text); background:#f1f5f9; }
  header { background:linear-gradient(120deg,#0b1f3a,#123a6b 60%,#155e9f); color:#fff; padding:22px 32px; display:flex; align-items:center; justify-content:space-between; gap:20px; box-shadow:0 6px 18px rgba(11,31,58,.25); }
  header h1 { margin:0; font-size:22px; letter-spacing:.4px; }
  header h1 span { color:#7dd3fc; }
  header p { margin:4px 0 0; font-size:12.5px; color:#cbd5e1; }
  header .links { display:flex; gap:10px; }
  header a { color:#fff; text-decoration:none; font-size:12.5px; border:1px solid rgba(255,255,255,.35); padding:7px 12px; border-radius:7px; background:rgba(255,255,255,.08); }
  header a:hover { background:rgba(255,255,255,.18); }
  main { max-width:1180px; margin:26px auto 60px; padding:0 20px; }
  .intro { background:#fff; border:1px solid var(--line); border-radius:12px; padding:18px 22px; margin-bottom:20px; box-shadow:0 2px 10px rgba(15,23,42,.04); }
  .intro h2 { margin:0 0 6px; font-size:16px; color:var(--navy); }
  .intro p { margin:0; font-size:13px; color:var(--muted); line-height:1.55; }
  .token { margin-top:12px; display:flex; gap:8px; flex-wrap:wrap; align-items:center; }
  .token input { flex:1 1 320px; min-width:220px; padding:9px 11px; border:1px solid var(--line); border-radius:7px; font-family:ui-monospace,Consolas,monospace; font-size:12px; }
  .token button { padding:9px 14px; border:0; border-radius:7px; background:var(--blue); color:#fff; font-weight:600; cursor:pointer; font-size:12px; }
  .token button.secondary { background:#e2e8f0; color:#334155; }
  .token small { width:100%; color:var(--muted); font-size:11.5px; }
  .tag { background:#fff; border:1px solid var(--line); border-radius:12px; margin-bottom:16px; overflow:hidden; box-shadow:0 2px 10px rgba(15,23,42,.04); }
  .tag > h2 { margin:0; padding:14px 20px; font-size:14px; background:#f8fafc; color:var(--navy); border-bottom:1px solid var(--line); display:flex; align-items:center; gap:9px; }
  .tag > h2 .dot { width:9px; height:9px; border-radius:50%; background:var(--blue); }
  .tag > p { margin:0; padding:10px 20px 0; color:var(--muted); font-size:12px; }
  details.op { border-bottom:1px solid #eef2f7; }
  details.op:last-child { border-bottom:0; }
  details.op > summary { list-style:none; cursor:pointer; display:flex; align-items:center; gap:12px; padding:11px 20px; }
  details.op > summary::-webkit-details-marker { display:none; }
  details.op > summary:hover { background:#f8fbff; }
  .method { font-family:ui-monospace,Consolas,monospace; font-size:10.5px; font-weight:700; padding:4px 8px; border-radius:5px; min-width:58px; text-align:center; letter-spacing:.4px; }
  .m-get { background:#dcfce7; color:#166534; }
  .m-post { background:#dbeafe; color:#1d4ed8; }
  .m-put { background:#fef3c7; color:#92400e; }
  .m-patch { background:#ede9fe; color:#6d28d9; }
  .m-delete { background:#fee2e2; color:#b91c1c; }
  code.path { font-family:ui-monospace,Consolas,monospace; font-size:12.5px; color:#0f172a; font-weight:600; }
  .summary { color:var(--muted); font-size:12.5px; margin-left:auto; text-align:right; }
  .detail { padding:4px 20px 18px 20px; border-top:1px dashed #e8edf5; background:#fcfdff; }
  .detail h4 { margin:14px 0 6px; font-size:12px; color:var(--navy); text-transform:uppercase; letter-spacing:.5px; }
  .detail table { width:100%; border-collapse:collapse; font-size:12px; }
  .detail th, .detail td { text-align:left; padding:6px 8px; border-bottom:1px solid #eef2f7; vertical-align:top; }
  .detail th { color:#475569; font-weight:600; background:#f8fafc; }
  .detail pre { margin:6px 0 0; background:#0f172a; color:#e2e8f0; padding:12px 14px; border-radius:8px; font-size:11.5px; overflow:auto; max-height:330px; }
  .resp { display:inline-block; font-family:ui-monospace,Consolas,monospace; font-size:11px; background:#f1f5f9; border-radius:5px; padding:2px 7px; color:#334155; margin-right:6px; }
  #swagger { display:none; }
  footer { text-align:center; color:var(--muted); font-size:11.5px; padding:10px 0 34px; }
  @media (max-width:720px){ .summary{display:none;} header{flex-direction:column;align-items:flex-start;} }
</style>
</head>
<body>
<header>
  <div>
    <h1>SiHGEM <span>· API</span></h1>
    <p>Sistema Integral Híbrido de Gestión Empresarial Mixta · Documentación OpenAPI 3.0</p>
  </div>
  <div class="links">
    <a href="/api/openapi.json">openapi.json</a>
    <a href="/">Ir al sistema</a>
  </div>
</header>
<main>
  <section class="intro">
    <h2>Autenticación</h2>
    <p>Inicie sesión en <code>POST /api/auth/login</code> con el usuario <strong>Administrador</strong> y la contraseña <strong>Admin27*</strong> (datos de demostración creados por el seed). Copie el token JWT para consumir el resto de los servicios con el encabezado <code>Authorization: Bearer &lt;token&gt;</code>.</p>
    <div class="token">
      <input id="token" placeholder="Pegue aquí su token JWT (opcional)" autocomplete="off" />
      <button id="saveToken">Guardar token</button>
      <button id="clearToken" class="secondary">Limpiar</button>
      <small>El token se guarda únicamente en el navegador y Swagger UI lo reutiliza entre recargas.</small>
    </div>
  </section>
  <div id="swagger"></div>
  <div id="fallback"></div>
  <footer>SiHGEM · API v1.0 · Generada automáticamente a partir de la especificación OpenAPI</footer>
</main>
<script>
(function () {
  var tokenInput = document.getElementById('token');
  var saved = localStorage.getItem('sihgem_token') || '';
  tokenInput.value = saved;
  document.getElementById('saveToken').onclick = function () {
    localStorage.setItem('sihgem_token', tokenInput.value.trim());
    alert('Token guardado en este navegador.');
  };
  document.getElementById('clearToken').onclick = function () {
    localStorage.removeItem('sihgem_token');
    tokenInput.value = '';
  };

  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function renderFallback(spec) {
    var host = document.getElementById('fallback');
    if (!host || host.dataset.ready === '1') return;
    host.dataset.ready = '1';
    var html = '';
    (spec.tags || []).forEach(function (tag) {
      var ops = [];
      Object.keys(spec.paths || {}).forEach(function (route) {
        var item = spec.paths[route];
        Object.keys(item).forEach(function (verb) {
          var op = item[verb];
          if (!op || !op.tags || op.tags.indexOf(tag.name) < 0) return;
          ops.push({ route: route, verb: verb, op: op });
        });
      });
      if (!ops.length) return;
      html += '<section class="tag"><h2><span class="dot"></span>' + esc(tag.name) + '</h2>';
      if (tag.description) html += '<p>' + esc(tag.description) + '</p>';
      ops.forEach(function (entry) {
        var op = entry.op;
        html += '<details class="op"><summary>' +
          '<span class="method m-' + entry.verb.toLowerCase() + '">' + entry.verb.toUpperCase() + '</span>' +
          '<code class="path">' + esc(entry.route) + '</code>' +
          '<span class="summary">' + esc(op.summary || '') + '</span></summary><div class="detail">';
        if (op.description) html += '<p style="font-size:12.5px;color:#475569">' + esc(op.description) + '</p>';
        var params = (op.parameters || []).concat((entry.op.requestBody && entry.op.parameters) || []);
        params = op.parameters || [];
        if (params.length) {
          html += '<h4>Parámetros</h4><table><thead><tr><th>Nombre</th><th>Ubicación</th><th>Requerido</th><th>Tipo</th></tr></thead><tbody>';
          params.forEach(function (p) {
            html += '<tr><td><code>' + esc(p.name) + '</code></td><td>' + esc(p['in']) + '</td><td>' + (p.required ? 'Sí' : 'No') + '</td><td>' + esc((p.schema && p.schema.type) || '') + '</td></tr>';
          });
          html += '</tbody></table>';
        }
        if (op.requestBody) {
          html += '<h4>Cuerpo de la solicitud</h4>';
          try {
            var content = op.requestBody.content || {};
            var key = Object.keys(content)[0];
            var example = content[key] && content[key].example;
            var schema = content[key] && content[key].schema;
            html += '<pre>' + esc(example ? JSON.stringify(example, null, 2) : JSON.stringify(schema || {}, null, 2)) + '</pre>';
          } catch (error) {
            html += '<pre>{ }</pre>';
          }
        }
        if (op.responses) {
          html += '<h4>Respuestas</h4>';
          Object.keys(op.responses).forEach(function (code) {
            html += '<span class="resp">' + esc(code) + '</span><span style="font-size:12px;color:#475569">' + esc(op.responses[code].description || '') + '</span><br/>';
          });
        }
        html += '</div></details>';
      });
      html += '</section>';
    });
    if (!html) html = '<section class="tag"><h2>Sin operaciones</h2><p>No fue posible cargar la especificación.</p></section>';
    host.innerHTML = html;
  }

  function renderError(message) {
    var host = document.getElementById('fallback');
    if (host) host.innerHTML = '<section class="tag"><h2>Documentación no disponible</h2><p>' + esc(message) + '</p></section>';
  }

  fetch('/api/openapi.json')
    .then(function (response) { if (!response.ok) throw new Error('HTTP ' + response.status); return response.json(); })
    .then(renderFallback)
    .catch(function (error) { renderError('No fue posible cargar la especificación OpenAPI: ' + error.message); });

  var swaggerReady = false;
  function bootSwagger() {
    if (swaggerReady || !window.SwaggerUIBundle) return;
    swaggerReady = true;
    var target = document.getElementById('swagger');
    var fallback = document.getElementById('fallback');
    if (fallback) fallback.style.display = 'none';
    if (target) target.style.display = 'block';
    try {
      var token = localStorage.getItem('sihgem_token') || '';
      window.SwaggerUIBundle({
        url: '/api/openapi.json',
        dom_id: '#swagger',
        deepLinking: true,
        persistAuthorization: true,
        tryItOutEnabled: true,
        requestInterceptor: function (request) {
          if (token) request.headers.Authorization = 'Bearer ' + token;
          return request;
        }
      });
    } catch (error) {
      swaggerReady = false;
    }
  }

  var script = document.createElement('script');
  script.src = 'https://cdn.jsdelivr.net/npm/swagger-ui-dist@5.17.14/swagger-ui-bundle.js';
  script.onload = bootSwagger;
  document.head.appendChild(script);
  var style = document.createElement('link');
  style.rel = 'stylesheet';
  style.href = 'https://cdn.jsdelivr.net/npm/swagger-ui-dist@5.17.14/swagger-ui.css';
  document.head.appendChild(style);
  setTimeout(bootSwagger, 4000);
})();
</script>
</body>
</html>`;

export const docsPage = page;

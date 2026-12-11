<?php
/**
 * Instalador web de SiHGEM.
 *
 * Compatible con MySQL, MariaDB y el entorno XAMPP/phpMyAdmin. Crea la base
 * de datos, la estructura (Prisma), los catálogos base y el administrador del
 * sitio, y deja la plataforma limpia: sin clientes, empleados ni actividad de
 * ejemplo. Los módulos elegidos se guardan en la configuración de la entidad.
 */
declare(strict_types=1);

require __DIR__ . '/version.php';

session_start();
@mkdir(__DIR__ . '/storage', 0775, true);

$root = dirname(__DIR__);
$apiDir = $root . '/apps/api';
$baseSeed = $root . '/apps/web/src/lib/demo-seed.json';
$lockFile = __DIR__ . '/installed.lock';
$storageDir = __DIR__ . '/storage';

const STEP_ORDER = ['requirements', 'database', 'entity', 'modules', 'admin', 'summary'];

$MODULES = [
    'dashboard' => ['Panel de control', 'Indicadores, alertas y accesos rápidos.'],
    'accounting' => ['Contabilidad', 'Asientos, libro diario y mayor, estados financieros.'],
    'costs' => ['Costos y Procesos', 'Distribución de costos y costos de producción.'],
    'finance' => ['Finanzas y Banco', 'Cuentas, cobros, pagos, conciliación y créditos.'],
    'budgets' => ['Presupuestos', 'Plan por cuenta y centro de costo, ejecución.'],
    'billing' => ['Facturación', 'Facturas, clientes y notas de crédito/débito.'],
    'inventory' => ['Inventarios', 'Productos, almacenes, existencias y valoración.'],
    'assets' => ['Activos Fijos', 'Altas, depreciación y bajas de activos.'],
    'payroll' => ['Nómina', 'Trabajadores, accesos, cálculo y pago de nómina.'],
    'energy' => ['Gestión Energética', 'Consumos, equipos, vehículos y hojas de ruta.'],
    'reports' => ['Reportes', 'Catálogo de reportes con exportación PDF/Excel.'],
    'config' => ['Configuración', 'Entidad, ejercicios fiscales y catálogos.'],
    'backups' => ['Copias de Seguridad', 'Exportación y restauración de respaldos.'],
    'security' => ['Seguridad y Auditoría', 'Usuarios, roles, permisos y bitácora.'],
];

$CURRENCIES = ['CUP' => 'Peso cubano (CUP)', 'USD' => 'Dólar (USD)', 'EUR' => 'Euro (EUR)', 'MXN' => 'Peso mexicano (MXN)'];

function h($value): string
{
    return htmlspecialchars((string) $value, ENT_QUOTES, 'UTF-8');
}

function redirect(string $url): void
{
    header('Location: ' . $url);
    exit;
}

function is_installed(): bool
{
    global $lockFile;
    return is_file($lockFile);
}

function csrf_token(): string
{
    if (empty($_SESSION['sihgem_csrf'])) {
        $_SESSION['sihgem_csrf'] = bin2hex(random_bytes(16));
    }
    return $_SESSION['sihgem_csrf'];
}

function csrf_field(): string
{
    return '<input type="hidden" name="csrf" value="' . h(csrf_token()) . '">';
}

function check_csrf(): void
{
    if (!hash_equals($_SESSION['sihgem_csrf'] ?? '', $_POST['csrf'] ?? '')) {
        http_response_code(419);
        exit('La sesión del instalador expiró. Recargue la página e intente de nuevo.');
    }
}

function state(): array
{
    global $MODULES;
    if (!isset($_SESSION['sihgem_install'])) {
        $_SESSION['sihgem_install'] = [
            'db' => ['host' => '127.0.0.1', 'port' => '3306', 'name' => 'sihgem', 'user' => 'root', 'password' => '', 'create' => true],
            'entity' => [
                'name' => 'SiHGEM',
                'legalName' => 'Sistema Integral Híbrido de Gestión Empresarial Mixta',
                'taxId' => '',
                'address' => '',
                'phone' => '',
                'email' => '',
                'currency' => 'CUP',
                'currencySymbol' => '$',
                'footerNote' => '',
            ],
            'modules' => array_keys($MODULES),
            'admin' => [
                'username' => 'root',
                'fullName' => 'Administrador del Sistema',
                'email' => '',
                'password' => 'Admin123*',
            ],
        ];
    }
    return $_SESSION['sihgem_install'];
}

function save_state(array $state): void
{
    $_SESSION['sihgem_install'] = $state;
}

$state = state();
$step = $_GET['step'] ?? 'requirements';
if (!in_array($step, STEP_ORDER, true) && $step !== 'done') {
    $step = 'requirements';
}
$errors = [];
$notices = [];
$installed = is_installed();
$lock = $installed ? json_decode((string) file_get_contents($lockFile), true) : null;

/* ── Requisitos ──────────────────────────────────────────────── */
function requirements(): array
{
    global $root, $apiDir, $baseSeed, $storageDir;
    $checks = [];
    $checks[] = [
        'label' => 'PHP 8.0 o superior',
        'status' => PHP_VERSION_ID >= 80000 ? 'ok' : 'bad',
        'detail' => PHP_VERSION,
    ];
    foreach (['pdo_mysql' => 'Extensión PDO MySQL', 'json' => 'Extensión JSON', 'mbstring' => 'Extensión mbstring'] as $ext => $label) {
        $checks[] = ['label' => $label, 'status' => extension_loaded($ext) ? 'ok' : 'bad', 'detail' => $ext];
    }
    $checks[] = ['label' => 'Proyecto SiHGEM (apps/api)', 'status' => is_dir($apiDir) ? 'ok' : 'bad', 'detail' => $apiDir];
    $checks[] = ['label' => 'Datos base de catálogos', 'status' => is_file($baseSeed) ? 'ok' : 'bad', 'detail' => $baseSeed];
    $checks[] = ['label' => 'Escritura en apps/api (.env)', 'status' => is_writable($apiDir) ? 'ok' : 'bad', 'detail' => '.env'];
    $checks[] = ['label' => 'Escritura en installer/storage', 'status' => is_writable($storageDir) ? 'ok' : 'bad', 'detail' => $storageDir];
    $checks[] = ['label' => 'Dependencias Node (node_modules)', 'status' => is_dir($apiDir . '/node_modules') ? 'ok' : 'warn', 'detail' => 'npm install'];
    $node = trim((string) @shell_exec('node --version 2>&1'));
    $checks[] = ['label' => 'Node.js disponible', 'status' => $node !== '' ? 'ok' : 'warn', 'detail' => $node !== '' ? $node : 'requerido para inicializar la base de datos'];
    $checks[] = ['label' => 'Ejecución de comandos (proc_open)', 'status' => function_exists('proc_open') ? 'ok' : 'warn', 'detail' => function_exists('proc_open') ? 'disponible' : 'modo manual'];
    return $checks;
}

$checks = requirements();
$blocking = array_filter($checks, fn ($check) => $check['status'] === 'bad');

/* ── Acciones POST ──────────────────────────────────────────── */
if ($_SERVER['REQUEST_METHOD'] === 'POST' && !$installed) {
    check_csrf();
    $action = $_POST['action'] ?? 'next';

    if ($step === 'database') {
        $db = [
            'host' => trim((string) ($_POST['host'] ?? '')),
            'port' => trim((string) ($_POST['port'] ?? '3306')),
            'name' => trim((string) ($_POST['name'] ?? '')),
            'user' => trim((string) ($_POST['user'] ?? '')),
            'password' => (string) ($_POST['password'] ?? ''),
            'create' => isset($_POST['create']),
        ];
        if ($db['password'] === '' && $state['db']['password'] !== '') {
            $db['password'] = $state['db']['password'];
        }
        if ($db['host'] === '') $errors[] = 'Indique el servidor de la base de datos.';
        if (!preg_match('/^[A-Za-z0-9_]{1,64}$/', $db['name'])) $errors[] = 'El nombre de la base de datos solo admite letras, números y guion bajo.';
        if ($db['user'] === '') $errors[] = 'Indique el usuario de MySQL/MariaDB.';
        if (!$errors) {
            try {
                $pdo = new PDO('mysql:host=' . $db['host'] . ';port=' . $db['port'] . ';charset=utf8mb4', $db['user'], $db['password'], [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
                if ($db['create']) {
                    $pdo->exec('CREATE DATABASE IF NOT EXISTS `' . $db['name'] . '` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci');
                }
                $pdo->exec('USE `' . $db['name'] . '`');
                $version = (string) $pdo->query('SELECT VERSION()')->fetchColumn();
                $_SESSION['sihgem_db_ok'] = 'Conexión correcta · MySQL/MariaDB ' . $version;
            } catch (Throwable $error) {
                $errors[] = 'No fue posible conectar: ' . $error->getMessage();
            }
        }
        if ($errors) {
            $state['db'] = $db;
            save_state($state);
        } else {
            $state['db'] = $db;
            save_state($state);
            redirect('?step=entity');
        }
    }

    if ($step === 'entity') {
        $entity = [
            'name' => trim((string) ($_POST['name'] ?? '')),
            'legalName' => trim((string) ($_POST['legalName'] ?? '')),
            'taxId' => trim((string) ($_POST['taxId'] ?? '')),
            'address' => trim((string) ($_POST['address'] ?? '')),
            'phone' => trim((string) ($_POST['phone'] ?? '')),
            'email' => trim((string) ($_POST['email'] ?? '')),
            'currency' => (string) ($_POST['currency'] ?? 'CUP'),
            'currencySymbol' => trim((string) ($_POST['currencySymbol'] ?? '$')) ?: '$',
            'footerNote' => trim((string) ($_POST['footerNote'] ?? '')),
        ];
        if (mb_strlen($entity['name']) < 2) $errors[] = 'Indique el nombre de la entidad.';
        if (mb_strlen($entity['legalName']) < 2) $errors[] = 'Indique la razón social o nombre legal.';
        if ($entity['email'] !== '' && !filter_var($entity['email'], FILTER_VALIDATE_EMAIL)) $errors[] = 'El correo de la entidad no es válido.';
        if (!array_key_exists($entity['currency'], $CURRENCIES)) $entity['currency'] = 'CUP';
        $state['entity'] = $entity;
        save_state($state);
        if (!$errors) redirect('?step=modules');
    }

    if ($step === 'modules') {
        $selected = array_values(array_intersect(array_keys($MODULES), (array) ($_POST['modules'] ?? [])));
        if (!$selected) $errors[] = 'Seleccione al menos un módulo.';
        $state['modules'] = $selected;
        save_state($state);
        if (!$errors) redirect('?step=admin');
    }

    if ($step === 'admin') {
        $admin = $state['admin'];
        $admin['username'] = trim((string) ($_POST['username'] ?? ''));
        $admin['fullName'] = trim((string) ($_POST['fullName'] ?? ''));
        $admin['email'] = trim((string) ($_POST['email'] ?? ''));
        $password = (string) ($_POST['password'] ?? '');
        $confirm = (string) ($_POST['confirm'] ?? '');
        if ($password === '' && $admin['password'] !== '') {
            $password = $admin['password'];
            $confirm = $admin['password'];
        }
        if (!preg_match('/^[A-Za-z0-9._-]{3,40}$/', $admin['username'])) $errors[] = 'El usuario admite de 3 a 40 caracteres: letras, números, punto, guion o guion bajo.';
        if (mb_strlen($admin['fullName']) < 3) $errors[] = 'Indique el nombre completo del administrador.';
        if ($admin['email'] !== '' && !filter_var($admin['email'], FILTER_VALIDATE_EMAIL)) $errors[] = 'El correo del administrador no es válido.';
        if (strlen($password) < 8) $errors[] = 'La contraseña debe tener al menos 8 caracteres.';
        if ($password !== $confirm) $errors[] = 'La confirmación no coincide con la contraseña.';
        $admin['password'] = $password;
        $state['admin'] = $admin;
        save_state($state);
        if (!$errors) redirect('?step=summary');
    }

    if ($step === 'summary' && $action === 'install') {
        install($state, $state['modules'], $apiDir, $baseSeed, $storageDir, $lockFile, $errors);
    }
}

/**
 * Ejecuta la instalación y deja el resultado en la sesión.
 */
function install(array $state, array $modules, string $apiDir, string $baseSeed, string $storageDir, string $lockFile, array &$errors): void
{
    @set_time_limit(0);
    $db = $state['db'];
    $entity = $state['entity'];
    $admin = $state['admin'];

    // 1. Archivo .env de la API
    $envExample = (string) file_get_contents(dirname($apiDir) . '/../.env.example');
    $databaseUrl = 'mysql://' . rawurlencode($db['user']) . ':' . rawurlencode($db['password']) . '@' . $db['host'] . ':' . $db['port'] . '/' . $db['name'];
    $env = preg_replace('/^DATABASE_URL=.*$/m', 'DATABASE_URL="' . $databaseUrl . '"', $envExample);
    $env = str_replace('# Base de datos PostgreSQL', '# Base de datos MySQL / MariaDB (instalador)', (string) $env);
    $env = preg_replace('/^JWT_SECRET=.*$/m', 'JWT_SECRET="' . bin2hex(random_bytes(32)) . '"', (string) $env);
    $envFile = $apiDir . '/.env';
    if (is_file($envFile)) {
        @copy($envFile, $envFile . '.bak-' . date('Ymd-His'));
    }
    if (file_put_contents($envFile, $env) === false) {
        $errors[] = 'No fue posible escribir ' . $envFile;
        return;
    }

    // 2. Esquema MySQL derivado del esquema Prisma principal
    $schemaSource = (string) file_get_contents($apiDir . '/prisma/schema.prisma');
    $schemaMysql = (string) preg_replace('/provider\s*=\s*"postgresql"/', 'provider = "mysql"', $schemaSource, 1);
    if (file_put_contents($apiDir . '/prisma/schema.mysql.prisma', $schemaMysql) === false) {
        $errors[] = 'No fue posible generar prisma/schema.mysql.prisma';
        return;
    }

    // 3. Configuración temporal para el sembrador
    $config = [
        'baseSeed' => $baseSeed,
        'entity' => array_merge($entity, ['enabledModules' => $modules]),
        'admin' => [
            'username' => $admin['username'],
            'fullName' => $admin['fullName'],
            'email' => $admin['email'],
            'password' => $admin['password'],
        ],
    ];
    $configPath = $storageDir . '/install-config-' . bin2hex(random_bytes(4)) . '.json';
    file_put_contents($configPath, json_encode($config, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES));

    $isWindows = DIRECTORY_SEPARATOR === '\\';
    $npx = $isWindows ? 'npx.cmd' : 'npx';
    $commands = [
        'Estructura de la base de datos' => $npx . ' prisma db push --schema prisma/schema.mysql.prisma --skip-generate',
        'Cliente Prisma para MySQL' => $npx . ' prisma generate --schema prisma/schema.mysql.prisma',
        'Catálogos y administrador' => 'node scripts/install-seed.mjs ' . escapeshellarg($configPath),
    ];

    $canRun = function_exists('proc_open');
    $log = [];
    $log[] = 'Instalador SiHGEM ' . INSTALLER_VERSION . ' · ' . date('Y-m-d H:i:s');
    $log[] = 'Base de datos: mysql://' . $db['user'] . '@' . $db['host'] . ':' . $db['port'] . '/' . $db['name'];
    $log[] = '';

    if (!$canRun) {
        $manualConfig = $storageDir . '/install-config.json';
        @copy($configPath, $manualConfig);
        @unlink($configPath);
        $_SESSION['install_log'] = implode("\n", array_merge($log, [
            'No se pueden ejecutar comandos desde PHP (proc_open deshabilitado).',
            'La configuración quedó en: ' . $manualConfig,
            '',
            'Ejecute manualmente desde ' . $apiDir . ':',
            '  ' . $npx . ' prisma db push --schema prisma/schema.mysql.prisma',
            '  ' . $npx . ' prisma generate --schema prisma/schema.mysql.prisma',
            '  node scripts/install-seed.mjs ' . $manualConfig,
            '',
            'Elimine install-config.json después de usarlo (contiene la clave del administrador).',
        ]));
        $_SESSION['install_manual'] = true;
        redirect('?step=done');
    }

    $failed = false;
    foreach ($commands as $label => $command) {
        $log[] = '$ ' . $command;
        $result = run_command($command, $apiDir);
        $log[] = $result['output'] !== '' ? $result['output'] : '(sin salida)';
        $log[] = '';
        if (!$result['ok']) {
            $failed = true;
            $log[] = '[FALLÓ] ' . $label . '. Corrija el problema y reintente.';
            break;
        }
    }
    @unlink($configPath);

    if ($failed) {
        $_SESSION['install_log'] = implode("\n", $log);
        $errors[] = 'La instalación no terminó. Revise el registro y vuelva a intentarlo.';
        return;
    }

    $lock = [
        'installerVersion' => INSTALLER_VERSION,
        'installedAt' => date('c'),
        'entity' => $entity['name'],
        'modules' => $modules,
        'admin' => $admin['username'],
        'database' => $db['name'] . '@' . $db['host'] . ':' . $db['port'],
    ];
    file_put_contents($lockFile, json_encode($lock, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT));
    $_SESSION['install_log'] = implode("\n", $log);
    $_SESSION['install_manual'] = false;
    redirect('?step=done');
}

/**
 * Ejecuta un comando y devuelve su salida combinada.
 */
function run_command(string $command, string $cwd): array
{
    $descriptors = [1 => ['pipe', 'w'], 2 => ['pipe', 'w']];
    $process = @proc_open($command, $descriptors, $pipes, $cwd);
    if (!is_resource($process)) {
        return ['ok' => false, 'output' => 'No fue posible iniciar el proceso.'];
    }
    $output = (string) stream_get_contents($pipes[1]);
    $error = (string) stream_get_contents($pipes[2]);
    fclose($pipes[1]);
    fclose($pipes[2]);
    $code = proc_close($process);
    return ['ok' => $code === 0, 'output' => trim($output . "\n" . $error)];
}

$title = 'Instalación de SiHGEM';
?>
<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title><?= h($title) ?> · <?= h(INSTALLER_VERSION) ?></title>
  <link rel="stylesheet" href="assets/style.css">
</head>
<body>
<div class="shell">
  <div class="brand">
    <div class="brand-logo">S</div>
    <div>
      <h1>SiHGEM</h1>
      <p>Sistema Integral Híbrido de Gestión Empresarial Mixta</p>
    </div>
    <div style="margin-left:auto;text-align:right">
      <span class="badge badge-blue">Instalador</span>
      <div style="font-size:10.5px;color:#94a3b8;margin-top:4px"><?= h(INSTALLER_VERSION) ?></div>
    </div>
  </div>

  <?php if ($step !== 'done'): ?>
  <div class="steps">
    <?php foreach (STEP_ORDER as $index => $name):
        $labels = ['requirements' => 'Requisitos', 'database' => 'Base de datos', 'entity' => 'Entidad', 'modules' => 'Módulos', 'admin' => 'Administrador', 'summary' => 'Instalar'];
        $currentIndex = array_search($step, STEP_ORDER, true);
        $class = $name === $step ? 'active' : ($index < (int) $currentIndex ? 'done' : '');
    ?>
      <span class="<?= h($class) ?>"><?= $index + 1 ?>. <?= h($labels[$name]) ?></span>
    <?php endforeach; ?>
  </div>
  <?php endif; ?>

  <div class="card">
  <?php if ($installed && $step !== 'done'): ?>
    <div class="card-head">
      <h2>SiHGEM ya está instalado</h2>
      <p>El instalador detectó el archivo <code>installer/installed.lock</code>.</p>
    </div>
    <div class="card-body">
      <div class="summary">
        <div><span>Entidad</span><span><?= h($lock['entity'] ?? '') ?></span></div>
        <div><span>Administrador</span><span><?= h($lock['admin'] ?? '') ?></span></div>
        <div><span>Base de datos</span><span><?= h($lock['database'] ?? '') ?></span></div>
        <div><span>Instalado</span><span><?= h($lock['installedAt'] ?? '') ?></span></div>
        <div><span>Versión del instalador</span><span><?= h($lock['installerVersion'] ?? '') ?></span></div>
        <div><span>Módulos</span><span><?= h(implode(', ', $lock['modules'] ?? [])) ?></span></div>
      </div>
      <div class="notice notice-warn">
        Para reinstalar elimine manualmente <code>installer/installed.lock</code> y vuelva a abrir esta página.
        Si solo desea usar el sistema, inicie la API y abra su navegador.
      </div>
      <div class="actions">
        <span></span>
        <a class="btn btn-primary" href="http://localhost:4000" target="_blank" rel="noreferrer">Abrir SiHGEM</a>
      </div>
    </div>

  <?php elseif ($step === 'requirements'): ?>
    <div class="card-head">
      <h2>Requisitos del servidor</h2>
      <p>Comprobación del entorno PHP, la base de datos y el proyecto antes de instalar.</p>
    </div>
    <div class="card-body">
      <?php foreach ($checks as $check): ?>
        <div class="check">
          <b><?= h($check['label']) ?></b>
          <span class="<?= h($check['status']) ?>">
            <?= $check['status'] === 'ok' ? 'Correcto' : ($check['status'] === 'warn' ? 'Aviso' : 'Falta') ?>
            <span style="font-weight:400;color:#94a3b8"> · <?= h($check['detail']) ?></span>
          </span>
        </div>
      <?php endforeach; ?>
      <?php if ($blocking): ?>
        <div class="notice notice-danger">Corrija los requisitos marcados como «Falta» antes de continuar.</div>
      <?php else: ?>
        <div class="notice notice-ok">El servidor cumple los requisitos mínimos. Los avisos son opcionales.</div>
      <?php endif; ?>
      <div class="actions">
        <span></span>
        <?php if ($blocking): ?>
          <button class="btn btn-primary" disabled>Continuar</button>
        <?php else: ?>
          <a class="btn btn-primary" href="?step=database">Continuar →</a>
        <?php endif; ?>
      </div>
    </div>

  <?php elseif ($step === 'database'): ?>
    <div class="card-head">
      <h2>Conexión a la base de datos</h2>
      <p>MySQL o MariaDB (XAMPP, phpMyAdmin, WAMP, Laragon…). Si ya tiene un servidor para Joomla u otra web, use una base de datos distinta para SiHGEM.</p>
    </div>
    <div class="card-body">
      <?php if ($errors): ?><div class="notice notice-danger"><ul><?php foreach ($errors as $error): ?><li><?= h($error) ?></li><?php endforeach; ?></ul></div><?php endif; ?>
      <?php if (!empty($_SESSION['sihgem_db_ok']) && !$errors): ?><div class="notice notice-ok"><?= h($_SESSION['sihgem_db_ok']) ?></div><?php endif; ?>
      <form method="post">
        <?= csrf_field() ?>
        <div class="grid two">
          <label class="field"><span>Servidor</span><input type="text" name="host" value="<?= h($state['db']['host']) ?>" required></label>
          <label class="field"><span>Puerto</span><input type="text" name="port" value="<?= h($state['db']['port']) ?>" required></label>
          <label class="field"><span>Base de datos</span><input type="text" name="name" value="<?= h($state['db']['name']) ?>" required><small>Se crea si no existe.</small></label>
          <label class="field"><span>Usuario</span><input type="text" name="user" value="<?= h($state['db']['user']) ?>" required></label>
          <label class="field"><span>Contraseña</span><input type="password" name="password" value="" placeholder="<?= $state['db']['password'] !== '' ? '•••••••• (guardada)' : 'sin contraseña' ?>" autocomplete="off"><small>En XAMPP el usuario root suele no tener contraseña.</small></label>
          <label class="field" style="display:flex;align-items:flex-end;gap:8px;padding-bottom:8px">
            <input type="checkbox" name="create" value="1" style="width:auto" <?= $state['db']['create'] ? 'checked' : '' ?>>
            <span style="margin:0;text-transform:none;letter-spacing:0;font-size:12px;color:#334155">Crear la base de datos si no existe</span>
          </label>
        </div>
        <div class="actions">
          <a class="btn btn-ghost" href="?step=requirements">← Atrás</a>
          <button class="btn btn-primary" type="submit">Probar conexión y continuar →</button>
        </div>
      </form>
    </div>

  <?php elseif ($step === 'entity'): ?>
    <div class="card-head">
      <h2>Datos de la entidad</h2>
      <p>Se mostrarán en el sistema, en los reportes y en los documentos impresos.</p>
    </div>
    <div class="card-body">
      <?php if ($errors): ?><div class="notice notice-danger"><ul><?php foreach ($errors as $error): ?><li><?= h($error) ?></li><?php endforeach; ?></ul></div><?php endif; ?>
      <form method="post">
        <?= csrf_field() ?>
        <div class="grid two">
          <label class="field"><span>Nombre de la entidad</span><input type="text" name="name" value="<?= h($state['entity']['name']) ?>" maxlength="120" required></label>
          <label class="field"><span>Razón social / nombre legal</span><input type="text" name="legalName" value="<?= h($state['entity']['legalName']) ?>" maxlength="160" required></label>
          <label class="field"><span>Identificación fiscal</span><input type="text" name="taxId" value="<?= h($state['entity']['taxId']) ?>" maxlength="40"></label>
          <label class="field"><span>Teléfono</span><input type="text" name="phone" value="<?= h($state['entity']['phone']) ?>" maxlength="40"></label>
          <label class="field"><span>Correo</span><input type="email" name="email" value="<?= h($state['entity']['email']) ?>" maxlength="120"></label>
          <label class="field"><span>Moneda</span>
            <select name="currency">
              <?php foreach ($CURRENCIES as $code => $label): ?>
                <option value="<?= h($code) ?>" <?= $state['entity']['currency'] === $code ? 'selected' : '' ?>><?= h($label) ?></option>
              <?php endforeach; ?>
            </select>
          </label>
          <label class="field"><span>Símbolo monetario</span><input type="text" name="currencySymbol" value="<?= h($state['entity']['currencySymbol']) ?>" maxlength="4"></label>
          <label class="field"><span>Dirección</span><input type="text" name="address" value="<?= h($state['entity']['address']) ?>" maxlength="200"></label>
          <label class="field" style="grid-column:1/-1"><span>Nota al pie de documentos</span><input type="text" name="footerNote" value="<?= h($state['entity']['footerNote']) ?>" maxlength="200"><small>Opcional: aparece en facturas y reportes.</small></label>
        </div>
        <div class="actions">
          <a class="btn btn-ghost" href="?step=database">← Atrás</a>
          <button class="btn btn-primary" type="submit">Continuar →</button>
        </div>
      </form>
    </div>

  <?php elseif ($step === 'modules'): ?>
    <div class="card-head">
      <h2>Módulos a instalar</h2>
      <p>Los módulos desmarcados no aparecerán en el menú del sistema. Podrá volver a habilitarlos editando la configuración de la entidad.</p>
    </div>
    <div class="card-body">
      <?php if ($errors): ?><div class="notice notice-danger"><ul><?php foreach ($errors as $error): ?><li><?= h($error) ?></li><?php endforeach; ?></ul></div><?php endif; ?>
      <form method="post">
        <?= csrf_field() ?>
        <div class="modules">
          <?php foreach ($MODULES as $key => $info): ?>
            <label class="module">
              <input type="checkbox" name="modules[]" value="<?= h($key) ?>" <?= in_array($key, $state['modules'], true) ? 'checked' : '' ?>>
              <span><strong><?= h($info[0]) ?></strong><small><?= h($info[1]) ?></small></span>
            </label>
          <?php endforeach; ?>
        </div>
        <div class="actions">
          <a class="btn btn-ghost" href="?step=entity">← Atrás</a>
          <button class="btn btn-primary" type="submit">Continuar →</button>
        </div>
      </form>
    </div>

  <?php elseif ($step === 'admin'): ?>
    <div class="card-head">
      <h2>Administrador del sitio</h2>
      <p>Primer usuario del sistema. Por seguridad deberá cambiar la contraseña al iniciar sesión y verá un tour guiado por los módulos.</p>
    </div>
    <div class="card-body">
      <?php if ($errors): ?><div class="notice notice-danger"><ul><?php foreach ($errors as $error): ?><li><?= h($error) ?></li><?php endforeach; ?></ul></div><?php endif; ?>
      <form method="post">
        <?= csrf_field() ?>
        <div class="grid two">
          <label class="field"><span>Usuario</span><input type="text" name="username" value="<?= h($state['admin']['username']) ?>" maxlength="40" required></label>
          <label class="field"><span>Nombre completo</span><input type="text" name="fullName" value="<?= h($state['admin']['fullName']) ?>" maxlength="120" required></label>
          <label class="field"><span>Correo</span><input type="email" name="email" value="<?= h($state['admin']['email']) ?>" maxlength="120"></label>
          <label class="field"><span>Contraseña inicial</span><input type="password" name="password" value="" placeholder="<?= $state['admin']['password'] !== '' ? '•••••••• (guardada)' : 'mínimo 8 caracteres' ?>" autocomplete="new-password"><small>Por defecto: Admin123* · se pedirá cambiarla al entrar.</small></label>
          <label class="field"><span>Confirmar contraseña</span><input type="password" name="confirm" value="" placeholder="repita la contraseña" autocomplete="new-password"></label>
        </div>
        <div class="actions">
          <a class="btn btn-ghost" href="?step=modules">← Atrás</a>
          <button class="btn btn-primary" type="submit">Continuar →</button>
        </div>
      </form>
    </div>

  <?php elseif ($step === 'summary'): ?>
    <div class="card-head">
      <h2>Resumen e instalación</h2>
      <p>Revise los datos. Se crearán las tablas, los catálogos base y el administrador; no se agregarán datos de ejemplo.</p>
    </div>
    <div class="card-body">
      <?php if ($errors): ?><div class="notice notice-danger"><ul><?php foreach ($errors as $error): ?><li><?= h($error) ?></li><?php endforeach; ?></ul></div><?php endif; ?>
      <?php if (!empty($_SESSION['install_log'])): ?>
        <div class="notice notice-warn">Registro del último intento:</div>
        <pre class="log"><?= h($_SESSION['install_log']) ?></pre>
      <?php endif; ?>
      <div class="summary">
        <div><span>Base de datos</span><span><?= h($state['db']['user'] . '@' . $state['db']['host'] . ':' . $state['db']['port'] . '/' . $state['db']['name']) ?></span></div>
        <div><span>Entidad</span><span><?= h($state['entity']['name']) ?></span></div>
        <div><span>Nombre legal</span><span><?= h($state['entity']['legalName']) ?></span></div>
        <div><span>Dirección</span><span><?= h($state['entity']['address'] !== '' ? $state['entity']['address'] : '—') ?></span></div>
        <div><span>Administrador</span><span><?= h($state['admin']['username']) ?> · <?= h($state['admin']['fullName']) ?></span></div>
        <div><span>Módulos</span><span><?= h(implode(', ', $state['modules'])) ?></span></div>
        <div><span>Versión del instalador</span><span><?= h(INSTALLER_VERSION) ?></span></div>
      </div>
      <div class="notice notice-info">
        El primer acceso del administrador obligará a cambiar la contraseña y mostrará un tour por los módulos.
        Los usuarios creados desde Recursos Humanos reciben el mismo tour.
      </div>
      <form method="post">
        <?= csrf_field() ?>
        <input type="hidden" name="action" value="install">
        <div class="actions">
          <a class="btn btn-ghost" href="?step=admin">← Atrás</a>
          <button class="btn btn-primary" type="submit">Instalar ahora</button>
        </div>
      </form>
    </div>

  <?php elseif ($step === 'done'): ?>
    <div class="card-head">
      <h2><?= !empty($_SESSION['install_manual']) ? 'Instalación pendiente de ejecutar' : '¡Instalación completada!' ?></h2>
      <p><?= !empty($_SESSION['install_manual']) ? 'PHP no puede ejecutar comandos; siga las instrucciones del registro.' : 'SiHGEM quedó configurado y listo para el primer acceso.' ?></p>
    </div>
    <div class="card-body">
      <?php if (!empty($_SESSION['install_manual'])): ?>
        <div class="notice notice-warn">Ejecute los comandos del registro y después elimine el archivo de configuración temporal.</div>
      <?php else: ?>
        <div class="notice notice-ok">Base de datos creada, catálogos cargados y administrador <b><?= h($state['admin']['username']) ?></b> registrado.</div>
      <?php endif; ?>
      <?php if (!empty($_SESSION['install_log'])): ?>
        <pre class="log"><?= h($_SESSION['install_log']) ?></pre>
      <?php endif; ?>
      <div class="notice notice-info">
        <b>Cómo iniciar el sistema</b>
        <pre class="commands">cd apps/api
npm run dev</pre>
        La API sirve la web compilada en <code>http://localhost:4000</code>. Para desarrollo de la interfaz:
        <pre class="commands">cd apps/web
npm run dev</pre>
        En el primer acceso use el usuario y la contraseña indicados en el instalador; el sistema le pedirá cambiarla.
      </div>
      <div class="actions">
        <span></span>
        <a class="btn btn-primary" href="http://localhost:4000" target="_blank" rel="noreferrer">Abrir SiHGEM</a>
      </div>
    </div>
  <?php endif; ?>
  </div>

  <div class="foot">
    SiHGEM · Instalador <b><?= h(INSTALLER_VERSION) ?></b> · Compatible con MySQL, MariaDB, XAMPP y phpMyAdmin
  </div>
</div>
</body>
</html>

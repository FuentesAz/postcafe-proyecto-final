<?php
ini_set('display_errors', '0');
error_reporting(E_ALL);
if (ob_get_level() === 0) {
    ob_start();
}

register_shutdown_function(function () {
    $err = error_get_last();
    if ($err && in_array($err['type'], [E_ERROR, E_PARSE, E_CORE_ERROR, E_COMPILE_ERROR, E_USER_ERROR], true)) {
        while (ob_get_level() > 0) {
            ob_end_clean();
        }
        if (!headers_sent()) {
            http_response_code(500);
            header('Content-Type: application/json; charset=utf-8');
        }
        echo json_encode([
            'ok'    => false,
            'error' => 'Error interno en PHP: ' . $err['message'] . ' (línea ' . $err['line'] . ')',
        ], JSON_UNESCAPED_UNICODE);
    }
});

if (session_status() === PHP_SESSION_NONE) {
    if (defined('PHP_VERSION_ID') && PHP_VERSION_ID >= 70300) {
        session_set_cookie_params([
            'lifetime' => 0,
            'path'     => '/',
            'httponly' => true,
            'samesite' => 'Lax',
        ]);
    } else {
        session_set_cookie_params(0, '/');
    }
    @session_start();
}

header('Content-Type: application/json; charset=utf-8');

$DB_HOST = getenv('POSCAFE_DB_HOST') ?: (getenv('MYSQLHOST') ?: '127.0.0.1');
$DB_PORT = getenv('POSCAFE_DB_PORT') ?: (getenv('MYSQLPORT') ?: '3306');
$DB_NAME = getenv('POSCAFE_DB_NAME') ?: (getenv('MYSQLDATABASE') ?: 'poscafe');
$DB_USER = getenv('POSCAFE_DB_USER') ?: (getenv('MYSQLUSER') ?: 'root');
$DB_PASS = getenv('POSCAFE_DB_PASS') !== false
    ? getenv('POSCAFE_DB_PASS')
    : (getenv('MYSQLPASSWORD') !== false ? getenv('MYSQLPASSWORD') : '');

/**
 * Devuelve una instancia PDO conectada a MySQL, o null si
 * el servicio MySQL no está activo (permitiendo respaldo en $_SESSION).
 */
function obtenerConexion(): ?PDO {
    static $pdo = false;
    global $DB_HOST, $DB_PORT, $DB_NAME, $DB_USER, $DB_PASS;

    if ($pdo !== false) {
        return $pdo;
    }

    try {
        $dsn = "mysql:host={$DB_HOST};port={$DB_PORT};dbname={$DB_NAME};charset=utf8mb4";
        $pdo = new PDO($dsn, $DB_USER, $DB_PASS, [
            PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES   => false,
        ]);
        asegurarEsquemaCompatible($pdo);
        return $pdo;
    } catch (PDOException $e) {
        $pdo = null;
        return null;
    }
}

/**
 * Asegura columnas de estado (activo / estado) si la BD fue importada
 * con una versión anterior de sql/poscafe.sql.
 */
function asegurarEsquemaCompatible(PDO $pdo): void {
    try {
        $colsUsuarios = $pdo->query("SHOW COLUMNS FROM usuarios LIKE 'activo'")->fetchAll();
        if (count($colsUsuarios) === 0) {
            $pdo->exec("ALTER TABLE usuarios ADD COLUMN activo TINYINT(1) NOT NULL DEFAULT 1 AFTER rol");
        }
        $colsProductos = $pdo->query("SHOW COLUMNS FROM productos LIKE 'activo'")->fetchAll();
        if (count($colsProductos) === 0) {
            $pdo->exec("ALTER TABLE productos ADD COLUMN activo TINYINT(1) NOT NULL DEFAULT 1 AFTER categoria_id");
        }
        $colsVentas = $pdo->query("SHOW COLUMNS FROM ventas LIKE 'estado'")->fetchAll();
        if (count($colsVentas) === 0) {
            $pdo->exec("ALTER TABLE ventas ADD COLUMN estado ENUM('Completada', 'Cancelada') NOT NULL DEFAULT 'Completada' AFTER total");
        }
    } catch (Throwable $e) {
        // Ignora si no tiene permisos ALTER; las consultas manejan respaldo seguro
    }
}

/**
 * Inicializa las estructuras en $_SESSION para el carrito y datos de respaldo.
 */
function inicializarSesion(): void {
    if (!isset($_SESSION['carrito']) || !is_array($_SESSION['carrito'])) {
        $_SESSION['carrito'] = [];
    }
    if (!isset($_SESSION['productos_respaldo'])) {
        $_SESSION['productos_respaldo'] = [
            ['id' => 1,  'nombre' => 'Espresso',              'descripcion' => 'Shot sencillo de café de la casa',       'precio' => 35.0, 'existencias' => 40, 'categoriaId' => 1, 'activo' => true],
            ['id' => 2,  'nombre' => 'Americano',             'descripcion' => 'Espresso con agua caliente',             'precio' => 40.0, 'existencias' => 40, 'categoriaId' => 1, 'activo' => true],
            ['id' => 3,  'nombre' => 'Capuchino',             'descripcion' => 'Espresso con leche y espuma',            'precio' => 55.0, 'existencias' => 30, 'categoriaId' => 1, 'activo' => true],
            ['id' => 4,  'nombre' => 'Latte',                 'descripcion' => 'Espresso con abundante leche vaporizada','precio' => 58.0, 'existencias' => 30, 'categoriaId' => 1, 'activo' => true],
            ['id' => 5,  'nombre' => 'Frappé de moka',        'descripcion' => 'Café frío con chocolate y hielo',        'precio' => 68.0, 'existencias' => 20, 'categoriaId' => 2, 'activo' => true],
            ['id' => 6,  'nombre' => 'Té helado de limón',    'descripcion' => 'Té negro con limón y hielo',             'precio' => 45.0, 'existencias' => 25, 'categoriaId' => 2, 'activo' => true],
            ['id' => 7,  'nombre' => 'Limonada mineral',      'descripcion' => 'Limón natural con agua mineral',         'precio' => 42.0, 'existencias' => 25, 'categoriaId' => 2, 'activo' => true],
            ['id' => 8,  'nombre' => 'Pastel de zanahoria',   'descripcion' => 'Rebanada con betún de queso crema',      'precio' => 60.0, 'existencias' => 6,  'categoriaId' => 3, 'activo' => true],
            ['id' => 9,  'nombre' => 'Galleta de avena',      'descripcion' => 'Galleta artesanal con pasas',            'precio' => 28.0, 'existencias' => 35, 'categoriaId' => 3, 'activo' => true],
            ['id' => 10, 'nombre' => 'Sándwich de pavo',      'descripcion' => 'Pan de masa madre, pavo y queso',        'precio' => 85.0, 'existencias' => 12, 'categoriaId' => 4, 'activo' => true],
            ['id' => 11, 'nombre' => 'Bagel con queso crema', 'descripcion' => 'Bagel tostado con queso crema',          'precio' => 65.0, 'existencias' => 14, 'categoriaId' => 4, 'activo' => true],
            ['id' => 12, 'nombre' => 'Croissant',             'descripcion' => 'Croissant de mantequilla',               'precio' => 38.0, 'existencias' => 18, 'categoriaId' => 4, 'activo' => true],
        ];
    }
    if (!isset($_SESSION['usuarios_respaldo'])) {
        // Hash bcrypt para "cafe1234"
        $hashDemo = '$2y$10$IrHcpdnFMrxiflNyQgXPReIl0kpa3Hb/MspQqO71qeFblQsUXoi3a';
        $_SESSION['usuarios_respaldo'] = [
            ['id' => 1, 'nombre' => 'Administrador de ejemplo', 'correo' => 'admin@poscafe.mx',  'contrasena' => $hashDemo, 'rol' => 'Administrador', 'activo' => true],
            ['id' => 2, 'nombre' => 'Cajero de ejemplo',        'correo' => 'cajero@poscafe.mx', 'contrasena' => $hashDemo, 'rol' => 'Cajero',        'activo' => true],
        ];
    }
}

inicializarSesion();

/**
 * Devuelve solo los campos públicos del usuario (sin hash de contraseña).
 */
function usuarioPublico(array $u): array {
    return [
        'id'     => isset($u['id']) ? (int)$u['id'] : null,
        'nombre' => (string)$u['nombre'],
        'correo' => (string)$u['correo'],
        'rol'    => (string)$u['rol'],
        'activo' => isset($u['activo']) ? (bool)$u['activo'] : true,
    ];
}

/**
 * Verifica que exista una sesión autenticada (y opcionalmente un rol).
 */
function requerirSesion(?string $rolRequerido = null): array {
    $usuario = $_SESSION['usuario'] ?? null;
    if (!$usuario || empty($usuario['correo'])) {
        responderJson(['ok' => false, 'error' => 'Debes iniciar sesión para realizar esta operación.'], 401);
    }
    if ($rolRequerido !== null && ($usuario['rol'] ?? '') !== $rolRequerido) {
        responderJson(['ok' => false, 'error' => 'No tienes permisos suficientes (' . $rolRequerido . ' requerido).'], 403);
    }
    return $usuario;
}

/**
 * Lee el cuerpo JSON o los datos enviados por POST.
 */
function leerDatosEntrada(): array {
    $contenido = file_get_contents('php://input');
    if ($contenido) {
        $decodificado = json_decode($contenido, true);
        if (is_array($decodificado)) {
            return $decodificado;
        }
    }
    return $_POST ?: [];
}

/**
 * Envía una respuesta JSON y termina la ejecución del script.
 */
function responderJson(array $datos, int $codigo = 200): void {
    while (ob_get_level() > 0) {
        ob_end_clean();
    }
    if (!headers_sent()) {
        http_response_code($codigo);
        header('Content-Type: application/json; charset=utf-8');
    }
    echo json_encode($datos, JSON_UNESCAPED_UNICODE);
    exit;
}

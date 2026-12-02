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
 * Asegura que existan las tablas base y las columnas de estado (activo / estado)
 * si la BD fue creada vacía o importada con una versión anterior de sql/poscafe.sql.
 */
function asegurarEsquemaCompatible(PDO $pdo): void {
    try {
        $tablasExistentes = $pdo->query('SHOW TABLES')->fetchAll(PDO::FETCH_COLUMN);
        $requeridas = ['categorias', 'usuarios', 'productos', 'ventas', 'detalle_ventas'];
        $faltanTablas = count(array_diff($requeridas, $tablasExistentes)) > 0;

        if ($faltanTablas) {
            $sentencias = [
                'CREATE TABLE IF NOT EXISTS categorias (
                  id INT AUTO_INCREMENT PRIMARY KEY,
                  nombre VARCHAR(50) NOT NULL UNIQUE
                ) ENGINE=InnoDB',
                "CREATE TABLE IF NOT EXISTS usuarios (
                  id INT AUTO_INCREMENT PRIMARY KEY,
                  nombre VARCHAR(60) NOT NULL,
                  correo VARCHAR(100) NOT NULL UNIQUE,
                  contrasena VARCHAR(255) NOT NULL,
                  rol ENUM('Administrador', 'Cajero') NOT NULL DEFAULT 'Cajero',
                  activo TINYINT(1) NOT NULL DEFAULT 1,
                  creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                ) ENGINE=InnoDB",
                "CREATE TABLE IF NOT EXISTS productos (
                  id INT AUTO_INCREMENT PRIMARY KEY,
                  nombre VARCHAR(50) NOT NULL UNIQUE,
                  descripcion VARCHAR(120) DEFAULT '',
                  precio DECIMAL(10, 2) NOT NULL,
                  existencias INT NOT NULL DEFAULT 0,
                  categoria_id INT NOT NULL,
                  activo TINYINT(1) NOT NULL DEFAULT 1,
                  CONSTRAINT fk_productos_categoria
                    FOREIGN KEY (categoria_id) REFERENCES categorias(id)
                    ON UPDATE CASCADE
                    ON DELETE RESTRICT
                ) ENGINE=InnoDB",
                "CREATE TABLE IF NOT EXISTS ventas (
                  id INT AUTO_INCREMENT PRIMARY KEY,
                  fecha DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                  usuario_id INT NULL,
                  metodo_pago ENUM('Efectivo', 'Tarjeta', 'Transferencia') NOT NULL,
                  subtotal DECIMAL(10, 2) NOT NULL,
                  descuento DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
                  total DECIMAL(10, 2) NOT NULL,
                  estado ENUM('Completada', 'Cancelada') NOT NULL DEFAULT 'Completada',
                  CONSTRAINT fk_ventas_usuario
                    FOREIGN KEY (usuario_id) REFERENCES usuarios(id)
                    ON UPDATE CASCADE
                    ON DELETE SET NULL
                ) ENGINE=InnoDB",
                "CREATE TABLE IF NOT EXISTS detalle_ventas (
                  id INT AUTO_INCREMENT PRIMARY KEY,
                  venta_id INT NOT NULL,
                  producto_id INT NOT NULL,
                  nombre_producto VARCHAR(80) NOT NULL,
                  nota VARCHAR(120) DEFAULT '',
                  cantidad INT NOT NULL,
                  precio_unitario DECIMAL(10, 2) NOT NULL,
                  CONSTRAINT fk_detalle_venta
                    FOREIGN KEY (venta_id) REFERENCES ventas(id)
                    ON UPDATE CASCADE
                    ON DELETE CASCADE,
                  CONSTRAINT fk_detalle_producto
                    FOREIGN KEY (producto_id) REFERENCES productos(id)
                    ON UPDATE CASCADE
                    ON DELETE RESTRICT
                ) ENGINE=InnoDB",
            ];
            foreach ($sentencias as $sql) {
                $pdo->exec($sql);
            }
        }

        if ((int)$pdo->query('SELECT COUNT(*) FROM categorias')->fetchColumn() === 0) {
            $pdo->exec("INSERT INTO categorias (id, nombre) VALUES
              (1, 'Cafés'), (2, 'Bebidas frías'), (3, 'Postres'), (4, 'Alimentos')
              ON DUPLICATE KEY UPDATE nombre = VALUES(nombre)");
        }
        if ((int)$pdo->query('SELECT COUNT(*) FROM usuarios')->fetchColumn() === 0) {
            $pdo->exec('INSERT INTO usuarios (id, nombre, correo, contrasena, rol, activo) VALUES
              (1, \'Administrador de ejemplo\', \'admin@poscafe.mx\', \'$2y$10$IrHcpdnFMrxiflNyQgXPReIl0kpa3Hb/MspQqO71qeFblQsUXoi3a\', \'Administrador\', 1),
              (2, \'Cajero de ejemplo\', \'cajero@poscafe.mx\', \'$2y$10$IrHcpdnFMrxiflNyQgXPReIl0kpa3Hb/MspQqO71qeFblQsUXoi3a\', \'Cajero\', 1)
              ON DUPLICATE KEY UPDATE nombre = VALUES(nombre), contrasena = VALUES(contrasena), rol = VALUES(rol), activo = VALUES(activo)');
        }
        if ((int)$pdo->query('SELECT COUNT(*) FROM productos')->fetchColumn() === 0) {
            $pdo->exec("INSERT INTO productos (id, nombre, descripcion, precio, existencias, categoria_id, activo) VALUES
              (1, 'Espresso', 'Shot sencillo de café de la casa', 35.00, 40, 1, 1),
              (2, 'Americano', 'Espresso con agua caliente', 40.00, 40, 1, 1),
              (3, 'Capuchino', 'Espresso con leche y espuma', 55.00, 30, 1, 1),
              (4, 'Latte', 'Espresso con abundante leche vaporizada', 58.00, 30, 1, 1),
              (5, 'Frappé de moka', 'Café frío con chocolate y hielo', 68.00, 20, 2, 1),
              (6, 'Té helado de limón', 'Té negro con limón y hielo', 45.00, 25, 2, 1),
              (7, 'Limonada mineral', 'Limón natural con agua mineral', 42.00, 25, 2, 1),
              (8, 'Pastel de zanahoria', 'Rebanada con betún de queso crema', 60.00, 6, 3, 1),
              (9, 'Galleta de avena', 'Galleta artesanal con pasas', 28.00, 35, 3, 1),
              (10, 'Sándwich de pavo', 'Pan de masa madre, pavo y queso', 85.00, 12, 4, 1),
              (11, 'Bagel con queso crema', 'Bagel tostado con queso crema', 65.00, 14, 4, 1),
              (12, 'Croissant', 'Croissant de mantequilla', 38.00, 18, 4, 1)
              ON DUPLICATE KEY UPDATE descripcion = VALUES(descripcion), precio = VALUES(precio), existencias = VALUES(existencias), categoria_id = VALUES(categoria_id), activo = VALUES(activo)");
        }
        if ((int)$pdo->query('SELECT COUNT(*) FROM ventas')->fetchColumn() === 0) {
            $pdo->exec("INSERT INTO ventas (id, fecha, usuario_id, metodo_pago, subtotal, descuento, total, estado) VALUES
              (1, DATE_SUB(NOW(), INTERVAL 2 DAY), 2, 'Efectivo', 138.00, 0.00, 138.00, 'Completada'),
              (2, DATE_SUB(NOW(), INTERVAL 1 DAY), 2, 'Tarjeta', 163.00, 16.30, 146.70, 'Completada'),
              (3, DATE_SUB(NOW(), INTERVAL 1 DAY), 1, 'Transferencia', 254.00, 0.00, 254.00, 'Completada')
              ON DUPLICATE KEY UPDATE total = VALUES(total), estado = VALUES(estado)");
            $pdo->exec("INSERT INTO detalle_ventas (id, venta_id, producto_id, nombre_producto, nota, cantidad, precio_unitario) VALUES
              (1, 1, 3, 'Capuchino', '', 2, 55.00),
              (2, 1, 9, 'Galleta de avena', '', 1, 28.00),
              (3, 2, 4, 'Latte', '', 1, 58.00),
              (4, 2, 8, 'Pastel de zanahoria', '', 1, 60.00),
              (5, 2, 6, 'Té helado de limón', '', 1, 45.00),
              (6, 3, 10, 'Sándwich de pavo', '', 2, 85.00),
              (7, 3, 7, 'Limonada mineral', '', 2, 42.00)
              ON DUPLICATE KEY UPDATE cantidad = VALUES(cantidad)");
        }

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

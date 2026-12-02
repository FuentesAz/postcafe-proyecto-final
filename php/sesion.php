<?php
require_once __DIR__ . '/conexion.php';

$metodo = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$accion = $_GET['accion'] ?? '';

if ($metodo === 'GET') {
    responderJson([
        'ok'      => true,
        'sesion'  => $_SESSION['usuario'] ?? null,
        'carrito' => array_values($_SESSION['carrito'] ?? []),
    ]);
}

if ($metodo === 'POST') {
    $datos  = leerDatosEntrada();
    $accion = $datos['accion'] ?? $accion;

    if ($accion === 'cerrar') {
        unset($_SESSION['usuario']);
        responderJson(['ok' => true, 'sesion' => null]);
    }

    $correo     = trim((string)($datos['correo'] ?? ''));
    $contrasena = (string)($datos['contrasena'] ?? '');

    if ($correo === '' || $contrasena === '') {
        responderJson(['ok' => false, 'error' => 'Escribe tu correo electrónico y contraseña.'], 400);
    }

    $pdo = obtenerConexion();
    $filaUsuario = null;

    if ($pdo) {
        $stmt = $pdo->prepare('SELECT id, nombre, correo, contrasena, rol, activo FROM usuarios WHERE LOWER(correo) = LOWER(:correo) LIMIT 1');
        $stmt->execute([':correo' => $correo]);
        $filaUsuario = $stmt->fetch() ?: null;
    } else {
        foreach ($_SESSION['usuarios_respaldo'] as $u) {
            if (strtolower($u['correo']) === strtolower($correo)) {
                $filaUsuario = $u;
                break;
            }
        }
    }

    if (!$filaUsuario || !password_verify($contrasena, (string)($filaUsuario['contrasena'] ?? ''))) {
        responderJson(['ok' => false, 'error' => 'Correo o contraseña incorrectos.'], 401);
    }

    if (isset($filaUsuario['activo']) && !(bool)$filaUsuario['activo']) {
        responderJson(['ok' => false, 'error' => 'Tu cuenta está desactivada. Contacta al Administrador.'], 403);
    }

    if (session_status() === PHP_SESSION_ACTIVE && !headers_sent()) {
        @session_regenerate_id(true);
    }

    $sesion = usuarioPublico($filaUsuario);
    $_SESSION['usuario'] = $sesion;

    responderJson([
        'ok'     => true,
        'sesion' => $sesion,
    ]);
}

if ($metodo === 'DELETE') {
    unset($_SESSION['usuario']);
    responderJson(['ok' => true, 'sesion' => null]);
}

responderJson(['ok' => false, 'error' => 'Método no permitido.'], 405);

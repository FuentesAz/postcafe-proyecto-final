<?php
require_once __DIR__ . '/conexion.php';

$pdo = obtenerConexion();

if ($pdo) {
    $conteos = [
        'categorias' => (int)$pdo->query('SELECT COUNT(*) FROM categorias')->fetchColumn(),
        'productos'  => (int)$pdo->query('SELECT COUNT(*) FROM productos')->fetchColumn(),
        'usuarios'   => (int)$pdo->query('SELECT COUNT(*) FROM usuarios')->fetchColumn(),
        'ventas'     => (int)$pdo->query('SELECT COUNT(*) FROM ventas')->fetchColumn(),
        'carrito'    => count($_SESSION['carrito'] ?? []),
    ];
    $motor = 'PHP + MySQL (PDO)';
} else {
    $conteos = [
        'categorias' => 4,
        'productos'  => count($_SESSION['productos_respaldo'] ?? []),
        'usuarios'   => count($_SESSION['usuarios_respaldo'] ?? []),
        'ventas'     => count($_SESSION['ventas_respaldo'] ?? []),
        'carrito'    => count($_SESSION['carrito'] ?? []),
    ];
    $motor = 'PHP (respaldo en $_SESSION)';
}

responderJson([
    'ok'           => true,
    'motor'        => $motor,
    'bdConectada'  => (bool)$pdo,
    'sesionActiva' => !empty($_SESSION['usuario']),
    'usuario'      => $_SESSION['usuario'] ?? null,
    'conteos'      => $conteos,
]);

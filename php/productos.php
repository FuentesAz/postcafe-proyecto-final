<?php
require_once __DIR__ . '/conexion.php';

$metodo = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$datos  = $metodo === 'GET' ? $_GET : leerDatosEntrada();
$accion = $datos['accion'] ?? ($_GET['accion'] ?? ($metodo === 'GET' ? 'listar' : 'guardar'));
$pdo    = obtenerConexion();

if ($metodo === 'GET' && $accion === 'categorias') {
    if ($pdo) {
        $filas = $pdo->query('SELECT id, nombre FROM categorias ORDER BY id ASC')->fetchAll();
        $categorias = array_map(function ($f) {
            return ['id' => (int)$f['id'], 'nombre' => $f['nombre']];
        }, $filas);
    } else {
        $categorias = [
            ['id' => 1, 'nombre' => 'Cafés'],
            ['id' => 2, 'nombre' => 'Bebidas frías'],
            ['id' => 3, 'nombre' => 'Postres'],
            ['id' => 4, 'nombre' => 'Alimentos'],
        ];
    }
    responderJson(['ok' => true, 'categorias' => $categorias]);
}

if ($metodo === 'GET' || $accion === 'listar') {
    if ($pdo) {
        $filas = $pdo->query('SELECT id, nombre, descripcion, precio, existencias, categoria_id, activo FROM productos ORDER BY id ASC')->fetchAll();
        $productos = array_map(function ($f) {
            return [
                'id'          => (int)$f['id'],
                'nombre'      => $f['nombre'],
                'descripcion' => $f['descripcion'] ?? '',
                'precio'      => (float)$f['precio'],
                'existencias' => (int)$f['existencias'],
                'categoriaId' => (int)$f['categoria_id'],
                'activo'      => (bool)($f['activo'] ?? 1),
            ];
        }, $filas);
    } else {
        $productos = array_values($_SESSION['productos_respaldo']);
    }
    responderJson(['ok' => true, 'productos' => $productos]);
}

if ($accion === 'existencias') {
    requerirSesion();
    $id       = (int)($datos['id'] ?? 0);
    $cantidad = max(0, (int)($datos['existencias'] ?? 0));

    if ($id <= 0) {
        responderJson(['ok' => false, 'error' => 'Producto inválido.'], 400);
    }

    if ($pdo) {
        $stmt = $pdo->prepare('UPDATE productos SET existencias = :e WHERE id = :id');
        $stmt->execute([':e' => $cantidad, ':id' => $id]);
    } else {
        foreach ($_SESSION['productos_respaldo'] as &$p) {
            if ((int)$p['id'] === $id) {
                $p['existencias'] = $cantidad;
                break;
            }
        }
        unset($p);
    }

    responderJson(['ok' => true, 'id' => $id, 'existencias' => $cantidad]);
}

if ($accion === 'estado') {
    requerirSesion('Administrador');
    $id     = (int)($datos['id'] ?? 0);
    $activo = !empty($datos['activo']) ? 1 : 0;

    if ($id <= 0) {
        responderJson(['ok' => false, 'error' => 'Producto inválido.'], 400);
    }

    if ($pdo) {
        $stmt = $pdo->prepare('UPDATE productos SET activo = :a WHERE id = :id');
        $stmt->execute([':a' => $activo, ':id' => $id]);
    } else {
        foreach ($_SESSION['productos_respaldo'] as &$p) {
            if ((int)$p['id'] === $id) {
                $p['activo'] = (bool)$activo;
                break;
            }
        }
        unset($p);
    }

    responderJson(['ok' => true, 'id' => $id, 'activo' => (bool)$activo]);
}

if ($accion === 'eliminar' || $metodo === 'DELETE') {
    requerirSesion('Administrador');
    $id = (int)($datos['id'] ?? ($_GET['id'] ?? 0));
    if ($id <= 0) {
        responderJson(['ok' => false, 'error' => 'ID de producto inválido.'], 400);
    }

    $desactivado = false;
    if ($pdo) {
        try {
            $stmt = $pdo->prepare('DELETE FROM productos WHERE id = :id');
            $stmt->execute([':id' => $id]);
        } catch (PDOException $e) {
            // Si el producto tiene historial en detalle_ventas (FK RESTRICT), se desactiva en lugar de romper
            if ($e->getCode() === '23000') {
                $stmt = $pdo->prepare('UPDATE productos SET activo = 0 WHERE id = :id');
                $stmt->execute([':id' => $id]);
                $desactivado = true;
            } else {
                responderJson(['ok' => false, 'error' => 'No se pudo eliminar el producto.'], 500);
            }
        }
    } else {
        $_SESSION['productos_respaldo'] = array_values(array_filter(
            $_SESSION['productos_respaldo'],
            function ($p) use ($id) {
                return (int)$p['id'] !== $id;
            }
        ));
    }
    responderJson([
        'ok'          => true,
        'eliminado'   => !$desactivado,
        'desactivado' => $desactivado,
        'mensaje'     => $desactivado
            ? 'El producto tiene ventas asociadas; se desactivó del menú para conservar el historial.'
            : 'Producto eliminado.',
    ]);
}

if ($accion === 'guardar') {
    requerirSesion('Administrador');
    $id          = isset($datos['id']) && $datos['id'] !== '' ? (int)$datos['id'] : null;
    $nombre      = trim((string)($datos['nombre'] ?? ''));
    $descripcion = trim((string)($datos['descripcion'] ?? ''));
    $precio      = round((float)($datos['precio'] ?? 0), 2);
    $existencias = max(0, (int)($datos['existencias'] ?? 0));
    $categoriaId = (int)($datos['categoriaId'] ?? 1);
    $activo      = isset($datos['activo']) ? (bool)$datos['activo'] : true;

    if ($nombre === '' || $precio <= 0) {
        responderJson(['ok' => false, 'error' => 'Nombre y precio válidos son obligatorios.'], 400);
    }

    if ($pdo) {
        try {
            if ($id) {
                $stmt = $pdo->prepare(
                    'UPDATE productos SET nombre = :n, descripcion = :d, precio = :p, existencias = :e, categoria_id = :c, activo = :a WHERE id = :id'
                );
                $stmt->execute([
                    ':n' => $nombre, ':d' => $descripcion, ':p' => $precio,
                    ':e' => $existencias, ':c' => $categoriaId, ':a' => $activo ? 1 : 0, ':id' => $id,
                ]);
            } else {
                $stmt = $pdo->prepare(
                    'INSERT INTO productos (nombre, descripcion, precio, existencias, categoria_id, activo) VALUES (:n, :d, :p, :e, :c, :a)'
                );
                $stmt->execute([
                    ':n' => $nombre, ':d' => $descripcion, ':p' => $precio,
                    ':e' => $existencias, ':c' => $categoriaId, ':a' => $activo ? 1 : 0,
                ]);
                $id = (int)$pdo->lastInsertId();
            }
        } catch (PDOException $e) {
            if ($e->getCode() === '23000') {
                responderJson(['ok' => false, 'error' => 'Ya existe un producto con ese nombre.'], 409);
            }
            responderJson(['ok' => false, 'error' => 'Error al guardar el producto.'], 500);
        }
    } else {
        foreach ($_SESSION['productos_respaldo'] as $p) {
            if (strtolower($p['nombre']) === strtolower($nombre) && (int)$p['id'] !== (int)$id) {
                responderJson(['ok' => false, 'error' => 'Ya existe un producto con ese nombre.'], 409);
            }
        }
        if ($id) {
            foreach ($_SESSION['productos_respaldo'] as &$p) {
                if ((int)$p['id'] === $id) {
                    $p = ['id' => $id, 'nombre' => $nombre, 'descripcion' => $descripcion, 'precio' => $precio, 'existencias' => $existencias, 'categoriaId' => $categoriaId, 'activo' => $activo];
                    break;
                }
            }
            unset($p);
        } else {
            $maxId = 0;
            foreach ($_SESSION['productos_respaldo'] as $p) {
                $maxId = max($maxId, (int)$p['id']);
            }
            $id = $maxId + 1;
            $_SESSION['productos_respaldo'][] = ['id' => $id, 'nombre' => $nombre, 'descripcion' => $descripcion, 'precio' => $precio, 'existencias' => $existencias, 'categoriaId' => $categoriaId, 'activo' => $activo];
        }
    }

    responderJson([
        'ok'       => true,
        'producto' => [
            'id' => $id, 'nombre' => $nombre, 'descripcion' => $descripcion,
            'precio' => $precio, 'existencias' => $existencias, 'categoriaId' => $categoriaId, 'activo' => $activo,
        ],
    ]);
}

responderJson(['ok' => false, 'error' => 'Acción no reconocida.'], 400);

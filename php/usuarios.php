<?php
require_once __DIR__ . '/conexion.php';

$metodo = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$datos  = $metodo === 'GET' ? $_GET : leerDatosEntrada();
$accion = $datos['accion'] ?? ($_GET['accion'] ?? ($metodo === 'GET' ? 'listar' : 'guardar'));
$pdo    = obtenerConexion();

if ($metodo === 'GET' || $accion === 'listar') {
    if ($pdo) {
        $filas = $pdo->query('SELECT id, nombre, correo, rol, activo FROM usuarios ORDER BY id ASC')->fetchAll();
        $usuarios = array_map('usuarioPublico', $filas);
    } else {
        $usuarios = array_map('usuarioPublico', array_values($_SESSION['usuarios_respaldo']));
    }
    responderJson(['ok' => true, 'usuarios' => $usuarios]);
}

if ($accion === 'estado') {
    $actual = requerirSesion('Administrador');
    $id     = (int)($datos['id'] ?? 0);
    $activo = !empty($datos['activo']) ? 1 : 0;

    if ($id <= 0) {
        responderJson(['ok' => false, 'error' => 'ID de usuario inválido.'], 400);
    }
    if ((int)($actual['id'] ?? 0) === $id && $activo === 0) {
        responderJson(['ok' => false, 'error' => 'No puedes desactivar tu propia cuenta en sesión.'], 400);
    }

    if ($pdo) {
        $stmt = $pdo->prepare('UPDATE usuarios SET activo = :a WHERE id = :id');
        $stmt->execute([':a' => $activo, ':id' => $id]);
    } else {
        foreach ($_SESSION['usuarios_respaldo'] as &$u) {
            if ((int)$u['id'] === $id) {
                $u['activo'] = (bool)$activo;
                break;
            }
        }
        unset($u);
    }

    responderJson(['ok' => true, 'id' => $id, 'activo' => (bool)$activo]);
}

if ($accion === 'eliminar' || $metodo === 'DELETE') {
    $actual = requerirSesion('Administrador');
    $id     = (int)($datos['id'] ?? ($_GET['id'] ?? 0));

    if ($id <= 0) {
        responderJson(['ok' => false, 'error' => 'ID de usuario inválido.'], 400);
    }
    if ((int)($actual['id'] ?? 0) === $id) {
        responderJson(['ok' => false, 'error' => 'No puedes eliminar tu propia cuenta en sesión.'], 400);
    }

    if ($pdo) {
        $stmt = $pdo->prepare('DELETE FROM usuarios WHERE id = :id');
        $stmt->execute([':id' => $id]);
    } else {
        $_SESSION['usuarios_respaldo'] = array_values(array_filter(
            $_SESSION['usuarios_respaldo'],
            function ($u) use ($id) {
                return (int)$u['id'] !== $id;
            }
        ));
    }

    responderJson(['ok' => true]);
}

if ($metodo === 'POST' || $accion === 'guardar') {
    $actual     = requerirSesion('Administrador');
    $id         = isset($datos['id']) && $datos['id'] !== '' ? (int)$datos['id'] : null;
    $nombre     = trim((string)($datos['nombre'] ?? ''));
    $correo     = trim((string)($datos['correo'] ?? ''));
    $contrasena = (string)($datos['contrasena'] ?? '');
    $rol        = in_array($datos['rol'] ?? '', ['Administrador', 'Cajero'], true) ? $datos['rol'] : 'Cajero';
    $activo     = isset($datos['activo']) ? (bool)$datos['activo'] : true;

    if ($nombre === '' || $correo === '') {
        responderJson(['ok' => false, 'error' => 'Nombre y correo son obligatorios.'], 400);
    }
    if (!$id && strlen($contrasena) < 8) {
        responderJson(['ok' => false, 'error' => 'La contraseña debe tener al menos 8 caracteres.'], 400);
    }
    if ($id && $contrasena !== '' && strlen($contrasena) < 8) {
        responderJson(['ok' => false, 'error' => 'La nueva contraseña debe tener al menos 8 caracteres.'], 400);
    }

    if ($pdo) {
        try {
            if ($id) {
                if ($contrasena !== '') {
                    $hash = password_hash($contrasena, PASSWORD_DEFAULT);
                    $stmt = $pdo->prepare('UPDATE usuarios SET nombre = :n, correo = :c, contrasena = :p, rol = :r, activo = :a WHERE id = :id');
                    $stmt->execute([':n' => $nombre, ':c' => $correo, ':p' => $hash, ':r' => $rol, ':a' => $activo ? 1 : 0, ':id' => $id]);
                } else {
                    $stmt = $pdo->prepare('UPDATE usuarios SET nombre = :n, correo = :c, rol = :r, activo = :a WHERE id = :id');
                    $stmt->execute([':n' => $nombre, ':c' => $correo, ':r' => $rol, ':a' => $activo ? 1 : 0, ':id' => $id]);
                }
            } else {
                $hash = password_hash($contrasena, PASSWORD_DEFAULT);
                $stmt = $pdo->prepare('INSERT INTO usuarios (nombre, correo, contrasena, rol, activo) VALUES (:n, :c, :p, :r, :a)');
                $stmt->execute([':n' => $nombre, ':c' => $correo, ':p' => $hash, ':r' => $rol, ':a' => $activo ? 1 : 0]);
                $id = (int)$pdo->lastInsertId();
            }
        } catch (PDOException $e) {
            if ($e->getCode() === '23000') {
                responderJson(['ok' => false, 'error' => 'Ya existe un usuario con ese correo electrónico.'], 409);
            }
            responderJson(['ok' => false, 'error' => 'Error al guardar el usuario.'], 500);
        }
    } else {
        foreach ($_SESSION['usuarios_respaldo'] as $u) {
            if (strtolower($u['correo']) === strtolower($correo) && (int)$u['id'] !== (int)$id) {
                responderJson(['ok' => false, 'error' => 'Ya existe un usuario con ese correo electrónico.'], 409);
            }
        }
        if ($id) {
            foreach ($_SESSION['usuarios_respaldo'] as &$u) {
                if ((int)$u['id'] === $id) {
                    $u['nombre'] = $nombre;
                    $u['correo'] = $correo;
                    $u['rol']    = $rol;
                    $u['activo'] = $activo;
                    if ($contrasena !== '') {
                        $u['contrasena'] = password_hash($contrasena, PASSWORD_DEFAULT);
                    }
                    break;
                }
            }
            unset($u);
        } else {
            $maxId = 0;
            foreach ($_SESSION['usuarios_respaldo'] as $u) {
                $maxId = max($maxId, (int)$u['id']);
            }
            $id = $maxId + 1;
            $_SESSION['usuarios_respaldo'][] = [
                'id'         => $id,
                'nombre'     => $nombre,
                'correo'     => $correo,
                'contrasena' => password_hash($contrasena, PASSWORD_DEFAULT),
                'rol'        => $rol,
                'activo'     => $activo,
            ];
        }
    }

    $usuarioGuardado = [
        'id'     => $id,
        'nombre' => $nombre,
        'correo' => $correo,
        'rol'    => $rol,
        'activo' => $activo,
    ];

    if ((int)($actual['id'] ?? 0) === $id) {
        $_SESSION['usuario'] = $usuarioGuardado;
    }

    responderJson([
        'ok'      => true,
        'usuario' => $usuarioGuardado,
    ]);
}

responderJson(['ok' => false, 'error' => 'Método no permitido.'], 405);

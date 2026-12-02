<?php
require_once __DIR__ . '/conexion.php';

$metodo = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$datos  = $metodo === 'GET' ? $_GET : leerDatosEntrada();
$accion = $datos['accion'] ?? ($_GET['accion'] ?? '');
$pdo    = obtenerConexion();

if ($metodo === 'GET') {
    if ($pdo) {
        $sql = 'SELECT v.id, v.fecha, v.usuario_id, u.nombre AS usuario_nombre, v.metodo_pago, v.subtotal, v.descuento, v.total, v.estado
                FROM ventas v
                LEFT JOIN usuarios u ON u.id = v.usuario_id
                ORDER BY v.id ASC';
        $filasVentas = $pdo->query($sql)->fetchAll();
        $stmtDetalle = $pdo->prepare('SELECT producto_id, nombre_producto, nota, cantidad, precio_unitario FROM detalle_ventas WHERE venta_id = :vid');
        $ventas = [];

        foreach ($filasVentas as $v) {
            $stmtDetalle->execute([':vid' => $v['id']]);
            $detalles = array_map(function ($d) {
                return [
                    'productoId'     => (int)$d['producto_id'],
                    'nombre'         => $d['nombre_producto'],
                    'nota'           => $d['nota'] ?? '',
                    'cantidad'       => (int)$d['cantidad'],
                    'precioUnitario' => (float)$d['precio_unitario'],
                ];
            }, $stmtDetalle->fetchAll());

            $ventas[] = [
                'id'            => (int)$v['id'],
                'fecha'         => date('c', strtotime($v['fecha'])),
                'usuarioId'     => $v['usuario_id'] !== null ? (int)$v['usuario_id'] : null,
                'usuarioNombre' => $v['usuario_nombre'] ?? null,
                'metodoPago'    => $v['metodo_pago'],
                'subtotal'      => (float)$v['subtotal'],
                'descuento'     => (float)$v['descuento'],
                'total'         => (float)$v['total'],
                'estado'        => $v['estado'] ?? 'Completada',
                'detalle'       => $detalles,
            ];
        }
        responderJson(['ok' => true, 'ventas' => $ventas]);
    }

    responderJson(['ok' => true, 'ventas' => $_SESSION['ventas_respaldo'] ?? []]);
}

if ($accion === 'cancelar' || $accion === 'eliminar' || $metodo === 'DELETE') {
    requerirSesion('Administrador');
    $id = (int)($datos['id'] ?? ($_GET['id'] ?? 0));
    if ($id <= 0) {
        responderJson(['ok' => false, 'error' => 'ID de venta inválido.'], 400);
    }

    if ($pdo) {
        $pdo->beginTransaction();
        try {
            $stmtV = $pdo->prepare('SELECT id, estado FROM ventas WHERE id = :id LIMIT 1');
            $stmtV->execute([':id' => $id]);
            $venta = $stmtV->fetch();
            if (!$venta) {
                $pdo->rollBack();
                responderJson(['ok' => false, 'error' => 'Venta no encontrada.'], 404);
            }
            if (($venta['estado'] ?? 'Completada') !== 'Cancelada') {
                $stmtD = $pdo->prepare('SELECT producto_id, cantidad FROM detalle_ventas WHERE venta_id = :id');
                $stmtD->execute([':id' => $id]);
                $stmtRestore = $pdo->prepare('UPDATE productos SET existencias = existencias + :cant WHERE id = :pid');
                foreach ($stmtD->fetchAll() as $d) {
                    $stmtRestore->execute([':cant' => (int)$d['cantidad'], ':pid' => (int)$d['producto_id']]);
                }
                $stmtUpd = $pdo->prepare("UPDATE ventas SET estado = 'Cancelada' WHERE id = :id");
                $stmtUpd->execute([':id' => $id]);
            }
            $pdo->commit();
        } catch (Throwable $e) {
            $pdo->rollBack();
            responderJson(['ok' => false, 'error' => 'No se pudo cancelar la venta.'], 500);
        }
    } else {
        foreach ($_SESSION['ventas_respaldo'] ?? [] as &$v) {
            if ((int)$v['id'] === $id && ($v['estado'] ?? 'Completada') !== 'Cancelada') {
                $v['estado'] = 'Cancelada';
                foreach ($v['detalle'] ?? [] as $d) {
                    foreach ($_SESSION['productos_respaldo'] as &$p) {
                        if ((int)$p['id'] === (int)$d['productoId']) {
                            $p['existencias'] += (int)$d['cantidad'];
                        }
                    }
                    unset($p);
                }
            }
        }
        unset($v);
    }

    responderJson(['ok' => true, 'id' => $id, 'estado' => 'Cancelada']);
}

if ($metodo === 'POST') {
    $usuarioSesion = requerirSesion();
    $detalle = $datos['detalle'] ?? ($_SESSION['carrito'] ?? []);
    if (!is_array($detalle) || count($detalle) === 0) {
        responderJson(['ok' => false, 'error' => 'El carrito está vacío.'], 400);
    }

    $usuarioId     = $datos['usuarioId'] ?? ($usuarioSesion['id'] ?? null);
    $usuarioNombre = $usuarioSesion['nombre'] ?? null;
    $metodoPago    = in_array($datos['metodoPago'] ?? '', ['Efectivo', 'Tarjeta', 'Transferencia'], true) ? $datos['metodoPago'] : 'Efectivo';
    $subtotal      = round((float)($datos['subtotal'] ?? 0), 2);
    $descuento     = round((float)($datos['descuento'] ?? 0), 2);
    $total         = round((float)($datos['total'] ?? 0), 2);
    $fechaIso      = $datos['fecha'] ?? date('c');

    if ($pdo) {
        $pdo->beginTransaction();
        try {
            $stmtVenta = $pdo->prepare(
                "INSERT INTO ventas (fecha, usuario_id, metodo_pago, subtotal, descuento, total, estado)
                 VALUES (NOW(), :uid, :metodo, :sub, :desc, :tot, 'Completada')"
            );
            $stmtVenta->execute([
                ':uid'    => $usuarioId ?: null,
                ':metodo' => $metodoPago,
                ':sub'    => $subtotal,
                ':desc'   => $descuento,
                ':tot'    => $total,
            ]);
            $ventaId = (int)$pdo->lastInsertId();

            $stmtDet = $pdo->prepare(
                'INSERT INTO detalle_ventas (venta_id, producto_id, nombre_producto, nota, cantidad, precio_unitario)
                 VALUES (:vid, :pid, :nom, :nota, :cant, :precio)'
            );
            $stmtStock = $pdo->prepare(
                'UPDATE productos SET existencias = GREATEST(0, existencias - :cant) WHERE id = :pid'
            );

            foreach ($detalle as $item) {
                $stmtDet->execute([
                    ':vid'    => $ventaId,
                    ':pid'    => (int)$item['productoId'],
                    ':nom'    => (string)$item['nombre'],
                    ':nota'   => (string)($item['nota'] ?? ''),
                    ':cant'   => (int)$item['cantidad'],
                    ':precio' => (float)$item['precioUnitario'],
                ]);
                $stmtStock->execute([
                    ':cant' => (int)$item['cantidad'],
                    ':pid'  => (int)$item['productoId'],
                ]);
            }

            $pdo->commit();
        } catch (Throwable $e) {
            $pdo->rollBack();
            responderJson(['ok' => false, 'error' => 'Error al registrar la venta en BD.'], 500);
        }
    } else {
        if (!isset($_SESSION['ventas_respaldo'])) {
            $_SESSION['ventas_respaldo'] = [];
        }
        $ventaId = count($_SESSION['ventas_respaldo']) + 1;
        $_SESSION['ventas_respaldo'][] = [
            'id' => $ventaId, 'fecha' => $fechaIso, 'usuarioId' => $usuarioId,
            'usuarioNombre' => $usuarioNombre,
            'metodoPago' => $metodoPago, 'subtotal' => $subtotal,
            'descuento' => $descuento, 'total' => $total, 'estado' => 'Completada', 'detalle' => $detalle,
        ];
        foreach ($detalle as $item) {
            foreach ($_SESSION['productos_respaldo'] as &$p) {
                if ((int)$p['id'] === (int)$item['productoId']) {
                    $p['existencias'] = max(0, $p['existencias'] - (int)$item['cantidad']);
                }
            }
            unset($p);
        }
    }

    $_SESSION['carrito'] = [];

    responderJson([
        'ok'    => true,
        'venta' => [
            'id' => $ventaId, 'fecha' => $fechaIso, 'usuarioId' => $usuarioId,
            'usuarioNombre' => $usuarioNombre,
            'metodoPago' => $metodoPago, 'subtotal' => $subtotal,
            'descuento' => $descuento, 'total' => $total, 'estado' => 'Completada', 'detalle' => $detalle,
        ],
    ]);
}

responderJson(['ok' => false, 'error' => 'Método no permitido.'], 405);

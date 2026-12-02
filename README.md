# POSCafé — Sistema de Punto de Venta para Cafeterías

Sistema web para cafeterías desarrollado para *Desarrollo de Aplicaciones Web*.

**Equipo:** Angel Zared Fuentes Lopez, Diego Isaiah Lizarraga Ramírez y Diego Eduardo Sanchez Vazquez.

## Cobertura de requerimientos del proyecto

### 1. Operaciones CRUD completas (Create, Read, Update, Delete)
- **Productos (`productos.html`, `php/productos.php`)**:
  - **Create**: Registro de nuevos productos con validación de nombre único, precio, categoría y existencias.
  - **Read**: Consulta en tabla con búsqueda, filtro por categoría y estado (`Activo` / `Inactivo`).
  - **Update**: Edición completa de datos del producto y actualización rápida de existencias en `inventario.html`.
  - **Delete / Desactivar**: Eliminación directa si no tiene ventas asociadas, o desactivación segura (`activo = 0`) para preservar la integridad referencial del historial de ventas; incluye botón para desactivar/reactivar.
- **Usuarios (`usuarios.html`, `php/usuarios.php`)**:
  - **Create**: Alta de usuarios con contraseña cifrada (`password_hash` en PHP / `scrypt` en Node.js).
  - **Read**: Listado de cuentas con rol y estado.
  - **Update**: Edición de nombre, correo, rol y cambio opcional de contraseña.
  - **Delete / Desactivar**: Activación/desactivación y eliminación de cuentas (protegiendo la cuenta en sesión).
- **Carrito y Ventas (`pos.html`, `ventas.html`, `php/carrito.php`, `php/ventas.php`)**:
  - Alta, consulta, edición de línea (cantidad, variante, precio, nota) y eliminación en el carrito.
  - Registro de ventas en transacción SQL con descuento automático de existencias, comprobante imprimible y anulación de ventas (restaurando existencias).

### 2. Autenticación y control de acceso (`login.html`, `php/sesion.php`)
- Verificación real de correo y contraseña cifrada (`password_verify()`), validación de cuenta activa y regeneración de identificador de sesión (`session_regenerate_id`).
- Control de acceso por sesión en rutas operativas y permisos diferenciados por rol (**Administrador** y **Cajero**).
- Cuentas de demostración (contraseña `cafe1234`):
  - **Administrador**: `admin@poscafe.mx`
  - **Cajero**: `cajero@poscafe.mx`

### 3. Sesiones (`php/conexion.php`, `php/sesion.php`, `php/carrito.php`)
- Cookie de sesión `PHPSESSID` (`HttpOnly`, `SameSite=Lax`).
- Conserva al usuario autenticado (`$_SESSION['usuario']`) y el carrito de compras (`$_SESSION['carrito']`) durante la navegación entre todas las pantallas.

### 4. Scripts del servidor (`php/` y `servidor.js`)
- `php/conexion.php`: Configuración de sesión y conexión PDO a MySQL (con soporte de variables de entorno locales y en la nube).
- `php/sesion.php`: Inicio y cierre real de sesión y sincronización de carrito.
- `php/carrito.php`: Gestión del carrito en `$_SESSION['carrito']`.
- `php/productos.php`: CRUD de productos, categorías, existencias y activación/desactivación.
- `php/usuarios.php`: CRUD de usuarios con cifrado de contraseñas y control de rol Administrador.
- `php/ventas.php`: Consulta de ventas, registro transaccional y anulación con restauración de inventario.
- `php/estado.php`: Diagnóstico en vivo del servidor, sesión y conteo de registros (`base-datos.html`).

### 5. Base de datos (`sql/poscafe.sql`)
- Script SQL completo para MySQL/MariaDB con la base `poscafe` y las tablas relacionadas `categorias`, `usuarios`, `productos`, `ventas` y `detalle_ventas`, incluyendo llaves primarias, llaves foráneas (`ON UPDATE CASCADE`, `ON DELETE RESTRICT/CASCADE/SET NULL`) y datos semilla.

### 6. Ejecución local y publicación en línea
#### Opción A: Servidor local con Node.js (sin dependencias externas)
```bash
npm start
# o: node servidor.js
# Abre http://localhost:8000
```

#### Opción B: Apache + PHP + MySQL (XAMPP / WAMP / Laragon)
1. Copia la carpeta del proyecto dentro de `C:\xampp\htdocs\poscafe`.
2. Inicia **Apache** y **MySQL** en XAMPP.
3. Importa `sql/poscafe.sql` en `http://localhost/phpmyadmin`.
4. Abre `http://localhost/poscafe`.

#### Opción C: Publicación en línea (Render, Railway, Fly.io o Hosting PHP+MySQL)
- **Servicio Node.js / Docker (ej. Render o Railway)**:
  1. Sube este repositorio a GitHub.
  2. Crea un nuevo **Web Service** apuntando al repositorio (`Build Command`: vacío, `Start Command`: `npm start` o usa el `Dockerfile` incluido). El servidor escucha automáticamente en `process.env.PORT`.
- **Hosting PHP + MySQL (ej. InfinityFree, Hostinger, Railway PHP+MySQL)**:
  1. Sube los archivos del proyecto a `public_html/`.
  2. Crea la base de datos e importa `sql/poscafe.sql`.
  3. Configura las variables de entorno `POSCAFE_DB_HOST`, `POSCAFE_DB_PORT`, `POSCAFE_DB_NAME`, `POSCAFE_DB_USER` y `POSCAFE_DB_PASS` (o `MYSQLHOST` / `MYSQLPORT` / `MYSQLDATABASE` / `MYSQLUSER` / `MYSQLPASSWORD`).

## Pruebas automáticas

```bash
npm test
# o: node --test tests/*.test.js
```

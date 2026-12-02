const CLAVES = {
  productos: "poscafe_productos",
  usuarios: "poscafe_usuarios",
  ventas: "poscafe_ventas",
  sesion: "poscafe_sesion",
  carrito: "poscafe_carrito",
  clavesLocales: "poscafe_claves_locales",
};

function siguienteId(lista) {
  return lista.reduce((max, x) => Math.max(max, x.id), 0) + 1;
}

function tieneServidorActivo() {
  return typeof window !== "undefined" && !!window.fetch && window.location.protocol !== "file:";
}

async function peticionServidor(ruta, metodo, cuerpo) {
  if (!tieneServidorActivo()) {
    return { sinServidor: true, ok: false };
  }
  const opciones = {
    method: metodo || "GET",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
  };
  if (cuerpo && metodo !== "GET") {
    opciones.body = JSON.stringify(cuerpo);
  }
  try {
    const resp = await window.fetch(ruta, opciones);
    const texto = await resp.text();
    let datos = null;
    try {
      datos = JSON.parse(texto);
    } catch (errJson) {
      if (texto.trim().startsWith("<?php")) {
        return {
          status: resp.status,
          ok: false,
          error: "El servidor no está ejecutando PHP. Abre el sitio desde Apache en XAMPP (http://localhost/poscafe) o con node servidor.js.",
        };
      }
      const detalle = texto.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 140);
      return {
        status: resp.status,
        ok: false,
        error: "Respuesta inválida del servidor (HTTP " + resp.status + ")" + (detalle ? ": " + detalle : "."),
      };
    }
    return Object.assign({ status: resp.status }, datos);
  } catch (e) {
    return { sinServidor: true, ok: false, error: "No se pudo conectar con el servidor." };
  }
}

const Api = {
  listarCategorias() {
    return CATEGORIAS_BASE.map((c) => ({ id: c.id, nombre: c.nombre }));
  },

  listarProductos() {
    return Almacen.leerOCrear(CLAVES.productos, () => PRODUCTOS_BASE).map((p) =>
      Object.assign({ activo: true }, p)
    );
  },

  async cargarProductos() {
    const res = await peticionServidor("php/productos.php?accion=listar", "GET");
    if (res && res.ok && Array.isArray(res.productos)) {
      Almacen.guardar(CLAVES.productos, res.productos);
      return res.productos;
    }
    return Api.listarProductos();
  },

  async guardarProducto(producto) {
    if (tieneServidorActivo()) {
      const res = await peticionServidor("php/productos.php", "POST", Object.assign({ accion: "guardar" }, producto));
      if (!res.sinServidor) {
        if (!res.ok) return res;
        await Api.cargarProductos();
        return res;
      }
    }
    const lista = Api.listarProductos();
    let guardado = Object.assign({ activo: true }, producto);
    if (producto.id) {
      const i = lista.findIndex((p) => p.id === producto.id);
      if (i >= 0) lista[i] = guardado; else lista.push(guardado);
    } else {
      guardado = Object.assign({}, guardado, { id: siguienteId(lista) });
      lista.push(guardado);
    }
    Almacen.guardar(CLAVES.productos, lista);
    return { ok: true, producto: guardado };
  },

  async cambiarEstadoProducto(id, activo) {
    if (tieneServidorActivo()) {
      const res = await peticionServidor("php/productos.php", "POST", { accion: "estado", id: id, activo: !!activo });
      if (!res.sinServidor) {
        if (!res.ok) return res;
        await Api.cargarProductos();
        return res;
      }
    }
    const lista = Api.listarProductos();
    const p = lista.find((x) => x.id === id);
    if (p) p.activo = !!activo;
    Almacen.guardar(CLAVES.productos, lista);
    return { ok: true, id: id, activo: !!activo };
  },

  async eliminarProducto(id) {
    if (tieneServidorActivo()) {
      const res = await peticionServidor("php/productos.php", "POST", { accion: "eliminar", id: id });
      if (!res.sinServidor) {
        if (!res.ok) return res;
        await Api.cargarProductos();
        return res;
      }
    }
    const lista = Api.listarProductos().filter((p) => p.id !== id);
    Almacen.guardar(CLAVES.productos, lista);
    return { ok: true, eliminado: true, desactivado: false, mensaje: "Producto eliminado." };
  },

  async actualizarExistencias(id, cantidad) {
    if (tieneServidorActivo()) {
      const res = await peticionServidor("php/productos.php", "POST", { accion: "existencias", id: id, existencias: cantidad });
      if (!res.sinServidor) {
        if (!res.ok) return res;
        await Api.cargarProductos();
        const prod = Api.listarProductos().find((p) => p.id === id);
        return { ok: true, producto: prod || res.producto };
      }
    }
    const lista = Api.listarProductos();
    const producto = lista.find((p) => p.id === id);
    if (!producto) return { ok: false, error: "Producto no encontrado." };
    producto.existencias = cantidad;
    Almacen.guardar(CLAVES.productos, lista);
    return { ok: true, producto: producto };
  },

  obtenerCarrito() {
    const guardado = Almacen.leer(CLAVES.carrito);
    return Array.isArray(guardado) ? guardado : [];
  },

  guardarCarrito(carrito) {
    const limpio = Array.isArray(carrito) ? carrito : [];
    Almacen.guardar(CLAVES.carrito, limpio);
    if (typeof window !== "undefined" && typeof window.actualizarInsigniaCarrito === "function") {
      window.actualizarInsigniaCarrito();
    }
    return limpio;
  },

  agregarAlCarrito(producto, cantidad, nota) {
    const actual = Api.obtenerCarrito();
    const nuevo = agregarItemCarrito(actual, producto, cantidad, nota);
    Api.guardarCarrito(nuevo);
    peticionServidor("php/carrito.php", "POST", {
      accion: "agregar",
      productoId: producto.id,
      nombre: producto.nombre,
      precioUnitario: producto.precio,
      cantidad: cantidad || 1,
      nota: nota || "",
    });
    return nuevo;
  },

  modificarEnCarrito(productoId, cambios) {
    const actual = Api.obtenerCarrito();
    const nuevo = modificarItemCarrito(actual, productoId, cambios);
    Api.guardarCarrito(nuevo);
    peticionServidor("php/carrito.php", "POST", Object.assign({
      accion: "modificar",
      productoId: productoId,
    }, cambios));
    return nuevo;
  },

  eliminarDelCarrito(productoId) {
    const actual = Api.obtenerCarrito();
    const nuevo = eliminarItemCarrito(actual, productoId);
    Api.guardarCarrito(nuevo);
    peticionServidor("php/carrito.php", "POST", { accion: "eliminar", productoId: productoId });
    return nuevo;
  },

  vaciarCarrito() {
    Api.guardarCarrito([]);
    peticionServidor("php/carrito.php", "POST", { accion: "vaciar" });
    return [];
  },

  listarUsuarios() {
    return Almacen.leerOCrear(CLAVES.usuarios, () => USUARIOS_BASE).map((u) =>
      Object.assign({ activo: true }, u)
    );
  },

  async cargarUsuarios() {
    const res = await peticionServidor("php/usuarios.php", "GET");
    if (res && res.ok && Array.isArray(res.usuarios)) {
      Almacen.guardar(CLAVES.usuarios, res.usuarios);
      return res.usuarios;
    }
    return Api.listarUsuarios();
  },

  async guardarUsuario(usuario) {
    if (tieneServidorActivo()) {
      const res = await peticionServidor("php/usuarios.php", "POST", Object.assign({ accion: "guardar" }, usuario));
      if (!res.sinServidor) {
        if (!res.ok) return res;
        await Api.cargarUsuarios();
        if (res.usuario && Api.obtenerSesion() && Api.obtenerSesion().id === res.usuario.id) {
          Almacen.guardar(CLAVES.sesion, res.usuario);
        }
        return res;
      }
    }
    const lista = Api.listarUsuarios();
    const claves = Almacen.leer(CLAVES.clavesLocales) || {};
    let guardado;
    if (usuario.id) {
      const idx = lista.findIndex((u) => u.id === usuario.id);
      guardado = Object.assign({ activo: true }, lista[idx] || {}, {
        id: usuario.id,
        nombre: usuario.nombre,
        correo: usuario.correo,
        rol: usuario.rol,
      });
      if (idx >= 0) lista[idx] = guardado;
    } else {
      guardado = {
        id: siguienteId(lista),
        nombre: usuario.nombre,
        correo: usuario.correo,
        rol: usuario.rol,
        activo: true,
      };
      lista.push(guardado);
    }
    if (usuario.contrasena) {
      claves[usuario.correo.toLowerCase()] = usuario.contrasena;
      Almacen.guardar(CLAVES.clavesLocales, claves);
    }
    Almacen.guardar(CLAVES.usuarios, lista);
    return { ok: true, usuario: guardado };
  },

  async cambiarEstadoUsuario(id, activo) {
    if (tieneServidorActivo()) {
      const res = await peticionServidor("php/usuarios.php", "POST", { accion: "estado", id: id, activo: !!activo });
      if (!res.sinServidor) {
        if (!res.ok) return res;
        await Api.cargarUsuarios();
        return res;
      }
    }
    const lista = Api.listarUsuarios();
    const u = lista.find((x) => x.id === id);
    if (u) u.activo = !!activo;
    Almacen.guardar(CLAVES.usuarios, lista);
    return { ok: true, id: id, activo: !!activo };
  },

  async eliminarUsuario(id) {
    if (tieneServidorActivo()) {
      const res = await peticionServidor("php/usuarios.php", "POST", { accion: "eliminar", id: id });
      if (!res.sinServidor) {
        if (!res.ok) return res;
        await Api.cargarUsuarios();
        return res;
      }
    }
    const lista = Api.listarUsuarios().filter((u) => u.id !== id);
    Almacen.guardar(CLAVES.usuarios, lista);
    return { ok: true };
  },

  listarVentas() {
    return Almacen.leerOCrear(CLAVES.ventas, crearVentasBase).map((v) =>
      Object.assign({ estado: "Completada" }, v)
    );
  },

  async cargarVentas() {
    const res = await peticionServidor("php/ventas.php", "GET");
    if (res && res.ok && Array.isArray(res.ventas)) {
      Almacen.guardar(CLAVES.ventas, res.ventas);
      return res.ventas;
    }
    return Api.listarVentas();
  },

  async registrarVenta(venta) {
    if (tieneServidorActivo()) {
      const res = await peticionServidor("php/ventas.php", "POST", venta);
      if (!res.sinServidor) {
        if (!res.ok) return res;
        Api.guardarCarrito([]);
        await Promise.all([Api.cargarVentas(), Api.cargarProductos()]);
        return { ok: true, venta: res.venta };
      }
    }
    const ventas = Api.listarVentas();
    const nueva = Object.assign({ estado: "Completada" }, venta, { id: siguienteId(ventas) });
    ventas.push(nueva);
    Almacen.guardar(CLAVES.ventas, ventas);
    const productos = Api.listarProductos();
    nueva.detalle.forEach((d) => {
      const p = productos.find((x) => x.id === d.productoId);
      if (p) p.existencias = Math.max(0, p.existencias - d.cantidad);
    });
    Almacen.guardar(CLAVES.productos, productos);
    Api.guardarCarrito([]);
    return { ok: true, venta: nueva };
  },

  async cancelarVenta(id) {
    if (tieneServidorActivo()) {
      const res = await peticionServidor("php/ventas.php", "POST", { accion: "cancelar", id: id });
      if (!res.sinServidor) {
        if (!res.ok) return res;
        await Promise.all([Api.cargarVentas(), Api.cargarProductos()]);
        return res;
      }
    }
    const ventas = Api.listarVentas();
    const v = ventas.find((x) => x.id === id);
    if (v && v.estado !== "Cancelada") {
      v.estado = "Cancelada";
      const productos = Api.listarProductos();
      (v.detalle || []).forEach((d) => {
        const p = productos.find((x) => x.id === d.productoId);
        if (p) p.existencias += Number(d.cantidad);
      });
      Almacen.guardar(CLAVES.productos, productos);
      Almacen.guardar(CLAVES.ventas, ventas);
    }
    return { ok: true, id: id, estado: "Cancelada" };
  },

  async iniciarSesion(correo, contrasena) {
    if (tieneServidorActivo()) {
      const res = await peticionServidor("php/sesion.php", "POST", {
        accion: "iniciar",
        correo: correo,
        contrasena: contrasena || "",
      });
      if (!res.sinServidor) {
        if (!res.ok) return { ok: false, error: res.error || "Credenciales inválidas." };
        Almacen.guardar(CLAVES.sesion, res.sesion);
        return { ok: true, sesion: res.sesion };
      }
    }
    // Respaldo en modo file:// sin servidor
    const u = Api.listarUsuarios().find((x) => x.correo.toLowerCase() === correo.toLowerCase());
    const claves = Almacen.leer(CLAVES.clavesLocales) || {};
    const claveEsperada = claves[correo.toLowerCase()] || "cafe1234";
    if (!u || contrasena !== claveEsperada) {
      return { ok: false, error: "Correo o contraseña incorrectos." };
    }
    if (u.activo === false) {
      return { ok: false, error: "Tu cuenta está desactivada." };
    }
    const sesion = { id: u.id, nombre: u.nombre, correo: u.correo, rol: u.rol, activo: true };
    Almacen.guardar(CLAVES.sesion, sesion);
    return { ok: true, sesion: sesion };
  },

  obtenerSesion() {
    return Almacen.leer(CLAVES.sesion);
  },

  async cerrarSesion() {
    Almacen.borrar(CLAVES.sesion);
    await peticionServidor("php/sesion.php", "POST", { accion: "cerrar" });
  },

  /* Sincroniza sesión y carrito desde php/sesion.php */
  async sincronizarConServidor(alActualizar) {
    const datos = await peticionServidor("php/sesion.php", "GET");
    if (!datos || datos.sinServidor || !datos.ok) return null;

    let huboCambios = false;
    const sesionLocal = Api.obtenerSesion();

    if (datos.sesion) {
      if (JSON.stringify(datos.sesion) !== JSON.stringify(sesionLocal)) {
        Almacen.guardar(CLAVES.sesion, datos.sesion);
        huboCambios = true;
      }
    } else if (sesionLocal) {
      // El servidor no tiene sesión activa (ej. reinicio o expiración): limpia la sesión local
      Almacen.borrar(CLAVES.sesion);
      huboCambios = true;
    }

    if (Array.isArray(datos.carrito)) {
      const localCarrito = Api.obtenerCarrito();
      if (datos.carrito.length > 0 && JSON.stringify(localCarrito) !== JSON.stringify(datos.carrito)) {
        Almacen.guardar(CLAVES.carrito, datos.carrito);
        huboCambios = true;
      } else if (localCarrito.length > 0 && datos.carrito.length === 0) {
        await peticionServidor("php/carrito.php", "POST", { accion: "sincronizar", carrito: localCarrito });
      }
    }

    if (huboCambios && typeof alActualizar === "function") {
      alActualizar(datos);
    }
    return datos;
  },

  async obtenerEstadoServidor() {
    return peticionServidor("php/estado.php", "GET");
  },

  async restablecerDatos() {
    Almacen.borrar(CLAVES.productos);
    Almacen.borrar(CLAVES.usuarios);
    Almacen.borrar(CLAVES.ventas);
    Almacen.borrar(CLAVES.clavesLocales);
    Api.vaciarCarrito();
    if (tieneServidorActivo()) {
      await peticionServidor("php/estado.php", "POST", { accion: "restablecer" });
    }
  },
};

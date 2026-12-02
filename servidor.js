const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const PUERTO = Number(process.env.PORT) || 8000;
const RAIZ = __dirname;

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".sql": "text/plain; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
};

function hashClave(texto) {
  const sal = crypto.randomBytes(16).toString("hex");
  const derivada = crypto.scryptSync(String(texto), sal, 32).toString("hex");
  return "scrypt$" + sal + "$" + derivada;
}

function verificarClave(texto, guardado) {
  const partes = String(guardado || "").split("$");
  if (partes.length !== 3 || partes[0] !== "scrypt") return false;
  const [, sal, hex] = partes;
  const derivada = crypto.scryptSync(String(texto), sal, 32);
  const esperado = Buffer.from(hex, "hex");
  if (derivada.length !== esperado.length) return false;
  return crypto.timingSafeEqual(derivada, esperado);
}

const sesionesServidor = new Map();

function crearEstadoInicialBd() {
  const hace = (dias, hora, min) => {
    const f = new Date();
    f.setDate(f.getDate() - dias);
    f.setHours(hora, min, 0, 0);
    return f.toISOString();
  };
  const claveDemo = hashClave("cafe1234");
  return {
    categorias: [
      { id: 1, nombre: "Cafés" },
      { id: 2, nombre: "Bebidas frías" },
      { id: 3, nombre: "Postres" },
      { id: 4, nombre: "Alimentos" },
    ],
    productos: [
      { id: 1, nombre: "Espresso", descripcion: "Shot sencillo de café de la casa", precio: 35, existencias: 40, categoriaId: 1, activo: true },
      { id: 2, nombre: "Americano", descripcion: "Espresso con agua caliente", precio: 40, existencias: 40, categoriaId: 1, activo: true },
      { id: 3, nombre: "Capuchino", descripcion: "Espresso con leche y espuma", precio: 55, existencias: 30, categoriaId: 1, activo: true },
      { id: 4, nombre: "Latte", descripcion: "Espresso con abundante leche vaporizada", precio: 58, existencias: 30, categoriaId: 1, activo: true },
      { id: 5, nombre: "Frappé de moka", descripcion: "Café frío con chocolate y hielo", precio: 68, existencias: 20, categoriaId: 2, activo: true },
      { id: 6, nombre: "Té helado de limón", descripcion: "Té negro con limón y hielo", precio: 45, existencias: 25, categoriaId: 2, activo: true },
      { id: 7, nombre: "Limonada mineral", descripcion: "Limón natural con agua mineral", precio: 42, existencias: 25, categoriaId: 2, activo: true },
      { id: 8, nombre: "Pastel de zanahoria", descripcion: "Rebanada con betún de queso crema", precio: 60, existencias: 6, categoriaId: 3, activo: true },
      { id: 9, nombre: "Galleta de avena", descripcion: "Galleta artesanal con pasas", precio: 28, existencias: 35, categoriaId: 3, activo: true },
      { id: 10, nombre: "Sándwich de pavo", descripcion: "Pan de masa madre, pavo y queso", precio: 85, existencias: 12, categoriaId: 4, activo: true },
      { id: 11, nombre: "Bagel con queso crema", descripcion: "Bagel tostado con queso crema", precio: 65, existencias: 14, categoriaId: 4, activo: true },
      { id: 12, nombre: "Croissant", descripcion: "Croissant de mantequilla", precio: 38, existencias: 18, categoriaId: 4, activo: true },
    ],
    usuarios: [
      { id: 1, nombre: "Administrador de ejemplo", correo: "admin@poscafe.mx", contrasenaHash: claveDemo, rol: "Administrador", activo: true },
      { id: 2, nombre: "Cajero de ejemplo", correo: "cajero@poscafe.mx", contrasenaHash: claveDemo, rol: "Cajero", activo: true },
    ],
    ventas: [
      {
        id: 1, fecha: hace(2, 9, 15), usuarioId: 2, usuarioNombre: "Cajero de ejemplo",
        metodoPago: "Efectivo", subtotal: 138, descuento: 0, total: 138, estado: "Completada",
        detalle: [
          { productoId: 3, nombre: "Capuchino", nota: "", cantidad: 2, precioUnitario: 55 },
          { productoId: 9, nombre: "Galleta de avena", nota: "", cantidad: 1, precioUnitario: 28 },
        ],
      },
      {
        id: 2, fecha: hace(1, 13, 40), usuarioId: 2, usuarioNombre: "Cajero de ejemplo",
        metodoPago: "Tarjeta", subtotal: 163, descuento: 16.3, total: 146.7, estado: "Completada",
        detalle: [
          { productoId: 4, nombre: "Latte", nota: "", cantidad: 1, precioUnitario: 58 },
          { productoId: 8, nombre: "Pastel de zanahoria", nota: "", cantidad: 1, precioUnitario: 60 },
          { productoId: 6, nombre: "Té helado de limón", nota: "", cantidad: 1, precioUnitario: 45 },
        ],
      },
      {
        id: 3, fecha: hace(1, 17, 5), usuarioId: 1, usuarioNombre: "Administrador de ejemplo",
        metodoPago: "Transferencia", subtotal: 254, descuento: 0, total: 254, estado: "Completada",
        detalle: [
          { productoId: 10, nombre: "Sándwich de pavo", nota: "", cantidad: 2, precioUnitario: 85 },
          { productoId: 7, nombre: "Limonada mineral", nota: "", cantidad: 2, precioUnitario: 42 },
        ],
      },
    ],
  };
}

let bdServidor = crearEstadoInicialBd();

function usuarioPublico(u) {
  return {
    id: u.id,
    nombre: u.nombre,
    correo: u.correo,
    rol: u.rol,
    activo: u.activo !== false,
  };
}

function obtenerSesionPeticion(req, res) {
  const cookies = {};
  (req.headers.cookie || "").split(";").forEach((par) => {
    const idx = par.indexOf("=");
    if (idx > 0) {
      cookies[par.slice(0, idx).trim()] = par.slice(idx + 1).trim();
    }
  });
  let sid = cookies.PHPSESSID;
  if (!sid || !sesionesServidor.has(sid)) {
    sid = crypto.randomBytes(16).toString("hex");
    sesionesServidor.set(sid, { usuario: null, carrito: [] });
    res.setHeader("Set-Cookie", "PHPSESSID=" + sid + "; Path=/; HttpOnly; SameSite=Lax");
  }
  return sesionesServidor.get(sid);
}

function leerCuerpoJson(req) {
  return new Promise((resolve) => {
    let texto = "";
    req.on("data", (chunk) => { texto += chunk; });
    req.on("end", () => {
      if (!texto) return resolve({});
      try {
        resolve(JSON.parse(texto));
      } catch (e) {
        resolve({});
      }
    });
  });
}

function enviarJson(res, datos, codigo = 200) {
  res.writeHead(codigo, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(datos));
}

function exigirSesion(res, sesion, rolRequerido) {
  if (!sesion.usuario) {
    enviarJson(res, { ok: false, error: "Debes iniciar sesión para realizar esta operación." }, 401);
    return false;
  }
  if (rolRequerido && sesion.usuario.rol !== rolRequerido) {
    enviarJson(res, { ok: false, error: "No tienes permisos suficientes (" + rolRequerido + " requerido)." }, 403);
    return false;
  }
  return true;
}

function resumenCarrito(sesion) {
  const items = sesion.carrito || [];
  const subtotal = Math.round(items.reduce((s, i) => s + Number(i.precioUnitario) * Number(i.cantidad), 0) * 100) / 100;
  const totalUnidades = items.reduce((s, i) => s + Number(i.cantidad), 0);
  return {
    ok: true,
    carrito: items,
    totalUnidades: totalUnidades,
    subtotal: subtotal,
    usuario: sesion.usuario,
  };
}

async function manejarScriptPhp(urlObj, req, res) {
  const sesion = obtenerSesionPeticion(req, res);
  const ruta = urlObj.pathname;
  const metodo = req.method || "GET";
  const datos = metodo === "GET" ? Object.fromEntries(urlObj.searchParams) : await leerCuerpoJson(req);
  const accion = datos.accion || urlObj.searchParams.get("accion") || "";

  if (ruta === "/php/estado.php") {
    if (metodo === "POST" && accion === "restablecer") {
      if (!exigirSesion(res, sesion, "Administrador")) return;
      bdServidor = crearEstadoInicialBd();
      sesion.carrito = [];
      return enviarJson(res, { ok: true, mensaje: "Datos de ejemplo restablecidos en el servidor." });
    }
    return enviarJson(res, {
      ok: true,
      motor: "Node.js (servidor local)",
      bdConectada: true,
      sesionActiva: !!sesion.usuario,
      usuario: sesion.usuario,
      conteos: {
        categorias: bdServidor.categorias.length,
        productos: bdServidor.productos.length,
        usuarios: bdServidor.usuarios.length,
        ventas: bdServidor.ventas.length,
        carrito: sesion.carrito.length,
      },
    });
  }

  if (ruta === "/php/sesion.php") {
    if (metodo === "GET") {
      return enviarJson(res, { ok: true, sesion: sesion.usuario, carrito: sesion.carrito });
    }
    if (accion === "cerrar" || metodo === "DELETE") {
      sesion.usuario = null;
      return enviarJson(res, { ok: true, sesion: null });
    }
    const correo = String(datos.correo || "").trim();
    const contrasena = String(datos.contrasena || "");
    if (!correo || !contrasena) {
      return enviarJson(res, { ok: false, error: "Escribe tu correo electrónico y contraseña." }, 400);
    }
    const u = bdServidor.usuarios.find((x) => x.correo.toLowerCase() === correo.toLowerCase());
    if (!u || !verificarClave(contrasena, u.contrasenaHash)) {
      return enviarJson(res, { ok: false, error: "Correo o contraseña incorrectos." }, 401);
    }
    if (u.activo === false) {
      return enviarJson(res, { ok: false, error: "Tu cuenta está desactivada. Contacta al Administrador." }, 403);
    }
    sesion.usuario = usuarioPublico(u);
    return enviarJson(res, { ok: true, sesion: sesion.usuario });
  }

  if (ruta === "/php/carrito.php") {
    if (metodo === "GET" || accion === "listar") {
      return enviarJson(res, resumenCarrito(sesion));
    }
    if (accion === "agregar") {
      const pid = Number(datos.productoId);
      const cant = Math.max(1, Number(datos.cantidad) || 1);
      const existente = sesion.carrito.find((i) => i.productoId === pid);
      if (existente) {
        existente.cantidad += cant;
      } else {
        sesion.carrito.push({
          productoId: pid,
          nombre: String(datos.nombre || ""),
          precioUnitario: Number(datos.precioUnitario) || 0,
          cantidad: cant,
          nota: String(datos.nota || ""),
        });
      }
      return enviarJson(res, resumenCarrito(sesion));
    }
    if (accion === "modificar" || metodo === "PUT") {
      const pid = Number(datos.productoId);
      const item = sesion.carrito.find((i) => i.productoId === pid);
      if (item) {
        if (datos.cantidad !== undefined) item.cantidad = Number(datos.cantidad);
        if (datos.nombre !== undefined && String(datos.nombre).trim() !== "") item.nombre = String(datos.nombre).trim();
        if (datos.precioUnitario !== undefined && Number(datos.precioUnitario) > 0) item.precioUnitario = Number(datos.precioUnitario);
        if (datos.nota !== undefined) item.nota = String(datos.nota).trim();
        if (item.cantidad <= 0) {
          sesion.carrito = sesion.carrito.filter((i) => i.productoId !== pid);
        }
      }
      return enviarJson(res, resumenCarrito(sesion));
    }
    if (accion === "eliminar" || accion === "vaciar" || metodo === "DELETE") {
      if (accion === "vaciar") {
        sesion.carrito = [];
      } else {
        const pid = Number(datos.productoId || urlObj.searchParams.get("productoId"));
        sesion.carrito = sesion.carrito.filter((i) => i.productoId !== pid);
      }
      return enviarJson(res, resumenCarrito(sesion));
    }
    if (accion === "sincronizar" && Array.isArray(datos.carrito)) {
      sesion.carrito = datos.carrito;
      return enviarJson(res, resumenCarrito(sesion));
    }
    return enviarJson(res, resumenCarrito(sesion));
  }

  if (ruta === "/php/productos.php") {
    if (metodo === "GET" && accion === "categorias") {
      return enviarJson(res, { ok: true, categorias: bdServidor.categorias });
    }
    if (metodo === "GET" || accion === "listar") {
      return enviarJson(res, { ok: true, productos: bdServidor.productos });
    }
    if (accion === "existencias") {
      if (!exigirSesion(res, sesion)) return;
      const p = bdServidor.productos.find((x) => x.id === Number(datos.id));
      if (!p) return enviarJson(res, { ok: false, error: "Producto no encontrado." }, 404);
      p.existencias = Math.max(0, Number(datos.existencias) || 0);
      return enviarJson(res, { ok: true, producto: p });
    }
    if (accion === "estado") {
      if (!exigirSesion(res, sesion, "Administrador")) return;
      const p = bdServidor.productos.find((x) => x.id === Number(datos.id));
      if (!p) return enviarJson(res, { ok: false, error: "Producto no encontrado." }, 404);
      p.activo = Boolean(datos.activo);
      return enviarJson(res, { ok: true, id: p.id, activo: p.activo });
    }
    if (accion === "eliminar" || metodo === "DELETE") {
      if (!exigirSesion(res, sesion, "Administrador")) return;
      const id = Number(datos.id || urlObj.searchParams.get("id"));
      const enVentas = bdServidor.ventas.some((v) => (v.detalle || []).some((d) => Number(d.productoId) === id));
      if (enVentas) {
        const p = bdServidor.productos.find((x) => x.id === id);
        if (p) p.activo = false;
        return enviarJson(res, {
          ok: true,
          eliminado: false,
          desactivado: true,
          mensaje: "El producto tiene ventas asociadas; se desactivó del menú para conservar el historial.",
        });
      }
      bdServidor.productos = bdServidor.productos.filter((p) => p.id !== id);
      return enviarJson(res, { ok: true, eliminado: true, desactivado: false, mensaje: "Producto eliminado." });
    }
    if (accion === "guardar" || metodo === "POST") {
      if (!exigirSesion(res, sesion, "Administrador")) return;
      const id = datos.id ? Number(datos.id) : null;
      const nombre = String(datos.nombre || "").trim();
      const precio = Number(datos.precio) || 0;
      if (!nombre || precio <= 0) {
        return enviarJson(res, { ok: false, error: "Nombre y precio válidos son obligatorios." }, 400);
      }
      if (bdServidor.productos.some((p) => p.nombre.toLowerCase() === nombre.toLowerCase() && p.id !== id)) {
        return enviarJson(res, { ok: false, error: "Ya existe un producto con ese nombre." }, 409);
      }
      const nuevoId = id || bdServidor.productos.reduce((m, x) => Math.max(m, x.id), 0) + 1;
      const prod = {
        id: nuevoId,
        nombre: nombre,
        descripcion: String(datos.descripcion || "").trim(),
        precio: Math.round(precio * 100) / 100,
        existencias: Math.max(0, Number(datos.existencias) || 0),
        categoriaId: Number(datos.categoriaId) || 1,
        activo: datos.activo !== undefined ? Boolean(datos.activo) : true,
      };
      const i = bdServidor.productos.findIndex((p) => p.id === nuevoId);
      if (i >= 0) bdServidor.productos[i] = prod; else bdServidor.productos.push(prod);
      return enviarJson(res, { ok: true, producto: prod });
    }
  }

  if (ruta === "/php/usuarios.php") {
    if (metodo === "GET" || accion === "listar") {
      return enviarJson(res, { ok: true, usuarios: bdServidor.usuarios.map(usuarioPublico) });
    }
    if (accion === "estado") {
      if (!exigirSesion(res, sesion, "Administrador")) return;
      const id = Number(datos.id);
      if (sesion.usuario.id === id && !datos.activo) {
        return enviarJson(res, { ok: false, error: "No puedes desactivar tu propia cuenta en sesión." }, 400);
      }
      const u = bdServidor.usuarios.find((x) => x.id === id);
      if (!u) return enviarJson(res, { ok: false, error: "Usuario no encontrado." }, 404);
      u.activo = Boolean(datos.activo);
      return enviarJson(res, { ok: true, id: u.id, activo: u.activo });
    }
    if (accion === "eliminar" || metodo === "DELETE") {
      if (!exigirSesion(res, sesion, "Administrador")) return;
      const id = Number(datos.id || urlObj.searchParams.get("id"));
      if (sesion.usuario.id === id) {
        return enviarJson(res, { ok: false, error: "No puedes eliminar tu propia cuenta en sesión." }, 400);
      }
      bdServidor.usuarios = bdServidor.usuarios.filter((u) => u.id !== id);
      return enviarJson(res, { ok: true });
    }
    if (metodo === "POST" || accion === "guardar") {
      if (!exigirSesion(res, sesion, "Administrador")) return;
      const id = datos.id ? Number(datos.id) : null;
      const nombre = String(datos.nombre || "").trim();
      const correo = String(datos.correo || "").trim();
      const contrasena = String(datos.contrasena || "");
      const rol = ["Administrador", "Cajero"].includes(datos.rol) ? datos.rol : "Cajero";
      const activo = datos.activo !== undefined ? Boolean(datos.activo) : true;
      if (!nombre || !correo) {
        return enviarJson(res, { ok: false, error: "Nombre y correo son obligatorios." }, 400);
      }
      if (!id && contrasena.length < 8) {
        return enviarJson(res, { ok: false, error: "La contraseña debe tener al menos 8 caracteres." }, 400);
      }
      if (id && contrasena !== "" && contrasena.length < 8) {
        return enviarJson(res, { ok: false, error: "La nueva contraseña debe tener al menos 8 caracteres." }, 400);
      }
      if (bdServidor.usuarios.some((u) => u.correo.toLowerCase() === correo.toLowerCase() && u.id !== id)) {
        return enviarJson(res, { ok: false, error: "Ya existe un usuario con ese correo electrónico." }, 409);
      }
      if (id) {
        const u = bdServidor.usuarios.find((x) => x.id === id);
        if (!u) return enviarJson(res, { ok: false, error: "Usuario no encontrado." }, 404);
        u.nombre = nombre;
        u.correo = correo;
        u.rol = rol;
        u.activo = activo;
        if (contrasena !== "") u.contrasenaHash = hashClave(contrasena);
        const pub = usuarioPublico(u);
        if (sesion.usuario.id === id) sesion.usuario = pub;
        return enviarJson(res, { ok: true, usuario: pub });
      }
      const nuevoId = bdServidor.usuarios.reduce((m, x) => Math.max(m, x.id), 0) + 1;
      const nuevo = {
        id: nuevoId,
        nombre: nombre,
        correo: correo,
        contrasenaHash: hashClave(contrasena),
        rol: rol,
        activo: activo,
      };
      bdServidor.usuarios.push(nuevo);
      return enviarJson(res, { ok: true, usuario: usuarioPublico(nuevo) });
    }
  }

  if (ruta === "/php/ventas.php") {
    if (metodo === "GET") {
      return enviarJson(res, { ok: true, ventas: bdServidor.ventas });
    }
    if (accion === "cancelar" || accion === "eliminar" || metodo === "DELETE") {
      if (!exigirSesion(res, sesion, "Administrador")) return;
      const id = Number(datos.id || urlObj.searchParams.get("id"));
      const venta = bdServidor.ventas.find((v) => v.id === id);
      if (!venta) return enviarJson(res, { ok: false, error: "Venta no encontrada." }, 404);
      if (venta.estado !== "Cancelada") {
        venta.estado = "Cancelada";
        (venta.detalle || []).forEach((d) => {
          const prod = bdServidor.productos.find((p) => p.id === Number(d.productoId));
          if (prod) prod.existencias += Number(d.cantidad);
        });
      }
      return enviarJson(res, { ok: true, id: id, estado: "Cancelada" });
    }
    if (metodo === "POST") {
      if (!exigirSesion(res, sesion)) return;
      const detalle = Array.isArray(datos.detalle) ? datos.detalle : sesion.carrito;
      if (!detalle || detalle.length === 0) {
        return enviarJson(res, { ok: false, error: "El carrito está vacío." }, 400);
      }
      const id = bdServidor.ventas.reduce((m, x) => Math.max(m, x.id), 0) + 1;
      const nueva = {
        id: id,
        fecha: datos.fecha || new Date().toISOString(),
        usuarioId: datos.usuarioId !== undefined ? datos.usuarioId : sesion.usuario.id,
        usuarioNombre: sesion.usuario.nombre,
        metodoPago: datos.metodoPago || "Efectivo",
        subtotal: Number(datos.subtotal) || 0,
        descuento: Number(datos.descuento) || 0,
        total: Number(datos.total) || 0,
        estado: "Completada",
        detalle: detalle,
      };
      bdServidor.ventas.push(nueva);
      detalle.forEach((d) => {
        const prod = bdServidor.productos.find((p) => p.id === Number(d.productoId));
        if (prod) prod.existencias = Math.max(0, prod.existencias - Number(d.cantidad));
      });
      sesion.carrito = [];
      return enviarJson(res, { ok: true, venta: nueva });
    }
  }

  return enviarJson(res, { ok: false, error: "Endpoint no encontrado" }, 404);
}

const servidor = http.createServer(async (req, res) => {
  const urlObj = new URL(req.url || "/", "http://" + (req.headers.host || "localhost"));

  if (urlObj.pathname.startsWith("/php/")) {
    return manejarScriptPhp(urlObj, req, res);
  }

  const relativo = urlObj.pathname === "/" ? "/index.html" : decodeURIComponent(urlObj.pathname);
  const rutaArchivo = path.normalize(path.join(RAIZ, relativo));

  if (!rutaArchivo.startsWith(RAIZ)) {
    res.writeHead(403);
    return res.end("Acceso denegado");
  }

  fs.readFile(rutaArchivo, (err, contenido) => {
    if (err) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      return res.end("Archivo no encontrado");
    }
    const ext = path.extname(rutaArchivo).toLowerCase();
    res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
    res.end(contenido);
  });
});

if (require.main === module) {
  servidor.listen(PUERTO, () => {
    console.log("Servidor local de POSCafé activo en http://localhost:" + PUERTO);
  });
}

module.exports = { servidor, manejarScriptPhp };

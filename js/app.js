function paginaActual() {
  const ruta = window.location.pathname || "";
  const partes = ruta.split("/");
  return partes[partes.length - 1] || "index.html";
}

function esAdmin() {
  const s = typeof Api !== "undefined" ? Api.obtenerSesion() : null;
  return !!(s && s.rol === "Administrador");
}

function inicialesUsuario(nombre) {
  const partes = String(nombre || "U").trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return "U";
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
  return (partes[0][0] + partes[1][0]).toUpperCase();
}

function actualizarInsigniaCarrito() {
  const enlacePos = document.querySelector('.navbar-nav a[href="pos.html"]');
  if (!enlacePos || typeof Api === "undefined") return;
  const totalUnidades = contarUnidadesCarrito(Api.obtenerCarrito());
  let insignia = enlacePos.querySelector(".insignia-carrito");
  if (totalUnidades > 0) {
    if (!insignia) {
      insignia = document.createElement("span");
      insignia.className = "badge rounded-pill text-bg-warning ms-1 insignia-carrito";
      enlacePos.appendChild(insignia);
    }
    insignia.textContent = totalUnidades;
    insignia.setAttribute("title", totalUnidades + " producto(s) en el carrito");
  } else if (insignia) {
    insignia.remove();
  }
}

function verificarAccesoPagina() {
  const pagina = paginaActual();
  const paginasPublicas = ["index.html", "login.html", "base-datos.html", ""];
  const sesion = typeof Api !== "undefined" ? Api.obtenerSesion() : null;
  if (!sesion && !paginasPublicas.includes(pagina)) {
    window.location.replace("login.html?next=" + encodeURIComponent(pagina));
    return false;
  }
  return true;
}

function actualizarSesionEnMenu() {
  const zona = document.getElementById("zona-sesion");
  if (!zona) return;
  const sesion = Api.obtenerSesion();
  if (sesion) {
    const esAdm = sesion.rol === "Administrador";
    zona.innerHTML =
      '<div class="sesion-chip me-2" data-usuario-sesion>' +
      '<span class="sesion-avatar" aria-hidden="true">' + escaparHtml(inicialesUsuario(sesion.nombre)) + "</span>" +
      '<div class="sesion-meta">' +
      '<span class="sesion-nombre">' + escaparHtml(sesion.nombre) + "</span>" +
      '<span class="badge ' + (esAdm ? "text-bg-warning" : "text-bg-light") + ' sesion-rol">' + escaparHtml(sesion.rol || "Cajero") + "</span>" +
      "</div>" +
      "</div>" +
      '<button type="button" class="btn btn-outline-light btn-sm" id="btn-salir">' +
      '<i class="bi bi-box-arrow-right me-1" aria-hidden="true"></i>Salir</button>';
    document.getElementById("btn-salir").addEventListener("click", async () => {
      await Api.cerrarSesion();
      actualizarSesionEnMenu();
      if (typeof window.alCambiarSesion === "function") window.alCambiarSesion();
      avisar("Cerraste la sesión.", "info");
      if (!["index.html", "login.html", "base-datos.html", ""].includes(paginaActual())) {
        setTimeout(() => { window.location.href = "login.html"; }, 600);
      }
    });
  } else {
    zona.innerHTML =
      '<span class="navbar-text text-white-50 me-3 small" data-usuario-sesion>' +
      '<i class="bi bi-person-circle me-1" aria-hidden="true"></i>Invitado (sin sesión)</span>' +
      '<a class="btn btn-warning btn-sm fw-semibold" href="login.html">' +
      '<i class="bi bi-box-arrow-in-right me-1" aria-hidden="true"></i>Iniciar sesión</a>';
  }
  actualizarInsigniaCarrito();
}

actualizarSesionEnMenu();
Api.sincronizarConServidor(() => {
  actualizarSesionEnMenu();
  if (typeof window.alCambiarSesion === "function") window.alCambiarSesion();
}).then(() => {
  verificarAccesoPagina();
});

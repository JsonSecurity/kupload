const MAX_CONCURRENT_UPLOADS = 3;

let currentView = "files"; // "files" | "trash"
let currentFilter = "all";
let allFiles = [];
let destinations = [];

// Cola de subida concurrente
const uploadQueue = [];
let activeUploads = 0;
let uploadIdCounter = 0;
let refreshTimeout = null;
let dragDepth = 0;

// Elementos DOM
const fileInput = document.getElementById("fileInput");
const dropZone = document.getElementById("dropZone");
const globalDropOverlay = document.getElementById("globalDropOverlay");
const uploadPanel = document.getElementById("uploadPanel");
const uploadList = document.getElementById("uploadList");
const uploadSummary = document.getElementById("uploadSummary");
const gallery = document.getElementById("gallery");
const searchInput = document.getElementById("searchInput");
const sortSelect = document.getElementById("sortSelect");
const emptyTrashBtn = document.getElementById("emptyTrashBtn");

// ================================
// INICIALIZACIÓN
// ================================
async function iniciar() {
    await cargarDestinos();
    await Promise.all([cargarStats(), cargarArchivos()]);
}


async function recargarTodo() {
    await Promise.all([cargarStats(), cargarArchivos()]);
}

function programarRecarga() {
    clearTimeout(refreshTimeout);
    refreshTimeout = setTimeout(recargarTodo, 350);
}

// ================================
// SUBIDA AUTOMÁTICA EN STREAMING
// ================================
fileInput.addEventListener("change", () => {
    if (fileInput.files.length > 0) {
        encolarSubidas(Array.from(fileInput.files));
        fileInput.value = ""; // Permite volver a subir el mismo archivo si se desea
    }
});

dropZone.addEventListener("click", () => fileInput.click());

// Drag & Drop en toda la página
window.addEventListener("dragenter", (e) => {
    e.preventDefault();
    dragDepth++;
    globalDropOverlay.classList.add("active");
});

window.addEventListener("dragover", (e) => {
    e.preventDefault();
});

window.addEventListener("dragleave", (e) => {
    e.preventDefault();
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) {
        globalDropOverlay.classList.remove("active");
    }
});

window.addEventListener("drop", (e) => {
    e.preventDefault();
    dragDepth = 0;
    globalDropOverlay.classList.remove("active");
    const files = Array.from(e.dataTransfer.files || []);
    if (files.length > 0) {
        encolarSubidas(files);
    }
});

// Pegar archivos o capturas con Ctrl + V
window.addEventListener("paste", (e) => {
    const items = Array.from(e.clipboardData?.items || []);
    const files = items
        .filter(item => item.kind === "file")
        .map(item => item.getAsFile())
        .filter(Boolean);

    if (files.length > 0) {
        encolarSubidas(files);
        mostrarToast(`Subiendo ${files.length} archivo(s) del portapapeles`);
    }
});

function encolarSubidas(files) {
    uploadPanel.classList.remove("hidden");

    files.forEach(file => {
        const id = ++uploadIdCounter;
        const job = { id, file, xhr: null, status: "queued" };
        uploadQueue.push(job);
        crearElementoCola(job);
    });

    actualizarResumenSubida();
    procesarCola();
}

function crearElementoCola(job) {
    const div = document.createElement("div");
    div.className = "upload-item";
    div.id = `upload-${job.id}`;
    div.innerHTML = `
        <div class="upload-row">
            <span class="upload-name" title="${escapeHtml(job.file.name)}">${escapeHtml(job.file.name)}</span>
            <div class="upload-meta">
                <span id="speed-${job.id}">En cola</span>
                <strong id="pct-${job.id}">0%</strong>
                <button id="cancel-${job.id}" class="cancel-upload" title="Cancelar">✕</button>
            </div>
        </div>
        <div class="progress-track">
            <div id="bar-${job.id}" class="progress-fill"></div>
        </div>
    `;

    div.querySelector(`#cancel-${job.id}`).addEventListener("click", () => cancelarSubida(job));
    uploadList.prepend(div);
}

function procesarCola() {
    while (activeUploads < MAX_CONCURRENT_UPLOADS) {
        const nextJob = uploadQueue.find(j => j.status === "queued");
        if (!nextJob) break;
        iniciarSubida(nextJob);
    }
    actualizarResumenSubida();
}

function iniciarSubida(job) {
    job.status = "uploading";
    activeUploads++;

    const xhr = new XMLHttpRequest();
    job.xhr = xhr;

    const startTime = performance.now();
    const bar = document.getElementById(`bar-${job.id}`);
    const pct = document.getElementById(`pct-${job.id}`);
    const speedEl = document.getElementById(`speed-${job.id}`);
    const cancelBtn = document.getElementById(`cancel-${job.id}`);

    xhr.upload.addEventListener("progress", (e) => {
        if (!e.lengthComputable) return;
        const percent = Math.round((e.loaded / e.total) * 100);
        const elapsedSec = Math.max((performance.now() - startTime) / 1000, 0.1);
        const mbPerSec = (e.loaded / (1024 * 1024)) / elapsedSec;

        bar.style.width = `${percent}%`;
        pct.textContent = `${percent}%`;
        speedEl.textContent = `${mbPerSec.toFixed(1)} MB/s`;
    });

    xhr.addEventListener("load", () => {
        activeUploads--;
        cancelBtn.remove();

        if (xhr.status >= 200 && xhr.status < 300) {
            job.status = "done";
            bar.style.width = "100%";
            bar.classList.add("done");
            pct.textContent = "100%";
            speedEl.textContent = "Listo";
            programarRecarga();
        } else {
            job.status = "error";
            bar.classList.add("error");
            speedEl.textContent = "Error";
            mostrarToast(`Error subiendo ${job.file.name}`, "error");
        }
        procesarCola();
    });

    xhr.addEventListener("error", () => {
        activeUploads--;
        job.status = "error";
        cancelBtn.remove();
        bar.classList.add("error");
        speedEl.textContent = "Error de red";
        procesarCola();
    });

    xhr.addEventListener("abort", () => {
        activeUploads--;
        job.status = "cancelled";
        cancelBtn.remove();
        bar.classList.add("error");
        speedEl.textContent = "Cancelado";
        procesarCola();
    });

    // Streaming binario directo: sin FormData ni archivos temporales en Tomcat
    xhr.open("POST", "/api/files/upload", true);
    xhr.setRequestHeader("Content-Type", "application/octet-stream");
    xhr.setRequestHeader("X-File-Name", encodeURIComponent(job.file.name));
    xhr.send(job.file);
}

function cancelarSubida(job) {
    if (job.status === "queued") {
        job.status = "cancelled";
        document.getElementById(`upload-${job.id}`)?.remove();
        actualizarResumenSubida();
    } else if (job.status === "uploading" && job.xhr) {
        job.xhr.abort();
    }
}

function actualizarResumenSubida() {
    const uploading = uploadQueue.filter(j => j.status === "uploading").length;
    const queued = uploadQueue.filter(j => j.status === "queued").length;
    const done = uploadQueue.filter(j => j.status === "done").length;

    if (uploading > 0 || queued > 0) {
        uploadSummary.textContent = `Subiendo ${uploading} archivo(s) · ${queued} en cola · ${done} listo(s)`;
    } else if (uploadList.children.length > 0) {
        uploadSummary.textContent = `Subidas finalizadas (${done} completado(s))`;
    } else {
        uploadPanel.classList.add("hidden");
    }
}

function limpiarCompletados() {
    for (let i = uploadQueue.length - 1; i >= 0; i--) {
        const job = uploadQueue[i];
        if (job.status !== "uploading" && job.status !== "queued") {
            document.getElementById(`upload-${job.id}`)?.remove();
            uploadQueue.splice(i, 1);
        }
    }
    actualizarResumenSubida();
}

// ================================
// CARGA DE DATOS Y GALERÍA
// ================================
async function cargarStats() {
    try {
        const res = await fetch("/api/files/stats");
        if (!res.ok) return;
        const stats = await res.json();

        document.getElementById("filesCountBadge").textContent = stats.archivos;
        document.getElementById("trashCountBadge").textContent = stats.trash;

        const espacio = stats.espacioLibre >= 0
            ? `${formatearTamano(stats.espacioLibre)} libres`
            : "Almacenamiento listo";
        document.getElementById("storageInfo").textContent = espacio;
    } catch (e) {
        console.error(e);
    }
}

async function cargarDestinos() {
    try {
        const res = await fetch("/api/files/destinations");
        if (res.ok) {
            destinations = await res.json();
        }
    } catch (e) {
        console.error(e);
    }
}

async function cargarArchivos() {
    const isTrash = currentView === "trash";
    try {
        const res = await fetch(`/api/files?trash=${isTrash}`);
        if (!res.ok) throw new Error("HTTP " + res.status);
        allFiles = await res.json();
        renderizarGaleria();
    } catch (e) {
        console.error(e);
        gallery.innerHTML = `<div class="empty"><i class="bi bi-exclamation-triangle"></i>Error cargando archivos</div>`;
    }
}

function cambiarVista(vista) {
    currentView = vista;
    document.getElementById("tabFiles").classList.toggle("active", vista === "files");
    document.getElementById("tabTrash").classList.toggle("active", vista === "trash");
    emptyTrashBtn.classList.toggle("hidden", vista !== "trash");
    cargarArchivos();
}

function renderizarGaleria() {
    const query = searchInput.value.trim().toLowerCase();
    const sort = sortSelect.value;

    let filtrados = allFiles.filter(f => {
        if (query && !f.nombre.toLowerCase().includes(query)) return false;
        const tipo = f.tipo || "";
        if (currentFilter === "image") return tipo.startsWith("image/");
        if (currentFilter === "video") return tipo.startsWith("video/");
        if (currentFilter === "audio") return tipo.startsWith("audio/");
        if (currentFilter === "other") {
            return !tipo.startsWith("image/") && !tipo.startsWith("video/") && !tipo.startsWith("audio/");
        }
        return true;
    });

    if (sort === "name") {
        filtrados.sort((a, b) => a.nombre.localeCompare(b.nombre));
    } else if (sort === "size") {
        filtrados.sort((a, b) => b.tamano - a.tamano);
    } else {
        filtrados.sort((a, b) => b.modificado - a.modificado);
    }

    if (filtrados.length === 0) {
        const msg = currentView === "trash" ? "La papelera está vacía" : "No hay archivos para mostrar";
        gallery.innerHTML = `<div class="empty"><i class="bi bi-folder2-open"></i><p>${msg}</p></div>`;
        return;
    }

    gallery.innerHTML = "";
    const fragment = document.createDocumentFragment();
    filtrados.forEach(file => fragment.appendChild(crearTarjeta(file)));
    gallery.appendChild(fragment);
}

function crearTarjeta(archivo) {
    const isTrash = currentView === "trash";
    const viewUrl = `/api/files/content?name=${encodeURIComponent(archivo.nombre)}&trash=${isTrash}`;
    const downloadUrl = `${viewUrl}&download=true`;

    const card = document.createElement("article");
    card.className = "file-card";

    card.innerHTML = `
        <div class="preview">${crearPreviewHtml(archivo, viewUrl)}</div>
        <div class="file-body">
            <div class="file-name" title="${escapeHtml(archivo.nombre)}">${escapeHtml(archivo.nombre)}</div>
            <div class="file-meta">
                <span>${formatearTamano(archivo.tamano)}</span>
                <span>${formatearFecha(archivo.modificado)}</span>
            </div>
            <div class="card-actions">
                <a class="card-btn" href="${downloadUrl}" title="Descargar">
                    <i class="bi bi-download"></i>
                </a>
               
                    <button class="card-btn btn-move" title="Mover a otro almacenamiento">
                        <i class="bi bi-folder-symlink"></i>
                    </button> : ""}
                ${isTrash ? `
                    <button class="card-btn success btn-restore" title="Restaurar">
                        <i class="bi bi-arrow-counterclockwise"></i>
                    </button>` : `
                    <button class="card-btn btn-trash" title="Mover a papelera">
                        <i class="bi bi-trash"></i>
                    </button>`}
                <button class="card-btn danger btn-delete-perm" title="Eliminar permanentemente">
                    <i class="bi bi-x-octagon"></i>
                </button>
            </div>
        </div>
    `;

    card.querySelector(".preview").addEventListener("click", () => abrirVisor(archivo, viewUrl, downloadUrl));
    card.querySelector(".btn-move")?.addEventListener("click", () => abrirMoveModal(archivo.nombre));
    card.querySelector(".btn-trash")?.addEventListener("click", () => moverAPapelera(archivo.nombre));
    card.querySelector(".btn-restore")?.addEventListener("click", () => restaurarArchivo(archivo.nombre));
    card.querySelector(".btn-delete-perm").addEventListener("click", () => confirmarBorradoPermanente(archivo.nombre));

    return card;
}

function crearPreviewHtml(archivo, url) {
    const tipo = archivo.tipo || "";
    const ext = archivo.nombre.includes(".") ? archivo.nombre.split(".").pop().toLowerCase() : "file";

    if (tipo.startsWith("image/")) {
        return `<img src="${url}" loading="lazy" alt="${escapeHtml(archivo.nombre)}">`;
    }
    if (tipo.startsWith("video/")) {
        return `
            <video src="${url}#t=0.5" preload="metadata" muted></video>
            <div class="video-badge"><i class="bi bi-play-circle-fill"></i></div>
        `;
    }
    if (tipo.startsWith("audio/")) {
        return `<div class="icon-preview"><i class="bi bi-music-note-beamed"></i><span>${escapeHtml(ext)}</span></div>`;
    }
    if (tipo === "application/pdf") {
        return `<div class="icon-preview"><i class="bi bi-file-earmark-pdf"></i><span>PDF</span></div>`;
    }
    return `<div class="icon-preview"><i class="${obtenerIcono(ext)}"></i><span>${escapeHtml(ext)}</span></div>`;
}

// ================================
// ACCIONES SOBRE ARCHIVOS
// ================================
async function moverAPapelera(nombre) {
    try {
        const res = await fetch(`/api/files/trash?name=${encodeURIComponent(nombre)}`, { method: "POST" });
        if (!res.ok) throw new Error();
        mostrarToast("Movido a la papelera");
        await recargarTodo();
    } catch {
        mostrarToast("No se pudo mover a la papelera", "error");
    }
}

async function restaurarArchivo(nombre) {
    try {
        const res = await fetch(`/api/files/restore?name=${encodeURIComponent(nombre)}`, { method: "POST" });
        if (!res.ok) throw new Error();
        mostrarToast("Archivo restaurado", "success");
        await recargarTodo();
    } catch {
        mostrarToast("No se pudo restaurar", "error");
    }
}

// Confirmación de borrado permanente
const confirmModal = document.getElementById("confirmModal");
const confirmTitle = document.getElementById("confirmTitle");
const confirmMessage = document.getElementById("confirmMessage");
const confirmOkBtn = document.getElementById("confirmOkBtn");
let pendingConfirmAction = null;

function confirmarBorradoPermanente(nombre) {
    confirmTitle.textContent = "Eliminar permanentemente";
    confirmMessage.textContent = `¿Seguro que deseas eliminar "${nombre}"? Se borrará permanentemente del servidor y NO podrás recuperarlo.`;
    pendingConfirmAction = async () => {
        const isTrash = currentView === "trash";
        const res = await fetch(
            `/api/files/permanent?name=${encodeURIComponent(nombre)}&trash=${isTrash}`,
            { method: "DELETE" }
        );
        if (!res.ok) throw new Error();
        mostrarToast("Archivo eliminado permanentemente", "success");
        await recargarTodo();
    };
    confirmModal.classList.add("active");
}

function confirmarVaciarPapelera() {
    confirmTitle.textContent = "Vaciar toda la papelera";
    confirmMessage.textContent = "Todos los archivos de la papelera serán eliminados permanentemente del servidor. Esta acción no se puede deshacer.";
    pendingConfirmAction = async () => {
        const res = await fetch("/api/files/trash/empty", { method: "DELETE" });
        if (!res.ok) throw new Error();
        mostrarToast("Papelera vaciada permanentemente", "success");
        await recargarTodo();
    };
    confirmModal.classList.add("active");
}

confirmOkBtn.addEventListener("click", async () => {
    if (!pendingConfirmAction) return;
    confirmOkBtn.disabled = true;
    try {
        await pendingConfirmAction();
        cerrarConfirmModal();
    } catch {
        mostrarToast("Error al eliminar", "error");
    } finally {
        confirmOkBtn.disabled = false;
    }
});

function cerrarConfirmModal() {
    confirmModal.classList.remove("active");
    pendingConfirmAction = null;
}

// Mover a otro almacenamiento / Administrar destinos
const moveModal = document.getElementById("moveModal");
const moveModalTitle = document.getElementById("moveModalTitle");
const moveFileName = document.getElementById("moveFileName");
const destinationsList = document.getElementById("destinationsList");
const addDestForm = document.getElementById("addDestForm");
const newDestName = document.getElementById("newDestName");
const newDestPath = document.getElementById("newDestPath");
const addDestError = document.getElementById("addDestError");
let currentMoveFile = null;

async function abrirMoveModal(nombre) {
    currentMoveFile = nombre;
    addDestError.classList.add("hidden");
    await cargarDestinos();

    if (nombre) {
        moveModalTitle.innerHTML = `<i class="bi bi-folder-symlink"></i> Mover a otro almacenamiento`;
        moveFileName.textContent = `Archivo: ${nombre}`;
        moveFileName.classList.remove("hidden");
    } else {
        moveModalTitle.innerHTML = `<i class="bi bi-hdd"></i> Almacenamientos destino`;
        moveFileName.textContent = "Agrega o quita las carpetas donde podrás mover tus archivos.";
        moveFileName.classList.remove("hidden");
    }

    renderizarDestinosModal();
    moveModal.classList.add("active");
}

function renderizarDestinosModal() {
    destinationsList.innerHTML = "";

    if (destinations.length === 0) {
        destinationsList.innerHTML = `<p class="muted">Aún no hay rutas configuradas. Agrega una abajo.</p>`;
        return;
    }

    destinations.forEach(dest => {
        const row = document.createElement("div");
        row.className = "dest-row";

        const badge = !dest.escribible
            ? `<span class="storage-pill error-pill">Sin permiso</span>`
            : `<span class="storage-pill">${dest.espacioLibre >= 0 ? formatearTamano(dest.espacioLibre) + " libres" : "Disponible"}</span>`;

        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "dest-option";
        btn.disabled = Boolean(currentMoveFile && !dest.escribible);
        btn.innerHTML = `
            <div class="dest-info">
                <strong>${escapeHtml(dest.nombre)}</strong>
                <small>${escapeHtml(dest.ruta)}</small>
            </div>
            ${badge}
        `;

        if (currentMoveFile) {
            btn.addEventListener("click", () => ejecutarMovimiento(currentMoveFile, dest.id, btn));
        } else {
            btn.style.cursor = "default";
        }

        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "icon-btn dest-remove";
        delBtn.title = "Quitar este destino";
        delBtn.innerHTML = `<i class="bi bi-trash"></i>`;
        delBtn.addEventListener("click", () => eliminarDestino(dest.id));

        row.appendChild(btn);
        row.appendChild(delBtn);
        destinationsList.appendChild(row);
    });
}

addDestForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    addDestError.classList.add("hidden");
    const submitBtn = document.getElementById("addDestBtn");
    submitBtn.disabled = true;

    try {
        const res = await fetch("/api/files/destinations", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                name: newDestName.value.trim(),
                path: newDestPath.value.trim()
            })
        });
        const data = await res.json();
        if (!res.ok) {
            throw new Error(data.error || "No se pudo guardar la ruta");
        }

        newDestName.value = "";
        newDestPath.value = "";
        await cargarDestinos();
        renderizarDestinosModal();
        mostrarToast("Almacenamiento guardado", "success");
    } catch (err) {
        addDestError.textContent = err.message;
        addDestError.classList.remove("hidden");
    } finally {
        submitBtn.disabled = false;
    }
});

async function eliminarDestino(id) {
    try {
        const res = await fetch(`/api/files/destinations/${encodeURIComponent(id)}`, {
            method: "DELETE"
        });
        if (!res.ok) throw new Error();
        await cargarDestinos();
        renderizarDestinosModal();
        mostrarToast("Destino quitado");
    } catch {
        mostrarToast("No se pudo quitar el destino", "error");
    }
}

async function ejecutarMovimiento(nombre, destinationId, btn) {
    btn.disabled = true;
    try {
        const res = await fetch("/api/files/move", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                name: nombre,
                destinationId,
                fromTrash: currentView === "trash"
            })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Error");
        cerrarMoveModal();
        mostrarToast(data.message || "Archivo movido", "success");
        await recargarTodo();
    } catch (e) {
        mostrarToast("Error al mover: " + e.message, "error");
        btn.disabled = false;
    }
}

function cerrarMoveModal() {
    moveModal.classList.remove("active");
    currentMoveFile = null;
}

// ================================
// VISOR MULTIMEDIA
// ================================
const viewer = document.getElementById("viewer");
const viewerContent = document.getElementById("viewerContent");
const viewerTitle = document.getElementById("viewerTitle");
const viewerDownload = document.getElementById("viewerDownload");

function abrirVisor(archivo, url, downloadUrl) {
    const tipo = archivo.tipo || "";
    viewerTitle.textContent = archivo.nombre;
    viewerDownload.href = downloadUrl;

    if (tipo.startsWith("image/")) {
        viewerContent.innerHTML = `<img src="${url}" alt="${escapeHtml(archivo.nombre)}">`;
    } else if (tipo.startsWith("video/")) {
        viewerContent.innerHTML = `<video src="${url}" controls autoplay></video>`;
    } else if (tipo.startsWith("audio/")) {
        viewerContent.innerHTML = `<audio src="${url}" controls autoplay></audio>`;
    } else if (tipo === "application/pdf") {
        viewerContent.innerHTML = `<iframe src="${url}"></iframe>`;
    } else {
        window.location.href = downloadUrl;
        return;
    }

    viewer.classList.add("active");
}

function cerrarVisor() {
    viewer.classList.remove("active");
    viewerContent.innerHTML = "";
}

document.getElementById("closeViewer").addEventListener("click", cerrarVisor);
viewer.addEventListener("click", (e) => { if (e.target === viewer) cerrarVisor(); });
confirmModal.addEventListener("click", (e) => { if (e.target === confirmModal) cerrarConfirmModal(); });
moveModal.addEventListener("click", (e) => { if (e.target === moveModal) cerrarMoveModal(); });

window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
        cerrarVisor();
        cerrarConfirmModal();
        cerrarMoveModal();
    }
});

// ================================
// FILTROS Y UTILIDADES
// ================================
searchInput.addEventListener("input", renderizarGaleria);
sortSelect.addEventListener("change", renderizarGaleria);

document.getElementById("filterChips").addEventListener("click", (e) => {
    const btn = e.target.closest(".chip");
    if (!btn) return;
    document.querySelectorAll(".chip").forEach(c => c.classList.remove("active"));
    btn.classList.add("active");
    currentFilter = btn.dataset.filter;
    renderizarGaleria();
});

function mostrarToast(mensaje, tipo = "") {
    const toast = document.createElement("div");
    toast.className = `toast ${tipo}`;
    toast.textContent = mensaje;
    document.getElementById("toastContainer").appendChild(toast);
    setTimeout(() => toast.remove(), 3200);
}

function obtenerIcono(ext) {
    if (["zip", "rar", "7z", "tar", "gz"].includes(ext)) return "bi bi-file-earmark-zip";
    if (["doc", "docx"].includes(ext)) return "bi bi-file-earmark-word";
    if (["xls", "xlsx"].includes(ext)) return "bi bi-file-earmark-spreadsheet";
    if (["java", "js", "css", "html", "json", "xml", "py"].includes(ext)) return "bi bi-file-earmark-code";
    if (["txt", "md"].includes(ext)) return "bi bi-file-text";
    return "bi bi-file-earmark";
}

function formatearTamano(bytes) {
    if (bytes <= 0) return "0 B";
    const unidades = ["B", "KB", "MB", "GB", "TB"];
    const i = Math.floor(Math.log(bytes) / Math.log(1024));
    return `${(bytes / Math.pow(1024, i)).toFixed(1)} ${unidades[i]}`;
}

function formatearFecha(ms) {
    return new Date(ms).toLocaleDateString("es-CO", {
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit"
    });
}

function escapeHtml(text) {
    const div = document.createElement("div");
    div.textContent = text;
    return div.innerHTML;
}

iniciar();

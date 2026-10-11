const params = new URLSearchParams(
    window.location.search
);

const serverId = params.get("id");

const gallery =
    document.getElementById("gallery");

const serverName =
    document.getElementById("serverName");

const serverPath =
    document.getElementById("serverPath");

const fileCount =
    document.getElementById("fileCount");

let servidorActual = null;


// ================================
// INICIO
// ================================

async function iniciar() {

    if (!serverId) {

        gallery.innerHTML = `
            <div class="empty">
                Servidor no especificado.
            </div>
        `;

        return;
    }

    const correcto =
        await cargarInformacionServidor();

    if (!correcto) {
        return;
    }

    await cargarArchivos();
}


// ================================
// INFORMACIÓN SERVIDOR
// ================================

async function cargarInformacionServidor() {

    try {

        const response =
            await fetch("/api/servidores");

        if (!response.ok) {

            throw new Error(
                "HTTP " + response.status
            );
        }

        const servidores =
            await response.json();

        servidorActual =
            servidores.find(
                servidor =>
                    servidor.id === serverId
            );

        if (!servidorActual) {

            serverName.textContent =
                "Servidor no encontrado";

            return false;
        }

        serverName.textContent =
            servidorActual.nombre;

        serverPath.textContent =
            "Gestor de archivos";

        const trashBadge =
            document.getElementById(
                "trashCountBadge"
            );

        trashBadge.textContent =
            servidorActual.trash;

        return true;

    } catch (error) {

        console.error(
            "Error cargando información del servidor:",
            error
        );

        serverName.textContent =
            "Error";

        gallery.innerHTML = `
            <div class="empty">

                <i class="bi bi-exclamation-triangle"></i>

                Error cargando el servidor.

            </div>
        `;

        return false;
    }
}


// ================================
// CARGAR ARCHIVOS
// ================================

async function cargarArchivos() {

    try {

        const response =
            await fetch(
                `/api/servidores/${encodeURIComponent(serverId)}/archivos`
            );

        if (!response.ok) {

            throw new Error(
                "HTTP " + response.status
            );
        }

        const archivos =
            await response.json();

        mostrarArchivos(archivos);

    } catch (error) {

        console.error(error);

        gallery.innerHTML = `
            <div class="empty">

                <i class="bi bi-exclamation-triangle"></i>

                Error cargando archivos.

            </div>
        `;
    }
}


// ================================
// MOSTRAR ARCHIVOS
// ================================

function mostrarArchivos(archivos) {

    fileCount.textContent =
        `${archivos.length} archivo${archivos.length !== 1 ? "s" : ""}`;

    if (archivos.length === 0) {

        gallery.innerHTML = `
            <div class="empty">

                <i class="bi bi-folder2-open"></i>

                <p>No hay archivos</p>

            </div>
        `;

        return;
    }

    gallery.innerHTML = "";

    archivos.forEach(archivo => {

        const card =
            crearTarjetaArchivo(archivo);

        gallery.appendChild(card);

    });
}


// ================================
// TARJETA
// ================================

function crearTarjetaArchivo(archivo) {

    const card =
        document.createElement("article");

    card.className = "file-card";

    const preview =
        crearPreview(archivo);

    card.innerHTML = `

        <div class="preview">

            ${preview}

        </div>

        <div class="file-info">

            <div class="file-name">

                ${escapeHtml(archivo.nombre)}

            </div>

            <div class="file-meta">

                ${formatearTamano(archivo.tamano)}

            </div>

        </div>

        <button
            class="trash-file"
            title="Mover a papelera"
        >

            <i class="bi bi-trash"></i>

        </button>
    `;


    const button =
        card.querySelector(".trash-file");


    button.addEventListener(
        "click",
        async () => {

            await moverATrash(
                archivo.nombre
            );

        }
    );

	const elementoPreview =
	    card.querySelector(".preview");
	
	elementoPreview.addEventListener(
	    "click",
	    function(event) {
	
	        const tipo =
	            archivo.tipo || "";
	
	
	        // Si es video, no abrir el visor
	        // cuando se están usando sus controles.
	
	        if (tipo.startsWith("video/")) {
	
	            if (
	                event.target.tagName === "VIDEO" ||
	                event.target.closest("video")
	            ) {
	                return;
	            }
	
	            abrirVisor(archivo);
	
	            return;
	        }
	
	
	        // Imágenes y PDF
	
	        if (
	            tipo.startsWith("image/") ||
	            tipo === "application/pdf"
	        ) {
	
	            event.stopPropagation();
	
	            abrirVisor(archivo);
	        }
	
	    }
	);

    return card;
}


// ================================
// PREVIEW
// ================================

function crearPreview(archivo) {

    const url =
        `/api/servidores/${encodeURIComponent(serverId)}/archivo/${encodeURIComponent(archivo.nombre)}`;

    const tipo =
        archivo.tipo || "";


    // IMÁGENES

    if (tipo.startsWith("image/")) {

        return `
            <img
                src="${url}"
                loading="lazy"
                alt="${escapeHtml(archivo.nombre)}"
                class="clickable-preview"
            >
        `;
    }


    // VIDEOS

    if (tipo.startsWith("video/")) {

        return `
            <video
                src="${url}"
                controls
                preload="metadata"
                class="clickable-preview"
            >
            </video>
        `;
    }


    // AUDIO

    if (tipo.startsWith("audio/")) {

        return `
            <div class="icon-preview">

                <i class="bi bi-music-note-beamed"></i>

                <audio
                    src="${url}"
                    controls
                >
                </audio>

            </div>
        `;
    }


    // PDF

    if (tipo === "application/pdf") {

        return `
            <iframe
                src="${url}"
                loading="lazy"
                class="clickable-preview"
            >
            </iframe>
        `;
    }


    // TEXTO

    if (tipo.startsWith("text/")) {

        return `
            <div class="icon-preview">

                <i class="bi bi-file-text"></i>

            </div>
        `;
    }


    // ARCHIVO DESCONOCIDO

    return `
        <div class="icon-preview">

            <i class="${obtenerIcono(archivo.nombre)}"></i>

        </div>
    `;
}


// ================================
// ICONOS
// ================================

function obtenerIcono(nombre) {

    const extension =
        nombre
            .split(".")
            .pop()
            .toLowerCase();


    if (
        ["zip", "rar", "7z", "tar", "gz"]
            .includes(extension)
    ) {

        return "bi bi-file-earmark-zip";
    }


    if (
        ["doc", "docx"]
            .includes(extension)
    ) {

        return "bi bi-file-earmark-word";
    }


    if (
        ["xls", "xlsx"]
            .includes(extension)
    ) {

        return "bi bi-file-earmark-spreadsheet";
    }


    if (
        ["java", "js", "css", "html", "json", "xml"]
            .includes(extension)
    ) {

        return "bi bi-file-earmark-code";
    }


    return "bi bi-file-earmark";
}


// ================================
// TRASH
// ================================

async function moverATrash(nombre) {

    try {

        const response =
            await fetch(
                `/api/servidores/${encodeURIComponent(serverId)}/archivo/${encodeURIComponent(nombre)}`,
                {
                    method: "DELETE"
                }
            );


        if (!response.ok) {

            throw new Error(
                await response.text()
            );
        }


        // Actualizar galería

        await cargarArchivos();


        // Actualizar nombre + contador Trash

        await cargarInformacionServidor();


    } catch (error) {

        console.error(error);

        alert(
            "No se pudo mover el archivo."
        );
    }
}


// ================================
// PAPELERA
// ================================

function abrirTrash() {

    window.location.href =
        `/trash.html?id=${encodeURIComponent(serverId)}`;

}


// ================================
// VOLVER
// ================================

function volver() {

    window.location.href = "/";

}


// ================================
// UTILIDADES
// ================================

function formatearTamano(bytes) {

    if (bytes === 0) {
        return "0 B";
    }


    const unidades = [
        "B",
        "KB",
        "MB",
        "GB",
        "TB"
    ];


    const indice =
        Math.floor(
            Math.log(bytes) /
            Math.log(1024)
        );


    return (
        (bytes / Math.pow(1024, indice))
            .toFixed(1)
        + " "
        + unidades[indice]
    );
}


function escapeHtml(text) {

    const div =
        document.createElement("div");

    div.textContent = text;

    return div.innerHTML;
}


// ================================
// ACTUALIZACIÓN MANUAL
// ================================

async function actualizarManualmente() {

    const button =
        document.getElementById(
            "refreshButton"
        );

    button.disabled = true;

    button.innerHTML = `
        <i class="bi bi-arrow-clockwise"></i>
    `;

    try {

        await cargarInformacionServidor();

        await cargarArchivos();

    } finally {

        button.disabled = false;

        button.innerHTML = `
            <i class="bi bi-arrow-clockwise"></i>
        `;
    }
}


// ================================
// VISOR
// ================================

const viewer =
    document.getElementById("viewer");

const viewerContent =
    document.getElementById(
        "viewerContent"
    );

const closeViewer =
    document.getElementById(
        "closeViewer"
    );


function abrirVisor(archivo) {

    const url =
        `/api/servidores/${encodeURIComponent(serverId)}/archivo/${encodeURIComponent(archivo.nombre)}`;

    const tipo =
        archivo.tipo || "";


    if (tipo.startsWith("image/")) {

        viewerContent.innerHTML = `
            <img
                src="${url}"
                alt="${escapeHtml(archivo.nombre)}"
            >
        `;

    } else if (tipo.startsWith("video/")) {

        viewerContent.innerHTML = `
            <video
                src="${url}"
                controls
                autoplay
            >
            </video>
        `;

    } else if (tipo === "application/pdf") {

        viewerContent.innerHTML = `
            <iframe
                src="${url}"
            >
            </iframe>
        `;

    } else {

        return;
    }


    viewer.classList.add("active");
}


function cerrarVisor() {

    viewer.classList.remove("active");

    viewerContent.innerHTML = "";
}


closeViewer.addEventListener(
    "click",
    cerrarVisor
);


viewer.addEventListener(
    "click",
    function(event) {

        if (event.target === viewer) {

            cerrarVisor();

        }

    }
);


// ================================
// ARRANCAR
// ================================

iniciar();

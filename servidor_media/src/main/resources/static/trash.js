const params =
    new URLSearchParams(
        window.location.search
    );

const serverId =
    params.get("id");


const gallery =
    document.getElementById(
        "trashGallery"
    );


const count =
    document.getElementById(
        "trashCount"
    );


// ================================
// CARGAR
// ================================

async function cargarTrash() {

    try {

        const response =
            await fetch(
                `/api/servidores/${encodeURIComponent(serverId)}/trash`
            );


        if (!response.ok) {

            throw new Error(
                "HTTP " + response.status
            );
        }


        const archivos =
            await response.json();


        mostrarTrash(archivos);


    } catch (error) {

        console.error(error);

        gallery.innerHTML = `
            <div class="empty">

                <i class="bi bi-exclamation-triangle"></i>

                Error cargando papelera.

            </div>
        `;
    }
}


// ================================
// MOSTRAR
// ================================

function mostrarTrash(archivos) {

    count.textContent =
        `${archivos.length} archivo${archivos.length !== 1 ? "s" : ""}`;


    if (archivos.length === 0) {

        gallery.innerHTML = `
            <div class="empty">

                <i class="bi bi-trash"></i>

                <p>La papelera está vacía</p>

            </div>
        `;

        return;
    }


    gallery.innerHTML = "";


    archivos.forEach(
        archivo => {

            gallery.appendChild(
                crearTarjeta(archivo)
            );

        }
    );
}


// ================================
// TARJETA
// ================================

function crearTarjeta(archivo) {

    const card =
        document.createElement("article");


    card.className =
        "file-card";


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
            title="Restaurar"
        >

            <i class="bi bi-arrow-counterclockwise"></i>

        </button>
    `;


    card
        .querySelector(".trash-file")
        .addEventListener(
            "click",
            () => restaurar(archivo.nombre)
        );


    return card;
}


// ================================
// PREVIEW
// ================================

function crearPreview(archivo) {

    const url =
        `/api/servidores/${encodeURIComponent(serverId)}/trash/archivo/${encodeURIComponent(archivo.nombre)}`;


    const tipo =
        archivo.tipo || "";


    if (tipo.startsWith("image/")) {

        return `
            <img
                src="${url}"
                loading="lazy"
            >
        `;
    }


    if (tipo.startsWith("video/")) {

        return `
            <video
                src="${url}"
                controls
                preload="metadata"
            >
            </video>
        `;
    }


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


    if (tipo === "application/pdf") {

        return `
            <iframe
                src="${url}"
            >
            </iframe>
        `;
    }


    return `
        <div class="icon-preview">

            <i class="bi bi-file-earmark"></i>

        </div>
    `;
}


// ================================
// RESTAURAR
// ================================

async function restaurar(nombre) {

    try {

        const response =
            await fetch(
                `/api/servidores/${encodeURIComponent(serverId)}/trash/${encodeURIComponent(nombre)}/restore`,
                {
                    method: "POST"
                }
            );


        if (!response.ok) {

            throw new Error(
                await response.text()
            );
        }


        await cargarTrash();


    } catch (error) {

        console.error(error);

        alert(
            "No se pudo restaurar el archivo."
        );
    }
}

// ================================
// VOLVER
// ================================

function volverServidor() {

    window.location.href =
        `/servidor.html?id=${encodeURIComponent(serverId)}`;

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
// INICIO
// ================================

cargarTrash();

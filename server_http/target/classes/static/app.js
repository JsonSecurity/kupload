const fileInput = document.getElementById("fileInput");
const dropZone = document.getElementById("dropZone");
const fileList = document.getElementById("fileList");
const uploadButton = document.getElementById("uploadButton");

let selectedFiles = [];


// Seleccionar archivos
fileInput.addEventListener("change", function () {

    selectedFiles = Array.from(this.files);

    mostrarArchivos();

});


// Drag & Drop
dropZone.addEventListener("dragover", function (event) {

    event.preventDefault();

    dropZone.classList.add("dragover");

});


dropZone.addEventListener("dragleave", function () {

    dropZone.classList.remove("dragover");

});


dropZone.addEventListener("drop", function (event) {

    event.preventDefault();

    dropZone.classList.remove("dragover");

    selectedFiles = Array.from(event.dataTransfer.files);

    mostrarArchivos();

});


// Mostrar archivos seleccionados
function mostrarArchivos() {

    fileList.innerHTML = "";

    if (selectedFiles.length === 0) {

        uploadButton.disabled = true;

        return;

    }

    selectedFiles.forEach((file, index) => {

        const item = document.createElement("div");

        item.className = "file-item";

        item.innerHTML = `
            <div class="file-header">

                <span class="file-name">
                    ${file.name}
                </span>

                <span id="percentage-${index}">
                    0%
                </span>

            </div>

            <div class="progress-container">

                <div
                    id="progress-${index}"
                    class="progress-bar">
                </div>

            </div>

            <div
                id="status-${index}"
                class="status">
                Esperando...
            </div>
        `;

        fileList.appendChild(item);

    });

    uploadButton.disabled = false;

}


// Subir archivos
uploadButton.addEventListener("click", function () {

    uploadButton.disabled = true;

    selectedFiles.forEach((file, index) => {

        subirArchivo(file, index);

    });

});


// Subir un archivo individual
function subirArchivo(file, index) {

    const xhr = new XMLHttpRequest();

    const formData = new FormData();

    formData.append("file", file);


    // Progreso de subida
    xhr.upload.addEventListener("progress", function (event) {

        if (!event.lengthComputable) {
            return;
        }

        const porcentaje =
            Math.round((event.loaded / event.total) * 100);

        const progressBar =
            document.getElementById(`progress-${index}`);

        const percentage =
            document.getElementById(`percentage-${index}`);

        progressBar.style.width = porcentaje + "%";

        percentage.textContent = porcentaje + "%";

    });


    // Respuesta del servidor
    xhr.addEventListener("load", function () {

        const status =
            document.getElementById(`status-${index}`);


        if (xhr.status >= 200 && xhr.status < 300) {

            status.textContent = "✓ Archivo enviado correctamente";

        } else {

            status.textContent =
                "✗ Error: " + xhr.responseText;

        }

    });


    // Error de conexión
    xhr.addEventListener("error", function () {

        const status =
            document.getElementById(`status-${index}`);

        status.textContent =
            "✗ Error de conexión";

    });


    // Endpoint de Spring Boot
    xhr.open("POST", "/api/upload", true);

    xhr.send(formData);

}

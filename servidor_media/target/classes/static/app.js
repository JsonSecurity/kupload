const serversContainer =
    document.getElementById("servers");


async function cargarServidores() {

    try {

        const response =
            await fetch("/api/servidores");

        if (!response.ok) {
            throw new Error(
                "Error HTTP: " + response.status
            );
        }

        const servidores =
            await response.json();
        
        mostrarServidores(servidores);

    } catch (error) {

        console.error(error);

        serversContainer.innerHTML = `
            <p>
                Error cargando los servidores.
            </p>
        `;

    }

}

function mostrarServidores(servidores) {

    serversContainer.innerHTML = "";

    servidores.forEach(servidor => {

        const card =
            document.createElement("div");

        card.className = "server";

        const icono =
            servidor.id === "tcp"
                ? "bi-hdd-network"
                : "bi-globe";


        card.innerHTML = `

            <div class="server-icon">

                <i class="bi ${icono}"></i>

            </div>

            <h3>
                ${escapeHtml(servidor.nombre)}
            </h3>

            <p>
                <i class="bi bi-files"></i>
                ${servidor.archivos}
                archivo${servidor.archivos !== 1 ? "s" : ""}
            </p>

            <p>
                <i class="bi bi-trash"></i>
                ${servidor.trash}
                en Trash
            </p>

        `;


        card.addEventListener(
            "click",
            () => abrirServidor(servidor.id)
        );


        serversContainer.appendChild(card);

    });

}

function abrirServidor(id) {

    window.location.href =
        `/servidor.html?id=${encodeURIComponent(id)}`;

}

function escapeHtml(text) {

    const div =
        document.createElement("div");

    div.textContent = text;

    return div.innerHTML;
}

cargarServidores();

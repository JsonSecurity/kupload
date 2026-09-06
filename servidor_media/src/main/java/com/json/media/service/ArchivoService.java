package com.json.media.service;

import com.json.media.config.ServidorConfig;
import org.springframework.core.io.Resource;
import org.springframework.core.io.UrlResource;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.*;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;

@Service
public class ArchivoService {

    private final ServidorConfigService configService;

    public ArchivoService(ServidorConfigService configService) {
        this.configService = configService;
    }

    private ServidorConfig obtenerServidor(String id) {

        return configService
                .getConfiguracion()
                .getServidores()
                .stream()
                .filter(s -> s.getId().equals(id))
                .findFirst()
                .orElseThrow(() ->
                        new IllegalArgumentException(
                                "Servidor no encontrado: " + id
                        )
                );
    }

    private Path obtenerRutaServidor(String id) {

        return Paths.get(
                obtenerServidor(id).getRuta()
        ).toAbsolutePath().normalize();
    }

    public List<Path> listarArchivos(String id)
            throws IOException {

        Path ruta = obtenerRutaServidor(id);

        Files.createDirectories(ruta);

        try (var stream = Files.list(ruta)) {

            return stream
                    .filter(Files::isRegularFile)
                    .sorted(
                            Comparator.comparing(
                                    path -> path.getFileName()
                                            .toString()
                                            .toLowerCase()
                            )
                    )
                    .toList();
        }
    }

    public List<Path> listarTrash(String id)
            throws IOException {

        Path rutaTrash =
                obtenerRutaServidor(id)
                        .resolve("trash")
                        .normalize();

        Files.createDirectories(rutaTrash);

        try (var stream = Files.list(rutaTrash)) {

            return stream
                    .filter(Files::isRegularFile)
                    .sorted(
                            Comparator.comparing(
                                    path -> path.getFileName()
                                            .toString()
                                            .toLowerCase()
                            )
                    )
                    .toList();
        }
    }

    public Resource obtenerArchivo(
            String id,
            String nombre
    ) throws IOException {

        Path rutaBase = obtenerRutaServidor(id);

        Path archivo =
                rutaBase
                        .resolve(nombre)
                        .normalize();

        verificarRuta(rutaBase, archivo);

        if (!Files.exists(archivo)
                || !Files.isRegularFile(archivo)) {

            throw new NoSuchFileException(nombre);
        }

        return new UrlResource(
                archivo.toUri()
        );
    }

    public Resource obtenerArchivoTrash(
            String id,
            String nombre
    ) throws IOException {

        Path rutaBase =
                obtenerRutaServidor(id)
                        .resolve("trash")
                        .normalize();

        Path archivo =
                rutaBase
                        .resolve(nombre)
                        .normalize();

        verificarRuta(rutaBase, archivo);

        if (!Files.exists(archivo)
                || !Files.isRegularFile(archivo)) {

            throw new NoSuchFileException(nombre);
        }

        return new UrlResource(
                archivo.toUri()
        );
    }

    public void moverATrash(
            String id,
            String nombre
    ) throws IOException {

        Path rutaBase =
                obtenerRutaServidor(id);

        Path archivo =
                rutaBase
                        .resolve(nombre)
                        .normalize();

        verificarRuta(rutaBase, archivo);

        if (!Files.exists(archivo)
                || !Files.isRegularFile(archivo)) {

            throw new NoSuchFileException(nombre);
        }

        Path trash =
                rutaBase.resolve("trash");

        Files.createDirectories(trash);

        Path destino =
                trash
                        .resolve(archivo.getFileName())
                        .normalize();

        verificarRuta(trash, destino);

        Files.move(
                archivo,
                destino,
                StandardCopyOption.REPLACE_EXISTING
        );
    }

    public void restaurar(
            String id,
            String nombre
    ) throws IOException {

        Path rutaBase =
                obtenerRutaServidor(id);

        Path trash =
                rutaBase
                        .resolve("trash")
                        .normalize();

        Path archivo =
                trash
                        .resolve(nombre)
                        .normalize();

        verificarRuta(trash, archivo);

        if (!Files.exists(archivo)
                || !Files.isRegularFile(archivo)) {

            throw new NoSuchFileException(nombre);
        }

        Path destino =
                rutaBase
                        .resolve(archivo.getFileName())
                        .normalize();

        verificarRuta(rutaBase, destino);

        Files.move(
                archivo,
                destino,
                StandardCopyOption.REPLACE_EXISTING
        );
    }

    private void verificarRuta(
            Path base,
            Path objetivo
    ) {

        if (!objetivo.startsWith(base)) {

            throw new SecurityException(
                    "Ruta no permitida"
            );
        }
    }
}

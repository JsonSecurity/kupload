package com.json.media.controller;

import com.json.media.config.ServidorConfig;
import com.json.media.config.ServidoresConfig;
import com.json.media.service.ArchivoService;
import com.json.media.service.ServidorConfigService;

import org.springframework.core.io.Resource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;

import org.springframework.web.bind.annotation.*;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;

@RestController
@RequestMapping("/api/servidores")
public class ServidorController {

    private final ServidorConfigService configService;
    private final ArchivoService archivoService;

    public ServidorController(
            ServidorConfigService configService,
            ArchivoService archivoService
    ) {
        this.configService = configService;
        this.archivoService = archivoService;
    }

	@GetMapping
	public List<ServidorResumen> listarServidores()
	        throws IOException {
	
	    List<ServidorResumen> resultado =
	            new ArrayList<>();
	
	    for (ServidorConfig servidor :
	            configService
	                    .getConfiguracion()
	                    .getServidores()) {
	
	        int archivos =
	                archivoService
	                        .listarArchivos(
	                                servidor.getId()
	                        )
	                        .size();
	
	        int trash =
	                archivoService
	                        .listarTrash(
	                                servidor.getId()
	                        )
	                        .size();
	
	        resultado.add(
	                new ServidorResumen(
	                        servidor.getId(),
	                        servidor.getNombre(),
	                        archivos,
	                        trash
	                )
	        );
	    }
	
	    return resultado;
	}

    @GetMapping("/{id}/archivos")
    public List<ArchivoResponse> listarArchivos(
            @PathVariable String id
    ) throws IOException {

        List<Path> archivos =
                archivoService.listarArchivos(id);

        return convertirArchivos(archivos);
    }


    @GetMapping("/{id}/trash")
    public List<ArchivoResponse> listarTrash(
            @PathVariable String id
    ) throws IOException {

        List<Path> archivos =
                archivoService.listarTrash(id);

        return convertirArchivos(archivos);
    }


    @GetMapping("/{id}/archivo/{nombre:.+}")
    public ResponseEntity<Resource> obtenerArchivo(
            @PathVariable String id,
            @PathVariable String nombre
    ) throws IOException {

        Resource resource =
                archivoService.obtenerArchivo(
                        id,
                        nombre
                );

        String contentType =
                Files.probeContentType(
                        resource.getFile().toPath()
                );

        if (contentType == null) {
            contentType =
                    MediaType.APPLICATION_OCTET_STREAM_VALUE;
        }

        return ResponseEntity.ok()
                .header(
                        HttpHeaders.CONTENT_DISPOSITION,
                        "inline; filename=\"" +
                                resource.getFilename() +
                                "\""
                )
                .contentType(
                        MediaType.parseMediaType(
                                contentType
                        )
                )
                .body(resource);
    }


    @GetMapping("/{id}/trash/archivo/{nombre:.+}")
    public ResponseEntity<Resource> obtenerArchivoTrash(
            @PathVariable String id,
            @PathVariable String nombre
    ) throws IOException {

        Resource resource =
                archivoService.obtenerArchivoTrash(
                        id,
                        nombre
                );

        String contentType =
                Files.probeContentType(
                        resource.getFile().toPath()
                );

        if (contentType == null) {
            contentType =
                    MediaType.APPLICATION_OCTET_STREAM_VALUE;
        }

        return ResponseEntity.ok()
                .header(
                        HttpHeaders.CONTENT_DISPOSITION,
                        "inline; filename=\"" +
                                resource.getFilename() +
                                "\""
                )
                .contentType(
                        MediaType.parseMediaType(
                                contentType
                        )
                )
                .body(resource);
    }


    @DeleteMapping("/{id}/archivo/{nombre:.+}")
    public ResponseEntity<String> moverATrash(
            @PathVariable String id,
            @PathVariable String nombre
    ) throws IOException {

        archivoService.moverATrash(
                id,
                nombre
        );

        return ResponseEntity.ok(
                "Archivo movido a trash"
        );
    }


    @PostMapping("/{id}/trash/{nombre:.+}/restore")
    public ResponseEntity<String> restaurar(
            @PathVariable String id,
            @PathVariable String nombre
    ) throws IOException {

        archivoService.restaurar(
                id,
                nombre
        );

        return ResponseEntity.ok(
                "Archivo restaurado"
        );
    }


    private List<ArchivoResponse> convertirArchivos(
            List<Path> archivos
    ) throws IOException {

        List<ArchivoResponse> resultado =
                new ArrayList<>();

        for (Path archivo : archivos) {

            resultado.add(
                    new ArchivoResponse(
                            archivo.getFileName()
                                    .toString(),

                            Files.size(archivo),

                            Files.getLastModifiedTime(
                                    archivo
                            ).toMillis(),

                            Files.probeContentType(
                                    archivo
                            )
                    )
            );
        }

        return resultado;
    }


    public record ArchivoResponse(
            String nombre,
            long tamano,
            long modificado,
            String tipo
    ) {
    }

    public record ServidorResumen(
            String id,
            String nombre,
            int archivos,
            int trash
    ) {
    }
}

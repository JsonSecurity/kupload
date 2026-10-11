package com.json.media.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.json.media.config.ServidoresConfig;
import org.springframework.stereotype.Service;

import java.io.InputStream;

@Service
public class ServidorConfigService {

    private final ServidoresConfig configuracion;

    public ServidorConfigService() {

        try {

            ObjectMapper mapper = new ObjectMapper();

            InputStream inputStream =
                    getClass()
                            .getClassLoader()
                            .getResourceAsStream("config/servers.json");

            if (inputStream == null) {
                throw new RuntimeException(
                        "No se encontró config/servers.json"
                );
            }

            configuracion =
                    mapper.readValue(
                            inputStream,
                            ServidoresConfig.class
                    );

        } catch (Exception e) {

            throw new RuntimeException(
                    "Error cargando servers.json",
                    e
            );

        }
    }

    public ServidoresConfig getConfiguracion() {
        return configuracion;
    }
}

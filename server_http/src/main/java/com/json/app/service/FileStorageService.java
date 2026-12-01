package com.json.app.service;

import com.json.app.config.StorageProperties;
import org.springframework.core.io.Resource;
import org.springframework.core.io.UrlResource;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.file.*;
import java.util.*;

@Service
public class FileStorageService {

    // Buffer de 256 KB para maximizar velocidad en red local y flash I/O
    private static final int BUFFER_SIZE = 256 * 1024;
    private static final String TRASH_DIR_NAME = "trash";

    private static final Map<String, String> MIME_FALLBACK = Map.ofEntries(
            Map.entry("jpg", "image/jpeg"),
            Map.entry("jpeg", "image/jpeg"),
            Map.entry("png", "image/png"),
            Map.entry("gif", "image/gif"),
            Map.entry("webp", "image/webp"),
            Map.entry("svg", "image/svg+xml"),
            Map.entry("bmp", "image/bmp"),
            Map.entry("mp4", "video/mp4"),
            Map.entry("webm", "video/webm"),
            Map.entry("mkv", "video/x-matroska"),
            Map.entry("mov", "video/quicktime"),
            Map.entry("avi", "video/x-msvideo"),
            Map.entry("mp3", "audio/mpeg"),
            Map.entry("wav", "audio/wav"),
            Map.entry("ogg", "audio/ogg"),
            Map.entry("m4a", "audio/mp4"),
            Map.entry("flac", "audio/flac"),
            Map.entry("pdf", "application/pdf"),
            Map.entry("txt", "text/plain"),
            Map.entry("md", "text/plain"),
            Map.entry("json", "application/json"),
            Map.entry("zip", "application/zip"),
            Map.entry("rar", "application/vnd.rar"),
            Map.entry("7z", "application/x-7z-compressed")
    );

    private final StorageProperties properties;

    public FileStorageService(StorageProperties properties) {
        this.properties = properties;
    }

    public Path getMainPath() throws IOException {
        Path path = Paths.get(properties.getMainDir()).toAbsolutePath().normalize();
        Files.createDirectories(path);
        return path;
    }

    public Path getTrashPath() throws IOException {
        Path trash = getMainPath().resolve(TRASH_DIR_NAME).normalize();
        Files.createDirectories(trash);
        return trash;
    }

    public FileItem saveStream(String rawName, InputStream inputStream) throws IOException {
        Path mainDir = getMainPath();
        String safeName = sanitizeFilename(rawName);
        Path finalTarget = resolveUniquePath(mainDir, safeName);
        Path tempPart = mainDir.resolve(".uploading-" + UUID.randomUUID() + ".part");

        try {
            try (OutputStream out = Files.newOutputStream(
                    tempPart,
                    StandardOpenOption.CREATE_NEW,
                    StandardOpenOption.WRITE
            )) {
                byte[] buffer = new byte[BUFFER_SIZE];
                int bytesRead;
                while ((bytesRead = inputStream.read(buffer)) != -1) {
                    out.write(buffer, 0, bytesRead);
                }
            }

            // Re-verificar nombre único justo antes de renombrar (para subidas concurrentes)
            synchronized (this) {
                finalTarget = resolveUniquePath(mainDir, safeName);
                Files.move(tempPart, finalTarget, StandardCopyOption.REPLACE_EXISTING);
            }

            return toFileItem(finalTarget);
        } catch (IOException e) {
            Files.deleteIfExists(tempPart);
            throw e;
        }
    }

    public List<FileItem> listFiles(boolean trash) throws IOException {
        Path dir = trash ? getTrashPath() : getMainPath();

        try (var stream = Files.list(dir)) {
            return stream
                    .filter(Files::isRegularFile)
                    .filter(p -> !p.getFileName().toString().endsWith(".part"))
                    .map(this::toFileItemSafe)
                    .filter(Objects::nonNull)
                    .sorted(Comparator.comparingLong(FileItem::modificado).reversed())
                    .toList();
        }
    }

    public Resource getResource(String name, boolean trash) throws IOException {
        Path base = trash ? getTrashPath() : getMainPath();
        Path file = resolveAndVerify(base, name);

        if (!Files.exists(file) || !Files.isRegularFile(file)) {
            throw new NoSuchFileException(name);
        }
        return new UrlResource(file.toUri());
    }

    public String detectMimeType(Path file) {
        try {
            String detected = Files.probeContentType(file);
            if (detected != null && !detected.isBlank()) {
                return detected;
            }
        } catch (IOException ignored) {
        }

        String name = file.getFileName().toString();
        int dot = name.lastIndexOf('.');
        if (dot > 0 && dot < name.length() - 1) {
            String ext = name.substring(dot + 1).toLowerCase(Locale.ROOT);
            return MIME_FALLBACK.getOrDefault(ext, "application/octet-stream");
        }
        return "application/octet-stream";
    }

    public void moveToTrash(String name) throws IOException {
        Path mainDir = getMainPath();
        Path trashDir = getTrashPath();
        Path source = resolveAndVerify(mainDir, name);

        if (!Files.exists(source) || !Files.isRegularFile(source)) {
            throw new NoSuchFileException(name);
        }

        Path target = resolveUniquePath(trashDir, source.getFileName().toString());
        Files.move(source, target, StandardCopyOption.REPLACE_EXISTING);
    }

    public void restoreFromTrash(String name) throws IOException {
        Path mainDir = getMainPath();
        Path trashDir = getTrashPath();
        Path source = resolveAndVerify(trashDir, name);

        if (!Files.exists(source) || !Files.isRegularFile(source)) {
            throw new NoSuchFileException(name);
        }

        Path target = resolveUniquePath(mainDir, source.getFileName().toString());
        Files.move(source, target, StandardCopyOption.REPLACE_EXISTING);
    }

    public void deletePermanently(String name, boolean fromTrash) throws IOException {
        Path base = fromTrash ? getTrashPath() : getMainPath();
        Path file = resolveAndVerify(base, name);

        if (!Files.exists(file) || !Files.isRegularFile(file)) {
            throw new NoSuchFileException(name);
        }
        Files.delete(file);
    }

    public int emptyTrash() throws IOException {
        Path trashDir = getTrashPath();
        int deleted = 0;

        try (var stream = Files.list(trashDir)) {
            List<Path> files = stream.filter(Files::isRegularFile).toList();
            for (Path file : files) {
                if (Files.deleteIfExists(file)) {
                    deleted++;
                }
            }
        }
        return deleted;
    }

    public List<DestinationInfo> listDestinations() {
        List<DestinationInfo> result = new ArrayList<>();

        for (StorageProperties.Destination dest : properties.getDestinations()) {
            Path path = Paths.get(dest.getPath()).toAbsolutePath().normalize();
            long freeSpace = getUsableSpaceSafe(path);
            result.add(new DestinationInfo(
                    dest.getId(),
                    dest.getName(),
                    path.toString(),
                    freeSpace
            ));
        }
        return result;
    }

    public String moveToDestination(String name, String destinationId, boolean fromTrash) throws IOException {
        StorageProperties.Destination dest = properties.getDestinations().stream()
                .filter(d -> d.getId().equals(destinationId))
                .findFirst()
                .orElseThrow(() -> new IllegalArgumentException("Almacenamiento destino no encontrado: " + destinationId));

        Path sourceBase = fromTrash ? getTrashPath() : getMainPath();
        Path source = resolveAndVerify(sourceBase, name);

        if (!Files.exists(source) || !Files.isRegularFile(source)) {
            throw new NoSuchFileException(name);
        }

        Path destDir = Paths.get(dest.getPath()).toAbsolutePath().normalize();
        Files.createDirectories(destDir);
        Path target = resolveUniquePath(destDir, source.getFileName().toString());

        try {
            // Rápido si está en la misma partición
            Files.move(source, target);
        } catch (IOException ex) {
            // Fallback seguro entre discos/particiones diferentes (ej. interno -> SD o C: -> D:)
            Path tempCopy = destDir.resolve(".moving-" + UUID.randomUUID() + ".part");
            try (InputStream in = Files.newInputStream(source);
                 OutputStream out = Files.newOutputStream(tempCopy, StandardOpenOption.CREATE_NEW, StandardOpenOption.WRITE)) {
                byte[] buffer = new byte[BUFFER_SIZE];
                int read;
                while ((read = in.read(buffer)) != -1) {
                    out.write(buffer, 0, read);
                }
            } catch (IOException copyErr) {
                Files.deleteIfExists(tempCopy);
                throw copyErr;
            }
            Files.move(tempCopy, target, StandardCopyOption.REPLACE_EXISTING);
            Files.delete(source);
        }

        return dest.getName();
    }

    public StorageStats getStats() throws IOException {
        Path mainDir = getMainPath();
        int activeCount = listFiles(false).size();
        int trashCount = listFiles(true).size();
        long freeSpace = getUsableSpaceSafe(mainDir);
        long totalSpace = getTotalSpaceSafe(mainDir);

        return new StorageStats(activeCount, trashCount, freeSpace, totalSpace, mainDir.toString());
    }

    private Path resolveAndVerify(Path base, String name) {
        if (name == null || name.isBlank()) {
            throw new IllegalArgumentException("Nombre de archivo inválido");
        }
        Path target = base.resolve(name).normalize();
        if (!target.startsWith(base) || target.equals(base)) {
            throw new SecurityException("Ruta no permitida");
        }
        return target;
    }

    private String sanitizeFilename(String rawName) {
        if (rawName == null || rawName.isBlank()) {
            return "archivo_" + System.currentTimeMillis();
        }
        // Quitar rutas si el navegador envía un path
        String clean = rawName.replace("\\", "/");
        int lastSlash = clean.lastIndexOf('/');
        if (lastSlash >= 0) {
            clean = clean.substring(lastSlash + 1);
        }
        clean = clean.replaceAll("[\\p{Cntrl}<>:\"|?*]", "_").trim();
        if (clean.isEmpty() || clean.equals(".") || clean.equals("..")) {
            return "archivo_" + System.currentTimeMillis();
        }
        return clean;
    }

    private Path resolveUniquePath(Path dir, String filename) {
        Path candidate = dir.resolve(filename).normalize();
        if (!Files.exists(candidate)) {
            return candidate;
        }

        String baseName = filename;
        String extension = "";
        int dot = filename.lastIndexOf('.');
        if (dot > 0) {
            baseName = filename.substring(0, dot);
            extension = filename.substring(dot);
        }

        int counter = 1;
        while (true) {
            candidate = dir.resolve(baseName + " (" + counter + ")" + extension).normalize();
            if (!Files.exists(candidate)) {
                return candidate;
            }
            counter++;
        }
    }

    private FileItem toFileItem(Path file) throws IOException {
        return new FileItem(
                file.getFileName().toString(),
                Files.size(file),
                Files.getLastModifiedTime(file).toMillis(),
                detectMimeType(file)
        );
    }

    private FileItem toFileItemSafe(Path file) {
        try {
            return toFileItem(file);
        } catch (IOException e) {
            return null;
        }
    }

    private long getUsableSpaceSafe(Path path) {
        try {
            Path existing = path;
            while (existing != null && !Files.exists(existing)) {
                existing = existing.getParent();
            }
            return existing != null ? Files.getFileStore(existing).getUsableSpace() : -1;
        } catch (IOException e) {
            return -1;
        }
    }

    private long getTotalSpaceSafe(Path path) {
        try {
            return Files.getFileStore(path).getTotalSpace();
        } catch (IOException e) {
            return -1;
        }
    }

    public record FileItem(String nombre, long tamano, long modificado, String tipo) {}
    public record DestinationInfo(String id, String nombre, String ruta, long espacioLibre) {}
    public record StorageStats(int archivos, int trash, long espacioLibre, long espacioTotal, String rutaPrincipal) {}
}

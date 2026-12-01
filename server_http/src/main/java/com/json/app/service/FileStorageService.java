package com.json.app.service;

import com.fasterxml.jackson.databind.ObjectMapper;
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

    private static final int BUFFER_SIZE = 256 * 1024;
    private static final String TRASH_DIR_NAME = "trash";
    private static final String DESTINATIONS_FILE = ".kupload-destinations.json";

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
    private final ObjectMapper objectMapper;

    public FileStorageService(StorageProperties properties, ObjectMapper objectMapper) {
        this.properties = properties;
        this.objectMapper = objectMapper;
    }

    public Path getMainPath() throws IOException {
        Path path = resolveUserPath(properties.getMainDir());
        Files.createDirectories(path);
        return path;
    }

    public Path getTrashPath() throws IOException {
        Path trash = getMainPath().resolve(TRASH_DIR_NAME).normalize();
        Files.createDirectories(trash);
        return trash;
    }

    private Path getDestinationsConfigPath() throws IOException {
        return getMainPath().resolve(DESTINATIONS_FILE).normalize();
    }

    private Path resolveUserPath(String rawPath) {
        String trimmed = rawPath == null ? "" : rawPath.trim();
        if (trimmed.equals("~")) {
            trimmed = System.getProperty("user.home");
        } else if (trimmed.startsWith("~/") || trimmed.startsWith("~\\")) {
            trimmed = System.getProperty("user.home") + trimmed.substring(1);
        }
        return Paths.get(trimmed).toAbsolutePath().normalize();
    }

    // ================================
    // GESTIÓN DINÁMICA DE DESTINOS
    // ================================

    private synchronized List<StoredDestination> loadStoredDestinations() throws IOException {
        Path configFile = getDestinationsConfigPath();

        if (!Files.exists(configFile)) {
            List<StoredDestination> initial = new ArrayList<>();
            for (StorageProperties.Destination d : properties.getDestinations()) {
                if (d.getPath() != null && !d.getPath().isBlank()) {
                    String id = (d.getId() != null && !d.getId().isBlank())
                            ? d.getId()
                            : UUID.randomUUID().toString().substring(0, 8);
                    String name = (d.getName() != null && !d.getName().isBlank()) ? d.getName() : id;
                    initial.add(new StoredDestination(id, name, resolveUserPath(d.getPath()).toString()));
                }
            }
            saveStoredDestinations(initial);
            return initial;
        }

        DestinationsStore store = objectMapper.readValue(configFile.toFile(), DestinationsStore.class);
        return store.destinations() != null ? new ArrayList<>(store.destinations()) : new ArrayList<>();
    }

    private synchronized void saveStoredDestinations(List<StoredDestination> list) throws IOException {
        Path configFile = getDestinationsConfigPath();
        objectMapper.writerWithDefaultPrettyPrinter()
                .writeValue(configFile.toFile(), new DestinationsStore(list));
    }

    public List<DestinationInfo> listDestinations() throws IOException {
        List<DestinationInfo> result = new ArrayList<>();
        for (StoredDestination dest : loadStoredDestinations()) {
            Path path = resolveUserPath(dest.path());
            long freeSpace = getUsableSpaceSafe(path);
            boolean writable = isPathWritableSafe(path);
            result.add(new DestinationInfo(dest.id(), dest.name(), path.toString(), freeSpace, writable));
        }
        return result;
    }

    public synchronized DestinationInfo addDestination(String name, String rawPath) throws IOException {
        if (name == null || name.isBlank()) {
            throw new IllegalArgumentException("Escribe un nombre para el almacenamiento.");
        }
        if (rawPath == null || rawPath.isBlank()) {
            throw new IllegalArgumentException("Escribe la ruta de la carpeta destino.");
        }

        Path path = resolveUserPath(rawPath);

        try {
            Files.createDirectories(path);
        } catch (IOException | SecurityException e) {
            throw new IllegalArgumentException(
                    "No se pudo crear o acceder a la ruta (" + path + "). "
                            + "Verifica permisos (en Termux usa ~/... o /storage/emulated/0/...)."
            );
        }

        if (!Files.isDirectory(path) || !Files.isWritable(path)) {
            throw new IllegalArgumentException(
                    "Sin permiso de escritura en: " + path
                            + ". En Termux usa rutas dentro de ~/ o /storage/emulated/0/."
            );
        }

        List<StoredDestination> list = loadStoredDestinations();
        String id = "dest-" + UUID.randomUUID().toString().substring(0, 8);
        StoredDestination created = new StoredDestination(id, name.trim(), path.toString());
        list.add(created);
        saveStoredDestinations(list);

        return new DestinationInfo(
                created.id(),
                created.name(),
                created.path(),
                getUsableSpaceSafe(path),
                true
        );
    }

    public synchronized void removeDestination(String id) throws IOException {
        List<StoredDestination> list = loadStoredDestinations();
        boolean removed = list.removeIf(d -> d.id().equals(id));
        if (!removed) {
            throw new IllegalArgumentException("Destino no encontrado.");
        }
        saveStoredDestinations(list);
    }

    // ================================
    // ARCHIVOS
    // ================================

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
                    .filter(p -> !p.getFileName().toString().startsWith("."))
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

    public String moveToDestination(String name, String destinationId, boolean fromTrash) throws IOException {
        StoredDestination dest = loadStoredDestinations().stream()
                .filter(d -> d.id().equals(destinationId))
                .findFirst()
                .orElseThrow(() -> new IllegalArgumentException("Almacenamiento destino no encontrado."));

        Path sourceBase = fromTrash ? getTrashPath() : getMainPath();
        Path source = resolveAndVerify(sourceBase, name);

        if (!Files.exists(source) || !Files.isRegularFile(source)) {
            throw new NoSuchFileException(name);
        }

        Path destDir = resolveUserPath(dest.path());
        try {
            Files.createDirectories(destDir);
        } catch (IOException e) {
            throw new IllegalArgumentException("Sin permiso para escribir en: " + destDir);
        }

        Path target = resolveUniquePath(destDir, source.getFileName().toString());

        try {
            Files.move(source, target);
        } catch (IOException ex) {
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
                throw new IllegalArgumentException("No se pudo mover a " + destDir + " (revisa permisos o espacio libre).");
            }
            Files.move(tempCopy, target, StandardCopyOption.REPLACE_EXISTING);
            Files.delete(source);
        }

        return dest.name();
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

    private boolean isPathWritableSafe(Path path) {
        try {
            if (Files.exists(path)) {
                return Files.isDirectory(path) && Files.isWritable(path);
            }
            Path parent = path.getParent();
            while (parent != null && !Files.exists(parent)) {
                parent = parent.getParent();
            }
            return parent != null && Files.isWritable(parent);
        } catch (Exception e) {
            return false;
        }
    }

    private long getUsableSpaceSafe(Path path) {
        try {
            Path existing = path;
            while (existing != null && !Files.exists(existing)) {
                existing = existing.getParent();
            }
            return existing != null ? Files.getFileStore(existing).getUsableSpace() : -1;
        } catch (Exception e) {
            return -1;
        }
    }

    private long getTotalSpaceSafe(Path path) {
        try {
            return Files.getFileStore(path).getTotalSpace();
        } catch (Exception e) {
            return -1;
        }
    }

    private record StoredDestination(String id, String name, String path) {}
    private record DestinationsStore(List<StoredDestination> destinations) {}

    public record FileItem(String nombre, long tamano, long modificado, String tipo) {}
    public record DestinationInfo(String id, String nombre, String ruta, long espacioLibre, boolean escribible) {}
    public record StorageStats(int archivos, int trash, long espacioLibre, long espacioTotal, String rutaPrincipal) {}
}

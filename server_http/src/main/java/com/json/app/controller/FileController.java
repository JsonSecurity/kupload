package com.json.app.controller;

import com.json.app.service.FileStorageService;
import com.json.app.service.FileStorageService.DestinationInfo;
import com.json.app.service.FileStorageService.FileItem;
import com.json.app.service.FileStorageService.StorageStats;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.core.io.Resource;
import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;

import java.io.IOException;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.nio.file.NoSuchFileException;
import java.util.List;
import java.util.concurrent.TimeUnit;

@RestController
@RequestMapping("/api/files")
public class FileController {

    private final FileStorageService storageService;

    public FileController(FileStorageService storageService) {
        this.storageService = storageService;
    }

    @GetMapping
    public List<FileItem> listFiles(@RequestParam(defaultValue = "false") boolean trash) throws IOException {
        return storageService.listFiles(trash);
    }

    @GetMapping("/stats")
    public StorageStats stats() throws IOException {
        return storageService.getStats();
    }

    @GetMapping("/destinations")
    public List<DestinationInfo> destinations() throws IOException {
        return storageService.listDestinations();
    }

    @PostMapping("/destinations")
    public ResponseEntity<DestinationInfo> addDestination(@RequestBody CreateDestinationRequest req) throws IOException {
        DestinationInfo created = storageService.addDestination(req.name(), req.path());
        return ResponseEntity.ok(created);
    }

    @DeleteMapping("/destinations/{id}")
    public ResponseEntity<MessageResponse> deleteDestination(@PathVariable String id) throws IOException {
        storageService.removeDestination(id);
        return ResponseEntity.ok(new MessageResponse("Destino eliminado"));
    }

    @PostMapping("/upload")
    public ResponseEntity<FileItem> uploadStream(
            @RequestHeader("X-File-Name") String encodedFileName,
            HttpServletRequest request
    ) throws IOException {
        String fileName = URLDecoder.decode(encodedFileName, StandardCharsets.UTF_8);
        FileItem saved = storageService.saveStream(fileName, request.getInputStream());
        return ResponseEntity.ok(saved);
    }

    @GetMapping("/content")
    public ResponseEntity<Resource> serveFile(
            @RequestParam String name,
            @RequestParam(defaultValue = "false") boolean trash,
            @RequestParam(defaultValue = "false") boolean download
    ) throws IOException {
        Resource resource = storageService.getResource(name, trash);
        String mimeType = storageService.detectMimeType(resource.getFile().toPath());

        ContentDisposition disposition = (download ? ContentDisposition.attachment() : ContentDisposition.inline())
                .filename(resource.getFilename(), StandardCharsets.UTF_8)
                .build();

        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, disposition.toString())
                .cacheControl(CacheControl.maxAge(1, TimeUnit.HOURS).cachePrivate())
                .contentType(MediaType.parseMediaType(mimeType))
                .body(resource);
    }

    @PostMapping("/trash")
    public ResponseEntity<MessageResponse> moveToTrash(@RequestParam String name) throws IOException {
        storageService.moveToTrash(name);
        return ResponseEntity.ok(new MessageResponse("Archivo movido a la papelera"));
    }

    @PostMapping("/restore")
    public ResponseEntity<MessageResponse> restore(@RequestParam String name) throws IOException {
        storageService.restoreFromTrash(name);
        return ResponseEntity.ok(new MessageResponse("Archivo restaurado"));
    }

    @DeleteMapping("/permanent")
    public ResponseEntity<MessageResponse> deletePermanent(
            @RequestParam String name,
            @RequestParam(defaultValue = "false") boolean trash
    ) throws IOException {
        storageService.deletePermanently(name, trash);
        return ResponseEntity.ok(new MessageResponse("Archivo eliminado permanentemente"));
    }

    @DeleteMapping("/trash/empty")
    public ResponseEntity<EmptyTrashResponse> emptyTrash() throws IOException {
        int count = storageService.emptyTrash();
        return ResponseEntity.ok(new EmptyTrashResponse(count));
    }

    @PostMapping("/move")
    public ResponseEntity<MessageResponse> moveToStorage(@RequestBody MoveRequest req) throws IOException {
        String destName = storageService.moveToDestination(req.name(), req.destinationId(), req.fromTrash());
        return ResponseEntity.ok(new MessageResponse("Movido a " + destName));
    }

    @ExceptionHandler(NoSuchFileException.class)
    public ResponseEntity<ErrorResponse> handleNotFound(NoSuchFileException e) {
        return ResponseEntity.status(HttpStatus.NOT_FOUND)
                .body(new ErrorResponse("Archivo no encontrado: " + e.getMessage()));
    }

    @ExceptionHandler({IllegalArgumentException.class, SecurityException.class})
    public ResponseEntity<ErrorResponse> handleBadRequest(RuntimeException e) {
        return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                .body(new ErrorResponse(e.getMessage()));
    }

    public record MoveRequest(String name, String destinationId, boolean fromTrash) {}
    public record CreateDestinationRequest(String name, String path) {}
    public record MessageResponse(String message) {}
    public record EmptyTrashResponse(int deleted) {}
    public record ErrorResponse(String error) {}
}

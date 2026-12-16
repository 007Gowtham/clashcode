package com.codearena.ai.validation;

import com.codearena.ai.TenoraProperties;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.util.StringUtils;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.List;
import java.util.Map;

/**
 * Called by Tenora (service to service), not by browsers: no user session, protected by the
 * X-Tenora-Secret header instead. Disabled entirely while TENORA_SHARED_SECRET is unset.
 */
@RestController
@RequestMapping("/internal/tenora/validation-runs")
public class TenoraValidationController {

    public record CreateRunRequest(String projectId, String language, String code,
                                   List<ValidationRunService.TestIn> tests) {}

    private final ValidationRunService service;
    private final TenoraProperties props;

    public TenoraValidationController(ValidationRunService service, TenoraProperties props) {
        this.service = service;
        this.props = props;
    }

    @PostMapping
    public ResponseEntity<?> create(@RequestHeader(value = "X-Tenora-Secret", required = false) String secret,
                                    @RequestBody CreateRunRequest req) {
        if (!authorized(secret)) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(Map.of("message", "Bad or missing X-Tenora-Secret"));
        }
        if (req.projectId() != null && !req.projectId().equals(props.getProjectId())) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("message", "Unknown project"));
        }
        try {
            String runId = service.start(req.language(), req.code(), req.tests());
            return ResponseEntity.status(HttpStatus.ACCEPTED).body(Map.of("runId", runId));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("message", e.getMessage()));
        }
    }

    @GetMapping("/{runId}")
    public ResponseEntity<?> get(@RequestHeader(value = "X-Tenora-Secret", required = false) String secret,
                                 @PathVariable("runId") String runId) {
        if (!authorized(secret)) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(Map.of("message", "Bad or missing X-Tenora-Secret"));
        }
        ValidationRunService.Run run = service.get(runId);
        if (run == null) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("message", "Unknown run"));
        }
        return ResponseEntity.ok(run.toJson());
    }

    private boolean authorized(String given) {
        String expected = props.getSharedSecret();
        if (!StringUtils.hasText(expected) || given == null) {
            return false;
        }
        return MessageDigest.isEqual(expected.getBytes(StandardCharsets.UTF_8), given.getBytes(StandardCharsets.UTF_8));
    }
}

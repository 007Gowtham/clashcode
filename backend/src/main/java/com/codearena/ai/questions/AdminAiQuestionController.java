package com.codearena.ai.questions;

import com.codearena.auth.security.UserPrincipal;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;
import java.util.UUID;

/** Admin-only: AI question drafts. /admin/** is also ROLE_ADMIN in SecurityConfig. */
@RestController
@RequestMapping("/admin/ai/questions")
@PreAuthorize("hasRole('ADMIN')")
public class AdminAiQuestionController {

    private final QuestionDraftService service;

    public AdminAiQuestionController(QuestionDraftService service) {
        this.service = service;
    }

    @PostMapping("/generate")
    public ResponseEntity<Map<String, Object>> generate(@RequestBody QuestionDraftService.GenerateRequest req,
                                                        @AuthenticationPrincipal UserPrincipal principal) {
        return ResponseEntity.status(HttpStatus.ACCEPTED).body(service.view(service.generate(req, principal.getId())));
    }

    @GetMapping
    public List<Map<String, Object>> list() {
        return service.list().stream().map(service::view).toList();
    }

    @GetMapping("/{id}")
    public Map<String, Object> get(@PathVariable("id") UUID id) {
        return service.view(service.get(id));
    }

    @PutMapping("/{id}")
    public Map<String, Object> update(@PathVariable("id") UUID id, @RequestBody JsonNode question) {
        return service.view(service.update(id, question));
    }

    @PostMapping("/{id}/approve")
    public Map<String, Object> approve(@PathVariable("id") UUID id,
                                       @RequestBody(required = false) QuestionDraftService.ApproveRequest req,
                                       @AuthenticationPrincipal UserPrincipal principal) {
        return service.approve(id, req, principal.getId());
    }

    @PostMapping("/{id}/revalidate")
    public Map<String, Object> revalidate(@PathVariable("id") UUID id) throws InterruptedException {
        return service.revalidate(id);
    }

    @PostMapping("/{id}/discard")
    public Map<String, Object> discard(@PathVariable("id") UUID id) {
        return service.view(service.discard(id));
    }
}

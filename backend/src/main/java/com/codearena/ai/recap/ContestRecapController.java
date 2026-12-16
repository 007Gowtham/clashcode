package com.codearena.ai.recap;

import com.codearena.auth.security.UserPrincipal;
import com.codearena.room.domain.Room;
import com.codearena.room.exception.NotRoomMemberException;
import com.codearena.room.repository.RoomMemberRepository;
import com.codearena.room.service.RoomService;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

/** AI recap of a finished room. Same visibility as the room's results: members and the host. */
@RestController
@RequestMapping("/submissions/room/{roomId}/ai-recap")
public class ContestRecapController {

    private final ContestRecapService service;
    private final RoomService roomService;
    private final RoomMemberRepository members;

    public ContestRecapController(ContestRecapService service, RoomService roomService, RoomMemberRepository members) {
        this.service = service;
        this.roomService = roomService;
        this.members = members;
    }

    @GetMapping
    public ResponseEntity<Map<String, Object>> get(@PathVariable("roomId") String identifier,
                                                   @AuthenticationPrincipal UserPrincipal principal) {
        Room room = checkAccess(identifier, principal);
        return ResponseEntity.ok(service.getOrStart(room.getId()).map(service::view)
                .orElse(Map.of("status", "NOT_READY")));
    }

    @PostMapping("/retry")
    public ResponseEntity<Map<String, Object>> retry(@PathVariable("roomId") String identifier,
                                                     @AuthenticationPrincipal UserPrincipal principal) {
        Room room = checkAccess(identifier, principal);
        return ResponseEntity.ok(service.retry(room.getId()).map(service::view)
                .orElse(Map.of("status", "NOT_READY")));
    }

    private Room checkAccess(String identifier, UserPrincipal principal) {
        Room room = roomService.resolveRoom(identifier);
        boolean member = members.findByRoomIdAndUserId(room.getId(), principal.getId()).isPresent();
        if (!member && !room.getAdminId().equals(principal.getId())) {
            throw new NotRoomMemberException("You were not part of room: " + identifier);
        }
        return room;
    }
}

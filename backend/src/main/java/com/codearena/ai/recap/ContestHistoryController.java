package com.codearena.ai.recap;

import com.codearena.auth.security.UserPrincipal;
import com.codearena.room.domain.Room;
import com.codearena.room.domain.RoomMember;
import com.codearena.room.domain.RoomStatus;
import com.codearena.room.repository.RoomMemberRepository;
import com.codearena.room.repository.RoomRepository;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** The finished contests a player took part in, newest first, so results and recaps stay reachable. */
@RestController
public class ContestHistoryController {

    private final RoomMemberRepository members;
    private final RoomRepository rooms;
    private final ContestRecapRepository recaps;

    public ContestHistoryController(RoomMemberRepository members, RoomRepository rooms, ContestRecapRepository recaps) {
        this.members = members;
        this.rooms = rooms;
        this.recaps = recaps;
    }

    @GetMapping({"/rooms/history", "/api/rooms/history"})
    public List<Map<String, Object>> history(@AuthenticationPrincipal UserPrincipal principal) {
        List<UUID> roomIds = members.findByUserId(principal.getId()).stream().map(RoomMember::getRoomId).distinct().toList();
        return rooms.findAllById(roomIds).stream()
                .filter(r -> r.getStatus() == RoomStatus.ENDED)
                .sorted(Comparator.comparing(Room::getEndsAt, Comparator.nullsLast(Comparator.reverseOrder())))
                .limit(10)
                .map(r -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("roomId", r.getId());
                    m.put("roomName", r.getRoomName());
                    m.put("mode", r.getMode());
                    m.put("endedAt", r.getEndsAt());
                    m.put("recapStatus", recaps.findById(r.getId()).map(ContestRecap::getStatus).orElse(null));
                    return m;
                })
                .toList();
    }
}

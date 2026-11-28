'use client';

import { Client } from '@stomp/stompjs';
import SockJS from 'sockjs-client';

const WS_URL = process.env.NEXT_PUBLIC_WS_URL || 'http://localhost:8080/ws';

/**
 * Creates and configures a STOMP client over SockJS.
 */
export function createStompClient({ onConnect, onDisconnect, onError } = {}) {
  if (typeof window === 'undefined') {
    return null;
  }

  const client = new Client({
    webSocketFactory: () => new SockJS(WS_URL),
    reconnectDelay: 5000,
    heartbeatIncoming: 4000,
    heartbeatOutgoing: 4000,
    debug: () => {
      // In minimal mode, keep logs quiet or uncomment for debugging:
      // console.log('[STOMP]', str);
    },
    onConnect: (frame) => {
      if (onConnect) onConnect(frame);
    },
    onDisconnect: (frame) => {
      if (onDisconnect) onDisconnect(frame);
    },
    onStompError: (frame) => {
      console.error('[STOMP Error]', frame.headers['message'], frame.body);
      if (onError) onError(frame);
    },
    onWebSocketError: (event) => {
      console.warn('[WebSocket Warning]', event);
    },
  });

  return client;
}

/**
 * Hook or helper to manage room subscriptions.
 */
export function subscribeToRoomUpdates(client, roomId, onMessage) {
  if (!client || !client.connected || !roomId) return null;
  return client.subscribe(`/topic/room.${roomId}`, (message) => {
    try {
      const payload = JSON.parse(message.body);
      onMessage(payload);
    } catch (err) {
      console.error('Failed to parse room STOMP message', err);
    }
  });
}

/**
 * Subscribe to contest live leaderboard.
 */
export function subscribeToLeaderboard(client, roomId, onMessage) {
  if (!client || !client.connected || !roomId) return null;
  return client.subscribe(`/topic/room.${roomId}.leaderboard`, (message) => {
    try {
      const payload = JSON.parse(message.body);
      onMessage(payload);
    } catch (err) {
      console.error('Failed to parse leaderboard message', err);
    }
  });
}

/**
 * Subscribe to personal submission updates.
 */
export function subscribeToUserSubmissions(client, onMessage) {
  if (!client || !client.connected) return null;
  return client.subscribe('/user/queue/submissions', (message) => {
    try {
      const payload = JSON.parse(message.body);
      onMessage(payload);
    } catch (err) {
      console.error('Failed to parse submission STOMP message', err);
    }
  });
}

/**
 * Subscribe to personal notifications (e.g., kick, disqualification).
 */
export function subscribeToUserNotifications(client, onMessage) {
  if (!client || !client.connected) return null;
  return client.subscribe('/user/queue/notifications', (message) => {
    try {
      const payload = JSON.parse(message.body);
      onMessage(payload);
    } catch (err) {
      console.error('Failed to parse notification STOMP message', err);
    }
  });
}


/**
 * Global dashboard chat: subscribe to new messages.
 */
export function subscribeToGlobalChat(client, onMessage) {
  if (!client || !client.connected) return null;
  return client.subscribe('/topic/chat.global', (message) => {
    try {
      onMessage(JSON.parse(message.body));
    } catch (err) {
      console.error('Failed to parse chat message', err);
    }
  });
}

/**
 * Global dashboard chat: send a message (server stores and broadcasts it).
 */
export function sendGlobalChat(client, content) {
  if (!client || !client.connected) return false;
  client.publish({ destination: '/app/chat.global', body: JSON.stringify({ content }) });
  return true;
}

/**
 * Room lobby chat (members only — the server checks membership on subscribe and send).
 */
export function subscribeToRoomChat(client, roomId, onMessage) {
  if (!client || !client.connected || !roomId) return null;
  return client.subscribe(`/topic/room.${roomId}.chat`, (message) => {
    try {
      onMessage(JSON.parse(message.body));
    } catch (err) {
      console.error('Failed to parse room chat message', err);
    }
  });
}

export function sendRoomChat(client, roomId, content) {
  if (!client || !client.connected || !roomId) return false;
  client.publish({ destination: `/app/chat.room.${roomId}`, body: JSON.stringify({ content }) });
  return true;
}

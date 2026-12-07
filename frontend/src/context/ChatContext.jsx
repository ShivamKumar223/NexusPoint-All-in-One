import { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';
import { io } from 'socket.io-client';
import { useAuth } from './AuthContext';
import API from '../api/axios';

const ChatContext = createContext();

// Derive socket URL directly from axios baseURL so REST and Socket always match
const getSocketUrl = () => {
  const baseURL = API.defaults.baseURL || 'http://localhost:5000/api';
  return baseURL.replace(/\/api\/?$/, '');
};

export const ChatProvider = ({ children }) => {
  const { user, isAuthenticated } = useAuth();
  const [socket, setSocket] = useState(null);
  const [onlineUsers, setOnlineUsers] = useState(new Set());
  const [unreadCounts, setUnreadCounts] = useState({});  // groupId -> count
  const [totalUnread, setTotalUnread] = useState(0);
  const socketRef = useRef(null);

  // Connect socket when authenticated
  useEffect(() => {
    if (!isAuthenticated || !user) {
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
        setSocket(null);
      }
      return;
    }

    const token = document.cookie.split('token=')[1]?.split(';')[0] || '';
    const newSocket = io(getSocketUrl(), {
      auth: { token },
      withCredentials: true,
      transports: ['websocket', 'polling'],
    });

    newSocket.on('connect', () => {
      console.log('Chat socket connected');
    });

    newSocket.on('online-users', (userIds) => {
      if (Array.isArray(userIds)) {
        setOnlineUsers(new Set(userIds.map(String)));
      }
    });

    newSocket.on('user-online', (userId) => {
      setOnlineUsers(prev => new Set([...prev, String(userId)]));
    });

    newSocket.on('user-offline', (userId) => {
      setOnlineUsers(prev => {
        const next = new Set(prev);
        next.delete(String(userId));
        return next;
      });
    });

    newSocket.on('new-message-notification', (data) => {
      const gid = String(data.groupId);
      setUnreadCounts(prev => ({
        ...prev,
        [gid]: (prev[gid] || 0) + 1,
      }));
    });

    newSocket.on('connect_error', (err) => {
      console.log('Socket connection error:', err.message);
    });

    socketRef.current = newSocket;
    setSocket(newSocket);

    return () => {
      newSocket.disconnect();
      socketRef.current = null;
    };
  }, [isAuthenticated, user]);

  // Calculate total unread
  useEffect(() => {
    const total = Object.values(unreadCounts).reduce((sum, c) => sum + c, 0);
    setTotalUnread(total);
  }, [unreadCounts]);

  const clearUnread = useCallback((groupId) => {
    setUnreadCounts(prev => {
      const next = { ...prev };
      delete next[String(groupId)];
      return next;
    });
  }, []);

  const setInitialUnreads = useCallback((chats) => {
    const counts = {};
    chats.forEach(chat => {
      if (chat.unreadCount > 0) {
        counts[String(chat._id)] = chat.unreadCount;
      }
    });
    setUnreadCounts(counts);
  }, []);

  const isUserOnline = useCallback((userId) => {
    return userId != null && onlineUsers.has(String(userId));
  }, [onlineUsers]);

  return (
    <ChatContext.Provider value={{
      socket,
      onlineUsers,
      isUserOnline,
      unreadCounts,
      totalUnread,
      clearUnread,
      setInitialUnreads,
    }}>
      {children}
    </ChatContext.Provider>
  );
};

export const useChat = () => useContext(ChatContext);

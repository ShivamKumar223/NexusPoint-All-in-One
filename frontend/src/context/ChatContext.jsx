import { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';
import { io } from 'socket.io-client';
import { useAuth } from './AuthContext';

const ChatContext = createContext();

// Use same base as axios but without /api
const getSocketUrl = () => {
  const base = 'https://nexuspoint-all-in-one.onrender.com';
  // For local dev, uncomment below:
  // const base = 'http://localhost:5000';
  return base;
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

    newSocket.on('user-online', (userId) => {
      setOnlineUsers(prev => new Set([...prev, userId]));
    });

    newSocket.on('user-offline', (userId) => {
      setOnlineUsers(prev => {
        const next = new Set(prev);
        next.delete(userId);
        return next;
      });
    });

    newSocket.on('new-message-notification', (data) => {
      setUnreadCounts(prev => ({
        ...prev,
        [data.groupId]: (prev[data.groupId] || 0) + 1,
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
      delete next[groupId];
      return next;
    });
  }, []);

  const setInitialUnreads = useCallback((chats) => {
    const counts = {};
    chats.forEach(chat => {
      if (chat.unreadCount > 0) {
        counts[chat._id] = chat.unreadCount;
      }
    });
    setUnreadCounts(counts);
  }, []);

  const isUserOnline = useCallback((userId) => {
    return onlineUsers.has(userId);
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

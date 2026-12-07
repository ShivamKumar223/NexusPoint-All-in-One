import { useState, useEffect, useRef, useCallback } from 'react';
import { useMenu } from '../../context/MenuContext';
import { useAuth } from '../../context/AuthContext';
import { useChat } from '../../context/ChatContext';
import { toast } from 'react-toastify';
import API from '../../api/axios';
import {
  IoChatbubblesOutline, IoSend, IoArrowBack, IoClose,
  IoPeopleOutline, IoAddCircleOutline, IoSearchOutline,
  IoPersonOutline, IoSettingsOutline, IoTrashOutline,
  IoCheckmark, IoInformationCircleOutline
} from 'react-icons/io5';
import './ChatPage.css';

const ROLE_LABELS = {
  'admin': 'Admin',
  'project-manager': 'Project Manager',
  'team-owner': 'Team Owner',
  'developer': 'Developer',
  'master-Admin': 'Master Admin',
};

const ROLE_HIERARCHY = {
  'master-Admin': ['admin', 'project-manager', 'team-owner', 'developer'],
  'admin': ['admin', 'project-manager', 'team-owner', 'developer'],
  'project-manager': ['project-manager', 'team-owner', 'developer'],
  'team-owner': ['team-owner', 'developer'],
  'developer': ['developer'],
};

const formatTime = (dateStr) => {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
};

const formatDate = (dateStr) => {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return d.toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });
};

const formatChatTime = (dateStr) => {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  const today = new Date();
  if (d.toDateString() === today.toDateString()) return formatTime(dateStr);
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return d.toLocaleDateString([], { day: 'numeric', month: 'short' });
};

const sameId = (a, b) => a != null && b != null && String(a) === String(b);

const ChatPage = () => {
  const { setActiveMenu } = useMenu();
  const { user, getRole } = useAuth();
  const { socket, isUserOnline, unreadCounts, clearUnread, setInitialUnreads } = useChat();
  const role = getRole();
  const [userId, setUserId] = useState(() => user?.userId || user?._id);

  useEffect(() => {
    setUserId(user?.userId || user?._id);
  }, [user]);

  const [chats, setChats] = useState([]);
  const [activeChat, setActiveChat] = useState(null);
  const [messages, setMessages] = useState([]);
  const [msgInput, setMsgInput] = useState('');
  const [allMembers, setAllMembers] = useState([]);
  const [searchChat, setSearchChat] = useState('');
  const [loading, setLoading] = useState(true);
  const [msgLoading, setMsgLoading] = useState(false);
  const [typingUsers, setTypingUsers] = useState({});
  const [mobileView, setMobileView] = useState('sidebar'); // 'sidebar' | 'chat'

  // Modals
  const [showContacts, setShowContacts] = useState(false);
  const [showCreateGroup, setShowCreateGroup] = useState(false);
  const [showGroupInfo, setShowGroupInfo] = useState(false);
  const [showMemberProfile, setShowMemberProfile] = useState(null);
  const [showEditGroup, setShowEditGroup] = useState(false);

  // Group form
  const [groupName, setGroupName] = useState('');
  const [groupDesc, setGroupDesc] = useState('');
  const [selectedMembers, setSelectedMembers] = useState([]);
  const [contactSearch, setContactSearch] = useState('');
  const [memberDetail, setMemberDetail] = useState(null);

  const messagesEndRef = useRef(null);
  const typingTimeoutRef = useRef(null);
  const textareaRef = useRef(null);

  useEffect(() => { setActiveMenu('chat'); }, []);

  // Fetch conversations
  const fetchChats = useCallback(async () => {
    try {
      const res = await API.get('/chat/conversations');
      if (res.data.currentUserId) setUserId(res.data.currentUserId);
      setChats(res.data.data || []);
      if (res.data.data) setInitialUnreads(res.data.data);
    } catch (err) { console.error('Failed to fetch chats:', err); }
    finally { setLoading(false); }
  }, [setInitialUnreads]);

  // Fetch all org members
  const fetchMembers = useCallback(async () => {
    try {
      const res = await API.get('/chat/members');
      if (res.data.currentUserId) setUserId(res.data.currentUserId);
      setAllMembers(res.data.data || []);
    } catch (err) { console.error('Failed to fetch members:', err); }
  }, []);

  useEffect(() => { fetchChats(); fetchMembers(); }, [fetchChats, fetchMembers]);

  // Socket listeners
  useEffect(() => {
    if (!socket) return;

    const handleMessageReceived = (msg) => {
      if (activeChat && sameId(msg.groupId, activeChat._id)) {
        setMessages(prev => prev.some(m => sameId(m._id, msg._id)) ? prev : [...prev, msg]);
        socket.emit('mark-read', activeChat._id);
        clearUnread(activeChat._id);
      }
      // Update chat list with latest message
      setChats(prev => prev.map(c => {
        if (sameId(c._id, msg.groupId)) {
          return { ...c, lastMessage: { content: msg.content, sender: msg.sender, createdAt: msg.createdAt, messageType: msg.messageType }, updatedAt: msg.createdAt };
        }
        return c;
      }).sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt)));
    };

    const handleNewNotification = (data) => {
      if (activeChat && sameId(data.groupId, activeChat._id)) {
        clearUnread(activeChat._id);
      }
      // If user isn't in this chat room yet (newly created DM/group), refresh list
      setChats(prev => {
        const exists = prev.some(c => sameId(c._id, data.groupId));
        if (!exists) {
          fetchChats();
          return prev;
        }
        if (data.message) {
          return prev.map(c =>
            sameId(c._id, data.groupId)
              ? { ...c, lastMessage: { content: data.message.content, sender: data.message.sender, createdAt: data.message.createdAt, messageType: data.message.messageType }, updatedAt: data.message.createdAt }
              : c
          ).sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
        }
        return prev;
      });
    };

    const handleTyping = (data) => {
      if (activeChat && sameId(data.groupId, activeChat._id) && !sameId(data.userId, userId)) {
        setTypingUsers(prev => ({ ...prev, [String(data.userId)]: data.userName || 'Someone' }));
      }
    };

    const handleStopTyping = (data) => {
      if (activeChat && !sameId(data.groupId, activeChat._id)) return;
      setTypingUsers(prev => {
        const next = { ...prev };
        delete next[String(data.userId)];
        return next;
      });
    };

    socket.on('message-received', handleMessageReceived);
    socket.on('new-message-notification', handleNewNotification);
    socket.on('user-typing', handleTyping);
    socket.on('user-stop-typing', handleStopTyping);

    return () => {
      socket.off('message-received', handleMessageReceived);
      socket.off('new-message-notification', handleNewNotification);
      socket.off('user-typing', handleTyping);
      socket.off('user-stop-typing', handleStopTyping);
    };
  }, [socket, activeChat, userId, clearUnread, fetchChats]);

  // Join chat rooms
  useEffect(() => {
    if (!socket || chats.length === 0) return;
    const joinAll = () => socket.emit('join-chats', chats.map(c => c._id));
    joinAll();
    socket.on('connect', joinAll);
    return () => socket.off('connect', joinAll);
  }, [socket, chats]);

  // Scroll to bottom on new messages
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // Open a chat
  const openChat = async (chat) => {
    setActiveChat(chat);
    setMobileView('chat');
    setMsgLoading(true);
    setMessages([]);
    setTypingUsers({});
    clearUnread(chat._id);
    try {
      const res = await API.get(`/chat/messages/${chat._id}`);
      setMessages(res.data.data || []);
      if (socket && socket.connected) {
        socket.emit('join-room', chat._id);
        socket.emit('mark-read', chat._id);
      }
    } catch (err) { toast.error('Failed to load messages'); }
    finally { setMsgLoading(false); }
  };

  // Send message
  const sendMessage = async (e) => {
    e.preventDefault();
    if (!msgInput.trim() || !activeChat) return;
    const content = msgInput.trim();
    setMsgInput('');
    if (textareaRef.current) textareaRef.current.style.height = '40px';

    if (socket && socket.connected) {
      socket.emit('send-message', { groupId: activeChat._id, content });
      socket.emit('stop-typing', { groupId: activeChat._id });
    } else {
      try {
        const res = await API.post(`/chat/messages/${activeChat._id}`, { content });
        const msg = res.data.data;
        setMessages(prev => prev.some(m => sameId(m._id, msg._id)) ? prev : [...prev, msg]);
        setChats(prev => prev.map(c =>
          sameId(c._id, activeChat._id)
            ? { ...c, lastMessage: { content: msg.content, sender: msg.sender, createdAt: msg.createdAt, messageType: msg.messageType }, updatedAt: msg.createdAt }
            : c
        ).sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt)));
      } catch (err) { toast.error('Failed to send message'); }
    }
  };

  // Handle typing
  const handleTypingInput = (e) => {
    setMsgInput(e.target.value);
    // Auto resize textarea
    const el = e.target;
    el.style.height = '40px';
    el.style.height = Math.min(el.scrollHeight, 120) + 'px';

    if (socket && socket.connected && activeChat) {
      socket.emit('typing', { groupId: activeChat._id });
      clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = setTimeout(() => {
        socket.emit('stop-typing', { groupId: activeChat._id });
      }, 2000);
    }
  };

  // Handle Enter key
  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage(e);
    }
  };

  // Start DM
  const startDirectMessage = async (memberId) => {
    if (sameId(memberId, userId)) return;
    try {
      const res = await API.post(`/chat/direct/${memberId}`);
      const chat = res.data.data;
      setShowContacts(false);
      setShowMemberProfile(null);
      // Add to chats if not there
      setChats(prev => {
        const exists = prev.find(c => sameId(c._id, chat._id));
        if (exists) return prev;
        return [chat, ...prev];
      });
      openChat(chat);
    } catch (err) { toast.error('Failed to start chat'); }
  };

  // Create group
  const handleCreateGroup = async () => {
    if (!groupName.trim()) return toast.error('Group name is required');
    if (selectedMembers.length === 0) return toast.error('Select at least one member');
    try {
      const res = await API.post('/chat/group', {
        groupName: groupName.trim(),
        description: groupDesc.trim(),
        memberIds: selectedMembers.map(m => m._id),
      });
      toast.success('Group created!');
      setShowCreateGroup(false);
      setGroupName('');
      setGroupDesc('');
      setSelectedMembers([]);
      fetchChats();
      openChat(res.data.data);
    } catch (err) { toast.error(err.response?.data?.message || 'Failed to create group'); }
  };

  // Update group
  const handleUpdateGroup = async () => {
    if (!activeChat || !groupName.trim()) return;
    try {
      const res = await API.patch(`/chat/group/${activeChat._id}`, {
        groupName: groupName.trim(),
        description: groupDesc.trim(),
        memberIds: selectedMembers.map(m => m._id),
      });
      toast.success('Group updated!');
      setShowEditGroup(false);
      setShowGroupInfo(false);
      if (res.data?.data) setActiveChat(res.data.data);
      fetchChats();
    } catch (err) { toast.error(err.response?.data?.message || 'Failed to update group'); }
  };

  // Delete group
  const handleDeleteGroup = async () => {
    if (!activeChat) return;
    if (!window.confirm('Delete this group? All messages will be lost.')) return;
    try {
      await API.delete(`/chat/group/${activeChat._id}`);
      toast.success('Group deleted');
      setActiveChat(null);
      setShowGroupInfo(false);
      setMobileView('sidebar');
      fetchChats();
    } catch (err) { toast.error(err.response?.data?.message || 'Failed to delete group'); }
  };

  // View member profile
  const viewMemberProfile = async (memberId) => {
    try {
      const res = await API.get(`/chat/member/${memberId}`);
      setMemberDetail(res.data.data);
      setShowMemberProfile(memberId);
    } catch (err) { toast.error('Failed to load profile'); }
  };

  // Open edit group modal
  const openEditGroup = () => {
    if (!activeChat) return;
    setGroupName(activeChat.groupName || '');
    setGroupDesc(activeChat.description || '');
    setSelectedMembers(activeChat.members?.filter(m => !sameId(m._id, userId)) || []);
    setShowEditGroup(true);
    setShowGroupInfo(false);
  };

  // Toggle member selection
  const toggleMember = (member) => {
    setSelectedMembers(prev => {
      const exists = prev.find(m => sameId(m._id, member._id));
      if (exists) return prev.filter(m => !sameId(m._id, member._id));
      return [...prev, member];
    });
  };

  // Get chat display name
  const getChatName = (chat) => {
    if (chat.isDirectMessage) {
      const other = chat.members?.find(m => !sameId(m._id, userId));
      return other?.name || 'Unknown';
    }
    return chat.groupName || (chat.isTeamChat ? `Team: ${chat.teamId}` : 'Group');
  };

  // Get chat avatar letter
  const getChatAvatar = (chat) => {
    return getChatName(chat).charAt(0).toUpperCase();
  };

  // Get other user in DM
  const getDMPartner = (chat) => {
    if (!chat.isDirectMessage) return null;
    return chat.members?.find(m => !sameId(m._id, userId));
  };

  // Filter members by role hierarchy for group creation
  const getSelectableMembers = () => {
    const allowedRoles = ROLE_HIERARCHY[role] || [];
    return allMembers.filter(m => !sameId(m._id, userId) && allowedRoles.includes(m.role));
  };

  // Filter chats by search
  const filteredChats = chats.filter(c => {
    const name = getChatName(c).toLowerCase();
    return name.includes(searchChat.toLowerCase());
  });

  // Group messages by date for dividers
  const getMessageGroups = () => {
    const groups = [];
    let lastDate = '';
    messages.forEach(msg => {
      const date = formatDate(msg.createdAt);
      if (date !== lastDate) {
        groups.push({ type: 'date', date });
        lastDate = date;
      }
      groups.push({ type: 'message', data: msg });
    });
    return groups;
  };

  const typingText = Object.values(typingUsers).join(', ');
  const isGroupChat = activeChat && !activeChat.isDirectMessage;
  const isCreator = sameId(activeChat?.createdBy?._id || activeChat?.createdBy, userId);

  if (loading) return <div className="spinner" />;

  return (
    <div className="chat-page">
      {/* === Sidebar === */}
      <div className={`chat-sidebar ${mobileView === 'chat' ? 'hidden-mobile' : ''}`}>
        <div className="chat-sidebar-header">
          <h2>Chats</h2>
          <div className="chat-sidebar-actions">
            <button onClick={() => { setShowContacts(true); setContactSearch(''); }} title="Contacts">
              <IoPeopleOutline size={18} />
            </button>
            <button onClick={() => { setShowCreateGroup(true); setGroupName(''); setGroupDesc(''); setSelectedMembers([]); setContactSearch(''); }} title="New Group">
              <IoAddCircleOutline size={18} />
            </button>
          </div>
        </div>

        <div className="chat-search">
          <input placeholder="Search conversations..." value={searchChat} onChange={e => setSearchChat(e.target.value)} />
        </div>

        <ul className="chat-list">
          {filteredChats.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '2rem 1rem', color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
              {chats.length === 0 ? 'No conversations yet. Start chatting!' : 'No results found'}
            </div>
          ) : filteredChats.map(chat => {
            const partner = getDMPartner(chat);
            const unread = unreadCounts[String(chat._id)] || 0;
            return (
              <li key={chat._id} className={`chat-list-item ${sameId(activeChat?._id, chat._id) ? 'active' : ''}`} onClick={() => openChat(chat)}>
                <div className={`chat-avatar ${chat.isDirectMessage ? '' : chat.isTeamChat ? 'team-avatar' : 'group-avatar'}`}>
                  {getChatAvatar(chat)}
                  {partner && isUserOnline(partner._id) && <span className="online-dot" />}
                </div>
                <div className="chat-list-info">
                  <div className="chat-list-name">{getChatName(chat)}</div>
                  <div className="chat-list-preview"> 
                    {chat.lastMessage
                      ? chat.lastMessage.messageType === 'system'
                        ? chat.lastMessage.content
                        : `${sameId(chat.lastMessage.sender?._id, userId) ? 'You' : chat.lastMessage.sender?.name || ''}: ${chat.lastMessage.content}`
                      : 'No messages yet'}
                  </div>
                </div>
                <div className="chat-list-meta">
                  <span className="chat-list-time">{formatChatTime(chat.lastMessage?.createdAt || chat.updatedAt)}</span>
                  {unread > 0 && <span className="chat-unread-badge">{unread}</span>}
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      {/* === Chat Main === */}
      <div className={`chat-main ${mobileView === 'sidebar' ? 'hidden-mobile' : ''}`}>
        {!activeChat ? (
          <div className="chat-empty">
            <IoChatbubblesOutline className="chat-empty-icon" />
            <h3>Select a conversation</h3>
            <p>Choose a chat or start a new conversation</p>
          </div>
        ) : (
          <>
            {/* Chat Header */}
            <div className="chat-header">
              <button className="chat-back-btn" onClick={() => { setMobileView('sidebar'); setActiveChat(null); }}>
                <IoArrowBack size={20} />
              </button>
              <div className={`chat-avatar ${activeChat.isDirectMessage ? '' : activeChat.isTeamChat ? 'team-avatar' : 'group-avatar'}`} style={{ width: 38, height: 38, fontSize: '0.9rem' }}>
                {getChatAvatar(activeChat)}
                {getDMPartner(activeChat) && isUserOnline(getDMPartner(activeChat)._id) && <span className="online-dot" />}
              </div>
              <div className="chat-header-info">
                <div className="chat-header-name">{getChatName(activeChat)}</div>
                <div className={`chat-header-status ${getDMPartner(activeChat) && isUserOnline(getDMPartner(activeChat)._id) ? 'online' : ''}`}>
                  {typingText
                    ? `${typingText} typing...`
                    : activeChat.isDirectMessage
                      ? (getDMPartner(activeChat) && isUserOnline(getDMPartner(activeChat)._id) ? 'Online' : 'Offline')
                      : `${activeChat.members?.length || 0} members`}
                </div>
              </div>
              <div className="chat-header-actions">
                {activeChat.isDirectMessage && getDMPartner(activeChat) && (
                  <button onClick={() => viewMemberProfile(getDMPartner(activeChat)._id)} title="Profile">
                    <IoPersonOutline size={18} />
                  </button>
                )}
                {isGroupChat && (
                  <button onClick={() => setShowGroupInfo(true)} title="Group Info">
                    <IoInformationCircleOutline size={18} />
                  </button>
                )}
              </div>
            </div>

            {/* Messages */}
            <div className="chat-messages">
              {msgLoading ? <div className="spinner" /> : (
                <>
                  {getMessageGroups().map((item, i) => {
                    if (item.type === 'date') {
                      return <div key={`date-${i}`} className="message-date-divider"><span>{item.date}</span></div>;
                    }
                    const msg = item.data;
                    if (msg.messageType === 'system') {
                      return <div key={msg._id} className="message-system"><span>{msg.content}</span></div>;
                    }
                    const isSent = sameId(msg.sender?._id, userId);
                    return (
                      <div key={msg._id} className={`message-row ${isSent ? 'sent' : 'received'}`}>
                        <div className="message-bubble">
                          {!isSent && isGroupChat && <div className="message-sender-name">{msg.sender?.name}</div>}
                          <div>{msg.content}</div>
                          <div className="message-time">{formatTime(msg.createdAt)}</div>
                        </div>
                      </div>
                    );
                  })}
                  <div ref={messagesEndRef} />
                </>
              )}
            </div>

            {/* Typing indicator */}
            {typingText && <div className="typing-indicator">{typingText} is typing...</div>}

            {/* Input */}
            <div className="chat-input-area">
              <form className="chat-input-form" onSubmit={sendMessage}>
                <textarea
                  ref={textareaRef}
                  value={msgInput}
                  onChange={handleTypingInput}
                  onKeyDown={handleKeyDown}
                  placeholder="Type a message..."
                  rows={1}
                />
                <button type="submit" className="chat-send-btn" disabled={!msgInput.trim()}>
                  <IoSend size={18} />
                </button>
              </form>
            </div>
          </>
        )}
      </div>

      {/* === Contacts Modal === */}
      {showContacts && (
        <div className="chat-modal-overlay" onClick={() => setShowContacts(false)}>
          <div className="chat-modal" onClick={e => e.stopPropagation()}>
            <div className="chat-modal-header">
              <h3>Contacts</h3>
              <button className="chat-modal-close" onClick={() => setShowContacts(false)}><IoClose size={20} /></button>
            </div>
            <div className="chat-modal-body">
              <div className="chat-search" style={{ padding: '0 0 0.75rem' }}>
                <input placeholder="Search contacts..." value={contactSearch} onChange={e => setContactSearch(e.target.value)} />
              </div>
              <ul className="contact-list">
                {allMembers
                  .filter(m => !sameId(m._id, userId) && m.name?.toLowerCase().includes(contactSearch.toLowerCase()))
                  .map(m => (
                    <li key={m._id} className="contact-item" onClick={() => startDirectMessage(m._id)}>
                      <div className="chat-avatar" style={{ width: 36, height: 36, fontSize: '0.85rem' }}>
                        {m.name?.charAt(0).toUpperCase()}
                        {isUserOnline(m._id) && <span className="online-dot" />}
                      </div>
                      <div className="contact-info">
                        <div className="contact-name">{m.name}</div>
                        <div className="contact-role">{ROLE_LABELS[m.role] || m.role} • {m.designation}</div>
                      </div>
                    </li>
                  ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* === Create Group Modal === */}
      {showCreateGroup && (
        <div className="chat-modal-overlay" onClick={() => setShowCreateGroup(false)}>
          <div className="chat-modal" onClick={e => e.stopPropagation()}>
            <div className="chat-modal-header">
              <h3>Create Group</h3>
              <button className="chat-modal-close" onClick={() => setShowCreateGroup(false)}><IoClose size={20} /></button>
            </div>
            <div className="chat-modal-body">
              <div className="chat-form-group">
                <label>Group Name *</label>
                <input value={groupName} onChange={e => setGroupName(e.target.value)} placeholder="Enter group name" />
              </div>
              <div className="chat-form-group">
                <label>Description</label>
                <textarea value={groupDesc} onChange={e => setGroupDesc(e.target.value)} placeholder="Group description (optional)" rows={2} />
              </div>
              <div className="chat-form-group">
                <label>Add Members</label>
                <input placeholder="Search members..." value={contactSearch} onChange={e => setContactSearch(e.target.value)} />
              </div>
              {selectedMembers.length > 0 && (
                <div className="selected-members-bar">
                  {selectedMembers.map(m => (
                    <span key={m._id} className="selected-member-chip">
                      {m.name}
                      <button onClick={() => toggleMember(m)}>×</button>
                    </span>
                  ))}
                </div>
              )}
              <ul className="contact-list">
                {getSelectableMembers()
                  .filter(m => m.name?.toLowerCase().includes(contactSearch.toLowerCase()))
                  .map(m => {
                    const isSelected = selectedMembers.some(s => sameId(s._id, m._id));
                    return (
                      <li key={m._id} className="contact-item" onClick={() => toggleMember(m)}>
                        <div className="chat-avatar" style={{ width: 32, height: 32, fontSize: '0.75rem' }}>{m.name?.charAt(0).toUpperCase()}</div>
                        <div className="contact-info">
                          <div className="contact-name">{m.name}</div>
                          <div className="contact-role">{ROLE_LABELS[m.role] || m.role}</div>
                        </div>
                        <div className={`contact-check ${isSelected ? 'checked' : ''}`}>
                          {isSelected && <IoCheckmark size={14} />}
                        </div>
                      </li>
                    );
                  })}
              </ul>
            </div>
            <div className="chat-modal-footer">
              <button className="btn btn-outline" onClick={() => setShowCreateGroup(false)}>Cancel</button>
              <button className="btn btn-primary" onClick={handleCreateGroup}>Create Group</button>
            </div>
          </div>
        </div>
      )}

      {/* === Group Info Modal === */}
      {showGroupInfo && activeChat && isGroupChat && (
        <div className="chat-modal-overlay" onClick={() => setShowGroupInfo(false)}>
          <div className="chat-modal" onClick={e => e.stopPropagation()}>
            <div className="chat-modal-header">
              <h3>Group Info</h3>
              <button className="chat-modal-close" onClick={() => setShowGroupInfo(false)}><IoClose size={20} /></button>
            </div>
            <div className="chat-modal-body">
              <div style={{ textAlign: 'center', marginBottom: '1rem' }}>
                <div className="chat-avatar group-avatar" style={{ width: 64, height: 64, fontSize: '1.6rem', margin: '0 auto 0.75rem' }}>
                  {getChatAvatar(activeChat)}
                </div>
                <h3 style={{ margin: '0 0 0.25rem', color: 'var(--text-primary)' }}>{activeChat.groupName}</h3>
                {activeChat.description && <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', margin: 0 }}>{activeChat.description}</p>}
              </div>
              <h4 style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', margin: '0.75rem 0 0.5rem' }}>
                Members ({activeChat.members?.length || 0})
              </h4>
              <ul className="group-members-list">
                {activeChat.members?.map(m => (
                  <li key={m._id} className="group-member-item" style={{ cursor: 'pointer' }} onClick={() => viewMemberProfile(m._id)}>
                    <div className="small-avatar">
                      {m.name?.charAt(0).toUpperCase()}
                    </div>
                    <span className="group-member-name">
                      {m.name}{sameId(m._id, userId) ? ' (You)' : ''}
                      {activeChat.admins?.some(a => sameId(a._id || a, m._id)) && <span className="admin-badge">Admin</span>}
                    </span>
                    <span className="group-member-role">{ROLE_LABELS[m.role] || m.role}</span>
                  </li>
                ))}
              </ul>
            </div>
            {isCreator && (
              <div className="chat-modal-footer" style={{ justifyContent: 'space-between' }}>
                <button className="btn btn-outline" style={{ color: 'var(--danger)', borderColor: 'var(--danger)' }} onClick={handleDeleteGroup}>
                  <IoTrashOutline size={16} style={{ marginRight: 4 }} /> Delete Group
                </button>
                <button className="btn btn-primary" onClick={openEditGroup}>
                  <IoSettingsOutline size={16} style={{ marginRight: 4 }} /> Edit Group
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* === Edit Group Modal === */}
      {showEditGroup && activeChat && (
        <div className="chat-modal-overlay" onClick={() => setShowEditGroup(false)}>
          <div className="chat-modal" onClick={e => e.stopPropagation()}>
            <div className="chat-modal-header">
              <h3>Edit Group</h3>
              <button className="chat-modal-close" onClick={() => setShowEditGroup(false)}><IoClose size={20} /></button>
            </div>
            <div className="chat-modal-body">
              <div className="chat-form-group">
                <label>Group Name *</label>
                <input value={groupName} onChange={e => setGroupName(e.target.value)} />
              </div>
              <div className="chat-form-group">
                <label>Description</label>
                <textarea value={groupDesc} onChange={e => setGroupDesc(e.target.value)} rows={2} />
              </div>
              <div className="chat-form-group">
                <label>Members</label>
                <input placeholder="Search members..." value={contactSearch} onChange={e => setContactSearch(e.target.value)} />
              </div>
              {selectedMembers.length > 0 && (
                <div className="selected-members-bar">
                  {selectedMembers.map(m => (
                    <span key={m._id} className="selected-member-chip">
                      {m.name}
                      <button onClick={() => toggleMember(m)}>×</button>
                    </span>
                  ))}
                </div>
              )}
              <ul className="contact-list">
                {getSelectableMembers()
                  .filter(m => m.name?.toLowerCase().includes(contactSearch.toLowerCase()))
                  .map(m => {
                    const isSelected = selectedMembers.some(s => sameId(s._id, m._id));
                    return (
                      <li key={m._id} className="contact-item" onClick={() => toggleMember(m)}>
                        <div className="chat-avatar" style={{ width: 32, height: 32, fontSize: '0.75rem' }}>{m.name?.charAt(0).toUpperCase()}</div>
                        <div className="contact-info">
                          <div className="contact-name">{m.name}</div>
                          <div className="contact-role">{ROLE_LABELS[m.role] || m.role}</div>
                        </div>
                        <div className={`contact-check ${isSelected ? 'checked' : ''}`}>
                          {isSelected && <IoCheckmark size={14} />}
                        </div>
                      </li>
                    );
                  })}
              </ul>
            </div>
            <div className="chat-modal-footer">
              <button className="btn btn-outline" onClick={() => setShowEditGroup(false)}>Cancel</button>
              <button className="btn btn-primary" onClick={handleUpdateGroup}>Save Changes</button>
            </div>
          </div>
        </div>
      )}

      {/* === Member Profile Modal === */}
      {showMemberProfile && memberDetail && (
        <div className="chat-modal-overlay" onClick={() => { setShowMemberProfile(null); setMemberDetail(null); }}>
          <div className="chat-modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 400 }}>
            <div className="chat-modal-header">
              <h3>Profile</h3>
              <button className="chat-modal-close" onClick={() => { setShowMemberProfile(null); setMemberDetail(null); }}><IoClose size={20} /></button>
            </div>
            <div className="chat-modal-body">
              <div className="member-profile-panel">
                <div className="profile-avatar">{memberDetail.name?.charAt(0).toUpperCase()}</div>
                <h3>{memberDetail.name}</h3>
                <span className="role-badge">{ROLE_LABELS[memberDetail.role] || memberDetail.role}</span>
                <div className="profile-detail-row">
                  <span className="label">Member ID</span>
                  <span className="value">{memberDetail.memberId}</span>
                </div>
                <div className="profile-detail-row">
                  <span className="label">Designation</span>
                  <span className="value">{memberDetail.designation}</span>
                </div>
                {memberDetail.skills?.length > 0 && (
                  <div className="profile-skills">
                    {memberDetail.skills.map((s, i) => <span key={i} className="skill-chip">{s}</span>)}
                  </div>
                )}
                {memberDetail.teams?.length > 0 && (
                  <div className="profile-teams">
                    <h4>Teams</h4>
                    {memberDetail.teams.map(t => (
                      <div key={t._id} className="profile-team-item">{t.teamName}</div>
                    ))}
                  </div>
                )}
              </div>
            </div>
            <div className="chat-modal-footer">
              {!sameId(memberDetail._id, userId) && (
                <button className="btn btn-primary" onClick={() => startDirectMessage(memberDetail._id)}>
                  Send Message
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ChatPage;

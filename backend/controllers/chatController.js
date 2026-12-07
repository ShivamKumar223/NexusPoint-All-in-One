import ChatGroup from "../models/chatGroup.js";
import ChatMessage from "../models/chatMessage.js";
import Member from "../models/member.js";
import Organization from "../models/organization.js";
import Team from "../models/team.js";

// Role hierarchy for group creation permissions
// master-admin JWT has role "master-admin" (lowercase, from Organization model)
// member JWT has role as stored in Member model (admin, project-manager, team-owner, developer)
const ROLE_HIERARCHY = {
  "master-admin": ["admin", "project-manager", "team-owner", "developer"],
  admin: ["admin", "project-manager", "team-owner", "developer"],
  "project-manager": ["project-manager", "team-owner", "developer"],
  "team-owner": ["team-owner", "developer"],
  developer: ["developer"],
};

// Helper: get the user's ID — members have userId, master-admin has organizationId
const getUserId = (user) => String(user.userId || user.organizationId);

// Helper: format Organization as chat user object
const formatOrgUser = (org) =>
  org
    ? {
        _id: org._id,
        name: org.ownerName,
        memberId: "Master Admin",
        role: "master-Admin",
        designation: org.organizationName,
        skills: [],
      }
    : null;

// Helper: populate ChatGroup members and createdBy, including Master Admin (Organization)
const populateGroupDoc = async (groupDoc, orgId) => {
  const group = groupDoc.toObject ? groupDoc.toObject() : { ...groupDoc };
  const rawMemberIds = (group.members || []).map((id) => id.toString());

  const members = await Member.find({ _id: { $in: rawMemberIds } })
    .select("name memberId role designation skills")
    .lean();

  if (rawMemberIds.includes(String(orgId))) {
    const org = await Organization.findById(orgId)
      .select("ownerName organizationName")
      .lean();
    if (org) members.push(formatOrgUser(org));
  }
  group.members = members;

  if (group.createdBy) {
    const creatorId = group.createdBy.toString();
    if (creatorId === String(orgId)) {
      const org = await Organization.findById(orgId)
        .select("ownerName organizationName")
        .lean();
      if (org) group.createdBy = { _id: org._id, name: org.ownerName };
    } else {
      const creator = await Member.findById(creatorId).select("name").lean();
      if (creator) group.createdBy = creator;
    }
  }

  return group;
};

// Get all org members for contact list
export const getAllMembers = async (req, res) => {
  try {
    const orgId = req.user.organizationId;
    const userId = getUserId(req.user);
    const members = await Member.find({ organizationId: orgId })
      .select("name memberId role designation skills")
      .lean();
    const org = await Organization.findById(orgId)
      .select("ownerName organizationName")
      .lean();
    const list = org ? [formatOrgUser(org), ...members] : members;
    res.status(200).json({ data: list, currentUserId: userId });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// Get or create a direct message chat between two users
export const getOrCreateDirectChat = async (req, res) => {
  try {
    const { memberId } = req.params;
    const userId = getUserId(req.user);
    const orgId = req.user.organizationId;

    if (String(userId) === String(memberId)) {
      return res.status(400).json({ message: "Cannot chat with yourself" });
    }

    // Check if DM already exists between these two users
    let chat = await ChatGroup.findOne({
      organizationId: orgId,
      isDirectMessage: true,
      members: { $all: [userId, memberId], $size: 2 },
    });

    if (!chat) {
      // Verify target exists in same org (either Member or Organization Master Admin)
      const isTargetOrg = String(memberId) === String(orgId);
      const targetUser = isTargetOrg
        ? await Organization.findById(orgId)
        : await Member.findOne({ _id: memberId, organizationId: orgId });
      if (!targetUser) {
        return res.status(404).json({ message: "Member not found" });
      }

      chat = await ChatGroup.create({
        organizationId: orgId,
        isDirectMessage: true,
        members: [userId, memberId],
        createdBy: userId,
      });
    }

    const populated = await populateGroupDoc(chat, orgId);
    res.status(200).json({ data: populated });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// Create a group chat
export const createGroup = async (req, res) => {
  try {
    const { groupName, description, memberIds } = req.body;
    const userId = getUserId(req.user);
    const orgId = req.user.organizationId;
    const userRole = req.user.role;

    if (!groupName || !memberIds || memberIds.length === 0) {
      return res
        .status(400)
        .json({ message: "Group name and members are required" });
    }

    // Validate that user can add these members based on role hierarchy
    const allowedRoles = ROLE_HIERARCHY[userRole] || [];
    const membersToAdd = await Member.find({
      _id: { $in: memberIds },
      organizationId: orgId,
    });

    for (const member of membersToAdd) {
      if (
        member._id.toString() !== userId &&
        !allowedRoles.includes(member.role)
      ) {
        return res.status(403).json({
          message: `You cannot add ${member.role} role members to your group`,
        });
      }
    }

    // Ensure creator is included
    const allMembers = [...new Set([userId, ...memberIds.map(String)])];

    const group = await ChatGroup.create({
      organizationId: orgId,
      groupName,
      description: description || "",
      isDirectMessage: false,
      members: allMembers,
      createdBy: userId,
      admins: [userId],
    });

    const populated = await populateGroupDoc(group, orgId);

    // Create system message
    await ChatMessage.create({
      groupId: group._id,
      sender: userId,
      content: `Group "${groupName}" was created`,
      messageType: "system",
      readBy: [userId],
    });

    res.status(201).json({ data: populated });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// Update a group (name, description, add/remove members)
export const updateGroup = async (req, res) => {
  try {
    const { groupId } = req.params;
    const { groupName, description, memberIds } = req.body;
    const userId = getUserId(req.user);
    const userRole = req.user.role;
    const orgId = req.user.organizationId;

    const group = await ChatGroup.findById(groupId);
    if (!group) return res.status(404).json({ message: "Group not found" });
    if (group.isDirectMessage)
      return res.status(400).json({ message: "Cannot update a direct chat" });

    // Only creator or admins can update
    const isAdmin =
      (group.admins || []).some((a) => a.toString() === userId) ||
      group.createdBy?.toString() === userId;
    if (!isAdmin)
      return res
        .status(403)
        .json({ message: "Only group admins can update the group" });

    if (groupName) group.groupName = groupName;
    if (description !== undefined) group.description = description;

    if (memberIds && Array.isArray(memberIds)) {
      // Validate role hierarchy for new members
      const allowedRoles = ROLE_HIERARCHY[userRole] || [];
      const newMembers = await Member.find({
        _id: { $in: memberIds },
        organizationId: orgId,
      });

      for (const member of newMembers) {
        if (
          member._id.toString() !== userId &&
          !allowedRoles.includes(member.role)
        ) {
          return res.status(403).json({
            message: `You cannot add ${member.role} role members to your group`,
          });
        }
      }
      const creatorId = group.createdBy ? group.createdBy.toString() : userId;
      group.members = [...new Set([creatorId, userId, ...memberIds.map(String)])];
    }

    await group.save();

    const populated = await populateGroupDoc(group, orgId);

    res.status(200).json({ data: populated });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// Delete a group
export const deleteGroup = async (req, res) => {
  try {
    const { groupId } = req.params;
    const userId = getUserId(req.user);

    const group = await ChatGroup.findById(groupId);
    if (!group) return res.status(404).json({ message: "Group not found" });
    if (group.isDirectMessage)
      return res.status(400).json({ message: "Cannot delete a direct chat" });

    // Only creator can delete
    if (group.createdBy?.toString() !== userId) {
      return res
        .status(403)
        .json({ message: "Only the group creator can delete it" });
    }

    // Delete all messages in this group
    await ChatMessage.deleteMany({ groupId: group._id });
    await ChatGroup.findByIdAndDelete(groupId);

    res.status(200).json({ message: "Group deleted successfully" });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// Get all conversations (DMs + groups) for current user
export const getMyChats = async (req, res) => {
  try {
    const userId = getUserId(req.user);
    const orgId = req.user.organizationId;

    const chats = await ChatGroup.find({
      organizationId: orgId,
      members: userId,
    }).sort({ updatedAt: -1 });

    // Attach populated members, last message and unread count for each chat
    const chatsWithMeta = await Promise.all(
      chats.map(async (chat) => {
        const groupObj = await populateGroupDoc(chat, orgId);

        const lastMessage = await ChatMessage.findOne({ groupId: chat._id })
          .sort({ createdAt: -1 })
          .populate("sender", "name");

        let lastSender = lastMessage?.sender || null;
        if (lastMessage && !lastSender) {
          const org = await Organization.findById(orgId).select("ownerName").lean();
          if (org) lastSender = { _id: org._id, name: org.ownerName };
        }

        const unreadCount = await ChatMessage.countDocuments({
          groupId: chat._id,
          readBy: { $ne: userId },
          sender: { $ne: userId },
        });

        return {
          ...groupObj,
          lastMessage: lastMessage
            ? {
                content: lastMessage.content,
                sender: lastSender,
                createdAt: lastMessage.createdAt,
                messageType: lastMessage.messageType,
              }
            : null,
          unreadCount,
        };
      })
    );

    res.status(200).json({ data: chatsWithMeta, currentUserId: userId });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// Get messages for a group (paginated)
export const getMessages = async (req, res) => {
  try {
    const { groupId } = req.params;
    const userId = getUserId(req.user);
    const orgId = req.user.organizationId;
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 50;

    // Verify user is member of this group
    const group = await ChatGroup.findOne({
      _id: groupId,
      members: userId,
    });
    if (!group)
      return res
        .status(403)
        .json({ message: "You are not a member of this chat" });

    const total = await ChatMessage.countDocuments({ groupId });
    const messages = await ChatMessage.find({ groupId })
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate("sender", "name memberId role designation");

    // Fallback for messages sent by Master Admin (Organization)
    let orgSender = null;
    const normalized = await Promise.all(
      messages.reverse().map(async (m) => {
        const obj = m.toObject();
        if (!obj.sender) {
          if (!orgSender) {
            const org = await Organization.findById(orgId)
              .select("ownerName organizationName")
              .lean();
            orgSender = formatOrgUser(org);
          }
          obj.sender = orgSender;
        }
        return obj;
      })
    );

    // Mark messages as read
    await ChatMessage.updateMany(
      { groupId, readBy: { $ne: userId } },
      { $addToSet: { readBy: userId } }
    );

    res.status(200).json({
      data: normalized,
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// Send a message (REST fallback — also used by Socket.io)
export const sendMessage = async (req, res) => {
  try {
    const { groupId } = req.params;
    const { content } = req.body;
    const userId = getUserId(req.user);
    const orgId = req.user.organizationId;

    if (!content || !content.trim()) {
      return res.status(400).json({ message: "Message content is required" });
    }

    // Verify user is member
    const group = await ChatGroup.findOne({ _id: groupId, members: userId });
    if (!group)
      return res
        .status(403)
        .json({ message: "You are not a member of this chat" });

    const message = await ChatMessage.create({
      groupId,
      sender: userId,
      content: content.trim(),
      messageType: "text",
      readBy: [userId],
    });

    // Update group's updatedAt so it sorts to top
    group.updatedAt = new Date();
    await group.save();

    let populated = await ChatMessage.findById(message._id).populate(
      "sender",
      "name memberId role designation"
    );

    if (populated && !populated.sender) {
      const org = await Organization.findById(orgId)
        .select("ownerName organizationName")
        .lean();
      populated = populated.toObject();
      populated.sender = formatOrgUser(org);
    }

    res.status(201).json({ data: populated });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// Get member detail
export const getMemberDetail = async (req, res) => {
  try {
    const { memberId } = req.params;
    const orgId = req.user.organizationId;

    if (String(memberId) === String(orgId)) {
      const org = await Organization.findById(orgId)
        .select("ownerName organizationName createdAt")
        .lean();
      if (!org) return res.status(404).json({ message: "Member not found" });
      return res.status(200).json({
        data: { ...formatOrgUser(org), createdAt: org.createdAt, teams: [] },
      });
    }

    const member = await Member.findOne({
      _id: memberId,
      organizationId: orgId,
    }).select("name memberId role designation skills createdAt");

    if (!member) return res.status(404).json({ message: "Member not found" });

    // Get teams this member is part of
    const teams = await Team.find({
      organizationId: orgId,
      members: memberId,
    }).select("teamName description");

    res.status(200).json({ data: { ...member.toObject(), teams } });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

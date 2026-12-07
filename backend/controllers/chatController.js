import ChatGroup from "../models/chatGroup.js";
import ChatMessage from "../models/chatMessage.js";
import Member from "../models/member.js";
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
const getUserId = (user) => user.userId || user.organizationId;

// Get all org members for contact list
export const getAllMembers = async (req, res) => {
  try {
    const orgId = req.user.organizationId;
    const members = await Member.find({ organizationId: orgId }).select(
      "name memberId role designation skills"
    );
    res.status(200).json({ data: members });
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

    if (userId === memberId) {
      return res.status(400).json({ message: "Cannot chat with yourself" });
    }

    // Check if DM already exists between these two users
    let chat = await ChatGroup.findOne({
      organizationId: orgId,
      isDirectMessage: true,
      members: { $all: [userId, memberId], $size: 2 },
    }).populate("members", "name memberId role designation skills");

    if (!chat) {
      // Verify target member exists in same org
      const targetMember = await Member.findOne({
        _id: memberId,
        organizationId: orgId,
      });
      if (!targetMember) {
        return res.status(404).json({ message: "Member not found" });
      }

      chat = await ChatGroup.create({
        organizationId: orgId,
        isDirectMessage: true,
        members: [userId, memberId],
        createdBy: userId,
      });
      chat = await ChatGroup.findById(chat._id).populate(
        "members",
        "name memberId role designation skills"
      );
    }

    res.status(200).json({ data: chat });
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
    const allMembers = [...new Set([userId, ...memberIds])];

    const group = await ChatGroup.create({
      organizationId: orgId,
      groupName,
      description: description || "",
      isDirectMessage: false,
      members: allMembers,
      createdBy: userId,
      admins: [userId],
    });

    const populated = await ChatGroup.findById(group._id).populate(
      "members",
      "name memberId role designation skills"
    );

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
      group.admins.some((a) => a.toString() === userId) ||
      group.createdBy.toString() === userId;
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
      group.members = [...new Set([userId, ...memberIds])];
    }

    await group.save();

    const populated = await ChatGroup.findById(group._id).populate(
      "members",
      "name memberId role designation skills"
    );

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
    if (group.createdBy.toString() !== userId) {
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

    const chats = await ChatGroup.find({
      members: userId,
    })
      .populate("members", "name memberId role designation skills")
      .populate("createdBy", "name")
      .sort({ updatedAt: -1 });

    // Attach last message and unread count for each chat
    const chatsWithMeta = await Promise.all(
      chats.map(async (chat) => {
        const lastMessage = await ChatMessage.findOne({ groupId: chat._id })
          .sort({ createdAt: -1 })
          .populate("sender", "name");

        const unreadCount = await ChatMessage.countDocuments({
          groupId: chat._id,
          readBy: { $ne: userId },
          sender: { $ne: userId },
        });

        return {
          ...chat.toObject(),
          lastMessage: lastMessage
            ? {
                content: lastMessage.content,
                sender: lastMessage.sender,
                createdAt: lastMessage.createdAt,
                messageType: lastMessage.messageType,
              }
            : null,
          unreadCount,
        };
      })
    );

    res.status(200).json({ data: chatsWithMeta });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// Get messages for a group (paginated)
export const getMessages = async (req, res) => {
  try {
    const { groupId } = req.params;
    const userId = getUserId(req.user);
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

    // Mark messages as read
    await ChatMessage.updateMany(
      { groupId, readBy: { $ne: userId } },
      { $addToSet: { readBy: userId } }
    );

    res.status(200).json({
      data: messages.reverse(),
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

    const populated = await ChatMessage.findById(message._id).populate(
      "sender",
      "name memberId role designation"
    );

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

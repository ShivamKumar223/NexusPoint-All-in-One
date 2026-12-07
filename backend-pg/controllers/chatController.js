import pool from "../config/db.js";
import { query, queryOne } from "../utils/query.js";
import { addId } from "../utils/addId.js";

// Role hierarchy for group creation permissions
const ROLE_HIERARCHY = {
  "master-admin": ["admin", "project-manager", "team-owner", "developer"],
  admin: ["admin", "project-manager", "team-owner", "developer"],
  "project-manager": ["project-manager", "team-owner", "developer"],
  "team-owner": ["team-owner", "developer"],
  developer: ["developer"],
};

// Helper: get the user's chat ID.
// Master Admin uses negative organizationId (-orgId) so it never collides with members.id (1, 2, ...).
const getUserId = (user) =>
  user.userId ? String(user.userId) : `-${user.organizationId}`;

const formatOrgUser = (org, negId) =>
  org
    ? {
        id: String(negId || `-${org.id}`),
        _id: String(negId || `-${org.id}`),
        name: org.ownerName,
        memberId: "Master Admin",
        role: "master-Admin",
        designation: org.organizationName,
        skills: [],
      }
    : null;

const populateUserById = async (id) => {
  const idStr = String(id);
  if (idStr.startsWith("-")) {
    const org = await queryOne(
      `SELECT "id","ownerName","organizationName" FROM "organizations" WHERE "id" = $1::bigint`,
      [idStr.slice(1)]
    );
    return formatOrgUser(org, idStr);
  }
  const member = await queryOne(
    `SELECT "id","name","memberId","role","designation" FROM "members" WHERE "id" = $1::bigint`,
    [idStr]
  );
  return member ? addId(member) : null;
};

// Helper: populate members array (supports both positive member IDs and negative Master Admin IDs)
const populateGroupMembers = async (group) => {
  const json = addId(group);

  if (json.members && json.members.length > 0) {
    const memberIds = json.members.map(String);
    const posIds = memberIds.filter((id) => !id.startsWith("-"));
    const negIds = memberIds.filter((id) => id.startsWith("-"));

    const populated = [];
    if (posIds.length > 0) {
      const memberData = await query(
        `SELECT "id","name","memberId","role","designation","skills"
         FROM "members" WHERE "id" = ANY($1::bigint[])`,
        [posIds]
      );
      populated.push(...addId(memberData));
    }
    if (negIds.length > 0) {
      const orgIds = negIds.map((id) => id.slice(1));
      const orgData = await query(
        `SELECT "id","ownerName","organizationName"
         FROM "organizations" WHERE "id" = ANY($1::bigint[])`,
        [orgIds]
      );
      for (const org of orgData) {
        populated.push(formatOrgUser(org));
      }
    }
    json.members = populated;
  }
  return json;
};

// Get all org members for contact list
export const getAllMembers = async (req, res) => {
  try {
    const orgId = req.user.organizationId;
    const userId = getUserId(req.user);
    const members = await query(
      `SELECT "id","name","memberId","role","designation","skills"
       FROM "members" WHERE "organizationId" = $1::bigint`,
      [orgId]
    );
    const org = await queryOne(
      `SELECT "id","ownerName","organizationName" FROM "organizations" WHERE "id" = $1::bigint`,
      [orgId]
    );
    const list = org ? [formatOrgUser(org), ...addId(members)] : addId(members);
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

    // Check if DM already exists
    let chat = await queryOne(
      `SELECT * FROM "chat_groups"
       WHERE "organizationId" = $1::bigint
         AND "isDirectMessage" = true
         AND "members" @> ARRAY[$2::bigint,$3::bigint]
         AND array_length("members", 1) = 2`,
      [orgId, userId, String(memberId)]
    );

    if (!chat) {
      const isTargetOrg = String(memberId).startsWith("-");
      const targetMember = isTargetOrg
        ? await queryOne(
            `SELECT "id" FROM "organizations" WHERE "id" = $1::bigint AND "id" = $2::bigint`,
            [String(memberId).slice(1), orgId]
          )
        : await queryOne(
            `SELECT "id" FROM "members" WHERE "id" = $1::bigint AND "organizationId" = $2::bigint`,
            [String(memberId), orgId]
          );
      if (!targetMember) return res.status(404).json({ message: "Member not found" });

      chat = await queryOne(
        `INSERT INTO "chat_groups" ("organizationId","isDirectMessage","members","createdBy")
         VALUES ($1::bigint,true,$2::bigint[],$3::bigint) RETURNING *`,
        [orgId, [userId, String(memberId)], userId]
      );
    }

    const populated = await populateGroupMembers(chat);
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
      return res.status(400).json({ message: "Group name and members are required" });
    }

    const allowedRoles = ROLE_HIERARCHY[userRole] || [];
    const membersToAdd = await query(
      `SELECT "id","role" FROM "members" WHERE "id" = ANY($1::bigint[]) AND "organizationId" = $2::bigint`,
      [memberIds.map(String), orgId]
    );

    for (const member of membersToAdd) {
      if (String(member.id) !== userId && !allowedRoles.includes(member.role)) {
        return res.status(403).json({ message: `You cannot add ${member.role} role members to your group` });
      }
    }

    const allMembers = [...new Set([userId, ...memberIds.map(String)])];

    const group = await queryOne(
      `INSERT INTO "chat_groups" ("organizationId","groupName","description","isDirectMessage","members","createdBy","admins")
       VALUES ($1::bigint,$2,$3,false,$4::bigint[],$5::bigint,$6::bigint[]) RETURNING *`,
      [orgId, groupName, description || "", allMembers, userId, [userId]]
    );

    await queryOne(
      `INSERT INTO "chat_messages" ("groupId","senderId","content","messageType","readBy")
       VALUES ($1::bigint,$2::bigint,$3,'system',$4::bigint[]) RETURNING "id"`,
      [group.id, userId, `Group "${groupName}" was created`, [userId]]
    );

    const populated = await populateGroupMembers(group);
    if (populated.createdBy) {
      const creator = await populateUserById(populated.createdBy);
      populated.createdBy = creator || populated.createdBy;
    }
    res.status(201).json({ data: populated });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// Update a group
export const updateGroup = async (req, res) => {
  try {
    const { groupId } = req.params;
    const { groupName, description, memberIds } = req.body;
    const userId = getUserId(req.user);
    const userRole = req.user.role;
    const orgId = req.user.organizationId;

    const group = await queryOne(`SELECT * FROM "chat_groups" WHERE "id" = $1::bigint`, [groupId]);
    if (!group) return res.status(404).json({ message: "Group not found" });
    if (group.isDirectMessage) return res.status(400).json({ message: "Cannot update a direct chat" });

    const isAdmin =
      (group.admins || []).some((a) => String(a) === userId) ||
      String(group.createdBy) === userId;
    if (!isAdmin) return res.status(403).json({ message: "Only group admins can update the group" });

    const newName = groupName || group.groupName;
    const newDesc = description !== undefined ? description : group.description;
    let newMembers = group.members;

    if (memberIds && Array.isArray(memberIds)) {
      const allowedRoles = ROLE_HIERARCHY[userRole] || [];
      const newMembersData = await query(
        `SELECT "id","role" FROM "members" WHERE "id" = ANY($1::bigint[]) AND "organizationId" = $2::bigint`,
        [memberIds.map(String), orgId]
      );
      for (const member of newMembersData) {
        if (String(member.id) !== userId && !allowedRoles.includes(member.role)) {
          return res.status(403).json({ message: `You cannot add ${member.role} role members to your group` });
        }
      }
      const creatorId = group.createdBy ? String(group.createdBy) : userId;
      newMembers = [...new Set([creatorId, userId, ...memberIds.map(String)])];
    }

    const updated = await queryOne(
      `UPDATE "chat_groups" SET "groupName"=$1,"description"=$2,"members"=$3::bigint[]
       WHERE "id"=$4::bigint RETURNING *`,
      [newName, newDesc, newMembers, groupId]
    );

    const populated = await populateGroupMembers(updated);
    if (populated.createdBy) {
      const creator = await populateUserById(populated.createdBy);
      populated.createdBy = creator || populated.createdBy;
    }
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

    const group = await queryOne(`SELECT * FROM "chat_groups" WHERE "id" = $1::bigint`, [groupId]);
    if (!group) return res.status(404).json({ message: "Group not found" });
    if (group.isDirectMessage) return res.status(400).json({ message: "Cannot delete a direct chat" });

    if (String(group.createdBy) !== userId) {
      return res.status(403).json({ message: "Only the group creator can delete it" });
    }

    await pool.query(`DELETE FROM "chat_messages" WHERE "groupId" = $1::bigint`, [group.id]);
    await pool.query(`DELETE FROM "chat_groups" WHERE "id" = $1::bigint`, [group.id]);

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

    const chats = await query(
      `SELECT * FROM "chat_groups"
       WHERE "organizationId" = $1::bigint AND $2::bigint = ANY("members")
       ORDER BY "updatedAt" DESC`,
      [orgId, userId]
    );

    const chatsWithMeta = await Promise.all(
      chats.map(async (chat) => {
        const json = await populateGroupMembers(chat);

        // Populate createdBy (handle both positive Member ID and negative Master Admin ID)
        if (json.createdBy) {
          const creator = await populateUserById(json.createdBy);
          json.createdBy = creator || json.createdBy;
        }

        // Last message
        const lastMessage = await queryOne(
          `SELECT cm.*,
            CASE
              WHEN cm."senderId" < 0 THEN (
                SELECT json_build_object('id',('-' || o."id"::text),'_id',('-' || o."id"::text),'name',o."ownerName")
                FROM "organizations" o WHERE o."id" = -cm."senderId"
              )
              ELSE (
                SELECT json_build_object('id',m."id"::text,'_id',m."id"::text,'name',m."name")
                FROM "members" m WHERE m."id" = cm."senderId"
              )
            END AS "sender"
           FROM "chat_messages" cm
           WHERE cm."groupId" = $1::bigint
           ORDER BY cm."createdAt" DESC LIMIT 1`,
          [chat.id]
        );

        // Unread count
        const unreadResult = await queryOne(
          `SELECT COUNT(*) AS "count" FROM "chat_messages"
           WHERE "groupId" = $1::bigint AND "senderId" != $2::bigint
             AND NOT (COALESCE("readBy", '{}') @> ARRAY[$2::bigint])`,
          [chat.id, userId]
        );
        const unreadCount = parseInt(unreadResult?.count || 0);

        return {
          ...json,
          lastMessage: lastMessage
            ? {
                content: lastMessage.content,
                sender: lastMessage.sender ? addId(lastMessage.sender) : null,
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
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 50;

    // Verify membership
    const group = await queryOne(
      `SELECT "id" FROM "chat_groups" WHERE "id" = $1::bigint AND $2::bigint = ANY("members")`,
      [String(groupId), userId]
    );
    if (!group) return res.status(403).json({ message: "You are not a member of this chat" });

    const totalResult = await queryOne(
      `SELECT COUNT(*) AS "count" FROM "chat_messages" WHERE "groupId" = $1::bigint`,
      [String(groupId)]
    );
    const total = parseInt(totalResult?.count || 0);

    const messages = await query(
      `SELECT cm.*,
        CASE
          WHEN cm."senderId" < 0 THEN (
            SELECT json_build_object(
              'id',('-' || o."id"::text),'_id',('-' || o."id"::text),
              'name',o."ownerName",'memberId','Master Admin',
              'role','master-Admin','designation',o."organizationName"
            ) FROM "organizations" o WHERE o."id" = -cm."senderId"
          )
          ELSE (
            SELECT json_build_object(
              'id',m."id"::text,'_id',m."id"::text,'name',m."name",'memberId',m."memberId",
              'role',m."role",'designation',m."designation"
            ) FROM "members" m WHERE m."id" = cm."senderId"
          )
        END AS "sender"
       FROM "chat_messages" cm
       WHERE cm."groupId" = $1::bigint
       ORDER BY cm."createdAt" DESC
       OFFSET $2 LIMIT $3`,
      [String(groupId), (page - 1) * limit, limit]
    );

    // Mark messages as read
    await pool.query(
      `UPDATE "chat_messages"
       SET "readBy" = array_append(COALESCE("readBy", '{}'), $1::bigint)
       WHERE "groupId" = $2::bigint
         AND NOT (COALESCE("readBy", '{}') @> ARRAY[$1::bigint])`,
      [userId, String(groupId)]
    );

    res.status(200).json({
      data: addId(messages.reverse()),
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// Send a message
export const sendMessage = async (req, res) => {
  try {
    const { groupId } = req.params;
    const { content } = req.body;
    const userId = getUserId(req.user);

    if (!content || !content.trim()) return res.status(400).json({ message: "Message content is required" });

    const group = await queryOne(
      `SELECT "id" FROM "chat_groups" WHERE "id" = $1::bigint AND $2::bigint = ANY("members")`,
      [String(groupId), userId]
    );
    if (!group) return res.status(403).json({ message: "You are not a member of this chat" });

    const message = await queryOne(
      `INSERT INTO "chat_messages" ("groupId","senderId","content","messageType","readBy")
       VALUES ($1::bigint,$2::bigint,$3,'text',$4::bigint[]) RETURNING *`,
      [String(groupId), userId, content.trim(), [userId]]
    );

    // Update group's updatedAt
    await pool.query(`UPDATE "chat_groups" SET "updatedAt" = NOW() WHERE "id" = $1::bigint`, [String(groupId)]);

    // Populate sender
    const sender = await populateUserById(userId);
    const populated = addId({ ...message, sender });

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

    if (String(memberId).startsWith("-")) {
      const org = await queryOne(
        `SELECT "id","ownerName","organizationName","createdAt"
         FROM "organizations" WHERE "id" = $1::bigint AND "id" = $2::bigint`,
        [String(memberId).slice(1), orgId]
      );
      if (!org) return res.status(404).json({ message: "Member not found" });
      return res.status(200).json({
        data: { ...formatOrgUser(org, memberId), createdAt: org.createdAt, teams: [] },
      });
    }

    const member = await queryOne(
      `SELECT "id","name","memberId","role","designation","skills","createdAt"
       FROM "members" WHERE "id" = $1::bigint AND "organizationId" = $2::bigint`,
      [String(memberId), orgId]
    );
    if (!member) return res.status(404).json({ message: "Member not found" });

    // Get teams this member is part of
    const teams = await query(
      `SELECT t."id",t."teamName",t."description"
       FROM "teams" t
       JOIN "team_members" tm ON tm."teamId" = t."id"
       WHERE t."organizationId" = $1::bigint AND tm."memberId" = $2::bigint`,
      [orgId, String(memberId)]
    );

    const result = addId(member);
    result.teams = addId(teams);
    res.status(200).json({ data: result });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

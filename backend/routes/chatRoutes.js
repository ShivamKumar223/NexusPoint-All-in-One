import express from "express";
import { authMiddleware } from "../middleware/tokenVerification.js";
import {
  getAllMembers,
  getOrCreateDirectChat,
  createGroup,
  updateGroup,
  deleteGroup,
  getMyChats,
  getMessages,
  sendMessage,
  getMemberDetail,
} from "../controllers/chatController.js";

const router = express.Router();

router.use(authMiddleware);

// Contact list — all org members
router.get("/members", getAllMembers);

// Member detail
router.get("/member/:memberId", getMemberDetail);

// All conversations for current user
router.get("/conversations", getMyChats);

// Direct message — get or create
router.post("/direct/:memberId", getOrCreateDirectChat);

// Group CRUD
router.post("/group", createGroup);
router.patch("/group/:groupId", updateGroup);
router.delete("/group/:groupId", deleteGroup);

// Messages
router.get("/messages/:groupId", getMessages);
router.post("/messages/:groupId", sendMessage);

export default router;

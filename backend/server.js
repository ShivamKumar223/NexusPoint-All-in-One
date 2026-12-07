import express from "express";
import { createServer } from "http";
import { Server } from "socket.io";
import cors from "cors";
import dotenv from "dotenv";
import cookieParser from "cookie-parser";
import jwt from "jsonwebtoken";

import connectDB from "./config/db.js";
import masterAdminRoutes from "./routes/masterAdminRoutes.js";
import adminRoutes from "./routes/adminRoutes.js";
import pmRoutes from "./routes/projectManagerRoutes.js"
import tmownerRoutes from "./routes/teamOwnerRoutes.js"
import employeeRoutes from "./routes/employeeRoutes.js"
import todoRoutes from "./routes/todoRoutes.js"
import chatRoutes from "./routes/chatRoutes.js"

import ChatMessage from "./models/chatMessage.js";
import ChatGroup from "./models/chatGroup.js";
import Organization from "./models/organization.js";

dotenv.config();

const app = express();
const httpServer = createServer(app);

app.use(express.json());  //This middleware is used to parse incoming JSON request bodies.


// const allowedOrigins = ['https://nexuspointtt.netlify.app', 'http://localhost:5173'];

const corsOptions = {
    origin: ["https://nexuspointtt.netlify.app", "http://localhost:5173"],
    methods: ["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"],
    credentials: true,
    allowedHeaders: ["Content-Type", "Authorization"] 
};

app.use(cors(corsOptions));

// Socket.io setup
const io = new Server(httpServer, {
  cors: corsOptions,
});

// Socket.io auth middleware — verify JWT from cookie
io.use((socket, next) => {
  try {
    const cookieToken = socket.handshake.headers?.cookie?.match(/(?:^|;\s*)token=([^;]+)/)?.[1];
    const token = socket.handshake.auth?.token || cookieToken;
    if (!token) return next(new Error("Authentication error"));
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    socket.user = decoded;
    next();
  } catch (err) {
    next(new Error("Authentication error"));
  }
});

// Track online users
const onlineUsers = new Map(); // userId -> socketId

io.on("connection", (socket) => {
  const userId = String(socket.user.userId || socket.user.organizationId);
  onlineUsers.set(userId, socket.id);

  // Send currently online users to this socket, then broadcast online status
  socket.emit("online-users", Array.from(onlineUsers.keys()));
  io.emit("user-online", userId);

  // Join all user's chat rooms
  socket.on("join-chats", async (chatIds) => {
    if (Array.isArray(chatIds)) {
      chatIds.forEach((id) => socket.join(String(id)));
    }
  });

  // Join a specific chat room
  socket.on("join-room", (roomId) => {
    socket.join(String(roomId));
  });

  // Leave a room
  socket.on("leave-room", (roomId) => {
    socket.leave(String(roomId));
  });

  // Send message via socket
  socket.on("send-message", async (data) => {
    try {
      const { groupId, content } = data || {};
      if (!groupId || !content || !content.trim()) return;
      
      // Verify membership
      const group = await ChatGroup.findOne({ _id: groupId, members: userId });
      if (!group) return;

      const message = await ChatMessage.create({
        groupId,
        sender: userId,
        content: content.trim(),
        messageType: "text",
        readBy: [userId],
      });

      group.updatedAt = new Date();
      await group.save();

      let populated = await ChatMessage.findById(message._id).populate(
        "sender",
        "name memberId role designation"
      );

      // Fallback if sender is Master Admin (Organization)
      if (populated && !populated.sender) {
        const org = await Organization.findById(userId).select("ownerName organizationName");
        populated = populated.toObject();
        if (org) {
          populated.sender = {
            _id: org._id,
            name: org.ownerName,
            memberId: "Master Admin",
            role: "master-Admin",
            designation: org.organizationName,
          };
        }
      }

      // Emit to all members in the room
      io.to(String(groupId)).emit("message-received", populated);

      // Notify members not in the room
      group.members.forEach((memberId) => {
        const memberIdStr = memberId.toString();
        if (memberIdStr !== userId) {
          const memberSocketId = onlineUsers.get(memberIdStr);
          if (memberSocketId) {
            io.to(memberSocketId).emit("new-message-notification", {
              groupId: String(groupId),
              message: populated,
            });
          }
        }
      });
    } catch (err) {
      socket.emit("error", { message: "Failed to send message" });
    }
  });

  // Typing indicator
  socket.on("typing", (data) => {
    if (!data?.groupId) return;
    socket.to(String(data.groupId)).emit("user-typing", {
      groupId: String(data.groupId),
      userId,
      userName: socket.user.name || socket.user.ownerName || "User",
    });
  });

  socket.on("stop-typing", (data) => {
    if (!data?.groupId) return;
    socket.to(String(data.groupId)).emit("user-stop-typing", {
      groupId: String(data.groupId),
      userId,
    });
  });

  // Mark messages as read
  socket.on("mark-read", async (groupId) => {
    try {
      await ChatMessage.updateMany(
        { groupId, readBy: { $ne: userId } },
        { $addToSet: { readBy: userId } }
      );
      socket.to(String(groupId)).emit("messages-read", { groupId: String(groupId), userId });
    } catch (err) {
      // silent fail
    }
  });

  socket.on("disconnect", () => {
    if (onlineUsers.get(userId) === socket.id) {
      onlineUsers.delete(userId);
      io.emit("user-offline", userId);
    }
  });
});

app.use(cookieParser());  //This middleware is used to parse incoming cookies request bodies.

app.get('/', (req, res) => {
    res.end("Welcome to DevColab");
})

await connectDB();               //database connection

app.use("/api/master-admin", masterAdminRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/project-manager", pmRoutes);
app.use("/api/team-owner", tmownerRoutes);
app.use("/api/employee", employeeRoutes);
app.use("/api/todo", todoRoutes);
app.use("/api/chat", chatRoutes);

const PORT = process.env.PORT || 5000;

httpServer.listen(PORT, ()=>{
    console.log(`Server run on PORT : ${PORT}`);
})

<div align="center">

# 🔷 NexusPoint

### Multi-tenant project management platform with role-based access and real-time team chat
![React](https://img.shields.io/badge/React_19-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)
![Vite](https://img.shields.io/badge/Vite-646CFF?style=for-the-badge&logo=vite&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)
![Express](https://img.shields.io/badge/Express_5-000000?style=for-the-badge&logo=express&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-47A248?style=for-the-badge&logo=mongodb&logoColor=white)
![Socket.IO](https://img.shields.io/badge/Socket.IO-010101?style=for-the-badge&logo=socketdotio&logoColor=white)
![JWT](https://img.shields.io/badge/JWT-000000?style=for-the-badge&logo=jsonwebtokens&logoColor=white)

**[🚀 Live Demo](https://nexuspoint-workflow.netlify.app/)**

</div>

---

## 📖 About

**NexusPoint** helps software organizations plan and track work from the top of the hierarchy down to individual tasks. An organization registers once, creates its members, and each member then works inside a dashboard built for their role.

Work flows through a clear structure:

```
Organization → Projects → Modules → Tasks
                  ↑           ↑         ↑
               Teams assigned to projects and modules, members assigned to tasks
```

Every piece of data is scoped to an organization (multi-tenant), and every API endpoint checks the caller's role before doing anything.

---

## ✨ Features

- **5-tier role-based access control (RBAC)**: Master Admin, Admin, Project Manager, Team Owner and Developer, each with their own dashboard, navigation and permissions
- **Project hierarchy**: projects contain modules, modules contain tasks, and teams are linked at every level
- **Status workflow**: projects, modules and tasks move through `pending → inprogress → review → complete → archive`
- **Real-time chat** (Socket.IO): direct messages, group chats, typing indicators, online/offline presence and read receipts
- **Role-aware group chat**: a user can only add people at or below their own level in the hierarchy
- **Secure authentication**: bcrypt-hashed passwords and JWTs stored in HTTP-only, secure cookies
- **Personal to-do list** with priority and due date for PMs, Team Owners and Developers
- **Dashboards** with progress bars and status overviews per role
- **Dark / light theme** and toast notifications
- **Two interchangeable backends**: MongoDB (Mongoose) or PostgreSQL (Sequelize)

---

## 👥 Roles and Permissions

| Role | Responsibilities |
|---|---|
| **Master Admin** (the organization) | Registers the organization. Creates, edits and deletes members of any role. Views all teams and projects. |
| **Admin** | Manages Project Managers, Team Owners and Developers. Can view all teams and projects (read-only). Cannot create other admins. |
| **Project Manager** | Creates and manages teams, projects and modules. Assigns teams to projects and modules. |
| **Team Owner** | Sees modules assigned to their team, updates module status, creates and assigns tasks to developers. |
| **Developer** | Sees assigned tasks and teams, and updates task status. |

Members log in with **Organization ID + Member ID + password**. The Master Admin logs in with **email + password**.

---

## 🔄 How It Works

1. **Master Admin** registers the organization and creates Admins, Project Managers, Team Owners and Developers.
2. **Project Manager** creates teams (a set of members), then creates a project and assigns teams to it.
3. **Project Manager** splits the project into modules and assigns teams to each module. Every member of those teams is enrolled in the module automatically.
4. **Team Owner** opens their modules, updates the module status and creates tasks, assigning them to developers.
5. **Developers** pick up their tasks and move them through the status workflow.
6. Everyone can talk in **real-time chat** and keep a **personal to-do list**.

---

## 🛠️ Tech Stack

| Layer | Technologies |
|---|---|
| **Frontend** | React 19, Vite, React Router 7, Axios, Socket.IO Client, React Icons, React Toastify |
| **Backend** | Node.js (ES Modules), Express 5, Socket.IO, JSON Web Tokens, bcryptjs, cookie-parser, CORS |
| **Database (option A)** | MongoDB with Mongoose |
| **Database (option B)** | PostgreSQL with Sequelize (`pg`, `pg-hstore`) |
| **Tooling** | Oxlint, Netlify (frontend hosting) |

---

## 📁 Project Structure

```
NexusPoint-All-in-One/
├── backend/                 # Express + MongoDB (Mongoose)
│   ├── config/              # Database connection
│   ├── controllers/         # Role-specific logic, auth, chat, todo
│   ├── middleware/          # JWT verification (reads cookie)
│   ├── models/              # Mongoose schemas
│   ├── routes/              # One router per role + chat + todo
│   └── server.js            # Express app + Socket.IO server
│
├── backend-pg/              # Same API on PostgreSQL (Sequelize)
│   ├── models/index.js      # Models, junction tables and associations
│   ├── scripts/sync-db.js   # Creates / alters tables
│   ├── utils/addId.js       # Adds `_id` so responses match the MongoDB backend
│   └── ...
│
├── frontend/                # React + Vite client
│   └── src/
│       ├── api/             # Axios instance
│       ├── components/      # Layout (Sidebar, Topbar), common UI, ProtectedRoute
│       ├── context/         # Auth, Chat (socket), Theme, Notifications, App data
│       └── pages/           # auth, dashboards, members, projects, teams,
│                            # modules, tasks, todo, chat
│
└── portfolio/               # Portfolio site
```

---

## 🚀 Getting Started

### Prerequisites

- Node.js 18 or higher
- MongoDB Atlas URI **or** a PostgreSQL database

### 1. Clone the repository

```bash
git clone https://github.com/ShivamKumar223/NexusPoint-All-in-One.git
cd NexusPoint-All-in-One
```

### 2. Set up the backend (choose one)

#### Option A: MongoDB

```bash
cd backend
npm install
```

Create a `.env` file:

```env
PORT=5000
ATLAS_URL=your_mongodb_connection_string
JWT_SECRET=your_long_random_secret
```

```bash
npm start
```

#### Option B: PostgreSQL

```bash
cd backend-pg
npm install
```

Create a `.env` file:

```env
PORT=5000
DATABASE_URL=postgres://user:password@host:5432/dbname
DB_SSL=false          # set to true for hosted databases that require SSL
JWT_SECRET=your_long_random_secret
```

Create the tables, then start the server:

```bash
npm run sync          # safe, additive only
# npm run sync -- --alter   # alter existing tables
# npm run sync -- --force   # drop and recreate (deletes data)
npm start
```

### 3. Set up the frontend

```bash
cd frontend
npm install
npm run dev
```

The client runs at `http://localhost:5173` and talks to the API at `http://localhost:5000/api` (set in `src/api/axios.js`).

### 4. Create your organization

Open the app, choose **Master Admin → Register Organization**, then log in and start adding members.

---

## 🔌 API Overview

All routes are prefixed with `/api`. Everything except login and registration requires the auth cookie.

| Prefix | Used by | Highlights |
|---|---|---|
| `/master-admin` | Master Admin | register, login, manage members, view teams and projects |
| `/admin` | Admin | login, manage members, view teams and projects |
| `/project-manager` | Project Manager | CRUD for teams, projects and modules |
| `/team-owner` | Team Owner | modules, module status, CRUD for tasks |
| `/employee` | Developer | my tasks, my teams, update task status |
| `/todo` | PM, Team Owner, Developer | personal to-do CRUD |
| `/chat` | Everyone | conversations, direct chats, groups, messages |

### Real-time events (Socket.IO)

`send-message` → `message-received` · `typing` / `stop-typing` · `mark-read` → `messages-read` · `user-online` / `user-offline` · `new-message-notification`

---

## 🔐 Security

- Passwords hashed with **bcrypt**
- **JWT** stored in an **HTTP-only, secure, SameSite=None** cookie (expires in 24 hours)
- Role check inside every protected controller, so a role can only reach its own endpoints
- Socket connections are authenticated with the same JWT
- Chat membership is verified on the server before a message is stored or delivered
- Data queries are scoped by `organizationId`

---

## 🗺️ Roadmap

- [ ] Extend the role system to a 6th tier
- [ ] Visual task board with drag-and-drop
- [ ] Server-pushed notifications
- [ ] Automated tests

---

## 📸 Some Screenshots

**Master-Admin/Admin Pages**
![Dashboard Page](image-1.png)
![Members Page](image.png)
![Projects Page](image-2.png)
![Teams Page](image-3.png)
![Chats Page](image-4.png)

**Project-Manager/Team owner/Developer**
![PM Dashboard Page](image-5.png)
![Projects Page](image-6.png)
![Modules Page](image-7.png)
![Chats Page](image-13.png)
![ToDo Page](image-8.png)
![Team Owner Dashboard](image-9.png)
![Team details page](image-10.png)
![Member details Page](image-11.png)
![Projects Details Page](image-12.png)
---

## 👨‍💻 Author

**Shivam Kumar**
[GitHub](https://github.com/ShivamKumar223) · [Portfolio](https://shivam-fullstack-developer.netlify.app/)

---

<div align="center">

⭐ If you found this project useful, consider giving it a star.

</div>

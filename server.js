const express = require("express");
const http = require("http");
const socketIo = require("socket.io");
const multer = require("multer");
const fs = require("fs");
const jwt = require("jsonwebtoken");

const { Low, JSONFile } = require("lowdb");

const SECRET = "workhub_secret";

const app = express();
const server = http.createServer(app);
const io = socketIo(server);

app.use(express.json());
app.use(express.static("public"));
app.use("/uploads", express.static("uploads"));

// DB
const db = new Low(new JSONFile("db.json"));
async function initDB(){
  await db.read();
  db.data ||= { users: [], messages: [], announcements: [] };
  await db.write();
}
initDB();

// Users
const USERS = [
  { username: "admin", password: "1234" },
  { username: "employee", password: "1111" }
];

// 🔐 Login (JWT)
app.post("/login", (req, res) => {
  const user = USERS.find(u =>
    u.username === req.body.username &&
    u.password === req.body.password
  );

  if(user){
    const token = jwt.sign({ username: user.username }, SECRET);
    res.json({ success: true, token });
  } else {
    res.json({ success: false });
  }
});

// Middleware
function auth(req,res,next){
  const token = req.headers.authorization;
  if(!token) return res.sendStatus(403);

  try{
    req.user = jwt.verify(token, SECRET);
    next();
  }catch{
    res.sendStatus(403);
  }
}

// Upload
const storage = multer.diskStorage({
  destination: "uploads/",
  filename: (req,file,cb)=>
    cb(null, Date.now()+"-"+file.originalname)
});
const upload = multer({ storage });

app.post("/upload", auth, upload.single("file"), (req,res)=>{
  res.json({ success:true });
});

app.get("/files", auth, (req,res)=>{
  fs.readdir("uploads",(_,files)=>res.json(files||[]));
});

// Announcements
app.get("/announcements", auth, async (req,res)=>{
  await db.read();
  res.json(db.data.announcements);
});

app.post("/announcements", auth, async (req,res)=>{
  await db.read();
  db.data.announcements.push({
    user: req.user.username,
    text: req.body.text
  });
  await db.write();
  res.json({ success:true });
});

// 💬 Chat + online users
let online = [];

io.on("connection", socket=>{
  socket.on("join", token=>{
    try{
      const user = jwt.verify(token, SECRET);
      socket.user = user.username;
      online.push(socket.user);
      io.emit("online", online);
    }catch{}
  });

  socket.on("chat", async msg=>{
    const m = { user: socket.user, text: msg };

    await db.read();
    db.data.messages.push(m);
    await db.write();

    io.emit("chat", m);
  });

  socket.on("disconnect", ()=>{
    online = online.filter(u=>u!==socket.user);
    io.emit("online", online);
  });
});

server.listen(3000, ()=>console.log("WorkHub FINAL running 🚀"));

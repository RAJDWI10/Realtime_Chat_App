
const express = require('express');
const mongoose = require('mongoose');
const session = require('express-session');
const bcrypt = require('bcrypt');
const dotenv = require('dotenv');
const path = require('path');
const http = require('http');
const { Server } = require('socket.io');

dotenv.config();
const app = express();
const server = http.createServer(app);
const io = new Server(server);

const User = require('./models/User');
const Message = require('./models/Message');

mongoose.connect(process.env.MONGO_URI)
  .then(() => console.log("MongoDB connected"))
  .catch(err => console.log("MongoDB error:", err));

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(session({
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false
}));

app.use(express.static(path.join(__dirname, '../client')));

app.post('/register', async (req, res) => {
  const { username, password } = req.body;
  const hash = await bcrypt.hash(password, 10);
  const user = new User({ username, password: hash });
  await user.save();
  req.session.user = user;
  res.redirect('/chat.html');
});

app.post('/login', async (req, res) => {
  const { username, password } = req.body;
  const user = await User.findOne({ username });
  if (user && await bcrypt.compare(password, user.password)) {
    req.session.user = user;
    res.redirect('/chat.html');
  } else {
    res.send('Login failed');
  }
});

app.get('/logout', (req, res) => {
  req.session.destroy();
  res.redirect('/');
});


app.get('/me', (req, res) => {
  if (!req.session.user) return res.status(401).json({ error: 'Not logged in' });
  res.json({ username: req.session.user.username });
});

app.get('/messages/:receiver', async (req, res) => {
  if (!req.session.user) return res.status(401).json([]);
  const sender = req.session.user.username;
  const receiver = req.params.receiver;
  const messages = await Message.find({
    $or: [
      { sender, receiver },
      { sender: receiver, receiver: sender }
    ]
  }).sort('timestamp');
  res.json(messages);
});

app.get('/users', async (req, res) => {
  const users = await User.find({}, 'username');
  res.json(users);
});

io.on('connection', (socket) => {
  socket.on('join', ({ sender, receiver }) => {
    socket.join([sender, receiver].sort().join('-'));
  });

  socket.on('private message', async ({ sender, receiver, message }) => {
    const msg = new Message({ sender, receiver, text: message });
    await msg.save();
    const room = [sender, receiver].sort().join('-');
    io.to(room).emit('private message', { sender, message });
  });
});

server.listen(process.env.PORT, () => {
  console.log("Server running on port " + process.env.PORT);
});

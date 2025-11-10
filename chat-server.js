// Require the packages we will use:
const http = require("http"),
  fs = require("fs");

const port = 3456;
const file = "client.html";
// Listen for HTTP connections.  This is essentially a miniature static file server that only serves our one file, client.html, on port 3456:
const server = http.createServer((req, res) => {
  let filePath = req.url === "/" ? "client.html" : req.url.substring(1);

  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404);
      res.end("File not found");
      return;
    }

    // detect file type
    let contentType = "text/html";
    if (filePath.endsWith(".css")) contentType = "text/css";
    if (filePath.endsWith(".js")) contentType = "application/javascript";

    res.writeHead(200, { "Content-Type": contentType });
    res.end(data);
  });
});
server.listen(port);

// Import Socket.IO and pass our HTTP server object to it.
const socketio = require("socket.io")(http, {
  wsEngine: 'ws'
});

// Attach our Socket.IO server to our HTTP server to listen
const io = socketio.listen(server);


//Track Active Rooms 
let activeRooms = {};

//ADDED
function updateUserList(room) {
  const roomSockets = io.sockets.adapter.rooms.get(room);
  if (!roomSockets) return;

  const users = [];
  roomSockets.forEach(socketId => {
    const s = io.sockets.sockets.get(socketId);
    if (s && s.nickname) users.push(s.nickname);
  });

  io.to(room).emit("user_list", users);
}

//ADDED


io.sockets.on("connection", function (socket) {

  //ADDED
  // --- Send private message to specific user in same room ---
  socket.on("private_message", ({ from, to, room, message }) => {
    const roomSockets = io.sockets.adapter.rooms.get(room);
    if (!roomSockets) {
      socket.emit("message_to_client", { message: `Room not found.` });
      return;
    }

    let targetSocket = null;
    roomSockets.forEach(socketId => {
      const s = io.sockets.sockets.get(socketId);
      if (s.nickname === to) {
        targetSocket = s;
      }
    });

    if (targetSocket) {
      // send to recipient
      targetSocket.emit("private_message_to_client", { from, message });
      // send copy to sender
      socket.emit("private_message_to_client", { from, message });
    } else {
      socket.emit("message_to_client", { message: `User "${to}" not found in room.` });
    }
  });

  //ADDED  
  socket.emit("room_list", Object.keys(activeRooms));
  socket.on("create_room", function (data) {
    const { nickname, room } = data;

    if (activeRooms[room]) {
      socket.emit("room_exists", room);
      return;
    }
    activeRooms[room] = {
      users: [nickname],
      password: data.password || "",
      creator: nickname,
      banned: new Set()
    };
    socket.join(room);
    socket.nickname = nickname;
    socket.room = room;

    io.emit("room_list", Object.keys(activeRooms));
    //creative portion
    io.to(room).emit("message_to_client", { message: `${nickname} created room "${room}"` });

    //ADDED
    socket.emit("room_created", room);
    socket.emit("room_creator", nickname);
    updateUserList(room);

  });

  //Joining a room
  socket.on("join_room", function (data) {
    const { nickname, room } = data;

    if (!activeRooms[room]) {
      socket.emit("no_room", room);
      return;
    }

    const roomData = activeRooms[room];

    if (roomData.banned.has(nickname)) {
      socket.emit("message_to_client", { message: `You are banned from room "${room}".` });
      return;
    }

    if (roomData.password && roomData.password != data.password) {
      socket.emit("banned_or_kicked", { room, reason: "incorrect_password" });
  return;
    }

    roomData.users.push(nickname);

    socket.join(room);
    socket.nickname = nickname;
    socket.room = room;

    //creative portion
    io.to(room).emit("message_to_client", { message: `${nickname} joined the room.` });
    //ADDED
    updateUserList(room);
    //ADDED    
    socket.emit("join_success", room);

  });

  //kicking a user
  socket.on("kick_user", ({ target, room }) => {
    const roomData = activeRooms[room];
    if (!roomData || socket.nickname != roomData.creator) return;

    io.to(room).emit("message_to_client", { message: `${target} was kicked.` });
    const targetSocket = [...io.sockets.sockets.values()].find(s => s.nickname === target && s.room === room);
    if (targetSocket) {
      targetSocket.leave(room);
      targetSocket.emit("banned_or_kicked", {room, reason: "kicked"});
      targetSocket.emit("message_to_client", { message: `You have been kicked from room "${room}".` });
      updateUserList(room);
    }
  });
  //ban a user
  socket.on("ban_user", ({ target, room }) => {
    const roomData = activeRooms[room];
    if (!roomData || socket.nickname !== roomData.creator) return;

    roomData.banned.add(target);
    io.to(room).emit("message_to_client", { message: `${target} was banned.` });
    const targetSocket = [...io.sockets.sockets.values()].find(s => s.nickname === target && s.room === room);
    if (targetSocket) {
      targetSocket.leave(room);
      targetSocket.emit("banned_or_kicked", {room, reason: "banned"});
      targetSocket.emit("message_to_client", { message: "You were banned from the room." });
      updateUserList(room);
    }
  });

  // This callback runs when a new Socket.IO connection is established.

  socket.on('message_to_server', function (data) {
    // This callback runs when the server receives a new message from the client.
    if (socket.room && socket.nickname) {

      console.log(`${socket.nickname}@${socket.room}: ${data.message}`); // log it to the Node.JS output
      io.to(socket.room).emit("message_to_client", {
        message: `${socket.nickname}: ${data.message}`,
      }); // broadcast the message to other users
    }
  });

  //handle user disconnect
  socket.on("disconnect", () => {
    if (socket.room && activeRooms[socket.room]) {
      const roomData = activeRooms[socket.room];
      roomData.users = roomData.users.filter(u => u !== socket.nickname);
      updateUserList(socket.room);
    }
  });

  socket.on("request_user_list", ({ room }) => {
    updateUserList(room);
  });


});

// Require the packages we will use:
const http = require("http"),
    fs = require("fs");

const port = 3456;
const file = "client.html";
// Listen for HTTP connections.  This is essentially a miniature static file server that only serves our one file, client.html, on port 3456:
const server = http.createServer(function (req, res) {
    // This callback runs when a new connection is made to our HTTP server.

    fs.readFile(file, function (err, data) {
        // This callback runs when the client.html file has been read from the filesystem.

        if (err) return res.writeHead(500);
        res.writeHead(200);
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
    activeRooms[room] = [nickname];
    socket.join(room);
    socket.nickname = nickname;
    socket.room = room;

    io.emit("room_list", Object.keys(activeRooms));
    //creative portion
    io.to(room).emit("message_to_client", { message: `${nickname} created room "${room}"` });

//ADDED
    socket.emit("room_created", room);
    updateUserList(room);
//ADDED

});
//Joining a room
socket.on("join_room", function (data) {
    const { nickname, room } = data;

    if (!activeRooms[room]) {
        socket.emit("no_room", room);
        return;
    }

    activeRooms[room].push(nickname);
    socket.join(room);
    socket.nickname = nickname;
    socket.room = room;

    //creative portion
    io.to(room).emit("message_to_client", { message: `${nickname} joined the room.` });
//ADDED
updateUserList(room);
//ADDED    
});

    // This callback runs when a new Socket.IO connection is established.

    socket.on('message_to_server', function (data) {
        // This callback runs when the server receives a new message from the client.
        if (socket.room && socket.nickname) {

        console.log(`${socket.nickname}@${socket.room}: ${data.message}` ); // log it to the Node.JS output
        io.to(socket.room).emit("message_to_client", {
            message: `${socket.nickname}: ${data.message}`,
        }); // broadcast the message to other users
        }
    });

});

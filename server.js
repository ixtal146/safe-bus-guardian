const express = require('express');
const http = require('http');
const fs = require('fs');
const path = require('path');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server);
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const DB_FILE = path.join(__dirname, 'data.json');
const SEED = {
  users: [
    { id: 'u1', name: 'School Admin', role: 'admin', username: 'admin', password: 'admin123' },
    { id: 'u2', name: 'Ravi Kumar (Driver)', role: 'driver', username: 'driver', password: 'driver123', busId: 'b1' },
    { id: 'u3', name: 'Anita Sharma', role: 'parent', username: 'parent1', password: 'parent123' },
    { id: 'u4', name: 'Suresh Rao', role: 'parent', username: 'parent2', password: 'parent123' }
  ],
  buses: [{ id: 'b1', number: 'KA-01-AB-1234', driverId: 'u2', routeId: 'r1', capacity: 30 }],
  routes: [{ id: 'r1', name: 'Route 1 - Indiranagar to School', stops: [
    { id: 's1', name: 'Indiranagar 100ft Road', lat: 12.9784, lng: 77.6408 },
    { id: 's2', name: 'Domlur Flyover', lat: 12.9609, lng: 77.6387 },
    { id: 's3', name: 'HAL Main Gate', lat: 12.9592, lng: 77.6657 },
    { id: 's4', name: 'Marathahalli Bridge', lat: 12.9569, lng: 77.7011 },
    { id: 's5', name: 'Greenfield Public School', lat: 12.9698, lng: 77.7499 } ] }],
  students: [
    { id: 'st1', name: 'Aarav Sharma', cls: '5-A', parentId: 'u3', busId: 'b1', stopId: 's1' },
    { id: 'st2', name: 'Diya Sharma', cls: '3-B', parentId: 'u3', busId: 'b1', stopId: 's1' },
    { id: 'st3', name: 'Kabir Rao', cls: '6-C', parentId: 'u4', busId: 'b1', stopId: 's2' },
    { id: 'st4', name: 'Meera Rao', cls: '4-A', parentId: 'u4', busId: 'b1', stopId: 's3' }
  ],
  attendance: [], alerts: [], notifications: []
};
let db = fs.existsSync(DB_FILE) ? JSON.parse(fs.readFileSync(DB_FILE)) : SEED;
const save = () => fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 1));
const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
const now = () => new Date().toISOString();
const safeUser = u => ({ id: u.id, name: u.name, role: u.role, busId: u.busId });

// ---- geometry helpers (metres) ----
function dist(a, b) {
  const R = 6371000, r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
function distToSegment(p, a, b) {
  const k = 111320, cx = Math.cos(p.lat * Math.PI / 180);
  const P = [p.lng * k * cx, p.lat * k], A = [a.lng * k * cx, a.lat * k], B = [b.lng * k * cx, b.lat * k];
  const dx = B[0] - A[0], dy = B[1] - A[1], l2 = dx * dx + dy * dy;
  let t = l2 ? ((P[0] - A[0]) * dx + (P[1] - A[1]) * dy) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(P[0] - (A[0] + t * dx), P[1] - (A[1] + t * dy));
}
const offRouteBy = (p, stops) => Math.min(...stops.slice(1).map((s, i) => distToSegment(p, stops[i], s)));

// ---- notifications / alerts ----
function notify(userId, type, message) {
  const n = { id: uid('n'), userId, type, message, time: now() };
  db.notifications.push(n); save();
  io.to('user:' + userId).emit('notification', n);
}
function raiseAlert(type, busId, message, lat, lng) {
  const a = { id: uid('a'), type, busId, message, lat, lng, status: 'OPEN', time: now() };
  db.alerts.push(a); save();
  io.emit('alert', a);
  return a;
}

// ---- REST ----
app.post('/api/login', (req, res) => {
  const u = db.users.find(x => x.username === req.body.username && x.password === req.body.password);
  u ? res.json(safeUser(u)) : res.status(401).json({ error: 'Wrong username or password' });
});
app.get('/api/state', (req, res) => res.json({
  buses: db.buses, routes: db.routes, students: db.students,
  parents: db.users.filter(u => u.role === 'parent').map(safeUser),
  alerts: db.alerts.slice(-50).reverse(), attendance: db.attendance.slice(-200).reverse(),
  lastLocation, onBoard: [...onBoard]
}));
app.get('/api/notifications/:userId', (req, res) =>
  res.json(db.notifications.filter(n => n.userId === req.params.userId).slice(-30).reverse()));
app.post('/api/students', (req, res) => {
  const { name, cls, parentId, stopId } = req.body;
  if (!name || !parentId || !stopId) return res.status(400).json({ error: 'Name, parent and stop are required' });
  const s = { id: uid('st'), name, cls: cls || '', parentId, busId: 'b1', stopId };
  db.students.push(s); save(); io.emit('students:changed'); res.json(s);
});
app.delete('/api/students/:id', (req, res) => {
  db.students = db.students.filter(s => s.id !== req.params.id); save(); io.emit('students:changed'); res.json({ ok: true });
});
app.post('/api/reset', (req, res) => { db = JSON.parse(JSON.stringify(SEED)); onBoard.clear(); save(); io.emit('students:changed'); res.json({ ok: true }); });

// ---- realtime ----
let lastLocation = null;
const onBoard = new Set();
const notifiedNear = new Set();
let deviating = false;

io.on('connection', socket => {
  socket.on('join', ({ userId, role }) => { socket.join('user:' + userId); socket.join('role:' + role); });

  socket.on('location', loc => {
    const bus = db.buses[0], route = db.routes.find(r => r.id === bus.routeId);
    lastLocation = { busId: bus.id, lat: loc.lat, lng: loc.lng, speed: loc.speed || 0, time: now() };
    const off = Math.round(offRouteBy(loc, route.stops));
    lastLocation.offRoute = off;
    io.emit('bus:location', lastLocation);

    if (off > 250 && !deviating) { deviating = true; raiseAlert('DEVIATION', bus.id, `Bus is ${off} m away from its route`, loc.lat, loc.lng);
      db.students.filter(s => onBoard.has(s.id)).forEach(s => notify(s.parentId, 'warning', `Bus carrying ${s.name} has left its planned route.`)); }
    if (off < 150) deviating = false;
    if ((loc.speed || 0) > 60 && !notifiedNear.has('speed' + Math.floor(Date.now() / 60000)))
    { notifiedNear.add('speed' + Math.floor(Date.now() / 60000)); raiseAlert('OVERSPEED', bus.id, `Bus speed ${Math.round(loc.speed)} km/h`, loc.lat, loc.lng); }

    route.stops.forEach(stop => {
      if (dist(loc, stop) < 300 && !notifiedNear.has(stop.id)) {
        notifiedNear.add(stop.id);
        db.students.filter(s => s.stopId === stop.id).forEach(s =>
          notify(s.parentId, 'info', `Bus is arriving at ${stop.name} for ${s.name}.`));
      }
    });
  });

  socket.on('trip:start', () => { notifiedNear.clear(); deviating = false; onBoard.clear(); io.emit('onboard', [...onBoard]); });

  socket.on('attendance', ({ studentId, type }) => {
    const s = db.students.find(x => x.id === studentId); if (!s) return;
    const rec = { id: uid('at'), studentId, studentName: s.name, busId: s.busId, type, time: now(),
      lat: lastLocation && lastLocation.lat, lng: lastLocation && lastLocation.lng };
    db.attendance.push(rec);
    type === 'BOARDED' ? onBoard.add(studentId) : onBoard.delete(studentId);
    save();
    io.emit('attendance', rec); io.emit('onboard', [...onBoard]);
    notify(s.parentId, 'success', type === 'BOARDED'
      ? `${s.name} boarded the bus at ${new Date().toLocaleTimeString()}.`
      : `${s.name} was dropped off at ${new Date().toLocaleTimeString()}.`);
  });

  socket.on('sos', ({ note }) => {
    const bus = db.buses[0], loc = lastLocation || {};
    raiseAlert('SOS', bus.id, note || 'Driver pressed the emergency button', loc.lat, loc.lng);
    db.students.filter(s => onBoard.has(s.id)).forEach(s =>
      notify(s.parentId, 'danger', `EMERGENCY: Bus ${bus.number} carrying ${s.name} sent an SOS. The school has been alerted.`));
  });

  socket.on('alert:resolve', id => {
    const a = db.alerts.find(x => x.id === id); if (a) { a.status = 'RESOLVED'; save(); io.emit('alert:updated', a); }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, '0.0.0.0', () => {
  console.log(`School Bus Safety running on port ${PORT}`);
});
# SafeRide - School Bus Safety System (mini project)

Live bus tracking, student boarding/drop-off, emergency SOS, parent notifications,
route monitoring and an admin dashboard. Node.js + Express + Socket.IO + Leaflet.
No database setup needed: data is stored in `data.json` (created on first run).

## Run
1. Install Node.js 18+ from https://nodejs.org
2. In this folder:  `npm install`  then  `npm start`
3. Open http://localhost:3000

## Demo (open 3 browser windows / one in incognito)
| Role   | Username | Password  |
|--------|----------|-----------|
| Admin  | admin    | admin123  |
| Driver | driver   | driver123 |
| Parent | parent1  | parent123 |
| Parent | parent2  | parent123 |

1. Log in as Admin and as Parent 1 in separate windows.
2. Driver: tap **Start simulated trip** - the bus moves on every map.
3. Driver: tap **Board** for Aarav/Diya - the parent gets an alert; admin log updates.
4. Tick **Drive off-route** - a deviation alert appears on admin; parents of boarded kids are warned.
5. Press **SOS EMERGENCY**, then confirm - admin gets a siren + banner, parents get an emergency alert.
6. Admin: **Mark resolved**, add or remove students, **Reset demo data**.

## Phone GPS demo
Run on a laptop, open `http://<laptop-ip>:3000` on a phone on the same Wi-Fi.
(Phone GPS needs HTTPS in most browsers; use the simulator for the demo, or a tunnel such as ngrok.)

## Files
- `server.js` - API, real-time events, route-deviation + proximity logic, alerts, notifications
- `public/index.html` - login + admin, driver and parent screens
- `data.json` - auto-created data store

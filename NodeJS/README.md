# Mazorium NodeJS Server + Client

A minimal Express server with a static client.

## Quick Start

### 1) Install dependencies

```powershell
Push-Location "C:\Users\dave\Documents\GitHub\Mazorium\NodeJS"
npm install
```

### 2) Run the server

```powershell
npm run start
```
### 3) Dev server (auto-reload)

```powershell
npm run dev
```
### TypeScript
- `nodemon` watches `.ts` and runs them via `ts-node`.
- If you add TypeScript files (e.g., `server.ts`), `npm run dev` will execute them automatically.
- Optional: add a `tsconfig.json` if you need specific TS compiler options.


### 4) Run tests

```powershell
npm test
```


Open http://localhost:3000 in your browser.

### 3) Run the Express client (frontend)

```powershell
npm run client
```

Open http://localhost:3001 to view the Express-rendered frontend.

The client fetches from the backend at `http://localhost:3000/api/hello`. Configure a custom backend via `SERVER_URL` env var.

```powershell
$env:SERVER_URL = "http://localhost:3000"; npm run client
### Start both together

Normal mode:
```powershell
npm run start:all
```

Dev (auto-reload both):
```powershell
npm run dev:all
```

```

### API
- GET `/api/hello` → `{ message: "Hello from the Express server 👋" }`

## Project Structure
- [NodeJS/server.js](server.js): Express app serving the API and static files.
- [NodeJS/public/index.html](public/index.html): Simple client page.
- [NodeJS/public/app.js](public/app.js): Fetches greeting from the API.
- [NodeJS/public/style.css](public/style.css): Minimal styling.
- [NodeJS/package.json](package.json): Scripts and dependencies.
- [NodeJS/client.js](client.js): Express client app rendering views and calling backend API.
- [NodeJS/views/index.ejs](views/index.ejs): EJS template for the frontend.
